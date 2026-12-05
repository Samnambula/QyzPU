process.env.DB_PATH = ':memory:';
process.env.AUTH_RATE_MAX = '1000';
const { rmSync } = await import('node:fs');
const { test } = await import('node:test');
const { default: assert } = await import('node:assert/strict');
const { districtOf, sourceOf } = await import('../src/catalog.js');
const { parseExternal } = await import('../src/import.js');

const D = 864e5;
const NOW = new Date(2026, 11, 5, 15).getTime();

test('districtOf: explicit key, name in the address, nearest center inside Almaty only', () => {
  assert.equal(districtOf({ address: 'Бостандыкский район' }), 'bostandyk');
  assert.equal(districtOf({ lat: 43.2220, lng: 76.9050 }), 'bostandyk'); // demo «Пропал пёс Рекс»
  assert.equal(districtOf({ lat: 43.2385, lng: 76.9455 }), 'medeu'); // demo «Пропала кошка Муся», Самал-2
  assert.equal(districtOf({ lat: 51.13, lng: 71.43 }), null); // Astana
  assert.equal(districtOf({ district: 'turksib', address: 'Медеуский район' }), 'turksib');
  assert.equal(districtOf({ address: 'мкр Жетысу-2' }), null); // a microdistrict of Auezov, not Zhetysu district
  assert.equal(sourceOf('https://m.olx.kz/d/obyavlenie/x'), 'olx');
  assert.equal(sourceOf('https://t.me/demo/1'), 'telegram');
  assert.equal(sourceOf('https://example.com'), 'other');
});

test('parseExternal: Telegram, OLX and WhatsApp posts', () => {
  const tg = parseExternal('🆘🆘 СРОЧНО!!!\nПропала рыжая кошка 😿 небольшая, пушистая, вчера вечером, мкр Самал-2, Медеуский район\n+7 (700) 000-01-02\nРепост!!! #алматы', {}, NOW);
  assert.deepEqual([tg.category, tg.phone, tg.lost_at, tg.district], ['lost', '+77000000102', NOW - D, 'medeu']);
  assert.equal(tg.title, 'Пропала рыжая кошка небольшая, пушистая, вчера вечером, мкр Самал-2, Медеуский район');
  assert.equal(tg.address, 'мкр Самал-2');
  assert.deepEqual(tg.attrs, { species: 'cat', colors: ['ginger'], size: 0.5, fur: 'long' });

  const olx = parseExternal('Найдена собака\nОкрас: чёрный\nРазмер: крупный\nГде: ул. Толе би, Алмалинский район\nКогда: 03.12.2026\nТел: 8 700 000 01 01', { source_url: 'https://www.olx.kz/d/obyavlenie/demo' }, NOW);
  assert.deepEqual([olx.category, olx.phone, olx.district, olx.source, olx.address], ['found', '+77000000101', 'almaly', 'olx', 'ул. Толе би']);
  assert.equal(new Date(olx.lost_at).getDate(), 3);
  assert.deepEqual(olx.attrs, { species: 'dog', colors: ['black'], size: 2 });

  const wa = parseExternal('нашли пса серого 2 дня назад турксибский район звоните 87000000104', { source: 'whatsapp' }, NOW);
  assert.deepEqual([wa.category, wa.phone, wa.lost_at, wa.district, wa.source], ['found', '+77000000104', NOW - 2 * D, 'turksib', 'whatsapp']);
  assert.deepEqual(wa.attrs, { species: 'dog', colors: ['gray'] });

  assert.equal(parseExternal('кошка 31.12.2026', {}, NOW).lost_at, null); // future date
  assert.equal(parseExternal('просто текст', {}, NOW).category, null);
});

