// Same API as mobile/src/lib/api.ts. The web app is served by the API server itself, so paths are same-origin.
// shortcut: token sits in localStorage (needs strict escaping, see html() in ui.js); move to an httpOnly cookie if the web app goes public.
let token = localStorage.getItem('token');

export const getToken = () => token;
export function setToken(t) {
  token = t;
  if (t) localStorage.setItem('token', t); else localStorage.removeItem('token');
}

export const photoUrl = (photo) => (photo ? `/uploads/${encodeURIComponent(photo)}` : null);

/** JSON in, JSON out; a FormData body goes as multipart. Errors carry the server's Russian text and the body. */
export async function api(path, { method, body, form } = {}) {
  const res = await fetch(`/api${path}`, {
    method: method ?? (body || form ? 'POST' : 'GET'),
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: form ?? (body ? JSON.stringify(body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) { setToken(null); location.hash = '#/login'; }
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
