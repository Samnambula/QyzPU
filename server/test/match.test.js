import { existsSync, rmSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractFromText } from '../src/attrs.js';
import { compare } from '../src/match.js';
import { searchScore } from '../src/search.js';

test('different words map to one attribute scale', () => {
  assert.deepEqual(extractFromText('Пропала рыжая кошка, небольшая, пушистая'), { species: 'cat', colors: ['ginger'], size: 0.5, fur: 'long' });
  assert.deepEqual(extractFromText('Найден средний пёс чёрно-белый'), { species: 'dog', colors: ['black', 'white'], size: 1 });
  assert.deepEqual(extractFromText('серьги и сердце'), {}); // colour stems need an adjective ending
  assert.equal(extractFromText('голубые глаза').species, undefined);
});

test('"средний" vs "небольшой" is a partial match, with reasons', () => {
  const day = 864e5;
  const lost = { category: 'lost', attrs: { species: 'dog', colors: ['ginger'], size: 1 }, lat: 43.24, lng: 76.9, lost_at: 0 };
  const found = { category: 'found', attrs: { species: 'dog', colors: ['ginger'], size: 0.5 }, lat: 43.245, lng: 76.905, lost_at: 2 * day };
  const m = compare(lost, found);
  assert.ok(m.score > 0.8, `score ${m.score}`);
  assert.ok(m.reasons.some((r) => r.text.includes('«средний» ≈ «небольшой»')));
  assert.ok(m.reasons.some((r) => r.text.startsWith('рядом')));
});

test('different species never match; found-before-lost scores low on time', () => {
  assert.equal(compare({ attrs: { species: 'cat' } }, { attrs: { species: 'dog' } }), null);
  const m = compare({ category: 'lost', attrs: {}, lost_at: 10 * 864e5 }, { category: 'found', attrs: {}, lost_at: 0 });
  assert.equal(m.score, 0);
});

test('search finds by attributes, stems and typos, not only the title', () => {
  const ad = { title: 'Пропал питомец', description: 'Рыжий котик, откликается на Барсик', attrs: { species: 'cat', colors: ['ginger'] } };
  assert.ok(searchScore('рыжая кошка', ad) > 0);
  assert.ok(searchScore('барсика', ad) > 0);
  assert.ok(searchScore('Барсек', ad) > 0); // typo
  assert.equal(searchScore('собака', ad), 0);
});