test('API: external ads, district/source filters, import parse, demo posts', async () => {
  const { default: app, runMatching } = await import('../src/index.js');
  const { db } = await import('../src/db.js');
  const { seedDemo, DEMO_PASSWORD } = await import('../src/seed.js');
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, body, token, method = body ? 'POST' : 'GET') => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const login = async (name, phone) => {
    const reg = await call('/auth/register', { name, phone, email: `${phone.replace(/\D/g, '')}@test.kz`, password: 'Rex-is-home-42', consent: true });
    const r = await call('/auth/register/verify', { phone, phone_code: reg.body.dev_phone_code, email_code: reg.body.dev_email_code });
    return { ...r.body.user, token: r.body.token };
  };
  try {
    const owner = await login('Аня', '+77011112233');
    const mover = await login('Ерлан', '+77022223344');
    const lost = (await call('/ads', { category: 'lost', title: 'Пропала собака', description: 'рыжая, средняя', lat: 43.222, lng: 76.905, lost_at: Date.now() }, owner.token)).body;
    assert.equal(lost.district, 'bostandyk');
    assert.equal(lost.source, 'lapka');
    const ext = await call('/ads', { category: 'found', title: 'Найден рыжий пёс', description: 'средний', address: 'ул. Розыбакиева, Бостандыкский район',
      lost_at: Date.now(), source: 'olx', source_url: 'https://www.olx.kz/d/obyavlenie/demo' }, mover.token);
    assert.equal(ext.status, 201);
    assert.deepEqual([ext.body.source, ext.body.district, ext.body.phone], ['olx', 'bostandyk', '']); // no phone of whoever moved it
    assert.ok(db.prepare('SELECT COUNT(*) n FROM matches WHERE other_id = ?').get(ext.body.id).n > 0); // matched with the lost dog

    assert.deepEqual((await call('/ads?source=external', null, owner.token)).body.map((a) => a.id), [ext.body.id]);
    assert.deepEqual((await call('/ads?source=lapka', null, owner.token)).body.map((a) => a.id), [lost.id]);
    assert.equal((await call('/ads?district=bostandyk', null, owner.token)).body.length, 2);
    assert.equal((await call('/ads?district=medeu', null, owner.token)).body.length, 0);
    assert.equal((await call(`/ads?q=${encodeURIComponent('бостандыкский')}`, null, owner.token)).body.length, 2);

    assert.equal((await call('/ads', { category: 'found', title: 'X', source: 'olx', source_url: 'javascript:alert(1)' }, mover.token)).status, 400);
    assert.equal((await call('/ads', { category: 'found', title: 'X', source: 'myspace' }, mover.token)).status, 400);
    assert.equal((await call('/ads', { category: 'found', title: 'X', district: 'paris' }, mover.token)).status, 400);
    // editing without source fields (the create screen) keeps where the ad came from
    await call(`/ads/${ext.body.id}`, { category: 'found', title: 'Найден рыжий пёс', description: 'средний' }, mover.token, 'PUT');
    assert.equal((await call(`/ads/${ext.body.id}`, null, mover.token)).body.source_url, 'https://www.olx.kz/d/obyavlenie/demo');

    const parsed = await call('/import/parse', { text: 'Нашли кота серого вчера, ул. Абая, Алмалинский район, 8 700 000 01 01', source_url: 'https://t.me/demo_lapka_almaty/1' }, owner.token);
    assert.equal(parsed.status, 200);
    assert.deepEqual([parsed.body.draft.category, parsed.body.draft.source, parsed.body.draft.district], ['found', 'telegram', 'almaly']);
    assert.equal((await call('/import/parse', { text: 'x', source_url: 'javascript:alert(1)' }, owner.token)).status, 400);

    // demo: posts from other platforms are imported once, and one of them is among the matches of Аня's «Пропал пёс Рекс»
    await seedDemo(runMatching);
    await seedDemo(runMatching);
    const external = db.prepare("SELECT source_url, COUNT(*) n FROM ads WHERE source != 'lapka' GROUP BY source_url").all();
    assert.ok(external.length >= 8 && external.every((e) => e.n === 1));
    const anya = (await call('/auth/login', { login: 'anya@demo.lapka.kz', password: DEMO_PASSWORD })).body.token;
    const rex = (await call('/ads?mine=1', null, anya)).body.find((a) => a.title === 'Пропал пёс Рекс');
    const matches = (await call(`/ads/${rex.id}`, null, anya)).body.matches;
    assert.ok(matches.some((m) => m.other.source !== 'lapka'), JSON.stringify(matches.map((m) => m.other.title)));
    assert.equal((await call('/auth/login', { login: '+77000000090', password: DEMO_PASSWORD })).status, 401); // importer can't sign in
  } finally {
    server.close();
    for (const { photo } of db.prepare('SELECT photo FROM ads WHERE photo IS NOT NULL').all()) rmSync(new URL(`../uploads/${photo}`, import.meta.url), { force: true });
  }
});
