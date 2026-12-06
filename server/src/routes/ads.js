// Catalog and ads (owner: Beka, docs/team/03-beka.md): create, list with filters, view, edit, close, delete.
import express from 'express';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { extractFromText, validAttrs } from '../attrs.js';
import { addCityColumn, CITIES, cityOf, districtOf, DISTRICTS, fillDistricts, sourceOf, SOURCES } from '../catalog.js';
import { CATEGORIES, getAd, HttpError, media as mediaUpload, now, num, str, UPLOADS } from '../common.js';
import { adFor, adFromRow, db, publicAd } from '../db.js';
import { parseExternal } from '../import.js';
import { haversineKm } from '../match.js';
import { searchScore } from '../search.js';
import { matchesFor, runMatching, SEEKER } from './matches.js';
import { embeddingFor } from './recognition.js';

export const adsRouter = express.Router();

addCityColumn(db);
fillDistricts(db); // here rather than in seed.js, so it also runs with DEMO=off

/** Link to the original post: only http(s), so the app never opens javascript: or file: links. */
function sourceUrl(v) {
  const url = str(v, 500, 'Ссылка');
  if (url && !/^https?:\/\/\S+$/i.test(url)) throw new HttpError(400, 'Ссылка должна начинаться с http:// или https://');
  return url;
}

const MAX_MEDIA = 10;
/** A file name the server gave out (random hex + extension) that is still in uploads/. */
const uploaded = (f) => typeof f === 'string' && /^[\w-]+(\.\w+)?$/.test(f) && existsSync(join(UPLOADS, f));

/** One extra photo or video of an ad: uploaded first, then its name goes into the ad's `media`. */
adsRouter.post('/media', mediaUpload.single('file'), (req, res) => {
  if (!req.file) throw new HttpError(400, 'Нужно фото или видео (до 50 МБ)');
  res.status(201).json({ file: req.file.filename });
});

/** Validated editable fields of an ad (shared by create and edit; on edit, `old` keeps where the ad came from). */
function adFields(b, user, old) {
  if (!CATEGORIES.includes(b.category)) throw new HttpError(400, 'Неизвестная категория');
  const photo = str(b.photo, 100, 'Фото');
  if (photo && !uploaded(photo)) throw new HttpError(400, 'Фото не найдено');
  const media = b.media === undefined ? old?.media ?? [] : b.media; // an edit without the field keeps the gallery
  if (!Array.isArray(media) || media.length > MAX_MEDIA || !media.every(uploaded)) throw new HttpError(400, `Можно до ${MAX_MEDIA} файлов, загруженных через Лапку`);
  const description = str(b.description, 3000, 'Описание') ?? '';
  const title = str(b.title, 120, 'Название', true);
  const lost_at = num(b.lost_at);
  if (lost_at != null && lost_at > now() + 864e5) throw new HttpError(400, 'Дата не может быть в будущем');
  let source_url = sourceUrl(b.source_url === undefined ? old?.source_url : b.source_url);
  const source = b.source || old?.source || (source_url ? sourceOf(source_url) : 'lapka');
  if (!SOURCES.includes(source)) throw new HttpError(400, 'Неизвестная площадка');
  if (source === 'lapka') source_url = null;
  if (b.district && !DISTRICTS[b.district]) throw new HttpError(400, 'Неизвестный район');
  if (b.city && !CITIES[b.city]) throw new HttpError(400, 'Неизвестный город');
  const [lat, lng, address] = [num(b.lat), num(b.lng), str(b.address, 200, 'Адрес')];
  const inAlmaty = districtOf({ district: b.district, address, lat, lng });
  const city = cityOf({ city: b.city, district: inAlmaty }) ?? old?.city ?? 'almaty'; // Лапка started in Almaty; the column defaults to it too
  const district = !city || city === 'almaty' ? inAlmaty : null; // districts are Almaty's
  return {
    category: b.category, title, description,
    // A post from another platform without a phone must not get the phone of whoever moved it here.
    phone: str(b.phone, 20, 'Телефон') ?? (source === 'lapka' ? user.phone : ''), reward: num(b.reward), lost_at,
    lat, lng, address, photo, media, source, source_url, district, city,
    // Fall back to text extraction if the client skipped the recognition step.
    attrs: validAttrs(b.attrs && Object.keys(b.attrs).length ? b.attrs : extractFromText(`${title} ${description}`)),
  };
}

