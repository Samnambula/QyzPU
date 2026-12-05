// Encryption at rest, keyed hashing, rate limiting and security headers.
import { createCipheriv, createDecipheriv, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// DATA_KEY: 32 bytes as hex. Without it a key is generated once into server/.data-key so dev data stays readable.
// shortcut: key file next to the DB is fine for the hackathon; in production pass DATA_KEY from a secret store.
function loadKey() {
  if (process.env.DATA_KEY) return Buffer.from(process.env.DATA_KEY, 'hex');
  const file = fileURLToPath(new URL('../.data-key', import.meta.url));
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
  return Buffer.from(readFileSync(file, 'utf8').trim(), 'hex');
}
const KEY = loadKey();
if (KEY.length !== 32) throw new Error('DATA_KEY must be 32 bytes (64 hex chars)');

/** AES-256-GCM; output "v1:<base64 iv|tag|ciphertext>". */
export function encrypt(text) {
  if (text == null) return text;
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', KEY, iv);
  const data = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return `v1:${Buffer.concat([iv, c.getAuthTag(), data]).toString('base64')}`;
}

/** Values written before encryption existed are returned as is. */
export function decrypt(value) {
  if (typeof value !== 'string' || !value.startsWith('v1:')) return value;
  const raw = Buffer.from(value.slice(3), 'base64');
  const d = createDecipheriv('aes-256-gcm', KEY, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

/** Keyed hash: a leaked DB doesn't reveal session tokens, and short SMS codes can't be brute-forced offline. */
export const hmac = (s) => createHmac('sha256', KEY).update(String(s)).digest('hex');
export function sameHash(a, b) {
  const [x, y] = [Buffer.from(a, 'hex'), Buffer.from(b, 'hex')];
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Fixed-window limiter in memory. shortcut: per process only; use Redis when running several instances. */
export function rateLimit({ windowMs, max, key = (req) => req.ip, message = 'Слишком много запросов, попробуйте позже' }) {
  const hits = new Map();
  return (req, res, next) => {
    const k = key(req);
    const t = Date.now();
    const h = hits.get(k);
    if (!h || t - h.start > windowMs) hits.set(k, { start: t, n: 1 });
    else if (++h.n > max) {
      res.setHeader('Retry-After', Math.ceil((h.start + windowMs - t) / 1000));
      return res.status(429).json({ error: message });
    }
    if (hits.size > 10000) for (const [kk, v] of hits) if (t - v.start > windowMs) hits.delete(kk);
    next();
  };
}

export function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.removeHeader('X-Powered-By');
  next();
}

// --- passwords --------------------------------------------------------------
// scrypt from node:crypto (memory-hard, no extra dependency). Stored as "scrypt$N$r$p$salt$hash".
const SCRYPT = { N: 16384, r: 8, p: 1 };
const scryptAsync = (pw, salt, o) => new Promise((ok, fail) => scrypt(pw, salt, 64, { ...o, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? fail(e) : ok(k))));

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

// Users without a password (or unknown logins) are checked against this, so a miss takes as long as a wrong password.
const DUMMY_HASH = `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${randomBytes(16).toString('base64')}$${randomBytes(64).toString('base64')}`;
export async function checkPassword(pw, stored) {
  const [, N, r, p, salt, hash] = (stored || DUMMY_HASH).split('$');
  const key = await scryptAsync(String(pw), Buffer.from(salt, 'base64'), { N: +N, r: +r, p: +p });
  const want = Buffer.from(hash, 'base64');
  return !!stored && key.length === want.length && timingSafeEqual(key, want);
}

const COMMON = new Set(['12345678', '123456789', '1234567890', 'password', 'password1', 'qwerty123', 'qwertyui', '11111111', '00000000', 'йцукенгш', 'iloveyou', 'admin123', 'qwerty12', 'abc12345']);
/** Why a password is too weak, or null if it is fine. */
export function passwordProblem(pw, { phone = '', email = '' } = {}) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Пароль должен быть не короче 8 символов';
  if (pw.length > 128) return 'Пароль слишком длинный';
  if (!/\p{L}/u.test(pw) || !/\d/.test(pw)) return 'Пароль должен содержать буквы и цифры';
  if (COMMON.has(pw.toLowerCase())) return 'Этот пароль слишком распространён';
  const digits = phone.replace(/\D/g, '');
  const local = email.split('@')[0].toLowerCase();
  if ((digits.length >= 7 && pw.includes(digits.slice(-7))) || (local.length >= 4 && pw.toLowerCase().includes(local))) {
    return 'Не используйте в пароле номер телефона или почту';
  }
  return null;
}

/** "Ivan@Mail.KZ " → "ivan@mail.kz"; throws a readable message for anything that isn't an address. */
export function normEmail(v) {
  const e = String(v ?? '').trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)*\.[a-zа-я]{2,}$/i.test(e)) return null;
  return e;
}

// shortcut: no mail provider is wired up — the code goes to the server log (and to the app in dev).
// Plug SMTP / a mail API in here and set EMAIL_PROVIDER to turn the dev echo off.
export async function sendEmail(to, subject, text) {
  console.log(`[EMAIL → ${to}] ${subject}: ${text}`);
}
export const emailIsReal = () => !!process.env.EMAIL_PROVIDER;

// shortcut: no SMS provider is wired up — the code goes to the server log (and to the app in dev).
// Plug a gateway (e.g. Mobizon / SMSC.kz / Twilio) in here and set SMS_PROVIDER to turn the dev echo off.
export async function sendSms(phone, text) {
  console.log(`[SMS → ${phone}] ${text}`);
}
export const smsIsReal = () => !!process.env.SMS_PROVIDER;
