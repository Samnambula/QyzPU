import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFromText, mergeAttrs, validAttrs } from '../src/attrs.js';

test('text: age, breed and marks; colour of a mark is not the coat', () => {
  const a = extractFromText('Пропал щенок хаски, рыжий, красный ошейник с жетоном');
  assert.equal(a.species, 'dog');
  assert.equal(a.breed, 'husky');
  assert.equal(a.age, 'young');
  assert.deepEqual(a.colors, ['ginger']);
  for (const m of ['collar', 'tag']) assert.ok(a.marks.includes(m), m);
  const cat = extractFromText('Рыжий кот с белой грудкой и белыми лапками');
  assert.deepEqual(cat.colors, ['ginger']);
  assert.deepEqual(cat.marks, ['white_chest', 'white_paws']);
  assert.equal(extractFromText('британская кошка').breed, 'british');
  assert.equal(extractFromText('кот как хаски').breed, undefined); // a dog breed doesn't stick to a cat
  assert.equal(extractFromText('Собака, которая убежала').species, 'dog'); // "которая" is not a cat
  assert.equal(extractFromText('вызвал такси').species, undefined);
});

test('text: Kazakh words are matched as whole words', () => {
  assert.deepEqual(extractFromText('қара мысық'), { species: 'cat', colors: ['black'] });
  assert.equal(extractFromText('Менің итім жоғалды').species, 'dog');
  assert.equal(extractFromText('итог встречи').species, undefined);
  assert.equal(extractFromText('күшік').age, 'young');
});

test('round 2: words people use on OLX/Telegram', () => {
  // the table from docs/team/round2/03-askar.md
  const rex = extractFromText('рыжеватый кобель среднего роста, тёмный ошейник');
  assert.equal(rex.species, 'dog');
  assert.deepEqual(rex.colors, ['ginger']);
  assert.deepEqual(extractFromText('кошечка-черепашка, белые лапки').colors, ['tricolor']);
  assert.deepEqual(extractFromText('Кошечка-черепашечка, белые лапки').colors, ['tricolor']); // diminutive, seen on a phone
  assert.equal(extractFromText('средняя бежевая собака, ладит с кошками').species, 'dog');
  assert.deepEqual(extractFromText('волнистый попугай голубой').colors, ['gray']);
  for (const t of ['кобелёк', 'сучка', 'псина']) assert.equal(extractFromText(t).species, 'dog', t);
  for (const t of ['сероватый', 'беловатая', 'коричневатый', 'калико', 'черепаховый окрас']) assert.ok(extractFromText(t).colors?.length, t);
  assert.deepEqual(extractFromText('серьги и сердце'), {});
});

test('round 2: species is the main animal word, not a companion or comparison', () => {
  assert.equal(extractFromText('собака, ладит с кошками').species, 'dog');
  assert.equal(extractFromText('кошка, не боится собак').species, 'cat');
  assert.equal(extractFromText('Пропал кот! Похож на маленькую собачку').species, 'cat');
  assert.equal(extractFromText('Найдена собака').species, 'dog');
  assert.equal(extractFromText('кот как хаски').species, 'cat');
});

test('round 2: size from the breed when the text has none (not for puppies)', () => {
  assert.equal(extractFromText('Пропал хаски, ошейник').size, 1);
  assert.equal(extractFromText('Найдена такса').size, 0.5);
  assert.equal(extractFromText('маленький хаски').size, 0); // the text wins
  assert.equal(extractFromText('Щенок хаски, ошейник с жетоном').size, undefined); // a puppy is small whatever the breed
  assert.equal(extractFromText('пудель').size, undefined); // toy…standard: no guess
});