const plainUrl = (u) => {
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (k.startsWith('utm_')) x.searchParams.delete(k);
    return `${x.host}${x.pathname.replace(/\/+$/, '')}${x.search}`; // URL already lowercases the host; scheme and #hash dropped
  } catch { return null; }
};
// Lowercase letters and digits only: emoji, #hashtags, spaces and punctuation don't make a post different.
const plainText = (t) => (t ?? '').toLowerCase().replace(/#\S+/g, '').replace(/[^\p{L}\p{N}]/gu, '');

/** An active ad with the same post link, or (without a link) the same text in the last 30 days: { id, title } or null. */
function duplicateOf({ source_url, description }) {
  const url = source_url && plainUrl(source_url), text = plainText(description);
  if (!url && !text) return null;
  // shortcut: compares in memory against every active ad, add a normalized-key column when the catalog grows.
  const rows = db.prepare("SELECT id, title, description, source_url, created_at FROM ads WHERE status = 'active' ORDER BY id").all();
  const hit = rows.find((a) => (url ? a.source_url && plainUrl(a.source_url) === url
    : a.created_at > now() - 30 * 864e5 && plainText(a.description) === text));
  return hit ? { id: hit.id, title: hit.title } : null;
}

adsRouter.post('/ads', async (req, res) => {
  const ad = { ...adFields(req.body, req.user), user_id: req.user.id, created_at: now() };
  const duplicate_of = ad.source !== 'lapka' && req.body.force !== true && duplicateOf(ad);
  if (duplicate_of) return res.status(409).json({ error: 'Это объявление уже есть в каталоге', duplicate_of });
  ad.embedding = await embeddingFor(ad);
  const { lastInsertRowid } = db.prepare(`INSERT INTO ads (user_id, category, title, description, phone, reward, lost_at, lat, lng, address, photo, attrs, embedding, created_at, district, source, source_url, city, media)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(ad.user_id, ad.category, ad.title, ad.description, ad.phone, ad.reward, ad.lost_at,
    ad.lat, ad.lng, ad.address, ad.photo, JSON.stringify(ad.attrs), ad.embedding && JSON.stringify(ad.embedding), ad.created_at,
    ad.district, ad.source, ad.source_url, ad.city, JSON.stringify(ad.media));
  ad.id = Number(lastInsertRowid);
  runMatching(ad);
  res.status(201).json({ ...publicAd(ad), matches: SEEKER.has(ad.category) ? matchesFor(ad.id, req.user.id) : [] });
});

adsRouter.get('/ads', (req, res) => {
  const { category, q, mine } = req.query;
  const where = [mine ? 'user_id = ?' : "status = 'active'"];
  const params = mine ? [req.user.id] : [];
  if (CATEGORIES.includes(category)) { where.push('category = ?'); params.push(category); }
  if (DISTRICTS[req.query.district]) { where.push('district = ?'); params.push(req.query.district); }
  if (CITIES[req.query.city]) { where.push('city = ?'); params.push(req.query.city); }
  if (req.query.source === 'external') where.push("source != 'lapka'");
  else if (SOURCES.includes(req.query.source)) { where.push('source = ?'); params.push(req.query.source); }
  // shortcut: search scores up to 500 newest ads in memory, move to SQLite FTS when the catalog grows.
  let rows = db.prepare(`SELECT * FROM ads WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 500`).all(...params).map(adFromRow);

  // Filters from the filter sheet. An ad without the attribute doesn't pass a filter on it.
  const f = req.query;
  const colors = typeof f.colors === 'string' && f.colors ? f.colors.split(',') : [];
  const size = num(f.size), since = num(f.since), radius = num(f.radius);
  const here = num(f.lat) != null && num(f.lng) != null ? { lat: num(f.lat), lng: num(f.lng) } : null;
  rows = rows.filter((a) => (!f.species || a.attrs.species === f.species)
    && (size == null || (a.attrs.size != null && Math.abs(a.attrs.size - size) <= 0.5))
    && (!colors.length || a.attrs.colors?.some((c) => colors.includes(c)))
    && (!f.fur || a.attrs.fur === f.fur)
    && (f.reward !== '1' || a.reward > 0)
    && (since == null || (a.lost_at ?? a.created_at) >= since)
    && (!radius || !here || (a.lat != null && haversineKm(here, a) <= radius)));

  if (q?.trim()) rows = rows.map((a) => [a, searchScore(q, a)]).filter(([, s]) => s > 0).sort((x, y) => y[1] - x[1]).map(([a]) => a);
  if (f.sort === 'near' && here) rows.sort((a, b) => (a.lat == null) - (b.lat == null) || haversineKm(here, a) - haversineKm(here, b));
  if (f.sort === 'reward') rows.sort((a, b) => (b.reward ?? 0) - (a.reward ?? 0));
  if (f.sort === 'old') rows.reverse();
  res.json(rows.map(adFor(req.user)));
});

/** Draft from the text of a post on another platform; the client saves it with the usual POST /ads. */
adsRouter.post('/import/parse', (req, res) => {
  const text = str(req.body.text, 5000, 'Текст объявления', true);
  const source = SOURCES.includes(req.body.source) ? req.body.source : undefined;
  const draft = parseExternal(text, { source, source_url: sourceUrl(req.body.source_url) });
  res.json({ draft, duplicate_of: duplicateOf(draft) });
});

adsRouter.get('/ads/:id', (req, res) => {
  const ad = getAd(req.params.id);
  if (!ad) throw new HttpError(404, 'Объявление не найдено');
  const own = ad.user_id === req.user.id;
  res.json({ ...adFor(req.user)(ad), own, matches: own ? matchesFor(ad.id, req.user.id) : [] });
});

/** Full edit by the owner: re-embed the photo and re-run matching (rejected matches stay rejected). */
adsRouter.put('/ads/:id', async (req, res) => {
  const old = getAd(req.params.id);
  if (!old || old.user_id !== req.user.id) throw new HttpError(404, 'Объявление не найдено');
  const ad = { ...old, ...adFields(req.body, req.user, old) };
  const looksChanged = ad.photo !== old.photo || ad.category !== old.category || JSON.stringify(ad.attrs) !== JSON.stringify(old.attrs);
  if (looksChanged) ad.embedding = await embeddingFor(ad);
  db.prepare(`UPDATE ads SET category=?, title=?, description=?, phone=?, reward=?, lost_at=?, lat=?, lng=?, address=?, photo=?, attrs=?, embedding=?,
    district=?, source=?, source_url=?, city=?, media=? WHERE id=?`)
    .run(ad.category, ad.title, ad.description, ad.phone, ad.reward, ad.lost_at, ad.lat, ad.lng, ad.address, ad.photo,
      JSON.stringify(ad.attrs), ad.embedding && JSON.stringify(ad.embedding), ad.district, ad.source, ad.source_url, ad.city, JSON.stringify(ad.media), ad.id);
  db.prepare("DELETE FROM matches WHERE (ad_id = ? OR other_id = ?) AND seeker_status = 'new' AND finder_status = 'new'").run(ad.id, ad.id);
  if (ad.status === 'active') runMatching(ad);
  res.json({ ...publicAd(ad), matches: SEEKER.has(ad.category) ? matchesFor(ad.id, req.user.id) : [] });
});

/** Deletes an ad for good: matches, chats with their messages and files, and its notifications go too. */
export function deleteAd(ad) {
  const files = db.prepare('SELECT m.file FROM messages m JOIN chats c ON c.id = m.chat_id WHERE c.ad_id = ? AND m.file IS NOT NULL').all(ad.id).map((m) => m.file);
  const chatIds = db.prepare('SELECT id FROM chats WHERE ad_id = ?').all(ad.id).map((c) => c.id);
  const matchIds = db.prepare('SELECT id FROM matches WHERE ad_id = ? OR other_id = ?').all(ad.id, ad.id).map((m) => m.id);
  db.exec('BEGIN');
  try {
    // notifications reference ads/chats/matches without foreign keys, so clean them explicitly
    db.prepare('DELETE FROM notifications WHERE ad_id = ?').run(ad.id);
    for (const id of chatIds) db.prepare('DELETE FROM notifications WHERE chat_id = ?').run(id);
    for (const id of matchIds) db.prepare('DELETE FROM notifications WHERE match_id = ?').run(id);
    db.prepare('DELETE FROM ads WHERE id = ?').run(ad.id); // matches, chats, messages cascade
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  for (const f of [ad.photo, ...(ad.media ?? []), ...files].filter(Boolean)) rmSync(join(UPLOADS, f), { force: true });
}

adsRouter.delete('/ads/:id', (req, res) => {
  const ad = getAd(req.params.id);
  if (!ad || ad.user_id !== req.user.id) throw new HttpError(404, 'Объявление не найдено');
  deleteAd(ad);
  res.json({ ok: true });
});

adsRouter.patch('/ads/:id', (req, res) => {
  const ad = getAd(req.params.id);
  if (!ad || ad.user_id !== req.user.id) throw new HttpError(404, 'Объявление не найдено');
  if (!['active', 'closed'].includes(req.body.status)) throw new HttpError(400, 'Некорректный статус');
  db.prepare('UPDATE ads SET status = ? WHERE id = ?').run(req.body.status, ad.id);
  res.json({ ok: true });
});
