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
