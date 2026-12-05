// Two demo accounts with 5 ads each, picked so that matching has something to show:
// Аня's lost dog/cat ↔ Ерлан's found dog/cat, Аня's wish to adopt ↔ Ерлан's kitten.
// Log in with +7 700 000 00 01 or 02, SMS code 0000 (only while DEMO is not "off").
// Photos: Wikimedia Commons, see demo-photos/CREDITS.md — the credit line is added to each description.
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeImage, textEmbeddings } from './ai.js';
import { describeEn, extractFromText, mergeAttrs } from './attrs.js';
import { districtOf } from './catalog.js';
import { UPLOADS } from './common.js';
import { db } from './db.js';
import { parseExternal } from './import.js';
import { embeddingFor } from './routes/recognition.js';
import { hashPassword } from './security.js';

// Demo logins (only while DEMO is not "off"): phone or e-mail + this password, or SMS code 0000.
export const DEMO_PASSWORD = 'Lapka2026demo';
const DEMO_ADMIN = { name: 'Администратор (демо)', phone: '+77000000009', email: 'admin@demo.lapka.kz', city: 'Алматы', role: 'admin', ads: [] };

const H = 3600e3, D = 24 * H;
const PHOTOS = fileURLToPath(new URL('../demo-photos', import.meta.url));
// Posts "from other platforms" that describe some of the demo pets in other words (no photos: same photos would be a fake 100%).
const EXTERNAL = JSON.parse(readFileSync(new URL('../demo-external.json', import.meta.url), 'utf8'));
// Owner of the imported demo posts. Blocked with no password: nobody can sign in as it.
const DEMO_IMPORTER = { name: 'Импорт (демо)', phone: '+77000000090' };

export const DEMO = [
  {
    name: 'Аня (демо)', phone: '+77000000001', email: 'anya@demo.lapka.kz', city: 'Алматы',
    ads: [
      { category: 'lost', title: 'Пропал пёс Рекс', description: 'Рыжий средний пёс, короткая шерсть, тёмный ошейник с жетоном. Откликается на Рекс, дружелюбный.', reward: 30000, ago: 1 * D, lat: 43.2220, lng: 76.9050, address: 'ул. Розыбакиева, Бостандыкский район',
        photo: 'rex.jpg', credit: 'Markgraf1508, CC BY-SA 4.0, Wikimedia Commons' },
      { category: 'lost', title: 'Пропала кошка Муся', description: 'Трёхцветная небольшая кошка, белая грудка и лапки, стерилизована, очень пугливая.', reward: 15000, ago: 3 * D, lat: 43.2313, lng: 76.9547, address: 'мкр. Самал-2, Медеуский район',
        photo: 'musya.jpg', credit: 'Terragio67, CC BY-SA 4.0, Wikimedia Commons' },
      { category: 'adopt_wish', title: 'Хочу приютить котёнка', description: 'Ищу небольшого рыжего пушистого котёнка в квартиру, есть опыт с кошками.' },
      { category: 'rehome', title: 'Отдам кролика в добрые руки', description: 'Белый небольшой кролик, 1 год, с клеткой и кормом. Переезжаем, не можем взять с собой.', lat: 43.2500, lng: 76.9200, address: 'Алмалинский район',
        photo: 'rabbit.jpg', credit: 'Elizabeth Chamberlain, CC BY 2.0, Wikimedia Commons' },
      { category: 'found', title: 'Нашла попугая корелла', description: 'Серый попугай с жёлтым хохолком сидел на балконе, ручной. Ищу хозяина.', ago: 5 * H, lat: 43.2600, lng: 76.9500, address: 'пр. Достык, Медеуский район',
        photo: 'cockatiel.jpg', credit: 'annycheng, CC BY-SA 3.0, Wikimedia Commons' },
    ],
  },
  {
    name: 'Ерлан (демо)', phone: '+77000000002', email: 'erlan@demo.lapka.kz', city: 'Алматы',
    ads: [
      { category: 'found', title: 'Нашли рыжего пса у ТРЦ', description: 'Средний рыжий пёс в тёмном ошейнике бегал у парковки, сейчас у нас дома.', ago: 6 * H, lat: 43.2252, lng: 76.9081, address: 'ТРЦ на Розыбакиева',
        photo: 'found-dog.jpg', credit: 'Steffen Heinz Caronna, CC BY-SA 3.0, Wikimedia Commons' },
      { category: 'found', title: 'Найдена трёхцветная кошка', description: 'Небольшая трёхцветная кошка с белой грудкой, домашняя, пряталась во дворе.', ago: 1 * D, lat: 43.2361, lng: 76.9535, address: 'мкр. Самал-1',
        photo: 'found-cat.jpg', credit: 'Artaeum, CC BY-SA 4.0, Wikimedia Commons' },
      { category: 'rehome', title: 'Отдам рыжего котёнка', description: 'Маленький рыжий пушистый котёнок, 2 месяца, приучен к лотку.', lat: 43.2260, lng: 76.8600, address: 'Ауэзовский район',
        photo: 'kitten.jpg', credit: 'Prosthetic Head, CC BY-SA 4.0, Wikimedia Commons' },
      { category: 'lost', title: 'Пропал хаски Арчи', description: 'Рыже-белый крупный хаски, длинная шерсть, в ошейнике, чипирован.', reward: 50000, ago: 2 * D, lat: 43.2000, lng: 76.8700, address: 'мкр. Орбита',
        photo: 'husky.jpg', credit: 'MrPanyGoff, CC BY-SA 3.0, Wikimedia Commons' },
      { category: 'rehome', title: 'Ищет дом собака Белка', description: 'Средняя белая гладкошёрстная собака с пятнышками, 3 года, привита, ладит с детьми.', lat: 43.3300, lng: 76.9500, address: 'Турксибский район',
        photo: 'belka.jpg', credit: 'Found Animals Foundation, CC BY-SA 2.0, Wikimedia Commons' },
    ],
  },
];

