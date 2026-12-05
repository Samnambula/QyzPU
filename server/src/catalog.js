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

// All 90 cities of Kazakhstan by region (stat.gov.kz: 90 cities as of 2026; names as in ru.wikipedia «Список городов
// Казахстана», incl. Алатау 2024, Косшы 2021, Тобыл 2020). Clients mirror this list (web/js/api.js, mobile/src/lib/catalog.ts).
export const CITY_REGIONS = [
  ['Города республиканского значения', { almaty: 'Алматы', astana: 'Астана', shymkent: 'Шымкент' }],
  ['Абайская область', { ayagoz: 'Аягоз', kurchatov: 'Курчатов', semey: 'Семей', shar: 'Шар' }],
  ['Акмолинская область', {
    akkol: 'Акколь', atbasar: 'Атбасар', derzhavinsk: 'Державинск', ereymentau: 'Ерейментау', esil: 'Есиль', kokshetau: 'Кокшетау',
    kosshy: 'Косшы', makinsk: 'Макинск', stepnogorsk: 'Степногорск', stepnyak: 'Степняк', shchuchinsk: 'Щучинск',
  }],
  ['Актюбинская область', { aktobe: 'Актобе', alga: 'Алга', zhem: 'Жем', kandyagash: 'Кандыагаш', temir: 'Темир', khromtau: 'Хромтау', shalkar: 'Шалкар', emba: 'Эмба' }],
  ['Алматинская область', { alatau: 'Алатау', esik: 'Есик', kaskelen: 'Каскелен', konaev: 'Конаев', talgar: 'Талгар' }],
  ['Атырауская область', { atyrau: 'Атырау', kulsary: 'Кулсары' }],
  ['Восточно-Казахстанская область', { altay: 'Алтай', zaysan: 'Зайсан', ridder: 'Риддер', serebryansk: 'Серебрянск', shemonaikha: 'Шемонаиха', ust_kamenogorsk: 'Усть-Каменогорск' }],
  ['Жамбылская область', { zhanatas: 'Жанатас', karatau: 'Каратау', taraz: 'Тараз', shu: 'Шу' }],
  ['Жетысуская область', { zharkent: 'Жаркент', sarkand: 'Сарканд', taldykorgan: 'Талдыкорган', tekeli: 'Текели', usharal: 'Ушарал', ushtobe: 'Уштобе' }],
  ['Западно-Казахстанская область', { aksay: 'Аксай', uralsk: 'Уральск' }],
  ['Карагандинская область', {
    abay: 'Абай', balkhash: 'Балхаш', karaganda: 'Караганды', karkaralinsk: 'Каркаралинск', priozersk: 'Приозёрск', saran: 'Сарань',
    temirtau: 'Темиртау', shakhtinsk: 'Шахтинск',
  }],
  ['Костанайская область', { arkalyk: 'Аркалык', zhitikara: 'Житикара', kostanay: 'Костанай', lisakovsk: 'Лисаковск', rudny: 'Рудный', tobyl: 'Тобыл' }],
  ['Кызылординская область', { aral: 'Арал', baikonyr: 'Байконыр', kazalinsk: 'Казалинск', kyzylorda: 'Кызылорда' }],
  ['Мангистауская область', { aktau: 'Актау', zhanaozen: 'Жанаозен', fort_shevchenko: 'Форт-Шевченко' }],
  ['Павлодарская область', { aksu: 'Аксу', pavlodar: 'Павлодар', ekibastuz: 'Экибастуз' }],
  ['Северо-Казахстанская область', { bulaevo: 'Булаево', mamlyutka: 'Мамлютка', petropavlovsk: 'Петропавловск', sergeevka: 'Сергеевка', tayynsha: 'Тайынша' }],
  ['Туркестанская область', { arys: 'Арыс', zhetysay: 'Жетысай', kentau: 'Кентау', lenger: 'Ленгер', saryagash: 'Сарыагаш', shardara: 'Шардара', turkestan: 'Туркестан' }],
  ['Улытауская область', { zhezkazgan: 'Жезказган', karazhal: 'Каражал', satpaev: 'Сатпаев' }],
];
/** key → name of every city. */
export const CITIES = Object.assign({}, ...CITY_REGIONS.map(([, c]) => c));

// Names that are also everyday words, streets or Almaty districts («пр. Абая», «ул. Сатпаева», «Алатауский р-н»): never taken from free text.
const NOT_IN_TEXT = new Set(['abay', 'alatau', 'alga', 'altay', 'aksu', 'esil', 'shar', 'shu', 'temir', 'zhem', 'aral', 'emba', 'kurchatov', 'satpaev']);
// «в Астане», «из Караганды», «Усть-Каменогорске»: the name minus its last vowel or soft sign is enough of a stem.
const CITY_STEMS = Object.entries(CITIES).filter(([k]) => !NOT_IN_TEXT.has(k))
  .map(([k, name]) => [k, name.toLowerCase().replace(/ё/g, 'е').replace(/[аяыиеоуь]$/, '')]);

/** Explicit key → an Almaty district means Almaty → a city named in the text → null (unknown). */
export function cityOf({ city, district, text } = {}) {
  if (CITIES[city]) return city;
  if (DISTRICTS[district]) return 'almaty';
  const t = ` ${(text ?? '').toLowerCase().replace(/ё/g, 'е')}`;
  return CITY_STEMS.find(([, stem]) => new RegExp(`[^\\p{L}]${stem}\\p{L}{0,2}(?!\\p{L})`, 'u').test(t))?.[0] ?? null;
}

/**
 * City of an ad (key of CITIES, null = unknown). Defaults to Almaty: ads made while «Лапка» was Almaty-only, and inserts
 * that don't name a city (demo seed); the API always writes it explicitly. db is passed in, as for fillDistricts.
 */
export function addCityColumn(db) {
  if (db.prepare('PRAGMA table_info(ads)').all().some((c) => c.name === 'city')) return;
  db.exec("ALTER TABLE ads ADD COLUMN city TEXT DEFAULT 'almaty'");
}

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
