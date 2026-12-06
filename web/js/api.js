// Same API as mobile/src/lib/api.ts. The web app is served by the API server itself, so paths are same-origin.
// The session lives in an HttpOnly cookie the server sets on sign-in: page scripts never see it, the browser sends it.
let signedIn = false;
export const setSignedIn = (v) => { signedIn = v; };

// Before the cookie, the token sat in localStorage: revoke that session on the server once and forget it.
const legacy = localStorage.getItem('token');
if (legacy) {
  localStorage.removeItem('token');
  fetch('/api/auth/logout', { method: 'POST', headers: { authorization: `Bearer ${legacy}`, 'content-type': 'application/json' }, body: '{}' }).catch(() => {});
}

export const photoUrl = (photo) => (photo ? `/uploads/${encodeURIComponent(photo)}` : null);
/** An ad's extra file (ad.media) is a video when its extension says so (server: VIDEO_EXT in common.js). */
export const isVideo = (file) => /\.(mp4|mov|m4v|webm|3gp)$/i.test(file);

/** JSON in, JSON out; a FormData body goes as multipart. Errors carry the server's Russian text and the body. */
export async function api(path, { method, body, form } = {}) {
  const res = await fetch(`/api${path}`, {
    method: method ?? (body || form ? 'POST' : 'GET'),
    headers: body ? { 'content-type': 'application/json' } : {},
    credentials: 'same-origin', // sends the session cookie
    body: form ?? (body ? JSON.stringify(body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  // The session ended (expired, signed out elsewhere, blocked): reload as a guest on the sign-in page.
  if (res.status === 401 && signedIn) { signedIn = false; location.hash = '#/login'; location.reload(); }
  if (!res.ok) throw Object.assign(new Error(data.error ?? `Ошибка ${res.status}`), { data, status: res.status });
  return data;
}

// Must mirror mobile/src/lib/ui.ts (which mirrors server/src/attrs.js).
export const CATEGORY = {
  lost: { label: 'Ищу питомца', short: 'Потерялся', color: '#C92A2A' },
  found: { label: 'Нашёл животное', short: 'Найден', color: '#2B8A3E' },
  rehome: { label: 'Нуждается в доме', short: 'Ищет дом', color: '#1971C2' },
  adopt_wish: { label: 'Хочу приютить', short: 'Хочу приютить', color: '#9C36B5' },
};

export const ATTR = {
  species: { cat: 'Кошка', dog: 'Собака', bird: 'Птица', rabbit: 'Грызун' },
  size: { 0: 'Маленький', 0.5: 'Небольшой', 1: 'Средний', 1.5: 'Крупноватый', 2: 'Крупный' },
  colors: { black: 'Чёрный', white: 'Белый', gray: 'Серый', ginger: 'Рыжий', brown: 'Коричневый', cream: 'Бежевый', tricolor: 'Трёхцветный', tabby: 'Полосатый' },
  fur: { short: 'Короткая шерсть', long: 'Длинная шерсть' },
  age: { young: 'Малыш (котёнок, щенок)', adult: 'Взрослый' },
  breed: {
    husky: 'Хаски', shepherd: 'Овчарка', labrador: 'Лабрадор', corgi: 'Корги', spitz: 'Шпиц', pug: 'Мопс', poodle: 'Пудель',
    dachshund: 'Такса', yorkie: 'Йоркширский терьер', alabai: 'Алабай', british: 'Британская', scottish: 'Шотландская',
    siamese: 'Сиамская', persian: 'Персидская', sphynx: 'Сфинкс', maine_coon: 'Мейн-кун', mixed: 'Беспородный',
  },
  marks: {
    collar: 'Ошейник', harness: 'Шлейка', tag: 'Жетон / адресник', chip: 'Чип / клеймо', heterochromia: 'Разные глаза',
    white_chest: 'Белая грудка', white_paws: 'Белые лапки', spot: 'Заметное пятно', short_tail: 'Короткий хвост', limp: 'Хромает',
  },
};

/** Breeds offered for each species (contract §2.1); "mixed" is added for any species with breeds. */
export const BREEDS_BY_SPECIES = {
  dog: ['husky', 'shepherd', 'labrador', 'corgi', 'spitz', 'pug', 'poodle', 'dachshund', 'yorkie', 'alabai'],
  cat: ['british', 'scottish', 'siamese', 'persian', 'sphynx', 'maine_coon'],
};

/** One short line for cards: species · breed · size · colours · fur · up to two marks (as mobile). */
export function attrsText(a = {}) {
  const lower = (t) => t?.toLowerCase();
  return [
    a.species && ATTR.species[a.species],
    a.breed && a.breed !== 'mixed' && lower(ATTR.breed[a.breed]),
    a.age === 'young' && 'малыш',
    a.size != null && lower(ATTR.size[a.size]),
    a.colors?.map((c) => lower(ATTR.colors[c])).join(', '),
    a.fur && lower(ATTR.fur[a.fur]),
    a.marks?.slice(0, 2).map((m) => lower(ATTR.marks[m])).join(', '),
  ].filter(Boolean).join(' · ');
}

// Must mirror mobile/src/lib/catalog.ts (keys from server/src/catalog.js, contract §2.2).
export const DISTRICT = {
  alatau: { name: 'Алатауский район', short: 'Алатауский' },
  almaly: { name: 'Алмалинский район', short: 'Алмалинский' },
  auezov: { name: 'Ауэзовский район', short: 'Ауэзовский' },
  bostandyk: { name: 'Бостандыкский район', short: 'Бостандыкский' },
  zhetysu: { name: 'Жетысуский район', short: 'Жетысуский' },
  medeu: { name: 'Медеуский район', short: 'Медеуский' },
  nauryzbay: { name: 'Наурызбайский район', short: 'Наурызбайский' },
  turksib: { name: 'Турксибский район', short: 'Турксибский' },
};
// All 90 cities of Kazakhstan by region: must mirror server/src/catalog.js CITY_REGIONS (a server test checks it).
export const CITY_REGIONS = [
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
export const CITIES = Object.assign({}, ...CITY_REGIONS.map(([, c]) => c));
/** The profile keeps the city as its name («Алматы»); ads keep the key. */
export const cityKey = (name) => Object.keys(CITIES).find((k) => CITIES[k].toLowerCase() === String(name ?? '').trim().toLowerCase()) ?? null;
export const districtShort = Object.fromEntries(Object.entries(DISTRICT).map(([k, v]) => [k, v.short]));

export const SOURCE = {
  lapka: { name: 'Лапка', short: 'Лапка', color: '#E8590C' },
  olx: { name: 'OLX', short: 'OLX', color: '#002F34' },
  telegram: { name: 'Telegram', short: 'Telegram', color: '#229ED9' },
  instagram: { name: 'Instagram', short: 'Instagram', color: '#C13584' },
  whatsapp: { name: 'WhatsApp', short: 'WhatsApp', color: '#1DA851' },
  other: { name: 'другой площадки', short: 'Другая площадка', color: '#6E6A63' },
};
/** Platforms an ad can be moved from (everything but Lapka itself). */
export const PLATFORMS = Object.fromEntries(Object.entries(SOURCE).filter(([k]) => k !== 'lapka').map(([k, v]) => [k, v.short]));
export const isExternal = (ad) => !!ad.source && ad.source !== 'lapka';
/** Only http(s) links leave the site: a javascript: or data: URL from a post is never a link. */
export const safeUrl = (u) => (/^https?:\/\//i.test(u ?? '') ? u : null);

export function ago(ts) {
  if (!ts) return '';
  const days = Math.floor((Date.now() - ts) / 864e5);
  if (days <= 0) return 'сегодня';
  if (days === 1) return 'вчера';
  if (days < 7) return `${days} дн. назад`;
  return new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

/** Where a notification leads: the chat, the matched ad, the support page… */
export const noteLink = (n) => (n.chat_id ? `#/chats/${n.chat_id}` : n.ad_id ? `#/ad/${n.ad_id}` : n.match_id ? '#/mine'
  : n.support_id ? '#/support' : null);

export const money =(n) => `${n.toLocaleString('ru-RU')} ₸`;
export const dateTime = (ts) => new Date(ts).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** Button captions by the viewer's own ad (same as mobile MatchDecision). */
export const DECISION_LABELS = {
  lost: { accept: 'Это мой!', reject: 'Не мой' },
  found: { accept: 'Да, это он', reject: 'Не он' },
  adopt_wish: { accept: 'Хочу его', reject: 'Не подходит' },
  rehome: { accept: 'Да, подходит', reject: 'Не подходит' },
};
