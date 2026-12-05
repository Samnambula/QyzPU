// Catalog (owner: Beka, docs/team/03-beka.md): districts of Almaty and the platforms ads come from.
import { haversineKm } from './match.js';
import { words } from './attrs.js';

// Keys: docs/team/CONTRACT.md §2.2. Centers checked against the demo ads in seed.js (see docs/team/results/beka.md).
export const DISTRICTS = {
  alatau: { name: 'Алатауский район', stem: 'алатау', center: { lat: 43.285, lng: 76.835 } },
  almaly: { name: 'Алмалинский район', stem: 'алмалин', center: { lat: 43.255, lng: 76.910 } },
  auezov: { name: 'Ауэзовский район', stem: 'ауэзов', center: { lat: 43.225, lng: 76.855 } },
  bostandyk: { name: 'Бостандыкский район', stem: 'бостандык', center: { lat: 43.205, lng: 76.895 } },
  zhetysu: { name: 'Жетысуский район', stem: 'жетысу', center: { lat: 43.295, lng: 76.925 } },
  medeu: { name: 'Медеуский район', stem: 'медеу', center: { lat: 43.245, lng: 76.965 } },
  nauryzbay: { name: 'Наурызбайский район', stem: 'наурызбай', center: { lat: 43.195, lng: 76.800 } },
  turksib: { name: 'Турксибский район', stem: 'турксиб', center: { lat: 43.335, lng: 76.965 } },
};

export const SOURCES = ['lapka', 'olx', 'telegram', 'instagram', 'whatsapp', 'other'];

// Only "Медеуский"/"Медеу район" count: "мкр Жетысу-2" (Auezov) or "Заилийский Алатау" (mountains) are not districts.
function districtInText(text) {
  const ws = words(text);
  for (const [key, d] of Object.entries(DISTRICTS)) {
    if (ws.some((w, i) => w.startsWith(d.stem) && (w.slice(d.stem.length).startsWith('ск') || ['район', 'р', 'ауданы'].includes(ws[i + 1])))) return key;
  }
  return null;
}

/** Explicit key → district name in the address → nearest district center (inside Almaty only). */
export function districtOf({ district, address, lat, lng } = {}) {
  if (DISTRICTS[district]) return district;
  const named = address && districtInText(address);
  if (named) return named;
  if (lat == null || lng == null) return null;
  // shortcut: rough city bounding box, replace together with the centers below.
  if (lat < 43.15 || lat > 43.42 || lng < 76.70 || lng > 77.10) return null;
  // shortcut: центры районов вместо полигонов, заменить на GeoJSON границ, если понадобится точность
  let best = null, bestKm = Infinity;
  for (const [key, d] of Object.entries(DISTRICTS)) {
    const km = haversineKm({ lat, lng }, d.center);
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
