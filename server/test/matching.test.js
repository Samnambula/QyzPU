process.env.DB_PATH = ':memory:';
process.env.AUTH_RATE_MAX = '1000';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare } from '../src/match.js';

const day = 864e5;
const lost = { category: 'lost', attrs: { species: 'dog', colors: ['ginger'], size: 1 }, lat: 43.24, lng: 76.9, lost_at: 0 };
const found = { category: 'found', attrs: { species: 'dog', colors: ['ginger'], size: 1, fur: 'short' }, lat: 43.26, lng: 76.95, lost_at: 5 * day };
const withAttrs = (ad, extra) => ({ ...ad, attrs: { ...ad.attrs, ...extra } });

test('compare: breed and tag raise the score, different breeds lower it; signals explain each part', () => {
  const base = compare(lost, found);
  const same = compare(withAttrs(lost, { breed: 'corgi', marks: ['tag', 'collar'] }), withAttrs(found, { breed: 'corgi', marks: ['tag'] }));
  const other = compare(withAttrs(lost, { breed: 'corgi' }), withAttrs(found, { breed: 'husky' }));
  const mixed = compare(withAttrs(lost, { breed: 'corgi' }), withAttrs(found, { breed: 'mixed' }));
  assert.ok(same.score > base.score, `${same.score} > ${base.score}`);
  assert.ok(other.score < base.score, `${other.score} < ${base.score}`);
  assert.equal(mixed.score, base.score); // «беспородный» says nothing about the breed
  assert.deepEqual(same.signals.map((s) => s.key).sort(), ['breed', 'color', 'marks', 'place', 'size', 'time']);
  for (const s of same.signals) assert.ok(s.value >= 0 && s.value <= 1 && s.weight > 0 && s.ok === s.value >= 0.5 && s.text);
  assert.equal(same.reasons[0].text, 'вид: собака');
  assert.equal(same.reasons.length, same.signals.length + 1);
  // marks only on one side are ignored: not mentioned ≠ not there
  assert.equal(compare(withAttrs(lost, { marks: ['tag'] }), found).score, base.score);
});

