import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { encrypt } from './security.js';

export const db = new DatabaseSync(process.env.DB_PATH ?? fileURLToPath(new URL('../data.db', import.meta.url)));

db.exec(`
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE, city TEXT,
  token TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ads (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  category TEXT NOT NULL CHECK (category IN ('lost','found','adopt_wish','rehome')),
  title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL, reward INTEGER,
  lost_at INTEGER, lat REAL, lng REAL, address TEXT, photo TEXT,
  attrs TEXT NOT NULL DEFAULT '{}', embedding TEXT,
  status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY, ad_id INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
  other_id INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
  score REAL NOT NULL, reasons TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new',
  created_at INTEGER NOT NULL, UNIQUE (ad_id, other_id));
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL, ad_id INTEGER, match_id INTEGER, chat_id INTEGER,
  read INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS chats (
  id INTEGER PRIMARY KEY, ad_id INTEGER NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
  owner_id INTEGER NOT NULL REFERENCES users(id), other_id INTEGER NOT NULL REFERENCES users(id),
  UNIQUE (ad_id, other_id));
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY, chat_id INTEGER NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id), text TEXT NOT NULL, created_at INTEGER NOT NULL);
`);

db.exec(`
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS otp (
  phone TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL);
`);

// Columns added after the first version: migrate older databases in place.
const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
const msgCols = cols('messages');
for (const col of ['file', 'file_name', 'file_type']) {
  if (!msgCols.includes(col)) db.exec(`ALTER TABLE messages ADD COLUMN ${col} TEXT`);
}
if (!cols('users').includes('consent_at')) db.exec('ALTER TABLE users ADD COLUMN consent_at INTEGER');
// Registration with password + verified phone/email, roles and blocking. Users created before this
// logged in with an SMS code, so their phone counts as verified (default 1).
const USER_COLUMNS = {
  email: 'TEXT', password_hash: 'TEXT', phone_verified: 'INTEGER NOT NULL DEFAULT 1', email_verified: 'INTEGER NOT NULL DEFAULT 0',
  role: "TEXT NOT NULL DEFAULT 'user'", blocked: 'INTEGER NOT NULL DEFAULT 0',
};
const userCols = cols('users');
for (const [col, type] of Object.entries(USER_COLUMNS)) { // constants from this file, never user input
  if (!userCols.includes(col)) db.exec(`ALTER TABLE users ADD COLUMN ${col} ${type}`);
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email) WHERE email IS NOT NULL');
// Contract fields (docs/team/CONTRACT.md §2): district and source of an ad, structured match explanations.
const NEW_COLUMNS = {
  // media: JSON array of extra photo/video file names in uploads/ (the main photo stays in `photo`: CLIP and cards use it).
  ads: { district: 'TEXT', source: "TEXT NOT NULL DEFAULT 'lapka'", source_url: 'TEXT', media: "TEXT NOT NULL DEFAULT '[]'" },
  matches: { signals: 'TEXT', decided_at: 'INTEGER' },
};
for (const [t, defs] of Object.entries(NEW_COLUMNS)) { // constants from this file, never user input
  const have = cols(t);
  for (const [col, type] of Object.entries(defs)) if (!have.includes(col)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${col} ${type}`);
}
if (!cols('notifications').includes('support_id')) db.exec('ALTER TABLE notifications ADD COLUMN support_id INTEGER');

// Support requests: users write from the profile or from an ad; staff answer through /admin (see index.js).
db.exec(`
CREATE TABLE IF NOT EXISTS support_tickets (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  ad_id INTEGER REFERENCES ads(id) ON DELETE SET NULL, topic TEXT NOT NULL, text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', reply TEXT, created_at INTEGER NOT NULL, replied_at INTEGER);
`);

// Chat messages are stored encrypted; encrypt any written before that.
for (const m of db.prepare("SELECT id, text, file_name FROM messages WHERE text NOT LIKE 'v1:%'").all()) {
  db.prepare('UPDATE messages SET text = ?, file_name = ? WHERE id = ?').run(encrypt(m.text), m.file_name && encrypt(m.file_name), m.id);
}

/** Row → API object (JSON columns parsed, embedding kept server-side). */
export function adFromRow(r) {
  if (!r) return r;
  return { ...r, attrs: JSON.parse(r.attrs), media: JSON.parse(r.media ?? '[]'), embedding: r.embedding ? JSON.parse(r.embedding) : null };
}
export const publicAd = ({ embedding, ...ad }) => ad;
/** For whoever reads the catalog: guests (not signed in) get no owners' phones, so bots can't collect them. */
export const adFor = (user) => (ad) => (user?.id ? publicAd(ad) : { ...publicAd(ad), phone: null });
/** Never send token columns or internal fields to clients. */
export const publicUser = (u) => u && { id: u.id, name: u.name, phone: u.phone, email: u.email ?? null, city: u.city, role: u.role ?? 'user' };
