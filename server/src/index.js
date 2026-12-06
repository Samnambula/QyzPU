import express from 'express';
import cors from 'cors';
import { randomBytes, randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { db, adFromRow, publicAd, publicUser } from './db.js';
import {
  checkEmail, checkPassword, decrypt, emailIsReal, encrypt, hashPassword, hmac, normEmail, passwordProblem, rateLimit, sameHash,
  securityHeaders, sendEmail, sendSms, smsIsReal,
} from './security.js';
import { seedDemo } from './seed.js';
import { warmup } from './ai.js';
import { attachment, getAd, HttpError, isImage, notify, now, num, openChat, str, UPLOADS } from './common.js';
// Route modules have one owner each, see docs/team/CONTRACT.md §1.
import { recognitionRouter } from './routes/recognition.js';
import { adsRouter, deleteAd } from './routes/ads.js';
import { matchesRouter, runMatching } from './routes/matches.js';

export { runMatching };

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback'); // correct client IPs for rate limiting behind a local reverse proxy
app.use(securityHeaders);
app.use(cors());
app.use(express.json({ limit: '100kb' }));
// Chat files can be anything: only images are shown inline, the rest is forced to download (no HTML/SVG served as a page).
app.use('/uploads', express.static(UPLOADS, {
  setHeaders: (res, path) => { if (!/\.(jpe?g|png|webp|gif|mp4|mov|m4v|webm|3gp)$/i.test(path)) res.setHeader('Content-Disposition', 'attachment'); },
}));
// Desktop web app (web/): static files, same origin as the API.
// no-cache = revalidate by ETag: ES modules are imported without version tags, so a stale one would mix with fresh ones.
app.use(express.static(fileURLToPath(new URL('../../web', import.meta.url)), { setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));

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

// The web app keeps the session in a cookie page scripts can't read (HttpOnly); the mobile app sends the token as Bearer.
// SameSite=Lax: other sites can't send it with POST/PUT/PATCH/DELETE, so they can't act for the user. Only /api gets it.
const SESSION_COOKIE = 'lapka_session';
const sessionCookie = (req, token, maxAgeSec) => `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/api; Max-Age=${maxAgeSec}${req.secure ? '; Secure' : ''}`;
const cookieToken = (req) => req.headers.cookie?.match(/(?:^|;\s*)lapka_session=([0-9a-f]{64})(?:;|$)/)?.[1];

function startSession(user, res) {
  if (user.blocked) throw new HttpError(403, 'Аккаунт заблокирован. Напишите в поддержку');
  const token = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)').run(hmac(token), user.id, now(), now() + SESSION_TTL);
  res.setHeader('Set-Cookie', sessionCookie(res.req, token, SESSION_TTL / 1000));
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

// Guests (no token at all) may read the catalog: the list, one ad and its «Похожие». Everything else needs sign-in.
const PUBLIC_READ = /^\/ads(\/\d+(\/similar)?)?$/;
const GUEST = { id: 0, name: 'Гость', role: 'guest' };

function auth(req, _res, next) {
  const bearer = req.headers.authorization?.replace(/^Bearer /, '');
  const token = bearer || cookieToken(req);
  const s = token && db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(hmac(token));
  if (!s || s.expires_at < now()) {
    // No session, or a stale cookie left in the browser: still a guest for reading. A wrong Bearer token is an error.
    if (!bearer && req.method === 'GET' && PUBLIC_READ.test(req.path)) { req.user = GUEST; return next(); }
    throw new HttpError(401, 'Нужно войти');
  }
  req.user = db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id);
  if (req.user.blocked) throw new HttpError(403, 'Аккаунт заблокирован. Напишите в поддержку');
  req.tokenHash = s.token_hash;
  next();
}
app.use('/api', auth);
app.use('/api', rateLimit({ windowMs: 60e3, max: 300, key: (req) => req.user.id || `ip:${req.ip}` })); // guests: per IP, not one shared counter
app.use('/api', recognitionRouter, adsRouter, matchesRouter);

app.post('/api/auth/logout', (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
  res.setHeader('Set-Cookie', sessionCookie(req, '', 0)); // the browser drops the cookie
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
  // A copy to the support mailbox (GMAIL_USER); the ticket is already saved, so a mail failure is only logged.
  const u = req.user;
  sendEmail(process.env.GMAIL_USER, `Лапка: обращение #${lastInsertRowid} (${topic})`,
    `${u.name}, ${u.phone}${u.email ? `, ${u.email}` : ''}${adId ? `
Объявление #${adId}` : ''}

${text}

Ответить — в админке Лапки, раздел «Поддержка».`)
    .catch(() => {});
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
  // Scoring rules change between versions: re-score saved pairs (runMatching keeps both sides' decisions).
  // shortcut: compares every active seeker with every candidate on each start, move to a one-off migration if it gets slow.
  for (const row of db.prepare("SELECT * FROM ads WHERE status = 'active' AND category IN ('lost', 'adopt_wish')").all()) runMatching(adFromRow(row));
  if (process.env.DEMO !== 'off') seedDemo(runMatching).catch((e) => console.error('Demo seed failed:', e));
  app.listen(port, '0.0.0.0', () => console.log(`API on http://0.0.0.0:${port}`));
  warmup();
  if (emailIsReal()) checkEmail().then(() => console.log('Gmail ready'), (e) => console.error(`Gmail login failed: ${e.message}`));
}
