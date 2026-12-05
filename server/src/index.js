import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { randomBytes, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, adFromRow, publicAd, publicUser } from './db.js';
import {
  checkPassword, decrypt, emailIsReal, encrypt, hashPassword, hmac, normEmail, passwordProblem, rateLimit, sameHash,
  securityHeaders, sendEmail, sendSms, smsIsReal,
} from './security.js';
import { seedDemo } from './seed.js';
import { analyzeImage, textEmbeddings, warmup } from './ai.js';
import { extractFromText, mergeAttrs, describeEn } from './attrs.js';
import { rank, haversineKm, COUNTERPART, NOTIFY_THRESHOLD } from './match.js';
import { searchScore } from './search.js';

const UPLOADS = fileURLToPath(new URL('../uploads', import.meta.url));
mkdirSync(UPLOADS, { recursive: true });

const IMAGE_EXT = /\.(jpe?g|png|webp|heic|heif|gif)$/i;
const storage = multer.diskStorage({
  destination: UPLOADS,
  filename: (_req, file, cb) => {
    const ext = extname(file.originalname).toLowerCase();
    // 128 random bits: the file URL can't be guessed, which is what keeps chat attachments private.
    cb(null, `${randomBytes(16).toString('hex')}${/^\.[a-z0-9]{1,8}$/.test(ext) ? ext : ''}`);
  },
});
// Some clients send photos as application/octet-stream, so the extension counts too.
const isImage = (file) => file.mimetype.startsWith('image/') || IMAGE_EXT.test(file.originalname);
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 }, fileFilter: (_req, file, cb) => cb(null, isImage(file)) });
const attachment = multer({ storage, limits: { fileSize: 20 * 1024 * 1024 } });

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback'); // correct client IPs for rate limiting behind a local reverse proxy
app.use(securityHeaders);
app.use(cors());
app.use(express.json({ limit: '100kb' }));
// Chat files can be anything: only images are shown inline, the rest is forced to download (no HTML/SVG served as a page).
app.use('/uploads', express.static(UPLOADS, {
  setHeaders: (res, path) => { if (!/\.(jpe?g|png|webp|gif)$/i.test(path)) res.setHeader('Content-Disposition', 'attachment'); },
}));

const now = () => Date.now();
const CATEGORIES = ['lost', 'found', 'adopt_wish', 'rehome'];
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const str = (v, max, name, required = false) => {
  if (v == null || v === '') { if (required) throw new HttpError(400, `Поле «${name}» обязательно`); return null; }
  if (typeof v !== 'string' || v.length > max) throw new HttpError(400, `Поле «${name}» некорректно`);
  return v.trim();
};
const num = (v) => (v == null || v === '' ? null : Number.isFinite(+v) ? +v : (() => { throw new HttpError(400, 'Некорректное число'); })());

// --- auth: SMS code → session ----------------------------------------------
const OTP_TTL = 5 * 60e3, OTP_RESEND = 60e3, OTP_ATTEMPTS = 5, SESSION_TTL = 30 * 864e5;
export const DEMO_PHONES = ['+77000000001', '+77000000002', '+77000000009']; // must match seed.js
const DEMO_CODE = '0000';
const demoOn = () => process.env.DEMO !== 'off';

/** "8 (701) 111-22-33" → "+77011112233". */
function normPhone(v) {
  let d = str(v, 25, 'Телефон', true).replace(/\D/g, '');
  if (d.length === 11 && d[0] === '8') d = `7${d.slice(1)}`;
  if (d.length === 10) d = `7${d}`;
  if (d.length < 11 || d.length > 15) throw new HttpError(400, 'Неверный номер телефона');
  return `+${d}`;
}

const authLimit = rateLimit({ windowMs: 10 * 60e3, max: Number(process.env.AUTH_RATE_MAX) || 20, message: 'Слишком много попыток входа. Подождите 10 минут' });

