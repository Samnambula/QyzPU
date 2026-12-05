// CLIP (runs locally, no API keys): image embeddings for photo similarity,
// text embeddings for "хочу приютить" text→photo matching, zero-shot attribute detection.
import {
  AutoProcessor, AutoTokenizer, CLIPVisionModelWithProjection, CLIPTextModelWithProjection, env, RawImage,
} from '@huggingface/transformers';
import { fileURLToPath } from 'node:url';

const MODEL = 'Xenova/clip-vit-base-patch32';
// The model (~580 MB) is downloaded from huggingface.co once. Keep it in server/.models instead of the library's
// default node_modules/.cache, so reinstalling packages doesn't download it again.
env.cacheDir = fileURLToPath(new URL('../.models/', import.meta.url));
let loading;

function load() {
  loading ??= Promise.all([
    AutoProcessor.from_pretrained(MODEL),
    CLIPVisionModelWithProjection.from_pretrained(MODEL),
    AutoTokenizer.from_pretrained(MODEL),
    CLIPTextModelWithProjection.from_pretrained(MODEL),
  ]).then(([processor, vision, tokenizer, text]) => ({ processor, vision, tokenizer, text }));
  loading.catch(() => { loading = undefined; }); // allow retry after a network failure
  return loading;
}

const normalize = (v) => {
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
};
export const cosine = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0); // inputs are normalized

export async function imageEmbedding(path) {
  const m = await load();
  const { image_embeds } = await m.vision(await m.processor(await RawImage.read(path)));
  return normalize(Array.from(image_embeds.data));
}

export async function textEmbeddings(texts) {
  const m = await load();
  const { text_embeds } = await m.text(m.tokenizer(texts, { padding: true, truncation: true }));
  const [n, d] = text_embeds.dims;
  return Array.from({ length: n }, (_, i) => normalize(Array.from(text_embeds.data.slice(i * d, (i + 1) * d))));
}

const LABELS = {
  species: { cat: 'a photo of a cat', dog: 'a photo of a dog', bird: 'a photo of a bird', rabbit: 'a photo of a rabbit or rodent' },
  colors: {
    black: 'a photo of a black animal', white: 'a photo of a white animal', gray: 'a photo of a gray animal',
    ginger: 'a photo of a ginger orange animal', brown: 'a photo of a brown animal', cream: 'a photo of a beige cream animal',
    tricolor: 'a photo of a tricolor calico animal', tabby: 'a photo of a striped tabby animal',
  },
  fur: { short: 'a photo of a short-haired animal', long: 'a photo of a long-haired fluffy animal' },
};
// Per-species prompts for the attributes that depend on what the animal is.
const NOUN = { cat: 'cat', dog: 'dog', bird: 'bird', rabbit: 'rabbit' };
const BREED_PROMPTS = {
  dog: {
    husky: 'a siberian husky', shepherd: 'a german shepherd', labrador: 'a labrador retriever', corgi: 'a corgi',
    spitz: 'a pomeranian spitz', pug: 'a pug', poodle: 'a poodle', dachshund: 'a dachshund', yorkie: 'a yorkshire terrier',
    alabai: 'a central asian shepherd dog',
  },
  cat: { british: 'a british shorthair cat', scottish: 'a scottish fold cat', siamese: 'a siamese cat', persian: 'a persian cat', sphynx: 'a hairless sphynx cat', maine_coon: 'a maine coon cat' },
};
// CLIP's softmax is very peaky: with only the contract breeds a vizsla came out as a dachshund at 0.75.
// These catch-all labels compete with the breeds and soak up that probability for other dogs; never returned.
// Tuned on server/demo-photos (see docs/team/results/askar.md): husky 0.84, non-listed dogs ≤ 0.49.
const BREED_CATCHALL = {
  dog: ['a mixed-breed mongrel dog', 'an ordinary street dog', 'a dog', 'a short-haired hunting dog', 'a vizsla'],
  cat: ['an ordinary domestic cat', 'a domestic short-haired street cat', 'a cat', 'a tabby cat', 'a calico cat'],
};
const BREED_MIN = 0.6;
// Age only for cats and dogs: for birds/rabbits CLIP called an adult cockatiel a chick (0.70).
const AGE_SPECIES = new Set(['cat', 'dog']);
// No collar/harness from photos: CLIP ViT-B/32 can't see them (a scarf scored 0.98, real collars 0.09–0.70),
// so marks come from the text only.

// Text embeddings of label sets, computed once per set (they never change).
const labelCache = new Map();
async function labelSet(key, map) {
  if (!labelCache.has(key)) {
    const p = textEmbeddings(Object.values(map)).then((embeds) => ({ keys: Object.keys(map), embeds }));
    labelCache.set(key, p);
    p.catch(() => labelCache.delete(key));
  }
  return labelCache.get(key);
}

function softmax(scores) {
  const e = scores.map((s) => Math.exp(100 * s)); // CLIP logit scale
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / sum);
}

/** [key, probability] pairs for one label set, most likely first. */
async function rank(key, map, embedding) {
  const set = await labelSet(key, map);
  return softmax(set.embeds.map((e) => cosine(e, embedding))).map((p, i) => [set.keys[i], p]).sort((a, b) => b[1] - a[1]);
}

/**
 * Returns { embedding, attrs, confidence } or null when the model is unavailable.
 * confidence[k] — probability of the chosen value (for breed: of the best breed even when it isn't returned).
 */
export async function analyzeImage(path) {
  try {
    const embedding = await imageEmbedding(path);
    const [species, colors, fur] = await Promise.all(['species', 'colors', 'fur'].map((k) => rank(k, LABELS[k], embedding)));
    const sp = species[0][0];
    const noun = NOUN[sp];
    const attrs = {
      species: sp,
      // "Tricolor/calico" is a cat/dog coat word; on a gray-and-yellow cockatiel CLIP gave it 0.40, so birds never get it.
      colors: colors.filter(([c]) => !(sp === 'bird' && c === 'tricolor')).filter(([, p], i) => i === 0 || p > 0.25).slice(0, 2).map(([c]) => c),
      fur: fur[0][0],
    };
    const confidence = { species: species[0][1], colors: colors[0][1], fur: fur[0][1] };

    if (AGE_SPECIES.has(sp)) {
      const age = await rank(`age:${sp}`, { young: `a photo of a small young baby ${noun}`, adult: `a photo of a fully grown adult ${noun}` }, embedding);
      attrs.age = age[0][0];
      confidence.age = age[0][1];
    }

    if (BREED_PROMPTS[sp]) {
      const labels = Object.fromEntries([
        ...Object.entries(BREED_PROMPTS[sp]).map(([k, v]) => [k, `a photo of ${v}`]),
        ...BREED_CATCHALL[sp].map((v, i) => [`_other${i}`, `a photo of ${v}`]),
      ]);
      const best = (await rank(`breed:${sp}`, labels, embedding)).find(([k]) => !k.startsWith('_'));
      confidence.breed = best[1];
      if (best[1] >= BREED_MIN) attrs.breed = best[0]; // better silent than wrong; "mixed" is never guessed from a photo
    }
    for (const k of Object.keys(confidence)) confidence[k] = Math.round(confidence[k] * 100) / 100;
    return { embedding, attrs, confidence };
  } catch (e) {
    console.warn('CLIP unavailable:', e.message);
    return null;
  }
}

export const warmup = () => load().then(() => console.log('CLIP model ready'), (e) => console.warn('CLIP load failed:', e.message));
