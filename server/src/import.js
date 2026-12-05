// Import from other platforms (owner: Beka): the user pastes a post's text, we turn it into a draft ad.
// Real sites are never scraped: no API, their rules forbid it, and markup changes all the time.
import { extractFromText, validAttrs } from './attrs.js';
import { districtOf, sourceOf, SOURCES } from './catalog.js';

const D = 864e5;
// The earliest of these words decides: "Нашли собаку, ищем хозяина" is found, not lost.
const CATEGORY_WORDS = [
  ['lost', /пропал|потерял|убежал|сбежал|ищем(?![а-я])/],
  ['found', /нашли|нашел|нашла|найден|подобрал|прибил/],
  ['rehome', /отдам|в добрые руки|ищет дом|ищут дом|пристраива/],
  ['adopt_wish', /возьму|хочу взять|приючу|хочу приютить/],
];
const PHONE = /(?<![\d+])(?:\+\s*7|8)[\s()-]*(?:\d[\s()-]*){9}\d(?!\d)/;
const ADDRESS = /(?<![а-яё])(?:ул\.|улиц[аеы]|мкр|микрорайон|проспект|пр\.|пр-т|возле|рядом с|у трц|трц)[^,.!?;\n]*/i;
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}‍️]/gu;

const clean = (line) => line.replace(EMOJI, '').replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim();

function category(t) {
  let best = null, at = Infinity;
  for (const [key, re] of CATEGORY_WORDS) {
    const i = t.search(re);
    if (i >= 0 && i < at) [best, at] = [key, i];
  }
  return best;
}

function phone(text) {
  const m = text.match(PHONE);
  return m ? `+7${m[0].replace(/\D/g, '').slice(-10)}` : null;
}

function lostAt(t, now) {
  if (/позавчера/.test(t)) return now - 2 * D;
  if (/вчера/.test(t)) return now - D;
  if (/сегодня/.test(t)) return now;
  const n = t.match(/(\d{1,2})\s*(?:дн[а-я]*|день)\s+назад/);
  if (n) return now - Number(n[1]) * D;
  const d = t.match(/(?<![\d.])(\d{1,2})\.(\d{1,2})(?:\.(\d{4}|\d{2}))?(?![\d.]*\d)/);
  if (!d) return null;
  const [day, month] = [Number(d[1]), Number(d[2])];
  const year = d[3] ? Number(d[3].length === 2 ? `20${d[3]}` : d[3]) : new Date(now).getFullYear();
  const date = new Date(year, month - 1, day, 12);
  if (date.getMonth() !== month - 1 || date.getDate() !== day) return null; // 31.02 and the like
  return date.getTime() > now ? null : date.getTime();
}

/** Text of a post from OLX/Telegram/Instagram/WhatsApp → draft ad (nothing is saved). */
export function parseExternal(text, { source, source_url } = {}, now = Date.now()) {
  const t = text.toLowerCase().replace(/ё/g, 'е');
  const lines = text.split('\n').map(clean);
  // A real title has at least two words: skips "СРОЧНО!!!" and "Репост!".
  const title = lines.find((l) => (l.match(/\p{L}{2,}/gu) ?? []).length >= 2) ?? lines.find(Boolean) ?? 'Объявление с другой площадки';
  const address = text.match(ADDRESS)?.[0];
  return {
    category: category(t),
    title: title.replace(/[\s!.,:;-]+$/, '').slice(0, 120),
    description: text.trim().slice(0, 3000),
    phone: phone(text),
    lost_at: lostAt(t, now),
    district: districtOf({ address: text }),
    address: address ? clean(address).slice(0, 200) : null,
    attrs: validAttrs(extractFromText(text)),
    source: SOURCES.includes(source) && source !== 'lapka' ? source : sourceOf(source_url),
    source_url: source_url || null,
  };
}