// One-time codes for SMS login and for confirming phone/email at registration. key = phone or "email:<address>".
const DEMO_LOGINS = new Set(DEMO_PHONES);
function issueCode(key, demo) {
  const prev = db.prepare('SELECT sent_at FROM otp WHERE phone = ?').get(key);
  if (prev && now() - prev.sent_at < OTP_RESEND) throw new HttpError(429, 'Код уже отправлен. Повторить можно через минуту');
  const code = demo ? DEMO_CODE : String(randomInt(1000, 10000));
  db.prepare('INSERT OR REPLACE INTO otp (phone, code_hash, expires_at, attempts, sent_at) VALUES (?,?,?,0,?)')
    .run(key, hmac(`${key}:${code}`), now() + OTP_TTL, now());
  return code;
}
function useCode(key, code, what) {
  const otp = db.prepare('SELECT * FROM otp WHERE phone = ?').get(key);
  if (!otp || otp.expires_at < now()) throw new HttpError(400, `Код ${what} истёк, запросите новый`);
  if (otp.attempts >= OTP_ATTEMPTS) throw new HttpError(429, 'Слишком много неверных попыток, запросите новый код');
  if (!sameHash(otp.code_hash, hmac(`${key}:${str(code, 8, 'Код', true)}`))) {
    db.prepare('UPDATE otp SET attempts = attempts + 1 WHERE phone = ?').run(key);
    throw new HttpError(400, `Неверный код ${what}`);
  }
  db.prepare('DELETE FROM otp WHERE phone = ?').run(key);
}
// Without real SMS/e-mail gateways the codes are echoed back so the app can be demoed; never in production.
const devEcho = (real) => !real && process.env.NODE_ENV !== 'production';

function startSession(user, res) {
  if (user.blocked) throw new HttpError(403, 'Аккаунт заблокирован. Напишите в поддержку');
  const token = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)').run(hmac(token), user.id, now(), now() + SESSION_TTL);
  res.json({ token, user: publicUser(user) });
}

async function sendRegistrationCodes(user) {
  const demo = demoOn() && DEMO_LOGINS.has(user.phone);
  const phoneCode = issueCode(user.phone, demo);
  const emailCode = issueCode(`email:${user.email}`, demo);
  if (!demo) {
    await sendSms(user.phone, `Лапка: код подтверждения телефона ${phoneCode}. Никому его не сообщайте.`);
    await sendEmail(user.email, 'Подтверждение почты в Лапке', `Ваш код: ${emailCode}. Никому его не сообщайте.`);
  }
  return {
    sent: true,
    ...(devEcho(smsIsReal()) && { dev_phone_code: phoneCode }),
    ...(devEcho(emailIsReal()) && { dev_email_code: emailCode }),
  };
}

/** Step 1: account details + password. The account works only after both codes are confirmed. */
app.post('/api/auth/register', authLimit, async (req, res) => {
  const b = req.body;
  if (b.consent !== true) throw new HttpError(400, 'Нужно согласие с политикой конфиденциальности');
  const name = str(b.name, 60, 'Имя', true);
  const phone = normPhone(b.phone);
  const email = normEmail(b.email);
  if (!email) throw new HttpError(400, 'Неверный адрес почты');
  const weak = passwordProblem(b.password, { phone, email });
  if (weak) throw new HttpError(400, weak);
  const taken = db.prepare('SELECT * FROM users WHERE phone = ? OR email = ?').all(phone, email);
  if (taken.some((u) => u.phone_verified && u.email_verified && u.password_hash)) throw new HttpError(409, 'Такой телефон или почта уже зарегистрированы — войдите');
  if (taken.some((u) => u.phone_verified && !u.password_hash && u.phone === phone)) {
    throw new HttpError(409, 'Этот номер уже есть в Лапке — войдите по коду из SMS');
  }
  if (taken.length > 1) throw new HttpError(409, 'Телефон и почта принадлежат разным аккаунтам');
  const hash = await hashPassword(b.password);
  const city = str(b.city, 60, 'Город');
  let user = taken[0];
  if (user) { // an unfinished registration: start it over with the new details
    db.prepare('UPDATE users SET name = ?, phone = ?, email = ?, city = ?, password_hash = ?, phone_verified = 0, email_verified = 0, consent_at = ? WHERE id = ?')
      .run(name, phone, email, city, hash, now(), user.id);
  } else {
    // users.token is a legacy NOT NULL column; sessions live in their own table.
    db.prepare(`INSERT INTO users (name, phone, email, city, password_hash, phone_verified, email_verified, token, created_at, consent_at)
      VALUES (?,?,?,?,?,0,0,?,?,?)`).run(name, phone, email, city, hash, randomBytes(24).toString('hex'), now(), now());
  }
  user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
  res.status(201).json(await sendRegistrationCodes(user));
});

