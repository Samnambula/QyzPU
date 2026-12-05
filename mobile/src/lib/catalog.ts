import type { Ionicons } from '@expo/vector-icons';
import type { Ad } from './api';

// Keys must mirror server/src/catalog.js (docs/team/CONTRACT.md §2.2).
export const DISTRICT: Record<string, { name: string; short: string }> = {
  alatau: { name: 'Алатауский район', short: 'Алатауский' },
  almaly: { name: 'Алмалинский район', short: 'Алмалинский' },
  auezov: { name: 'Ауэзовский район', short: 'Ауэзовский' },
  bostandyk: { name: 'Бостандыкский район', short: 'Бостандыкский' },
  zhetysu: { name: 'Жетысуский район', short: 'Жетысуский' },
  medeu: { name: 'Медеуский район', short: 'Медеуский' },
  nauryzbay: { name: 'Наурызбайский район', short: 'Наурызбайский' },
  turksib: { name: 'Турксибский район', short: 'Турксибский' },
};

type Icon = keyof typeof Ionicons.glyphMap;
export const SOURCE: Record<string, { name: string; short: string; color: string; icon: Icon }> = {
  lapka: { name: 'Лапка', short: 'Лапка', color: '#E8590C', icon: 'paw' },
  olx: { name: 'OLX', short: 'OLX', color: '#002F34', icon: 'pricetag' },
  telegram: { name: 'Telegram', short: 'Telegram', color: '#229ED9', icon: 'paper-plane' },
  instagram: { name: 'Instagram', short: 'Instagram', color: '#C13584', icon: 'logo-instagram' },
  whatsapp: { name: 'WhatsApp', short: 'WhatsApp', color: '#25D366', icon: 'logo-whatsapp' },
  other: { name: 'другой площадки', short: 'Другая площадка', color: '#6E6A63', icon: 'link' },
};

export const isExternal = (ad: Pick<Ad, 'source'>) => !!ad.source && ad.source !== 'lapka';
export const districtShort = Object.fromEntries(Object.entries(DISTRICT).map(([k, v]) => [k, v.short]));

// All 90 cities of Kazakhstan by region: must mirror server/src/catalog.js CITY_REGIONS (a server test checks it).
export const CITY_REGIONS: [string, Record<string, string>][] = [
  ['Города республиканского значения', { almaty: 'Алматы', astana: 'Астана', shymkent: 'Шымкент' }],
  ['Абайская область', { ayagoz: 'Аягоз', kurchatov: 'Курчатов', semey: 'Семей', shar: 'Шар' }],
  ['Акмолинская область', { akkol: 'Акколь', atbasar: 'Атбасар', derzhavinsk: 'Державинск', ereymentau: 'Ерейментау', esil: 'Есиль', kokshetau: 'Кокшетау', kosshy: 'Косшы', makinsk: 'Макинск', stepnogorsk: 'Степногорск', stepnyak: 'Степняк', shchuchinsk: 'Щучинск' }],
  ['Актюбинская область', { aktobe: 'Актобе', alga: 'Алга', zhem: 'Жем', kandyagash: 'Кандыагаш', temir: 'Темир', khromtau: 'Хромтау', shalkar: 'Шалкар', emba: 'Эмба' }],
  ['Алматинская область', { alatau: 'Алатау', esik: 'Есик', kaskelen: 'Каскелен', konaev: 'Конаев', talgar: 'Талгар' }],
  ['Атырауская область', { atyrau: 'Атырау', kulsary: 'Кулсары' }],
  ['Восточно-Казахстанская область', { altay: 'Алтай', zaysan: 'Зайсан', ridder: 'Риддер', serebryansk: 'Серебрянск', shemonaikha: 'Шемонаиха', ust_kamenogorsk: 'Усть-Каменогорск' }],
  ['Жамбылская область', { zhanatas: 'Жанатас', karatau: 'Каратау', taraz: 'Тараз', shu: 'Шу' }],
  ['Жетысуская область', { zharkent: 'Жаркент', sarkand: 'Сарканд', taldykorgan: 'Талдыкорган', tekeli: 'Текели', usharal: 'Ушарал', ushtobe: 'Уштобе' }],
  ['Западно-Казахстанская область', { aksay: 'Аксай', uralsk: 'Уральск' }],
  ['Карагандинская область', { abay: 'Абай', balkhash: 'Балхаш', karaganda: 'Караганды', karkaralinsk: 'Каркаралинск', priozersk: 'Приозёрск', saran: 'Сарань', temirtau: 'Темиртау', shakhtinsk: 'Шахтинск' }],
  ['Костанайская область', { arkalyk: 'Аркалык', zhitikara: 'Житикара', kostanay: 'Костанай', lisakovsk: 'Лисаковск', rudny: 'Рудный', tobyl: 'Тобыл' }],
  ['Кызылординская область', { aral: 'Арал', baikonyr: 'Байконыр', kazalinsk: 'Казалинск', kyzylorda: 'Кызылорда' }],
  ['Мангистауская область', { aktau: 'Актау', zhanaozen: 'Жанаозен', fort_shevchenko: 'Форт-Шевченко' }],
  ['Павлодарская область', { aksu: 'Аксу', pavlodar: 'Павлодар', ekibastuz: 'Экибастуз' }],
  ['Северо-Казахстанская область', { bulaevo: 'Булаево', mamlyutka: 'Мамлютка', petropavlovsk: 'Петропавловск', sergeevka: 'Сергеевка', tayynsha: 'Тайынша' }],
  ['Туркестанская область', { arys: 'Арыс', zhetysay: 'Жетысай', kentau: 'Кентау', lenger: 'Ленгер', saryagash: 'Сарыагаш', shardara: 'Шардара', turkestan: 'Туркестан' }],
  ['Улытауская область', { zhezkazgan: 'Жезказган', karazhal: 'Каражал', satpaev: 'Сатпаев' }],
];
/** key → name of every city. */
export const CITIES: Record<string, string> = Object.assign({}, ...CITY_REGIONS.map(([, c]) => c));
/** The profile keeps the city as its name («Алматы»); ads keep the key. */
export const cityKey = (name?: string | null) => Object.keys(CITIES).find((k) => CITIES[k].toLowerCase() === (name ?? '').trim().toLowerCase()) ?? null;

// shortcut: city centres come from OpenStreetMap's Nominatim (only the city name is sent, once per city per app run);
// fine for a few users, move to stored coordinates of the 90 cities if the app gets busy.
const centres: Record<string, Promise<{ lat: number; lng: number } | null>> = {};
/** Centre of a city for the map, or null if the geocoder can't be reached. */
export function cityCentre(key?: string | null) {
  if (!key || !CITIES[key]) return Promise.resolve(null);
  centres[key] ??= fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=kz&city=${encodeURIComponent(CITIES[key])}`)
    .then((r) => r.json()).then(([p]: { lat: string; lon: string }[]) => (p ? { lat: Number(p.lat), lng: Number(p.lon) } : null)).catch(() => null);
  return centres[key];
}
