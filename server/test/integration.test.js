// End-to-end check across the three modules: recognition (attrs), catalog (districts, platforms, import), matching.
// Doesn't rely on the photo signal: without the downloaded CLIP model there is none.
process.env.DB_PATH = ':memory:';
process.env.AUTH_RATE_MAX = '1000';
const { rmSync } = await import('node:fs');
const { test } = await import('node:test');
const { default: assert } = await import('node:assert/strict');

const SIGNAL_KEYS = ['photo', 'color', 'size', 'fur', 'place', 'time', 'breed', 'age', 'marks'];

test('integration: demo pair seen from both sides, external posts, import, contact instead of chat', async () => {
  const { default: app, runMatching } = await import('../src/index.js');
  const { db } = await import('../src/db.js');
  const { seedDemo, DEMO_PASSWORD } = await import('../src/seed.js');
  const { NOTIFY_THRESHOLD } = await import('../src/match.js');
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, body, token, method = body ? 'POST' : 'GET') => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const demo = async (login) => (await call('/auth/login', { login, password: DEMO_PASSWORD })).body.token;
  try {
    await seedDemo(runMatching);
    const anya = await demo('anya@demo.lapka.kz');
    const erlan = await demo('erlan@demo.lapka.kz');

    // the demo pair, from the owner's and from the finder's side
    const mine = (await call('/ads?mine=1', null, anya)).body;
    const rex = (await call(`/ads/${mine.find((a) => a.title === 'Пропал пёс Рекс').id}`, null, anya)).body;
    const pair = rex.matches.find((m) => m.other.title === 'Нашли рыжего пса у ТРЦ');
    assert.equal(pair.side, 'seeker');
    assert.ok(pair.signals.length && pair.signals.every((s) => SIGNAL_KEYS.includes(s.key) && s.value >= 0 && s.value <= 1), JSON.stringify(pair.signals));
    assert.ok(pair.reasons.length);
    // round 3 (David): a photo on one side only is neutral, so the found dog with a photo isn't below posts without one,
    // and those posts still notify (checked only when CLIP is there: without it no ad has a photo signal)
    if (pair.signals.some((s) => s.key === 'photo')) {
      for (const m of rex.matches.filter((x) => !x.other.photo)) {
        assert.ok(pair.score >= m.score && m.score >= NOTIFY_THRESHOLD, `${m.other.title}: ${m.score}, with photo ${pair.score}`);
      }
    }
    const found = (await call(`/ads/${pair.other.id}`, null, erlan)).body;
    const back = found.matches.find((m) => m.id === pair.id);
    assert.equal(back.side, 'finder');
    assert.equal(back.other.id, rex.id);

    // guests read the catalog (web) but never get the owners' phones; anything else needs signing in
    const asGuest = (await call(`/ads/${rex.id}`)).body;
    assert.deepEqual([asGuest.title, asGuest.phone], ['Пропал пёс Рекс', null]);
    assert.ok((await call('/ads')).body.every((a) => a.phone === null));
    assert.ok((await call(`/ads/${pair.other.id}/similar`)).body.results.every((r) => r.ad.phone === null));
    assert.equal(rex.phone, '+77000000001'); // signed in: the phone is there
    assert.equal((await call('/matches')).status, 401);

    // round 2 (David): each side decides for itself, and the owner's edit doesn't forget the finder's «Не он» (Beka's seam)
    assert.equal((await call(`/matches/${pair.id}`, { status: 'rejected' }, erlan)).status, 200);
    assert.equal((await call(`/ads/${rex.id}`, null, anya)).body.matches.find((m) => m.id === pair.id).other_status, 'rejected');
    const edit = { ...rex, description: `${rex.description} Очень ждём.` };
    assert.equal((await call(`/ads/${rex.id}`, edit, anya, 'PUT')).status, 200);
    assert.equal(db.prepare('SELECT finder_status FROM matches WHERE ad_id = ? AND other_id = ?').get(rex.id, pair.other.id).finder_status, 'rejected');
    assert.ok(!(await call(`/ads/${pair.other.id}`, null, erlan)).body.matches.some((m) => m.other.id === rex.id));

    // round 2 (Askar): the Telegram post «рыжеватый кобель» is a ginger dog, so its pair with Рекс has a matching colour
    const tg = (await call(`/ads/${rex.id}`, null, anya)).body.matches.find((m) => m.other.source_url === 'https://t.me/demo_lapka_almaty/12');
    assert.deepEqual([tg.other.attrs.species, tg.other.attrs.colors], ['dog', ['ginger']]);
    assert.ok(tg.signals.some((x) => x.key === 'color' && x.ok), JSON.stringify(tg.signals));

    // posts from other platforms are in the catalog and paired with Аня's ads
    const external = (await call('/ads?source=external', null, anya)).body;
    assert.ok(external.length);
    // re-read: the edit above refreshed unanswered suggestions, so their ids changed
    const externalPair = (await call(`/ads/${rex.id}`, null, anya)).body.matches.find((m) => m.other.source !== 'lapka');
    assert.ok(externalPair, JSON.stringify(rex.matches.map((m) => m.other.title)));

    // import: Telegram-style text → draft → saved ad → found by platform + district, attrs from Askar, matches from David
    const reg = await call('/auth/register', { name: 'Бауыржан', phone: '+77013334455', email: 'b@test.kz', password: 'Rex-is-home-42', consent: true });
    const mover = (await call('/auth/register/verify', { phone: '+77013334455', phone_code: reg.body.dev_phone_code, email_code: reg.body.dev_email_code })).body.token;
    const text = '🆘 Нашли рыжего щенка вчера вечером, в ошейнике, ул. Розыбакиева, Бостандыкский район 🐶\nЗвоните +7 701 555 66 77\nРепост!';
    const { draft } = (await call('/import/parse', { text, source_url: 'https://t.me/demo_lapka_almaty/99' }, mover)).body;
    assert.deepEqual([draft.category, draft.source, draft.district, draft.phone], ['found', 'telegram', 'bostandyk', '+77015556677']);
    const saved = await call('/ads', draft, mover);
    assert.equal(saved.status, 201);
    assert.equal(saved.body.attrs.age, 'young');
    assert.ok(saved.body.attrs.marks.includes('collar'));
    const listed = (await call('/ads?source=external&district=bostandyk', null, mover)).body;
    assert.ok(listed.some((a) => a.id === saved.body.id));
    assert.ok(db.prepare('SELECT COUNT(*) n FROM matches WHERE ad_id = ? OR other_id = ?').get(saved.body.id, saved.body.id).n > 0);

    // round 3 (Beka): moving the same post again finds the saved one instead of making a copy
    const reparsed = (await call('/import/parse', { text, source_url: 'https://t.me/demo_lapka_almaty/99?utm_source=x' }, anya)).body;
    assert.equal(reparsed.duplicate_of.id, saved.body.id);
    const again = await call('/ads', reparsed.draft, anya);
    assert.deepEqual([again.status, again.body.duplicate_of?.id], [409, saved.body.id]);

    // round 3 (Askar): «без ошейника» is no collar, so its pairs never claim a shared collar
    const nocollar = (await call('/ads', { category: 'lost', title: 'Пропал рыжий пёс', description: 'рыжий пёс, без ошейника', lost_at: Date.now() }, mover)).body;
    assert.ok(!nocollar.attrs.marks?.includes('collar'), JSON.stringify(nocollar.attrs));
    assert.ok(nocollar.matches.length && nocollar.matches.every((m) => !m.reasons.some((r) => /совпадают приметы:.*ошейник/.test(r.text))));

    // confirming a pair with an external ad gives the author's contact, not a chat
    const decision = (await call(`/matches/${externalPair.id}`, { status: 'confirmed' }, anya)).body;
    assert.equal(decision.chat_id, undefined);
    assert.equal(decision.contact.source, externalPair.other.source);
  } finally {
    server.close();
    for (const { photo } of db.prepare('SELECT photo FROM ads WHERE photo IS NOT NULL').all()) rmSync(new URL(`../uploads/${photo}`, import.meta.url), { force: true });
  }
});
