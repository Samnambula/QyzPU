import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

test('API: an ad keeps several photos and a video in media', async () => {
  process.env.DB_PATH = ':memory:';
  const { default: app } = await import('../src/index.js');
  const { UPLOADS } = await import('../src/common.js');
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let token;
  const call = async (path, { method = 'POST', body, form } = {}) => {
    const r = await fetch(base + path, {
      method,
      headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
      body: form ?? (body && JSON.stringify(body)),
    });
    return { status: r.status, body: await r.json() };
  };
  const upload = (name, type) => {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array([0, 0, 0, 24])], { type }), name);
    return call('/media', { form });
  };
  try {
    const phone = '+77019998866';
    const reg = await call('/auth/register', { body: { name: 'Аскар', phone, email: 'media@test.kz', password: 'Barsik-home-42', consent: true } });
    token = (await call('/auth/register/verify', { body: { phone, phone_code: reg.body.dev_phone_code, email_code: reg.body.dev_email_code } })).body.token;

    const photo = await upload('dog.jpg', 'image/jpeg');
    const video = await upload('walk.mov', 'video/quicktime');
    assert.equal(photo.status, 201);
    assert.match(video.body.file, /^[0-9a-f]{32}\.mov$/);
    assert.equal((await upload('notes.txt', 'text/plain')).status, 400); // only photos and videos

    const fields = { category: 'lost', title: 'Пропал пёс', description: 'рыжий', lat: 43.24, lng: 76.9, lost_at: Date.now() };
    const media = [photo.body.file, video.body.file];
    const created = await call('/ads', { body: { ...fields, media } });
    assert.equal(created.status, 201);
    assert.deepEqual((await call(`/ads/${created.body.id}`, { method: 'GET' })).body.media, media);

    for (const bad of [['../data.db'], ['nope.jpg'], 'x.jpg', Array(11).fill(photo.body.file)]) {
      assert.equal((await call('/ads', { body: { ...fields, media: bad } })).status, 400, JSON.stringify(bad));
    }

    // An edit without the field keeps the gallery; deleting the ad deletes its files.
    await call(`/ads/${created.body.id}`, { method: 'PUT', body: { ...fields, title: 'Пропал рыжий пёс' } });
    assert.deepEqual((await call(`/ads/${created.body.id}`, { method: 'GET' })).body.media, media);
    await call(`/ads/${created.body.id}`, { method: 'DELETE' });
    assert.ok(!existsSync(join(UPLOADS, video.body.file)));
  } finally {
    server.close();
  }
});