test('API: create lost + found, owner gets match, can reject, can chat', async () => {
  process.env.DB_PATH = ':memory:';
  process.env.AUTH_RATE_MAX = '1000'; // this test logs in far more than a person would; the limiter itself is checked below
  const { default: app, runMatching } = await import('../src/index.js');
  const { db } = await import('../src/db.js');
  const { seedDemo, DEMO_PASSWORD } = await import('../src/seed.js');
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, body, token, method = body ? 'POST' : 'GET') => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  // Registration: details + password, then both codes (echoed back in dev) confirm phone and e-mail.
  const PASSWORD = 'Rex-is-home-42';
  const login = async (name, phone, consent = true) => {
    const email = `${phone.replace(/\D/g, '')}@test.kz`;
    const reg = await call('/auth/register', { name, phone, email, password: PASSWORD, consent });
    if (reg.status !== 201) return { status: reg.status, error: reg.body.error };
    const r = await call('/auth/register/verify', { phone, phone_code: reg.body.dev_phone_code, email_code: reg.body.dev_email_code });
    return { ...r.body.user, token: r.body.token, status: r.status };
  };
  try {
    // weak passwords, bad e-mail, missing consent and wrong codes are refused
    const reg = (b) => call('/auth/register', { name: 'Y', phone: '+77050000000', email: 'y@test.kz', password: PASSWORD, consent: true, ...b });
    for (const password of ['short1', 'onlyletters', '12345678901', 'password1', 'ab77050000000']) {
      assert.equal((await reg({ password })).status, 400, password);
    }
    assert.equal((await reg({ email: 'not-an-email' })).status, 400);
    assert.equal((await login('Z', '+77060000000', false)).status, 400);
    const pending = await reg({});
    assert.equal(pending.status, 201);
    assert.equal((await call('/auth/login', { login: 'y@test.kz', password: PASSWORD })).status, 403); // not verified yet
    assert.equal((await call('/auth/register/verify', { phone: '+77050000000', phone_code: '0000', email_code: pending.body.dev_email_code })).status, 400);

    const owner = await login('Аня', '8 701 111 22 33');
    const finder = await login('Ерлан', '+7 702 222 33 44');
    assert.equal(owner.phone, '+77011112233');
    assert.equal((await login('Дубль', '+77011112233')).status, 409); // phone already registered
    // password login by phone or e-mail; wrong password refused; hash never stored in clear
    assert.equal((await call('/auth/login', { login: '87011112233', password: PASSWORD })).status, 200);
    assert.equal((await call('/auth/login', { login: '87011112233@test.kz', password: PASSWORD })).status, 200);
    assert.equal((await call('/auth/login', { login: '87011112233@test.kz', password: 'Wrong-pass-1' })).status, 401);
    assert.ok(db.prepare('SELECT password_hash FROM users WHERE id = ?').get(owner.id).password_hash.startsWith('scrypt$'));
    assert.equal((await call('/me', null, owner.token)).body.token, undefined); // tokens never leave the server
    assert.equal((await call('/ads', {})).status, 401);
    const lost = (await call('/ads', { category: 'lost', title: 'Пропала собака', description: 'рыжая, средняя', lat: 43.24, lng: 76.9, lost_at: Date.now() }, owner.token)).body;
    const found = await call('/ads', { category: 'found', title: 'Нашли пса', description: 'небольшой рыжий', lat: 43.241, lng: 76.901, lost_at: Date.now() }, finder.token);
    assert.equal(found.status, 201);
    const notes = (await call('/notifications', null, owner.token)).body;
    assert.match(notes[0].text, /Возможно, нашли вашего питомца/);
    const detail = (await call(`/ads/${lost.id}`, null, owner.token)).body;
    assert.equal(detail.matches.length, 1);
    assert.equal((await call(`/matches/${detail.matches[0].id}`, { status: 'rejected' }, finder.token)).status, 200); // either side of the pair decides (CONTRACT.md §4.3)
    assert.equal((await call(`/matches/${detail.matches[0].id}`, { status: 'rejected' }, owner.token)).status, 200);
    assert.equal((await call(`/ads/${lost.id}`, null, owner.token)).body.matches.length, 0);
    assert.equal((await call('/ads?q=рыжий пёс', null, owner.token)).body.length, 2);
    // filters
    assert.equal((await call('/ads?species=dog&size=0.5', null, owner.token)).body.length, 2);
    assert.equal((await call('/ads?species=cat', null, owner.token)).body.length, 0);
    assert.equal((await call('/ads?reward=1', null, owner.token)).body.length, 0);
    assert.equal((await call('/ads?lat=43.24&lng=76.9&radius=1&sort=near', null, owner.token)).body.length, 2);
    // edit: owner only, changes are saved
    const edit = { category: 'lost', title: 'Пропала собака Рекс', description: 'рыжая, средняя', reward: 20000, lat: 43.24, lng: 76.9, lost_at: Date.now() - 3600e3 };
    assert.equal((await call(`/ads/${lost.id}`, edit, finder.token, 'PUT')).status, 404);
    assert.equal((await call(`/ads/${lost.id}`, edit, owner.token, 'PUT')).status, 200);
    assert.equal((await call(`/ads/${lost.id}`, null, owner.token)).body.reward, 20000);
    assert.equal((await call('/ads?reward=1', null, owner.token)).body.length, 1);
    assert.equal((await call(`/ads/${lost.id}`, { ...edit, lost_at: Date.now() + 5 * 864e5 }, owner.token, 'PUT')).status, 400);

    const chat = (await call(`/ads/${lost.id}/chat`, {}, finder.token)).body;
    // attachment without text
    const form = new FormData();
    form.append('file', new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'справка.pdf');
    const sent = await fetch(`${base}/chats/${chat.id}/messages`, { method: 'POST', headers: { authorization: `Bearer ${finder.token}` }, body: form });
    assert.equal(sent.status, 201);
    assert.equal((await sent.json()).file_name, 'справка.pdf');
    await call(`/chats/${chat.id}/messages`, { text: 'Кажется, видел вашу собаку' }, finder.token);
    assert.equal((await call(`/chats/${chat.id}/messages`, null, owner.token)).body.length, 2);
    assert.equal((await call(`/chats/${chat.id}/messages`, null, (await login('X', '+77030000000')).token)).status, 404);
    // messages are encrypted at rest but readable through the API
    assert.ok(db.prepare('SELECT text FROM messages').all().every((m) => m.text.startsWith('v1:')));
    assert.equal((await call('/chats', null, owner.token)).body[0].last_text, 'Кажется, видел вашу собаку');
    // logout kills the session
    await call('/auth/logout', {}, finder.token);
    assert.equal((await call('/me', null, finder.token)).status, 401);
    // demo accounts: 5 ads each, fixed code, and the demo dog/cat already matched
    await seedDemo(runMatching);
    await seedDemo(runMatching); // idempotent
    const pw = (login) => call('/auth/login', { login, password: DEMO_PASSWORD }).then((r) => ({ ...r.body.user, token: r.body.token, status: r.status }));
    const demo = await pw('anya@demo.lapka.kz');
    assert.equal(demo.name, 'Аня (демо)');
    assert.equal((await call('/ads?mine=1', null, demo.token)).body.length, 5);
    const demoNotes = (await call('/notifications', null, demo.token)).body.map((n) => n.text);
    assert.ok(demoNotes.some((t) => t.includes('Нашли рыжего пса у ТРЦ')), demoNotes.join(' | '));
    // demo ads carry the downloaded photos (with credits), and the dog match uses photo similarity too
    const demoAds = (await call('/ads?mine=1', null, demo.token)).body;
    assert.equal(demoAds.filter((a) => a.photo).length, 4); // the adopt wish has no photo
    assert.ok(demoAds.every((a) => !a.photo || a.description.includes('Wikimedia Commons')));
    const rex = (await call(`/ads/${demoAds.find((a) => a.title === 'Пропал пёс Рекс').id}`, null, demo.token)).body;
    const dogMatch = rex.matches.find((m) => m.other.title === 'Нашли рыжего пса у ТРЦ');
    assert.ok(dogMatch.reasons.some((r) => r.text.startsWith('фото похожи')), JSON.stringify(dogMatch.reasons));
    // a demo photo replaced later (credit line changed) is swapped in an existing DB on the next start
    const bird = db.prepare("SELECT * FROM ads WHERE title = 'Нашла попугая корелла'").get();
    db.prepare('UPDATE ads SET description = ? WHERE id = ?').run(`${bird.description.split('\n\nФото:')[0]}\n\nФото: old credit`, bird.id);
    await seedDemo(runMatching);
    const swapped = db.prepare('SELECT * FROM ads WHERE id = ?').get(bird.id);
    assert.notEqual(swapped.photo, bird.photo);
    assert.ok(swapped.description.endsWith('Фото: annycheng, CC BY-SA 3.0, Wikimedia Commons'));
    assert.equal(existsSync(new URL(`../uploads/${bird.photo}`, import.meta.url)), false); // old copy removed

    // support: user writes about an ad, the admin answers, user is notified and sees the reply
    const ticket = await call('/support', { topic: 'ad', text: 'Подозрительное объявление', ad_id: lost.id }, owner.token);
    assert.equal(ticket.status, 201);
    const admin = await pw('admin@demo.lapka.kz');
    assert.equal(admin.role, 'admin');
    assert.equal((await call('/admin/support', null, owner.token)).status, 403); // regular users can't
    const queue = (await call('/admin/support', null, admin.token)).body;
    assert.equal(queue[0].text, 'Подозрительное объявление');
    assert.equal((await call(`/admin/support/${ticket.body.id}/reply`, { reply: 'Проверили, всё в порядке' }, admin.token)).status, 200);
    const mine = (await call('/support', null, owner.token)).body;
    assert.equal(mine[0].reply, 'Проверили, всё в порядке');
    assert.ok((await call('/notifications', null, owner.token)).body.some((n) => n.support_id === ticket.body.id));

    // delete: only the owner; chats, messages, their files and notifications go with the ad
    const attachment = db.prepare('SELECT file FROM messages WHERE file IS NOT NULL').get().file;
    assert.equal((await call(`/ads/${lost.id}`, null, finder.token, 'DELETE')).status, 401); // finder logged out above
    assert.equal((await call(`/ads/${lost.id}`, null, demo.token, 'DELETE')).status, 404); // not the owner
    assert.equal((await call(`/ads/${lost.id}`, null, owner.token, 'DELETE')).status, 200);
    assert.equal((await call(`/ads/${lost.id}`, null, owner.token)).status, 404);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM chats WHERE ad_id = ?').get(lost.id).n, 0);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM notifications WHERE ad_id = ?').get(lost.id).n, 0);
    assert.equal(existsSync(new URL(`../uploads/${attachment}`, import.meta.url)), false);
    assert.equal(db.prepare('SELECT ad_id FROM support_tickets WHERE id = ?').get(ticket.body.id).ad_id, null);

    // admin: stats, search users, block (signs out, login refused), moderate any ad
    assert.ok((await call('/admin/stats', null, admin.token)).body.users >= 5);
    const erlan = (await call(`/admin/users?q=${encodeURIComponent('Ерлан')}`, null, admin.token)).body.find((u) => u.name === 'Ерлан');
    const erlanLogin = await call('/auth/login', { login: '77022223344@test.kz', password: PASSWORD });
    assert.equal((await call(`/admin/users/${erlan.id}/block`, { blocked: true }, admin.token)).status, 200);
    assert.equal((await call('/me', null, erlanLogin.body.token)).status, 401); // sessions revoked on block
    assert.equal((await call('/auth/login', { login: '77022223344@test.kz', password: PASSWORD })).status, 403);
    assert.equal((await call(`/admin/users/${admin.id}/block`, { blocked: true }, admin.token)).status, 400);
    await call(`/admin/users/${erlan.id}/block`, { blocked: false }, admin.token);
    const anyAd = (await call('/admin/ads', null, admin.token)).body.find((a) => a.title === 'Нашли пса');
    assert.equal((await call(`/admin/ads/${anyAd.id}`, null, owner.token, 'DELETE')).status, 403);
    assert.equal((await call(`/admin/ads/${anyAd.id}`, null, admin.token, 'DELETE')).status, 200);
    const erlanAgain = (await call('/auth/login', { login: '77022223344@test.kz', password: PASSWORD })).body.token;
    assert.ok((await call('/notifications', null, erlanAgain)).body.some((n) => n.text.includes('Администратор удалил')));

    // SQL injection payloads are just data: no error, no extra rows, nothing dropped
    const evil = ["' OR '1'='1", '1; DR' + 'OP TABLE users; --', "%' --", "' UNION SELECT * FROM sessions --"];
    for (const q of evil) {
      assert.equal((await call(`/ads?q=${encodeURIComponent(q)}`, null, owner.token)).status, 200);
      assert.equal((await call(`/admin/users?q=${encodeURIComponent(q)}`, null, admin.token)).body.length, 0, q);
      assert.equal((await call(`/ads/${encodeURIComponent(q)}`, null, owner.token)).status, 404);
      assert.equal((await call('/auth/login', { login: `${q}@x.kz`, password: q })).status, 401);
    }
    assert.equal((await call('/admin/users?q=100%25', null, admin.token)).body.length, 0); // % matches literally
    assert.ok(db.prepare('SELECT COUNT(*) n FROM users').get().n >= 5); // table still there
  } finally {
    server.close();
    // remove the demo photo copies and chat attachments this test put into uploads/
    const files = db.prepare('SELECT photo AS f FROM ads WHERE photo IS NOT NULL UNION SELECT file FROM messages WHERE file IS NOT NULL').all();
    for (const { f } of files) rmSync(new URL(`../uploads/${f}`, import.meta.url), { force: true });
  }
});

