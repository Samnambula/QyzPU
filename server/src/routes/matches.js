// Matching (owner: David, docs/team/02-david.md): stored match suggestions, decisions, smart search.
import express from 'express';
import { analyzeImage } from '../ai.js';
import { extractFromText, mergeAttrs } from '../attrs.js';
import { CATEGORIES, getAd, HttpError, notify, now, num, openChat, str, upload } from '../common.js';
import { adFromRow, db, publicAd } from '../db.js';
import { COUNTERPART, NOTIFY_THRESHOLD, rank } from '../match.js';
import { embeddingFor } from './recognition.js';

export const matchesRouter = express.Router();
export const SEEKER = new Set(['lost', 'adopt_wish']); // the side that gets notified about matches

export function runMatching(ad) {
  const candidates = db.prepare("SELECT * FROM ads WHERE category = ? AND status = 'active' AND user_id != ?")
    .all(COUNTERPART[ad.category], ad.user_id).map(adFromRow);
  const found = rank(ad, candidates);
  for (const m of found) {
    const [seeker, other] = SEEKER.has(ad.category) ? [ad, m.ad] : [m.ad, ad];
    const { lastInsertRowid, changes } = db.prepare(
      'INSERT OR IGNORE INTO matches (ad_id, other_id, score, reasons, created_at) VALUES (?,?,?,?,?)',
    ).run(seeker.id, other.id, m.score, JSON.stringify(m.reasons), now());
    if (changes && m.score >= NOTIFY_THRESHOLD) {
      const what = seeker.category === 'lost' ? 'Возможно, нашли вашего питомца' : 'Есть питомец по вашему описанию';
      notify(seeker.user_id, `${what}: «${other.title}» — совпадение ${Math.round(m.score * 100)}%`, { ad_id: seeker.id, match_id: Number(lastInsertRowid) });
    }
  }
  return found;
}

/** Matches of an ad as seen by userId. For now only the seeker side has any (userId is part of the contract). */
export function matchesFor(adId, _userId) {
  return db.prepare("SELECT * FROM matches WHERE ad_id = ? AND status != 'rejected' ORDER BY score DESC").all(adId)
    .map((m) => ({ ...m, reasons: JSON.parse(m.reasons), other: publicAd(getAd(m.other_id)) }))
    .filter((m) => m.other.status === 'active');
}

/** «Не мой» / «Это мой» on a suggested match. */
matchesRouter.post('/matches/:id', (req, res) => {
  const m = db.prepare('SELECT * FROM matches WHERE id = ?').get(req.params.id);
  const ad = m && getAd(m.ad_id);
  if (!ad || ad.user_id !== req.user.id) throw new HttpError(404, 'Совпадение не найдено');
  if (!['rejected', 'confirmed'].includes(req.body.status)) throw new HttpError(400, 'Некорректный статус');
  db.prepare('UPDATE matches SET status = ? WHERE id = ?').run(req.body.status, m.id);
  db.prepare('UPDATE notifications SET read = 1 WHERE match_id = ?').run(m.id);
  if (req.body.status === 'rejected') return res.json({ ok: true });
  const other = getAd(m.other_id);
  const chat = openChat(other, req.user.id);
  const says = ad.category === 'lost' ? 'это мой питомец!' : 'хочу забрать его домой!';
  notify(other.user_id, `${req.user.name} о «${other.title}»: ${says} Ответьте в чате`, { chat_id: chat.id });
  res.json({ ok: true, chat_id: chat.id });
});

matchesRouter.post('/smart-search', upload.single('photo'), async (req, res) => {
  const text = str(req.body.text, 3000, 'Текст') ?? '';
  const category = CATEGORIES.includes(req.body.category) ? req.body.category : 'lost';
  const img = req.file ? await analyzeImage(req.file.path) : null;
  const probe = {
    category, attrs: mergeAttrs(extractFromText(text), img?.attrs), embedding: img?.embedding ?? null,
    lat: num(req.body.lat), lng: num(req.body.lng), lost_at: num(req.body.lost_at) ?? now(),
  };
  if (!probe.embedding && category === 'adopt_wish') probe.embedding = await embeddingFor(probe);
  const candidates = db.prepare("SELECT * FROM ads WHERE category = ? AND status = 'active'").all(COUNTERPART[category]).map(adFromRow);
  res.json({ attrs: probe.attrs, results: rank(probe, candidates, 0.3).slice(0, 30).map((m) => ({ ...m, ad: publicAd(m.ad) })) });
});
