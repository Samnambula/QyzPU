// CLIP (runs locally, no API keys): image embeddings for photo similarity,
// text embeddings for "хочу приютить" text→photo matching, zero-shot attribute detection.
import {
  AutoProcessor, AutoTokenizer, CLIPVisionModelWithProjection, CLIPTextModelWithProjection, RawImage,
} from '@huggingface/transformers';

const MODEL = 'Xenova/clip-vit-base-patch32';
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
let labelEmbeds;

function softmax(scores) {
  const e = scores.map((s) => Math.exp(100 * s)); // CLIP logit scale
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / sum);
}

/** Returns { embedding, attrs } or null when the model is unavailable. */
export async function analyzeImage(path) {
  try {
    const embedding = await imageEmbedding(path);
    labelEmbeds ??= Object.fromEntries(await Promise.all(Object.entries(LABELS).map(async ([k, map]) =>
      [k, { keys: Object.keys(map), embeds: await textEmbeddings(Object.values(map)) }])));
    const probs = (k) => softmax(labelEmbeds[k].embeds.map((e) => cosine(e, embedding)))
      .map((p, i) => [labelEmbeds[k].keys[i], p]).sort((a, b) => b[1] - a[1]);
    const colors = probs('colors');
    return {
      embedding,
      attrs: {
        species: probs('species')[0][0],
        colors: colors.filter(([, p], i) => i === 0 || p > 0.25).slice(0, 2).map(([c]) => c),
        fur: probs('fur')[0][0],
      },
    };
  } catch (e) {
    console.warn('CLIP unavailable:', e.message);
    return null;
  }
}

export const warmup = () => load().then(() => console.log('CLIP model ready'), (e) => console.warn('CLIP load failed:', e.message));