test('rate limiter blocks after max requests per key', async () => {
  const { rateLimit } = await import('../src/security.js');
  const limit = rateLimit({ windowMs: 60e3, max: 3 });
  const statuses = [];
  for (let i = 0; i < 4; i++) {
    const res = { setHeader() {}, status(c) { statuses.push(c); return this; }, json() {} };
    limit({ ip: '1.2.3.4' }, res, () => statuses.push(200));
  }
  assert.deepEqual(statuses, [200, 200, 200, 429]);
});

test('SQL is only built from constants: user input always goes through ? parameters', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  // The only ${…} allowed inside SQL text: table/column names and WHERE pieces written in the code itself.
  const ALLOWED = new Set(['t', 'col', 'type', "where.join(' AND ')"]);
  const dir = new URL('../src/', import.meta.url);
  for (const f of readdirSync(dir, { recursive: true }).filter((n) => n.endsWith('.js'))) {
    const src = readFileSync(new URL(f.replaceAll('\\', '/'), dir), 'utf8');
    for (const [, sql] of src.matchAll(/(?:prepare|exec)\(`([^`]*)`/g)) {
      for (const [, expr] of sql.matchAll(/\$\{([^}]*)\}/g)) assert.ok(ALLOWED.has(expr), `${f}: SQL interpolates \${${expr}}`);
    }
  }
});