// Exactly what was typed on a phone in Expo Go; the app sends `${title} ${description}` to /analyze.
test('round 2: phone checks (title "Коч" + description), full result', () => {
  const app = (description) => extractFromText(`Коч ${description}`);
  assert.deepEqual(app('рыжеватый кобель, ладит с кошками'), { species: 'dog', colors: ['ginger'] });
  assert.deepEqual(app('Кошечка-черепашечка, белые лапки'), { species: 'cat', colors: ['tricolor'], marks: ['white_paws'] });
  assert.deepEqual(app('Щенок хаски, ошейник с жетоном'), { species: 'dog', age: 'young', breed: 'husky', marks: ['collar', 'tag'] });
});

test('round 2: Kazakh instrumental case', () => {
  assert.equal(extractFromText('итпен').species, 'dog');
  assert.equal(extractFromText('мысықпен').species, 'cat');
  assert.deepEqual(extractFromText('күшікпен'), { species: 'dog', age: 'young' });
});

test('round 2: every demo-external post about a dog says dog; the Telegram Rex post is ginger', async () => {
  const { readFileSync } = await import('node:fs');
  const posts = JSON.parse(readFileSync(new URL('../demo-external.json', import.meta.url), 'utf8'));
  const dogWords = /собак|пес|пёс|кобел|хаски/i;
  for (const p of posts.filter((x) => dogWords.test(x.text))) assert.equal(extractFromText(p.text).species, 'dog', p.text.slice(0, 60));
  const tg = posts.find((p) => /рыжеват/i.test(p.text));
  assert.deepEqual(extractFromText(tg.text).colors, ['ginger']);
});

test('round 2: no "tricolor" from a bird photo', async () => {
  const { analyzeImage } = await import('../src/ai.js');
  const { fileURLToPath } = await import('node:url');
  const r = await analyzeImage(fileURLToPath(new URL('../demo-photos/cockatiel.jpg', import.meta.url)));
  if (!r) return; // model unavailable offline: nothing to check
  assert.equal(r.attrs.species, 'bird');
  assert.ok(!r.attrs.colors.includes('tricolor'), JSON.stringify(r.attrs.colors));
});

