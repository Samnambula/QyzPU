// Catalog and ads (owner: Beka, docs/team/03-beka.md): create, list with filters, view, edit, close, delete.
import express from 'express';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { extractFromText, validAttrs } from '../attrs.js';
import { CATEGORIES, getAd, HttpError, now, num, str, UPLOADS } from '../common.js';
import { adFromRow, db, publicAd } from '../db.js';
import { haversineKm } from '../match.js';
import { searchScore } from '../search.js';
import { matchesFor, runMatching, SEEKER } from './matches.js';
import { embeddingFor } from './recognition.js';

export const adsRouter = express.Router();

/** Validated editable fields of an ad (shared by create and edit). */
function adFields(b, user) {
  if (!CATEGORIES.includes(b.category)) throw new HttpError(400, 'Неизвестная категория');
  const photo = str(b.photo, 100, 'Фото');
  if (photo && (!/^[\w.-]+$/.test(photo) || !existsSync(join(UPLOADS, photo)))) throw new HttpError(400, 'Фото не найдено');
  const description = str(b.description, 3000, 'Описание') ?? '';
  const title = str(b.title, 120, 'Название', true);
  const lost_at = num(b.lost_at);
  if (lost_at != null && lost_at > now() + 864e5) throw new HttpError(400, 'Дата не может быть в будущем');
  return {
    category: b.category, title, description,
    phone: str(b.phone, 20, 'Телефон') ?? user.phone, reward: num(b.reward), lost_at,
    lat: num(b.lat), lng: num(b.lng), address: str(b.address, 200, 'Адрес'), photo,
    // Fall back to text extraction if the client skipped the recognition step.
    attrs: validAttrs(b.attrs && Object.keys(b.attrs).length ? b.attrs : extractFromText(`${title} ${description}`)),
  };
}

adsRouter.post('/ads', async (req, res) => {
  const ad = { ...adFields(req.body, req.user), user_id: req.user.id, created_at: now() };
  ad.embedding = await embeddingFor(ad);
  const { lastInsertRowid } = db.prepare(`INSERT INTO ads (user_id, category, title, description, phone, reward, lost_at, lat, lng, address, photo, attrs, embedding, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(ad.user_id, ad.category, ad.title, ad.description, ad.phone, ad.reward, ad.lost_at,
    ad.lat, ad.lng, ad.address, ad.photo, JSON.stringify(ad.attrs), ad.embedding && JSON.stringify(ad.embedding), ad.created_at);
  ad.id = Number(lastInsertRowid);
  runMatching(ad);
  res.status(201).json({ ...publicAd(ad), matches: SEEKER.has(ad.category) ? matchesFor(ad.id, req.user.id) : [] });
});

adsRouter.get('/ads', (req, res) => {
  const { category, q, mine } = req.query;
  const where = [mine ? 'user_id = ?' : "status = 'active'"];
  const params = mine ? [req.user.id] : [];
  if (CATEGORIES.includes(category)) { where.push('category = ?'); params.push(category); }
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
  res.json(rows.map(publicAd));
});

adsRouter.get('/ads/:id', (req, res) => {
  const ad = getAd(req.params.id);
  if (!ad) throw new HttpError(404, 'Объявление не найдено');
  const own = ad.user_id === req.user.id;
  res.json({ ...publicAd(ad), own, matches: own ? matchesFor(ad.id, req.user.id) : [] });
});

/** Full edit by the owner: re-embed the photo and re-run matching (rejected matches stay rejected). */
adsRouter.put('/ads/:id', async (req, res) => {
  const old = getAd(req.params.id);
  if (!old || old.user_id !== req.user.id) throw new HttpError(404, 'Объявление не найдено');
  const ad = { ...old, ...adFields(req.body, req.user) };
  const looksChanged = ad.photo !== old.photo || ad.category !== old.category || JSON.stringify(ad.attrs) !== JSON.stringify(old.attrs);
  if (looksChanged) ad.embedding = await embeddingFor(ad);
  db.prepare(`UPDATE ads SET category=?, title=?, description=?, phone=?, reward=?, lost_at=?, lat=?, lng=?, address=?, photo=?, attrs=?, embedding=? WHERE id=?`)
    .run(ad.category, ad.title, ad.description, ad.phone, ad.reward, ad.lost_at, ad.lat, ad.lng, ad.address, ad.photo,
      JSON.stringify(ad.attrs), ad.embedding && JSON.stringify(ad.embedding), ad.id);
  db.prepare("DELETE FROM matches WHERE (ad_id = ? OR other_id = ?) AND status = 'new'").run(ad.id, ad.id);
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
  for (const f of [ad.photo, ...files].filter(Boolean)) rmSync(join(UPLOADS, f), { force: true });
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