/** Step 2: both codes confirm the phone and the e-mail, then the user is signed in. */
app.post('/api/auth/register/verify', authLimit, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(normPhone(req.body.phone));
  if (!user || !user.email) throw new HttpError(404, 'Регистрация не найдена');
  useCode(user.phone, req.body.phone_code, 'из SMS');
  useCode(`email:${user.email}`, req.body.email_code, 'из письма');
  db.prepare('UPDATE users SET phone_verified = 1, email_verified = 1 WHERE id = ?').run(user.id);
  startSession(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id), res);
});

app.post('/api/auth/register/resend', authLimit, async (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(normPhone(req.body.phone));
  if (!user || !user.email || (user.phone_verified && user.email_verified)) throw new HttpError(404, 'Регистрация не найдена');
  res.json(await sendRegistrationCodes(user));
});

/** Phone or e-mail + password. */
app.post('/api/auth/login', authLimit, async (req, res) => {
  const login = str(req.body.login, 254, 'Телефон или почта', true);
  const user = login.includes('@')
    ? db.prepare('SELECT * FROM users WHERE email = ?').get(normEmail(login))
    : db.prepare('SELECT * FROM users WHERE phone = ?').get(normPhone(login));
  const ok = await checkPassword(String(req.body.password ?? ''), user?.password_hash); // always runs scrypt
  if (!user || !ok) throw new HttpError(401, 'Неверный телефон, почта или пароль');
  if (!user.phone_verified || !user.email_verified) {
    res.status(403).json({ error: 'Подтвердите телефон и почту', need_verify: true, phone: user.phone, ...(await sendRegistrationCodes(user).catch(() => ({})) ) });
    return;
  }
  startSession(user, res);
});

/** Login by SMS code — only for registered users (new accounts go through /register). */
app.post('/api/auth/request', authLimit, async (req, res) => {
  const phone = normPhone(req.body.phone);
  const user = db.prepare('SELECT * FROM users WHERE phone = ? AND phone_verified = 1').get(phone);
  if (!user) throw new HttpError(404, 'Номер не зарегистрирован — пройдите регистрацию');
  const demo = demoOn() && DEMO_LOGINS.has(phone);
  const code = issueCode(phone, demo);
  if (!demo) await sendSms(phone, `Лапка: код входа ${code}. Никому его не сообщайте.`);
  res.json({ sent: true, ...(devEcho(smsIsReal()) && { dev_code: code }) });
});

app.post('/api/auth/verify', authLimit, (req, res) => {
  const phone = normPhone(req.body.phone);
  useCode(phone, req.body.code, 'из SMS');
  const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
  if (!user) throw new HttpError(404, 'Номер не зарегистрирован — пройдите регистрацию');
  startSession(user, res);
});

function auth(req, _res, next) {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  const s = token && db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(hmac(token));
  if (!s || s.expires_at < now()) throw new HttpError(401, 'Нужно войти');
  req.user = db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id);
  if (req.user.blocked) throw new HttpError(403, 'Аккаунт заблокирован. Напишите в поддержку');
  req.tokenHash = s.token_hash;
  next();
}
app.use('/api', auth);
app.use('/api', rateLimit({ windowMs: 60e3, max: 300, key: (req) => req.user.id }));