test('Hugging Face CLIP: loads from server/.models, embeddings are sane, a dog photo reads as a dog', async (t) => {
  const { existsSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const { env } = await import('@huggingface/transformers');
  const { cosine, imageEmbedding, textEmbeddings } = await import('../src/ai.js');
  const photo = (f) => fileURLToPath(new URL(`../demo-photos/${f}.jpg`, import.meta.url));

  // The cache lives next to the server, not inside node_modules (see ai.js).
  assert.equal(fileURLToPath(new URL('../.models/', import.meta.url)), env.cacheDir);
  let dog;
  try {
    dog = await imageEmbedding(photo('rex'));
  } catch (e) {
    return t.skip(`model not cached and huggingface.co unreachable: ${e.message}`);
  }
  assert.ok(existsSync(new URL('../.models/Xenova/clip-vit-base-patch32/onnx/vision_model.onnx', import.meta.url)), 'model files are in server/.models');

  // 512 numbers, unit length: match.js thresholds assume normalized ViT-B/32 embeddings.
  assert.equal(dog.length, 512);
  assert.ok(Math.abs(Math.hypot(...dog) - 1) < 1e-4);
  assert.ok(cosine(dog, await imageEmbedding(photo('rex'))) > 0.999, 'same photo → same embedding');

  // Two different dogs are closer to each other than a dog to a cat.
  const [otherDog, cat] = await Promise.all([imageEmbedding(photo('found-dog')), imageEmbedding(photo('musya'))]);
  assert.ok(cosine(dog, otherDog) > cosine(dog, cat));

  // Text ↔ image: the dog photo is closer to "a photo of a dog", the cat photo to "a photo of a cat".
  const [tDog, tCat] = await textEmbeddings(['a photo of a dog', 'a photo of a cat']);
  assert.equal(tDog.length, 512);
  assert.ok(cosine(dog, tDog) > cosine(dog, tCat));
  assert.ok(cosine(cat, tCat) > cosine(cat, tDog));
});

test('round 3: a negated mark is not a mark; "нет хвоста" is', () => {
  assert.deepEqual(extractFromText('серый кот, без ошейника'), { species: 'cat', colors: ['gray'] });
  assert.deepEqual(extractFromText('пропал кот, не чипирован, без жетона'), { species: 'cat' });
  assert.equal(extractFromText('без жетона и ошейника').marks, undefined);
  assert.equal(extractFromText('ошейника нет').marks, undefined);
  assert.deepEqual(extractFromText('кот, ошейник есть, жетона нет').marks, ['collar']);
  assert.deepEqual(extractFromText('без проблем, ошейник красный').marks, ['collar']); // "без" belongs to another word
  for (const t of ['нет хвоста', 'хвоста нет', 'без хвоста']) assert.deepEqual(extractFromText(t).marks, ['short_tail'], t);
});

test('round 3: the only animal counts even after a preposition; round 2 cases still hold', () => {
  assert.equal(extractFromText('потерялся с собакой').species, 'dog');
  assert.equal(extractFromText('собака, ладит с кошками').species, 'dog');
  assert.equal(extractFromText('кошка, не боится собак').species, 'cat');
  assert.equal(extractFromText('кот как хаски').species, 'cat');
});

test('round 3: size words in a comparison with another animal are not the size', () => {
  assert.deepEqual(extractFromText('Пропал кот! Похож на маленькую собачку'), { species: 'cat' });
  assert.equal(extractFromText('маленький кот, похож на собаку').size, 0); // the size is outside the comparison
  assert.equal(extractFromText('собака размером с кошку').size, 0.5);
});

test('validAttrs keeps only contract keys and values; mergeAttrs unions marks', () => {
  assert.deepEqual(
    validAttrs({ species: 'cat', breed: 'husky', colors: ['ginger', 'pink', 'ginger'], marks: ['collar', 'x'], age: 'old', size: 3, extra: 1 }),
    { species: 'cat', colors: ['ginger'], marks: ['collar'] },
  );
  assert.deepEqual(validAttrs({ species: 'dog', breed: 'mixed', age: 'young' }), { species: 'dog', breed: 'mixed', age: 'young' });
  const m = mergeAttrs({ colors: ['ginger'], marks: ['tag'] }, { species: 'cat', colors: ['gray'], marks: ['collar'] });
  assert.deepEqual(m.colors, ['ginger']); // text wins
  assert.deepEqual(m.marks.sort(), ['collar', 'tag']);
});

test('API: /analyze with text only returns attrs, sources and a title', async () => {
  process.env.DB_PATH = ':memory:';
  const { default: app } = await import('../src/index.js');
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const post = async (path, body, token, form) => {
    const r = await fetch(base + path, {
      method: 'POST',
      headers: { ...(form ? {} : { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
      body: form ?? JSON.stringify(body),
    });
    return { status: r.status, body: await r.json() };
  };
  try {
    const phone = '+77019998877';
    const reg = await post('/auth/register', { name: 'Аскар', phone, email: 'askar@test.kz', password: 'Barsik-home-42', consent: true });
    const { body: session } = await post('/auth/register/verify', { phone, phone_code: reg.body.dev_phone_code, email_code: reg.body.dev_email_code });

    const form = new FormData();
    form.append('text', 'Пропала рыжая кошка в ошейнике');
    form.append('category', 'lost');
    const r = await post('/analyze', null, session.token, form);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.attrs, { species: 'cat', colors: ['ginger'], marks: ['collar'] });
    assert.deepEqual(r.body.sources, { species: 'text', colors: 'text', marks: 'text' });
    assert.deepEqual(r.body.confidence, {}); // no photo → nothing guessed from a photo
    assert.equal(r.body.title_suggestion, 'Пропала рыжая кошка в ошейнике');
    assert.equal(r.body.photo, null);

    const empty = new FormData();
    empty.append('text', 'привет');
    assert.equal((await post('/analyze', null, session.token, empty)).body.title_suggestion, null);
  } finally {
    server.close();
  }
});
