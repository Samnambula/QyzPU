// Shared by index.js and the route modules (see docs/team/CONTRACT.md §3). Frozen: changes go through the integrator.
import multer from 'multer';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, adFromRow } from './db.js';

export const UPLOADS = fileURLToPath(new URL('../uploads', import.meta.url));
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
export const isImage = (file) => file.mimetype.startsWith('image/') || IMAGE_EXT.test(file.originalname);
export const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 }, fileFilter: (_req, file, cb) => cb(null, isImage(file)) });
// Extra photos and videos of an ad (POST /api/media). Phones record ~1 MB per second of video, hence 50 MB.
export const VIDEO_EXT = /\.(mp4|mov|m4v|webm|3gp)$/i;
const isVideo = (file) => file.mimetype.startsWith('video/') || VIDEO_EXT.test(file.originalname);
export const media = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 }, fileFilter: (_req, file, cb) => cb(null, isImage(file) || isVideo(file)) });
export const attachment = multer({ storage, limits: { fileSize: 20 * 1024 * 1024 } });

export const now = () => Date.now();
export const CATEGORIES = ['lost', 'found', 'adopt_wish', 'rehome'];
export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
export const str = (v, max, name, required = false) => {
  if (v == null || v === '') { if (required) throw new HttpError(400, `Поле «${name}» обязательно`); return null; }
  if (typeof v !== 'string' || v.length > max) throw new HttpError(400, `Поле «${name}» некорректно`);
  return v.trim();
};
export const num = (v) => (v == null || v === '' ? null : Number.isFinite(+v) ? +v : (() => { throw new HttpError(400, 'Некорректное число'); })());

export const getAd = (id) => adFromRow(db.prepare('SELECT * FROM ads WHERE id = ?').get(id));

export function notify(userId, text, extra = {}) {
  db.prepare('INSERT INTO notifications (user_id, text, ad_id, match_id, chat_id, support_id, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(userId, text, extra.ad_id ?? null, extra.match_id ?? null, extra.chat_id ?? null, extra.support_id ?? null, now());
}

export function openChat(ad, userId) {
  if (!ad) throw new HttpError(404, 'Объявление не найдено');
  if (ad.user_id === userId) throw new HttpError(400, 'Это ваше объявление');
  db.prepare('INSERT OR IGNORE INTO chats (ad_id, owner_id, other_id) VALUES (?,?,?)').run(ad.id, ad.user_id, userId);
  return db.prepare('SELECT * FROM chats WHERE ad_id = ? AND other_id = ?').get(ad.id, userId);
}
