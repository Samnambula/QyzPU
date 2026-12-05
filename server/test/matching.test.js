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

    const done = await call(`/matches/${mine.body[0].id}`, { status: 'confirmed' }, b.token);
    assert.ok(done.body.chat_id);
    for (const [who, side] of [[a, 'seeker'], [b, 'finder']]) {
      const list = (await call('/matches', null, who.token)).body;
      assert.equal(list.length, 1);
      assert.equal(list[0].status, 'confirmed');
      assert.equal(list[0].side, side);
    }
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

    // reject hides the pair for both sides, «Вернуть» brings it back
    await call(`/matches/${ext.id}`, { status: 'rejected' }, a.token);
    assert.equal((await call('/matches?status=rejected', null, a.token)).body.length, 1);
    await call(`/matches/${ext.id}`, { status: 'new' }, a.token);
    assert.equal((await call('/matches?status=new', null, a.token)).body.length, 1);
  } finally {
    server.close();
  }
});
