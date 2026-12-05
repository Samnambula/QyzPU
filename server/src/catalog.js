// Catalog (owner: Beka, docs/team/03-beka.md): districts of Almaty and the platforms ads come from.
import { readFileSync } from 'node:fs';
import { words } from './attrs.js';

// Keys: docs/team/CONTRACT.md §2.2.
export const DISTRICTS = {
  alatau: { name: 'Алатауский район', stem: 'алатау' },
  almaly: { name: 'Алмалинский район', stem: 'алмалин' },
  auezov: { name: 'Ауэзовский район', stem: 'ауэзов' },
  bostandyk: { name: 'Бостандыкский район', stem: 'бостандык' },
  zhetysu: { name: 'Жетысуский район', stem: 'жетысу' },
  medeu: { name: 'Медеуский район', stem: 'медеу' },
  nauryzbay: { name: 'Наурызбайский район', stem: 'наурызбай' },
  turksib: { name: 'Турксибский район', stem: 'турксиб' },
};

// District boundaries from OpenStreetMap (ODbL), simplified; source and date are in the file.
const BOUNDS = JSON.parse(readFileSync(new URL('../almaty-districts.json', import.meta.url), 'utf8')).districts;
// Neighbouring polygons were simplified separately, so their shared border has slivers up to ~20 m wide.
const GAP_KM = 0.1;

/** Even-odd ray casting over all rings, so holes inside a district are excluded. */
function inside(lng, lat, rings) {
  let hit = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}

/** Distance in km from a point to the nearest edge of a polygon (flat projection is fine at city scale). */
function edgeKm(lng, lat, rings) {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180), ky = 110.57;
  let best = Infinity;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = [(ring[i - 1][0] - lng) * kx, (ring[i - 1][1] - lat) * ky];
      const [bx, by] = [(ring[i][0] - lng) * kx, (ring[i][1] - lat) * ky];
      const t = Math.max(0, Math.min(1, -(ax * (bx - ax) + ay * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
      best = Math.min(best, Math.hypot(ax + t * (bx - ax), ay + t * (by - ay)));
    }
  }
  return best;
}

export const SOURCES = ['lapka', 'olx', 'telegram', 'instagram', 'whatsapp', 'other'];

// Only "Медеуский"/"Медеу район" count: "мкр Жетысу-2" (Auezov) or "Заилийский Алатау" (mountains) are not districts.
function districtInText(text) {
  const ws = words(text);
  for (const [key, d] of Object.entries(DISTRICTS)) {
    if (ws.some((w, i) => w.startsWith(d.stem) && (w.slice(d.stem.length).startsWith('ск') || ['район', 'р', 'ауданы'].includes(ws[i + 1])))) return key;
  }
  return null;
}

/** Explicit key → district name in the address → district whose boundary contains the point (outside Almaty: null). */
export function districtOf({ district, address, lat, lng } = {}) {
  if (DISTRICTS[district]) return district;
  const named = address && districtInText(address);
  if (named) return named;
  if (lat == null || lng == null) return null;
  const polygons = Object.entries(BOUNDS).flatMap(([key, d]) => d.polygons.map((rings) => [key, rings]));
  const hit = polygons.find(([, rings]) => inside(lng, lat, rings));
  if (hit) return hit[0];
  let best = null, bestKm = GAP_KM;
  for (const [key, rings] of polygons) {
    const km = edgeKm(lng, lat, rings);
    if (km < bestKm) [best, bestKm] = [key, km];
  }
  return best;
}

/** Platform key from a link to the original post. */
export function sourceOf(url) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return 'other'; }
  const is = (d) => host === d || host.endsWith(`.${d}`);
  if (is('olx.kz')) return 'olx';
  if (is('t.me') || is('telegram.me')) return 'telegram';
  if (is('instagram.com')) return 'instagram';
  if (is('wa.me') || is('whatsapp.com')) return 'whatsapp';
  return 'other';
}

/** Ads created before districts existed get one from their address or point. db is passed in: search.js imports this file, and tests must pick the database first. */
export function fillDistricts(db) {
  const set = db.prepare('UPDATE ads SET district = ? WHERE id = ?');
  for (const a of db.prepare('SELECT id, address, lat, lng FROM ads WHERE district IS NULL').all()) {
    const d = districtOf(a);
    if (d) set.run(d, a.id);
  }
}