app.post('/api/auth/logout', (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  const stats = db.prepare("SELECT COUNT(*) total, SUM(status='active') active FROM ads WHERE user_id = ?").get(req.user.id);
  res.json({ ...publicUser(req.user), stats });
});
app.patch('/api/me', (req, res) => {
  db.prepare('UPDATE users SET name = COALESCE(?, name), city = ? WHERE id = ?')
    .run(str(req.body.name, 60, 'Имя'), str(req.body.city, 60, 'Город'), req.user.id);
  res.json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)));
});

// --- recognition ----------------------------------------------------------
/** Photo + text → suggested attributes the user then confirms or corrects. */
app.post('/api/analyze', upload.single('photo'), async (req, res) => {
  const text = str(req.body.text, 3000, 'Текст') ?? '';
  const fromText = extractFromText(text);
  const fromImage = req.file ? (await analyzeImage(req.file.path))?.attrs ?? {} : {};
  res.json({ photo: req.file?.filename ?? null, attrs: mergeAttrs(fromText, fromImage), fromText, fromImage });
});

function validAttrs(a = {}) {
  const out = {};
  if (['cat', 'dog', 'bird', 'rabbit'].includes(a.species)) out.species = a.species;
  if (Array.isArray(a.colors)) out.colors = a.colors.filter((c) => typeof c === 'string').slice(0, 4);
  if ([0, 0.5, 1, 1.5, 2].includes(a.size)) out.size = a.size;
  if (['long', 'short'].includes(a.fur)) out.fur = a.fur;
  return out;
}

async function embeddingFor(ad) {
  if (ad.photo) return (await analyzeImage(join(UPLOADS, ad.photo)))?.embedding ?? null;
  // No photo (typical for "хочу приютить"): describe the dream pet in words and match it against photos.
  if (ad.category === 'adopt_wish') return (await textEmbeddings([describeEn(ad.attrs)]).catch(() => null))?.[0] ?? null;
  return null;
}

// --- matching -------------------------------------------------------------
const getAd = (id) => adFromRow(db.prepare('SELECT * FROM ads WHERE id = ?').get(id));
const SEEKER = new Set(['lost', 'adopt_wish']); // the side that gets notified about matches