test('API: finder sees and confirms the pair; external ads give a contact instead of a chat', async () => {
  const { default: app, runMatching } = await import('../src/index.js');
  const { db, adFromRow } = await import('../src/db.js');
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, body, token) => {
    const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const login = async (name, phone) => {
    const reg = await call('/auth/register', { name, phone, email: `${phone.slice(1)}@test.kz`, password: 'Rex-is-home-42', consent: true });
    const { body } = await call('/auth/register/verify', { phone, phone_code: reg.body.dev_phone_code, email_code: reg.body.dev_email_code });
    return { ...body.user, token: body.token };
  };
  try {
    const a = await login('Аня', '+77011112233');
    const b = await login('Ерлан', '+77022223344');
    const ad = (body, who) => call('/ads', { lat: 43.24, lng: 76.9, lost_at: Date.now(), ...body }, who.token).then((r) => r.body);
    const lostAd = await ad({ category: 'lost', title: 'Пропала собака', description: 'рыжая, средняя' }, a);
    const foundAd = await ad({ category: 'found', title: 'Нашли пса', description: 'средний рыжий' }, b);

    const mine = await call(`/ads/${foundAd.id}/matches`, null, b.token);
    assert.equal(mine.body.length, 1);
    assert.equal(mine.body[0].side, 'finder');
    assert.equal(mine.body[0].other.id, lostAd.id);
    assert.ok(mine.body[0].signals.length);
    assert.equal((await call(`/ads/${foundAd.id}/matches`, null, a.token)).status, 404);
    assert.ok((await call('/notifications', null, b.token)).body.some((n) => n.text.startsWith('Похоже, хозяин ищет')));

    // the finder confirms: that is the finder's decision; the owner sees it as other_status
    const done = await call(`/matches/${mine.body[0].id}`, { status: 'confirmed' }, b.token);
    assert.ok(done.body.chat_id);
    for (const [who, side, status, other_status] of [[a, 'seeker', 'new', 'confirmed'], [b, 'finder', 'confirmed', 'new']]) {
      const list = (await call('/matches', null, who.token)).body;
      assert.equal(list.length, 1);
      assert.deepEqual([list[0].side, list[0].status, list[0].other_status], [side, status, other_status]);
    }
    assert.equal(db.prepare('SELECT status FROM matches WHERE id = ?').get(mine.body[0].id).status, 'confirmed'); // overall outcome
    // guest view: similar ads of someone else's ad, own ads excluded
    assert.equal((await call(`/ads/${lostAd.id}/similar`, null, b.token)).body.results.length, 0);
    assert.equal((await call(`/ads/${foundAd.id}/similar`, null, b.token)).body.results[0].ad.id, lostAd.id);

    // an ad imported from OLX by Ерлан: no live author, so confirming gives its contact
    const { lastInsertRowid } = db.prepare(`INSERT INTO ads (user_id, category, title, phone, lost_at, lat, lng, attrs, source, source_url, created_at)
      VALUES (?, 'found', 'Рыжий пёс на Абая', '+77770000000', ?, 43.241, 76.901, ?, 'olx', 'https://olx.kz/1', ?)`)
      .run(b.id, Date.now(), JSON.stringify({ species: 'dog', colors: ['ginger'], size: 1 }), Date.now());
    runMatching(adFromRow(db.prepare('SELECT * FROM ads WHERE id = ?').get(lastInsertRowid)));
    const ext = (await call(`/ads/${lostAd.id}/matches`, null, a.token)).body.find((m) => m.other.source === 'olx');
    assert.ok(ext, 'external pair stored');
    const res = (await call(`/matches/${ext.id}`, { status: 'confirmed' }, a.token)).body;
    assert.equal(res.chat_id, undefined);
    assert.deepEqual(res.contact, { phone: '+77770000000', source: 'olx', source_url: 'https://olx.kz/1' });

    // guests (no token) read the catalog; their view of an ad has no owner data; anything else still needs sign-in
    const guest = (path, init) => fetch(base + path, init);
    assert.equal((await guest('/ads')).status, 200);
    assert.equal((await guest(`/ads/${lostAd.id}/similar`)).status, 200);
    const seen = await (await guest(`/ads/${lostAd.id}`)).json();
    assert.deepEqual([seen.id, seen.own, seen.matches], [lostAd.id, false, []]);
    for (const p of ['/me', '/matches', '/chats', '/notifications']) assert.equal((await guest(p)).status, 401, p);
    assert.equal((await guest('/ads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
    assert.equal((await guest('/ads', { headers: { authorization: 'Bearer wrong' } })).status, 401); // a bad token is not a guest

    // reject hides the pair for the side that rejected, «Вернуть» brings it back
    await call(`/matches/${ext.id}`, { status: 'rejected' }, a.token);
    assert.equal((await call('/matches?status=rejected', null, a.token)).body.length, 1);
    await call(`/matches/${ext.id}`, { status: 'new' }, a.token);
    assert.ok((await call('/matches?status=new', null, a.token)).body.some((x) => x.id === ext.id));

    // finder rejects → the pair stays with the owner (other_status: rejected); owner confirms → finder sees it
    const lost2 = await ad({ category: 'lost', title: 'Пропал кот', description: 'чёрный кот, длинная шерсть' }, a);
    await ad({ category: 'found', title: 'Нашли кота', description: 'чёрный пушистый кот' }, b);
    const pair = (await call(`/ads/${lost2.id}/matches`, null, a.token)).body.find((x) => x.other.user_id === b.id);
    assert.ok(pair, 'cat pair stored');
    assert.equal((await call(`/matches/${pair.id}`, { status: 'rejected' }, b.token)).status, 200);
    const ownerView = (await call(`/ads/${lost2.id}`, null, a.token)).body.matches.find((x) => x.id === pair.id);
    assert.deepEqual([ownerView?.status, ownerView?.other_status], ['new', 'rejected']);
    assert.ok(!(await call('/matches', null, b.token)).body.some((x) => x.id === pair.id)); // gone for the finder
    assert.ok((await call(`/matches/${pair.id}`, { status: 'confirmed' }, a.token)).body.chat_id);
    const finderView = (await call('/matches?status=rejected', null, b.token)).body.find((x) => x.id === pair.id);
    assert.deepEqual([finderView?.status, finderView?.other_status], ['rejected', 'confirmed']);
    assert.equal(db.prepare('SELECT status FROM matches WHERE id = ?').get(pair.id).status, 'confirmed');

    // both ads are Анины: her own Lapka «found» and a «lost» she imported from OLX → contact, not a 400
    const { lastInsertRowid: importedId } = db.prepare(`INSERT INTO ads (user_id, category, title, phone, lost_at, lat, lng, attrs, source, source_url, created_at)
      VALUES (?, 'lost', 'Ищут белого кролика', '+77771112233', ?, 43.24, 76.9, ?, 'olx', 'https://olx.kz/2', ?)`)
      .run(a.id, Date.now(), JSON.stringify({ species: 'rabbit', colors: ['white'], size: 0 }), Date.now());
    const ownFound = await ad({ category: 'found', title: 'Нашла белого кролика', description: 'маленький белый кролик' }, a);
    const both = db.prepare('SELECT id FROM matches WHERE ad_id = ? AND other_id = ?').get(importedId, ownFound.id);
    assert.ok(both, 'own Lapka ad paired with own imported post');
    const r = await call(`/matches/${both.id}`, { status: 'confirmed' }, a.token);
    assert.equal(r.status, 200);
    assert.equal(r.body.chat_id, undefined);
    assert.deepEqual(r.body.contact, { phone: '+77771112233', source: 'olx', source_url: 'https://olx.kz/2' });
    const mineBoth = { ...db.prepare('SELECT seeker_status, finder_status FROM matches WHERE id = ?').get(both.id) };
    assert.deepEqual(mineBoth, { seeker_status: 'confirmed', finder_status: 'confirmed' }); // owner of both sides decides for both
  } finally {
    server.close();
  }
});

test('migration: an old shared status becomes both sides\' status', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { migrateMatchSides } = await import('../src/routes/matches.js');
  const old = new DatabaseSync(':memory:');
  old.exec(`CREATE TABLE matches (id INTEGER PRIMARY KEY, ad_id INTEGER, other_id INTEGER, score REAL, reasons TEXT, status TEXT NOT NULL DEFAULT 'new', created_at INTEGER);
    INSERT INTO matches (ad_id, other_id, score, reasons, status, created_at) VALUES (1, 2, 0.8, '[]', 'rejected', 0), (3, 4, 0.7, '[]', 'confirmed', 0), (5, 6, 0.6, '[]', 'new', 0);`);
  migrateMatchSides(old);
  migrateMatchSides(old); // idempotent: a second start changes nothing
  assert.deepEqual(old.prepare('SELECT status, seeker_status, finder_status FROM matches ORDER BY id').all().map((r) => ({ ...r })), [
    { status: 'rejected', seeker_status: 'rejected', finder_status: 'rejected' },
    { status: 'confirmed', seeker_status: 'confirmed', finder_status: 'confirmed' },
    { status: 'new', seeker_status: 'new', finder_status: 'new' },
  ]);
});

test('photo: leaving the photo out never beats a neutral photo; a clearly different photo loses', () => {
  const here = { lat: lost.lat, lng: lost.lng, lost_at: lost.lost_at }; // same place and time: only the photo differs
  const seeker = { ...lost, attrs: found.attrs, embedding: [1, 0] };
  const candidate = (embedding) => ({ ...found, ...here, embedding });
  const unit = (cos) => [cos, Math.sqrt(1 - cos * cos)]; // CLIP embeddings are normalized; cosine = dot product
  const similar = compare(seeker, candidate(unit(0.76))); // calibrated as «фото похожи на 50%»
  const different = compare(seeker, candidate(unit(0.55)));
  const none = compare(seeker, candidate(null));
  assert.ok(similar.score >= none.score, `${similar.score} >= ${none.score}`);
  assert.ok(different.score < none.score, `${different.score} < ${none.score}`);
  const neutral = none.signals.find((s) => s.key === 'photo');
  assert.deepEqual([neutral.value, neutral.ok, neutral.text], [0.5, false, 'у одного объявления нет фото — сравнить по фото нельзя']);
  // no photo on either side (imported posts between themselves): nothing to compare, the score is untouched
  const bare = compare({ ...seeker, embedding: null }, candidate(null));
  assert.equal(bare.signals.some((s) => s.key === 'photo'), false);
  assert.equal(bare.score, 1);
});

test('demo: a found ad with a photo is not outranked by photo-less posts, and posts still notify', async () => {
  const { runMatching } = await import('../src/index.js');
  const { db } = await import('../src/db.js');
  const { matchesFor } = await import('../src/routes/matches.js');
  const { NOTIFY_THRESHOLD } = await import('../src/match.js');
  const { seedDemo } = await import('../src/seed.js');
  const { rmSync } = await import('node:fs');
  try {
    await seedDemo(runMatching);
    const rex = db.prepare("SELECT * FROM ads WHERE title = 'Пропал пёс Рекс'").get();
    const pairs = matchesFor(rex.id, rex.user_id);
    const withPhoto = pairs.find((m) => m.other.title === 'Нашли рыжего пса у ТРЦ');
    const posts = pairs.filter((m) => !m.other.photo && m.other.source !== 'lapka');
    assert.ok(withPhoto && posts.length, pairs.map((m) => `${m.other.title} ${m.score}`).join('; '));
    for (const p of posts) {
      assert.ok(withPhoto.score >= p.score, `«${withPhoto.other.title}» ${withPhoto.score} >= «${p.other.title}» ${p.score}`);
      assert.ok(p.score >= NOTIFY_THRESHOLD, `«${p.other.title}» ${p.score} still notifies`);
    }
  } finally {
    for (const { photo } of db.prepare('SELECT photo FROM ads WHERE photo IS NOT NULL').all()) rmSync(new URL(`../uploads/${photo}`, import.meta.url), { force: true });
  }
});

test('cities: all 90, found in post text, saved on ads, filtered; different cities without a map point don\'t match on place', async () => {
  const { CITIES, cityOf } = await import('../src/catalog.js');
  assert.equal(Object.keys(CITIES).length, 90); // stat.gov.kz: 90 cities in Kazakhstan
  // web and mobile keep their own copy of the list (like districts): every city, same key and name, nothing extra
  const { readFileSync } = await import('node:fs');
  for (const file of ['../../web/js/api.js', '../../mobile/src/lib/catalog.ts']) {
    const src = readFileSync(new URL(file, import.meta.url), 'utf8');
    const block = src.slice(src.indexOf('CITY_REGIONS'), src.indexOf('];', src.indexOf('CITY_REGIONS')));
    const copy = Object.fromEntries([...block.matchAll(/(\w+): '([^']+)'/g)].map(([, k, n]) => [k, n]));
    assert.deepEqual(copy, CITIES, file);
  }
  for (const [text, want] of [['Пропал кот в Астане', 'astana'], ['найдена собака, Караганды', 'karaganda'], ['в Усть-Каменогорске', 'ust_kamenogorsk'],
    ['из Павлодара', 'pavlodar'], ['ул. Сатпаева, угол Абая', null], ['Талгарский тракт', null], ['Алматинская область', null]]) {
    assert.equal(cityOf({ text }), want, text);
  }
  assert.equal(cityOf({ district: 'medeu', text: 'Астана' }), 'almaty'); // an Almaty district wins over a name in the text

  const lost = { category: 'lost', attrs: { species: 'cat', colors: ['black'] }, lost_at: 0 };
  const far = compare({ ...lost, city: 'astana' }, { ...lost, category: 'found', city: 'almaty' });
  assert.deepEqual(far.signals.find((s) => s.key === 'place'), { key: 'place', value: 0, weight: 0.15, ok: false, text: 'разные города: Астана и Алматы' });
  assert.equal(compare({ ...lost, city: 'almaty' }, { ...lost, category: 'found', city: 'almaty' }).signals.some((s) => s.key === 'place'), false);

  const { default: app } = await import('../src/index.js');
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, body, token, method) => {
    const r = await fetch(base + path, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  try {
    const reg = await call('/auth/register', { name: 'Айгерим', phone: '+77075556677', email: 'aigerim@test.kz', password: 'Rex-is-home-42', consent: true });
    const { token } = (await call('/auth/register/verify', { phone: '+77075556677', phone_code: reg.body.dev_phone_code, email_code: reg.body.dev_email_code })).body;
    const astana = await call('/ads', { category: 'lost', title: 'Пропала кошка', city: 'astana', district: 'medeu', lost_at: Date.now() }, token);
    assert.equal(astana.status, 201);
    assert.deepEqual([astana.body.city, astana.body.district], ['astana', null]); // districts belong to Almaty only
    const almaty = (await call('/ads', { category: 'lost', title: 'Пропал пёс', district: 'medeu', lost_at: Date.now() }, token)).body;
    assert.deepEqual([almaty.city, almaty.district], ['almaty', 'medeu']); // no city given: the district says Almaty
    assert.equal((await call('/ads', { category: 'lost', title: 'x', city: 'paris' }, token)).status, 400);
    const listed = (await call('/ads?city=astana', null, token)).body;
    assert.ok(listed.length && listed.every((a) => a.city === 'astana'));
    const edited = await call(`/ads/${astana.body.id}`, { category: 'lost', title: 'Пропала кошка', city: 'karaganda' }, token, 'PUT');
    assert.equal(edited.body.city, 'karaganda');
    const { draft } = (await call('/import/parse', { text: 'Нашли рыжую собаку в Шымкенте возле рынка. Звоните +7 701 111 22 33' }, token)).body;
    assert.equal(draft.city, 'shymkent');
  } finally {
    server.close();
  }
});

test('web session in an HttpOnly cookie: set on sign-in, enough on its own, cleared on logout; a stale one reads as a guest', async () => {
  const { default: app } = await import('../src/index.js');
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  try {
    const reg = await (await post('/auth/register', { name: 'Дана', phone: '+77087778899', email: 'dana@test.kz', password: 'Rex-is-home-42', consent: true })).json();
    const signedIn = await post('/auth/register/verify', { phone: '+77087778899', phone_code: reg.dev_phone_code, email_code: reg.dev_email_code });
    const setCookie = signedIn.headers.get('set-cookie');
    assert.match(setCookie, /^lapka_session=[0-9a-f]{64}; HttpOnly; SameSite=Lax; Path=\/api; Max-Age=2592000$/);
    const { token } = await signedIn.json(); // the mobile app still gets the token
    const cookie = setCookie.split(';')[0];
    assert.equal(cookie, `lapka_session=${token}`);
    assert.equal((await fetch(`${base}/me`, { headers: { cookie } })).status, 200); // the cookie alone signs in
    const out = await post('/auth/logout', {}, { cookie });
    assert.match(out.headers.get('set-cookie'), /^lapka_session=; HttpOnly; SameSite=Lax; Path=\/api; Max-Age=0$/);
    assert.equal((await fetch(`${base}/me`, { headers: { cookie } })).status, 401);
    assert.equal((await fetch(`${base}/ads`, { headers: { cookie } })).status, 200); // stale cookie: still a guest for reading
    assert.equal((await post('/ads', { category: 'lost', title: 'x' }, { cookie })).status, 401);
  } finally {
    server.close();
  }
});
