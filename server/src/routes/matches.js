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

const lapka = (ad) => (ad.source ?? 'lapka') === 'lapka';

export function runMatching(ad) {
  // Skip own ads only when both sides are from Lapka: one person may import many external ads.
  const candidates = db.prepare("SELECT * FROM ads WHERE category = ? AND status = 'active' AND id != ? AND NOT (user_id = ? AND source = 'lapka' AND ? = 'lapka')")
    .all(COUNTERPART[ad.category], ad.id ?? 0, ad.user_id, ad.source ?? 'lapka').map(adFromRow);
  const found = rank(ad, candidates);
  for (const m of found) {
    const [seeker, other] = SEEKER.has(ad.category) ? [ad, m.ad] : [m.ad, ad];
    const [reasons, signals] = [JSON.stringify(m.reasons), JSON.stringify(m.signals)];
    const { lastInsertRowid, changes } = db.prepare(
      'INSERT OR IGNORE INTO matches (ad_id, other_id, score, reasons, signals, created_at) VALUES (?,?,?,?,?,?)',
    ).run(seeker.id, other.id, m.score, reasons, signals, now());
    // An edited ad refreshes the explanation but keeps the users' decision.
    if (!changes) db.prepare('UPDATE matches SET score = ?, reasons = ?, signals = ? WHERE ad_id = ? AND other_id = ?').run(m.score, reasons, signals, seeker.id, other.id);
    if (!changes || m.score < NOTIFY_THRESHOLD) continue;
    const pct = `${Math.round(m.score * 100)}%`;
    const match_id = Number(lastInsertRowid);
    if (lapka(seeker)) {
      const what = seeker.category === 'lost' ? 'Возможно, нашли вашего питомца' : 'Есть питомец по вашему описанию';
      notify(seeker.user_id, `${what}: «${other.title}» — совпадение ${pct}`, { ad_id: seeker.id, match_id });
    }
    if (lapka(other)) {
      const what = other.category === 'found' ? 'Похоже, хозяин ищет найденного вами питомца' : 'Похоже, вашего питомца хотят приютить';
      notify(other.user_id, `${what}: «${seeker.title}» — ${pct}`, { ad_id: other.id, match_id });
    }
  }
  return found;
}

/** A matches row as seen from one of its two ads. */
function matchOut(m, viewAdId) {
  const side = m.ad_id === viewAdId ? 'seeker' : 'finder';
  const mine = getAd(viewAdId);
  const other = getAd(side === 'seeker' ? m.other_id : m.ad_id);
  return {
    ...m, reasons: JSON.parse(m.reasons), signals: m.signals ? JSON.parse(m.signals) : undefined,
    side, mine: mine && publicAd(mine), other: other && publicAd(other),
  };
}

/** Matches of an ad from either side of the pair (userId is part of the contract). */
export function matchesFor(adId, _userId) {
  return db.prepare("SELECT * FROM matches WHERE (ad_id = ? OR other_id = ?) AND status != 'rejected' ORDER BY score DESC").all(adId, adId)
    .map((m) => matchOut(m, adId))
    .filter((m) => m.other?.status === 'active');
}

matchesRouter.get('/ads/:id/matches', (req, res) => {
  const ad = getAd(req.params.id);
  if (!ad || ad.user_id !== req.user.id) throw new HttpError(404, 'Объявление не найдено');
  res.json(matchesFor(ad.id, req.user.id));
});

/** «Мои совпадения»: every pair where any of the user's ads takes part. */
matchesRouter.get('/matches', (req, res) => {
  const all = ['new', 'confirmed', 'rejected'];
  const wanted = req.query.status === 'all' ? all : all.includes(req.query.status) ? [req.query.status] : ['new', 'confirmed'];
  const [a, b = a, c = b] = wanted;
  const rows = db.prepare(`SELECT m.*, s.user_id seeker_user FROM matches m JOIN ads s ON s.id = m.ad_id JOIN ads o ON o.id = m.other_id
    WHERE (s.user_id = ? OR o.user_id = ?) AND m.status IN (?, ?, ?) ORDER BY m.score DESC`).all(req.user.id, req.user.id, a, b, c);
  res.json(rows.map(({ seeker_user, ...m }) => matchOut(m, seeker_user === req.user.id ? m.ad_id : m.other_id))
    .filter((m) => m.mine?.status === 'active' && m.other?.status === 'active'));
});

/** «Похожие объявления» for anyone looking at an ad: computed on the fly, nothing stored. */
matchesRouter.get('/ads/:id/similar', (req, res) => {
  const ad = getAd(req.params.id);
  if (!ad || ad.status !== 'active') throw new HttpError(404, 'Объявление не найдено');
  const candidates = db.prepare("SELECT * FROM ads WHERE category = ? AND status = 'active' AND user_id != ?")
    .all(COUNTERPART[ad.category], req.user.id).map(adFromRow);
  res.json({ results: rank(ad, candidates).slice(0, 10).map((m) => ({ ...m, ad: publicAd(m.ad) })) });
});

/** Decision on a pair by the owner of either side. The status is shared: MVP simplification. */
matchesRouter.post('/matches/:id', (req, res) => {
  const m = db.prepare('SELECT * FROM matches WHERE id = ?').get(req.params.id);
  const [seeker, finder] = m ? [getAd(m.ad_id), getAd(m.other_id)] : [];
  const mine = seeker?.user_id === req.user.id ? seeker : finder?.user_id === req.user.id ? finder : null;
  if (!mine) throw new HttpError(404, 'Совпадение не найдено');
  const status = req.body.status;
  if (!['rejected', 'confirmed', 'new'].includes(status)) throw new HttpError(400, 'Некорректный статус');
  db.prepare('UPDATE matches SET status = ?, decided_at = ? WHERE id = ?').run(status, status === 'new' ? null : now(), m.id);
  db.prepare('UPDATE notifications SET read = 1 WHERE match_id = ? AND user_id = ?').run(m.id, req.user.id);
  if (status !== 'confirmed') return res.json({ ok: true });
  const other = mine === seeker ? finder : seeker;
  if (!lapka(other)) return res.json({ ok: true, contact: { phone: other.phone, source: other.source, source_url: other.source_url } });
  const chat = openChat(other, req.user.id);
  const says = { lost: 'это мой питомец!', adopt_wish: 'хочу забрать его домой!', found: 'кажется, ваш питомец у меня!', rehome: 'могу отдать вам этого питомца!' }[mine.category];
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