function notify(userId, text, extra = {}) {
  db.prepare('INSERT INTO notifications (user_id, text, ad_id, match_id, chat_id, support_id, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(userId, text, extra.ad_id ?? null, extra.match_id ?? null, extra.chat_id ?? null, extra.support_id ?? null, now());
}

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

function matchesFor(adId) {
  return db.prepare("SELECT * FROM matches WHERE ad_id = ? AND status != 'rejected' ORDER BY score DESC").all(adId)
    .map((m) => ({ ...m, reasons: JSON.parse(m.reasons), other: publicAd(getAd(m.other_id)) }))
    .filter((m) => m.other.status === 'active');
}

// --- ads --------------------------------------------------------------------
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

app.post('/api/ads', async (req, res) => {
  const ad = { ...adFields(req.body, req.user), user_id: req.user.id, created_at: now() };
  ad.embedding = await embeddingFor(ad);
  const { lastInsertRowid } = db.prepare(`INSERT INTO ads (user_id, category, title, description, phone, reward, lost_at, lat, lng, address, photo, attrs, embedding, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(ad.user_id, ad.category, ad.title, ad.description, ad.phone, ad.reward, ad.lost_at,
    ad.lat, ad.lng, ad.address, ad.photo, JSON.stringify(ad.attrs), ad.embedding && JSON.stringify(ad.embedding), ad.created_at);
  ad.id = Number(lastInsertRowid);
  runMatching(ad);
  res.status(201).json({ ...publicAd(ad), matches: SEEKER.has(ad.category) ? matchesFor(ad.id) : [] });
});

app.get('/api/ads', (req, res) => {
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

app.get('/api/ads/:id', (req, res) => {
  const ad = getAd(req.params.id);
  if (!ad) throw new HttpError(404, 'Объявление не найдено');
  const own = ad.user_id === req.user.id;
  res.json({ ...publicAd(ad), own, matches: own ? matchesFor(ad.id) : [] });
});

/** Full edit by the owner: re-embed the photo and re-run matching (rejected matches stay rejected). */
app.put('/api/ads/:id', async (req, res) => {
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
  res.json({ ...publicAd(ad), matches: SEEKER.has(ad.category) ? matchesFor(ad.id) : [] });
});

/** Deletes an ad for good: matches, chats with their messages and files, and its notifications go too. */
function deleteAd(ad) {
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

app.delete('/api/ads/:id', (req, res) => {
  const ad = getAd(req.params.id);
  if (!ad || ad.user_id !== req.user.id) throw new HttpError(404, 'Объявление не найдено');
  deleteAd(ad);
  res.json({ ok: true });
});

app.patch('/api/ads/:id', (req, res) => {
  const ad = getAd(req.params.id);
  if (!ad || ad.user_id !== req.user.id) throw new HttpError(404, 'Объявление не найдено');
  if (!['active', 'closed'].includes(req.body.status)) throw new HttpError(400, 'Некорректный статус');
  db.prepare('UPDATE ads SET status = ? WHERE id = ?').run(req.body.status, ad.id);
  res.json({ ok: true });
});

/** «Не мой» / «Это мой» on a suggested match. */
app.post('/api/matches/:id', (req, res) => {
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

app.post('/api/smart-search', upload.single('photo'), async (req, res) => {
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

// --- admin ------------------------------------------------------------------
// Admins are users with role = 'admin' (demo admin in seed.js, or ADMIN_EMAIL at startup).
function requireAdmin(req, _res, next) {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Только для администратора');
  next();
}
/** For LIKE ? ESCAPE '!' patterns: the search text is a bound parameter; %, _ and ! are escaped so they match literally. */
const like = (q) => `%${String(q ?? '').slice(0, 100).replace(/[!%_]/g, (c) => `!${c}`)}%`;

app.get('/api/admin/stats', requireAdmin, (_req, res) => {
  const n = (sql) => db.prepare(sql).get().n;
  res.json({
    users: n('SELECT COUNT(*) n FROM users'), blocked: n('SELECT COUNT(*) n FROM users WHERE blocked = 1'),
    ads: n('SELECT COUNT(*) n FROM ads'), active_ads: n("SELECT COUNT(*) n FROM ads WHERE status = 'active'"),
    matches: n('SELECT COUNT(*) n FROM matches'), confirmed: n("SELECT COUNT(*) n FROM matches WHERE status = 'confirmed'"),
    open_tickets: n("SELECT COUNT(*) n FROM support_tickets WHERE status = 'open'"),
  });
});

app.get('/api/admin/users', requireAdmin, (req, res) => {
  res.json(db.prepare(`SELECT u.*, (SELECT COUNT(*) FROM ads WHERE user_id = u.id) ads FROM users u
    WHERE u.name LIKE ? ESCAPE '!' OR u.phone LIKE ? ESCAPE '!' OR IFNULL(u.email, '') LIKE ? ESCAPE '!' ORDER BY u.id DESC LIMIT 200`)
    .all(like(req.query.q), like(req.query.q), like(req.query.q))
    .map((u) => ({ ...publicUser(u), blocked: !!u.blocked, verified: !!(u.phone_verified && u.email_verified), ads: u.ads, created_at: u.created_at })));
});

app.post('/api/admin/users/:id/block', requireAdmin, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) throw new HttpError(404, 'Пользователь не найден');
  if (u.role === 'admin') throw new HttpError(400, 'Нельзя заблокировать администратора');
  const blocked = req.body.blocked === true ? 1 : 0;
  db.prepare('UPDATE users SET blocked = ? WHERE id = ?').run(blocked, u.id);
  if (blocked) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id); // sign out everywhere now
  res.json({ ok: true, blocked: !!blocked });
});

app.get('/api/admin/ads', requireAdmin, (req, res) => {
  res.json(db.prepare(`SELECT a.*, u.name user_name FROM ads a JOIN users u ON u.id = a.user_id
    WHERE a.title LIKE ? ESCAPE '!' OR a.description LIKE ? ESCAPE '!' ORDER BY a.id DESC LIMIT 200`)
    .all(like(req.query.q), like(req.query.q)).map((a) => ({ ...publicAd(adFromRow(a)), user_name: a.user_name })));
});

app.delete('/api/admin/ads/:id', requireAdmin, (req, res) => {
  const ad = getAd(req.params.id);
  if (!ad) throw new HttpError(404, 'Объявление не найдено');
  deleteAd(ad);
  if (ad.user_id !== req.user.id) notify(ad.user_id, `Администратор удалил ваше объявление «${ad.title}» за нарушение правил`);
  res.json({ ok: true });
});

app.get('/api/admin/support', requireAdmin, (_req, res) => {
  res.json(db.prepare(`SELECT t.*, u.name user_name, u.phone user_phone, a.title ad_title FROM support_tickets t
    JOIN users u ON u.id = t.user_id LEFT JOIN ads a ON a.id = t.ad_id ORDER BY t.status = 'open' DESC, t.id DESC LIMIT 200`).all()
    .map((t) => ({ ...t, text: decrypt(t.text), reply: decrypt(t.reply) })));
});

app.post('/api/admin/support/:id/reply', requireAdmin, (req, res) => {
  const t = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(req.params.id);
  if (!t) throw new HttpError(404, 'Обращение не найдено');
  const reply = str(req.body.reply, 3000, 'Ответ', true);
  db.prepare("UPDATE support_tickets SET reply = ?, status = 'answered', replied_at = ? WHERE id = ?").run(encrypt(reply), now(), t.id);
  notify(t.user_id, 'Поддержка ответила на ваше обращение', { support_id: t.id });
  res.json({ ok: true });
});

// --- support ----------------------------------------------------------------
const SUPPORT_TOPICS = ['app', 'ad', 'fraud', 'account', 'other'];
const ticketOut = (t) => ({ ...t, text: decrypt(t.text), reply: decrypt(t.reply) });

app.post('/api/support', (req, res) => {
  const topic = SUPPORT_TOPICS.includes(req.body.topic) ? req.body.topic : 'other';
  const text = str(req.body.text, 3000, 'Сообщение', true);
  const adId = num(req.body.ad_id);
  if (adId != null && !getAd(adId)) throw new HttpError(400, 'Объявление не найдено');
  const { lastInsertRowid } = db.prepare('INSERT INTO support_tickets (user_id, ad_id, topic, text, created_at) VALUES (?,?,?,?,?)')
    .run(req.user.id, adId, topic, encrypt(text), now());
  console.log(`[support] new ticket #${lastInsertRowid} (${topic})`);
  res.status(201).json(ticketOut(db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(lastInsertRowid)));
});

app.get('/api/support', (req, res) => {
  res.json(db.prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY id DESC').all(req.user.id).map(ticketOut));
});

// --- notifications ----------------------------------------------------------
app.get('/api/notifications', (req, res) => {
  res.json(db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').all(req.user.id));
});
app.post('/api/notifications/read', (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

// --- chats ------------------------------------------------------------------
function openChat(ad, userId) {
  if (!ad) throw new HttpError(404, 'Объявление не найдено');
  if (ad.user_id === userId) throw new HttpError(400, 'Это ваше объявление');
  db.prepare('INSERT OR IGNORE INTO chats (ad_id, owner_id, other_id) VALUES (?,?,?)').run(ad.id, ad.user_id, userId);
  return db.prepare('SELECT * FROM chats WHERE ad_id = ? AND other_id = ?').get(ad.id, userId);
}
function chatOf(req) {
  const c = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.id);
  if (!c || (c.owner_id !== req.user.id && c.other_id !== req.user.id)) throw new HttpError(404, 'Чат не найден');
  return c;
}

app.post('/api/ads/:id/chat', (req, res) => res.json(openChat(getAd(req.params.id), req.user.id)));

app.get('/api/chats', (req, res) => {
  const chats = db.prepare(`
    SELECT c.*, a.title ad_title, a.photo ad_photo, u.name other_name FROM chats c JOIN ads a ON a.id = c.ad_id
    JOIN users u ON u.id = CASE WHEN c.owner_id = ? THEN c.other_id ELSE c.owner_id END
    WHERE c.owner_id = ? OR c.other_id = ?`).all(req.user.id, req.user.id, req.user.id);
  const last = db.prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY id DESC LIMIT 1');
  // Messages are encrypted, so the preview is built here rather than in SQL.
  res.json(chats.map((c) => {
    const m = last.get(c.id);
    const preview = m && (decrypt(m.text) || (m.file_type === 'image' ? '📷 Фото' : `📎 ${decrypt(m.file_name)}`));
    return { ...c, last_text: preview ?? null, last_at: m?.created_at ?? null };
  }).sort((a, b) => (b.last_at ?? 0) - (a.last_at ?? 0)));
});

app.get('/api/chats/:id/messages', (req, res) => {
  const c = chatOf(req);
  res.json(db.prepare('SELECT * FROM messages WHERE chat_id = ? AND id > ? ORDER BY id').all(c.id, num(req.query.after) ?? 0).map(openMessage));
});

const openMessage = (m) => m && { ...m, text: decrypt(m.text), file_name: decrypt(m.file_name) };

/** Text and/or one attached file (multipart field "file"). Text and file name are stored encrypted. */
app.post('/api/chats/:id/messages', attachment.single('file'), (req, res) => {
  const c = chatOf(req);
  const f = req.file;
  const text = str(req.body.text, 2000, 'Сообщение', !f) ?? '';
  // multer decodes multipart filenames as latin1; restore UTF-8 so Cyrillic names survive.
  const fileName = f && Buffer.from(f.originalname, 'latin1').toString('utf8').slice(0, 200);
  const { lastInsertRowid } = db.prepare('INSERT INTO messages (chat_id, user_id, text, file, file_name, file_type, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(c.id, req.user.id, encrypt(text), f?.filename ?? null, fileName ? encrypt(fileName) : null, f ? (isImage(f) ? 'image' : f.mimetype) : null, now());
  const to = c.owner_id === req.user.id ? c.other_id : c.owner_id;
  // The notification doesn't repeat the message: notifications are stored unencrypted.
  notify(to, `${req.user.name}: новое сообщение`, { chat_id: c.id });
  res.status(201).json(openMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(lastInsertRowid)));
});

app.use((err, _req, res, _next) => {
  if (err.code === 'LIMIT_FILE_SIZE') err = new HttpError(413, 'Файл слишком большой');
  if (!err.status) console.error(err);
  res.status(err.status ?? 500).json({ error: err.status ? err.message : 'Ошибка сервера' });
});

export default app;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT ?? 3000;
  // Production admin: register normally, then start the server with ADMIN_EMAIL=<that address>.
  if (process.env.ADMIN_EMAIL) db.prepare("UPDATE users SET role = 'admin' WHERE email = ?").run(normEmail(process.env.ADMIN_EMAIL));
  if (process.env.DEMO !== 'off') seedDemo(runMatching).catch((e) => console.error('Demo seed failed:', e));
  app.listen(port, '0.0.0.0', () => console.log(`API on http://0.0.0.0:${port}`));
  warmup();
}