/** Copy a demo photo into uploads and let CLIP describe it. Text attributes win over the photo's guesses. */
async function withPhoto(a) {
  const text = extractFromText(`${a.title} ${a.description}`);
  if (!a.photo || !existsSync(join(PHOTOS, a.photo))) {
    // A wish to adopt has no photo: its words are embedded so CLIP can compare them with pets' photos (as in POST /ads).
    const embedding = a.category === 'adopt_wish' ? (await textEmbeddings([describeEn(text)]).catch(() => null))?.[0] ?? null : null;
    return { photo: null, attrs: text, embedding, description: a.description };
  }
  const photo = `${randomBytes(16).toString('hex')}.jpg`;
  copyFileSync(join(PHOTOS, a.photo), join(UPLOADS, photo));
  const img = await analyzeImage(join(UPLOADS, photo)); // null if the model can't load: text-only matching still works
  return { photo, attrs: mergeAttrs(text, img?.attrs), embedding: img?.embedding ?? null, description: `${a.description}\n\nФото: ${a.credit}` };
}

/** Creates the demo users/ads if missing and adds photos to demo ads created before photos existed. Safe to rerun. */
export async function seedDemo(runMatching) {
  const t = Date.now();
  const touched = [];
  for (const u of [...DEMO, DEMO_ADMIN]) {
    let user = db.prepare('SELECT * FROM users WHERE phone = ?').get(u.phone);
    if (!user) {
      db.prepare(`INSERT INTO users (name, phone, email, city, password_hash, phone_verified, email_verified, role, token, created_at, consent_at)
        VALUES (?,?,?,?,?,1,1,?,?,?,?)`).run(u.name, u.phone, u.email, u.city, await hashPassword(DEMO_PASSWORD), u.role ?? 'user',
        randomBytes(24).toString('hex'), t, t);
      user = db.prepare('SELECT * FROM users WHERE phone = ?').get(u.phone);
    } else if (!user.password_hash) { // demo users seeded before passwords existed
      db.prepare('UPDATE users SET email = ?, password_hash = ?, phone_verified = 1, email_verified = 1 WHERE id = ?')
        .run(u.email, await hashPassword(DEMO_PASSWORD), user.id);
    }
    for (const [i, a] of u.ads.entries()) {
      const existing = db.prepare('SELECT * FROM ads WHERE user_id = ? AND title = ?').get(user.id, a.title);
      // Up to date when it has the current photo (its credit line matches) or needs none.
      if (existing && (!a.photo || (existing.photo && existing.description.endsWith(`Фото: ${a.credit}`)))) continue;
      const p = await withPhoto(a);
      if (existing) {
        if (existing.photo) rmSync(join(UPLOADS, existing.photo), { force: true }); // replaced demo photo
        db.prepare('UPDATE ads SET description = ?, photo = ?, attrs = ?, embedding = ? WHERE id = ?')
          .run(p.description, p.photo, JSON.stringify(p.attrs), p.embedding && JSON.stringify(p.embedding), existing.id);
        touched.push(existing.id);
        continue;
      }
      const { lastInsertRowid } = db.prepare(`INSERT INTO ads (user_id, category, title, description, phone, reward, lost_at, lat, lng, address, photo, attrs, embedding, created_at, district)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(user.id, a.category, a.title, p.description, u.phone, a.reward ?? null,
        a.ago != null ? t - a.ago : null, a.lat ?? null, a.lng ?? null, a.address ?? null, p.photo,
        JSON.stringify(p.attrs), p.embedding && JSON.stringify(p.embedding), t - (a.ago ?? 0) - i * 60e3, districtOf(a));
      touched.push(Number(lastInsertRowid));
    }
  }
  touched.push(...await importExternal(t));
  if (!touched.length) return;
  // Match after all ads exist so both directions find each other; refresh suggestions the user hasn't answered yet.
  const del = db.prepare("DELETE FROM matches WHERE (ad_id = ? OR other_id = ?) AND seeker_status = 'new' AND finder_status = 'new'");
  for (const id of touched) del.run(id, id);
  for (const id of touched) {
    const r = db.prepare('SELECT * FROM ads WHERE id = ?').get(id);
    runMatching({ ...r, attrs: JSON.parse(r.attrs), embedding: r.embedding ? JSON.parse(r.embedding) : null });
  }
  console.log('Demo accounts ready: +77000000001 / +77000000002, SMS code 0000');
}

/** Demo posts from OLX/Telegram/Instagram/WhatsApp, imported the same way a user would (parseExternal). Once per source_url. */
async function importExternal(t) {
  let owner = db.prepare('SELECT * FROM users WHERE phone = ?').get(DEMO_IMPORTER.phone);
  if (!owner) {
    db.prepare(`INSERT INTO users (name, phone, city, phone_verified, email_verified, role, blocked, token, created_at)
      VALUES (?,?,'Алматы',1,1,'user',1,?,?)`).run(DEMO_IMPORTER.name, DEMO_IMPORTER.phone, randomBytes(24).toString('hex'), t);
    owner = db.prepare('SELECT * FROM users WHERE phone = ?').get(DEMO_IMPORTER.phone);
  }
  const ids = [];
  for (const [i, e] of EXTERNAL.entries()) {
    if (db.prepare('SELECT 1 FROM ads WHERE source_url = ?').get(e.source_url)) continue;
    const d = parseExternal(e.text, e, t);
    const ad = { ...d, lat: e.lat ?? null, lng: e.lng ?? null };
    ad.district = districtOf(ad);
    const embedding = await embeddingFor(ad);
    const { lastInsertRowid } = db.prepare(`INSERT INTO ads (user_id, category, title, description, phone, lost_at, lat, lng, address, attrs, embedding, created_at, district, source, source_url)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(owner.id, ad.category, ad.title, ad.description, ad.phone ?? '', ad.lost_at, ad.lat, ad.lng,
      ad.address, JSON.stringify(ad.attrs), embedding && JSON.stringify(embedding), (ad.lost_at ?? t) - i * 60e3, ad.district, ad.source, ad.source_url);
    ids.push(Number(lastInsertRowid));
  }
  return ids;
}
