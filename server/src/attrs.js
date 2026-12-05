// Normalized animal attributes: different words ("средний", "небольшой") map to one scale,
// so ads written by different people can be compared.

// Stems are matched against word prefixes, which covers Russian endings (рыжий/рыжая/рыжего).
const SPECIES = {
  cat: ['кот', 'кош', 'кис', 'котен', 'котик', 'кошеч'],
  dog: ['соба', 'пес', 'пёс', 'пса', 'псу', 'псом', 'псы', 'псов', 'щен', 'псин', 'собач', 'песик', 'пёсик', 'хаск', 'овчар', 'терьер', 'такс', 'шпиц', 'лабрад', 'алабай', 'дворняж', 'корги', 'пудел', 'мопс'],
  bird: ['птиц', 'попуг', 'голубь', 'голубк', 'канаре'],
  rabbit: ['крол', 'хомя', 'морская свин', 'шиншил', 'крыс'],
};
const COLORS = {
  black: ['черн', 'чёрн', 'угольн'],
  white: ['бел', 'белоснежн'],
  gray: ['сер', 'дымчат', 'голуб', 'пепельн'],
  ginger: ['рыж', 'оранжев', 'огненн', 'медн'],
  brown: ['коричнев', 'шоколадн', 'бур', 'каштанов'],
  cream: ['бежев', 'палев', 'песочн', 'кремов', 'светл', 'золотист'],
  tricolor: ['трехцветн', 'трёхцветн', 'триколор', 'черепахов'],
  tabby: ['полосат', 'тигров', 'мраморн', 'пятнист'],
};
// Ordinal scale: neighbouring words count as a partial match instead of a miss.
const SIZES = [
  [0, ['крошечн', 'миниатюр', 'карликов', 'кроха', 'малыш', 'маленьк', 'мелк']],
  [0.5, ['небольш', 'некрупн', 'компактн']],
  [1, ['средн']],
  [1.5, ['крупноват', 'довольно больш']],
  [2, ['крупн', 'больш', 'огромн', 'здоров']],
];
const FUR = {
  long: ['пушист', 'длинношерст', 'лохмат', 'мохнат', 'длинная шерсть'],
  short: ['гладкошерст', 'короткошерст', 'короткая шерсть', 'лысый', 'сфинкс'],
};

export const RU = {
  species: { cat: 'кошка', dog: 'собака', bird: 'птица', rabbit: 'грызун/кролик' },
  colors: { black: 'чёрный', white: 'белый', gray: 'серый', ginger: 'рыжий', brown: 'коричневый', cream: 'бежевый', tricolor: 'трёхцветный', tabby: 'полосатый' },
  size: { 0: 'маленький', 0.5: 'небольшой', 1: 'средний', 1.5: 'крупноватый', 2: 'крупный' },
  fur: { long: 'длинная шерсть', short: 'короткая шерсть' },
};
const EN = {
  colors: { black: 'black', white: 'white', gray: 'gray', ginger: 'ginger', brown: 'brown', cream: 'cream', tricolor: 'tricolor', tabby: 'tabby' },
  size: { 0: 'tiny', 0.5: 'small', 1: 'medium-sized', 1.5: 'large', 2: 'big' },
  fur: { long: 'long-haired fluffy', short: 'short-haired' },
};

export const words = (text = '') => text.toLowerCase().replace(/ё/g, 'е').match(/[a-zа-я0-9]+/g) ?? [];
const norm = (s) => s.replace(/ё/g, 'е');

function hits(text, stems) {
  const ws = words(text);
  const joined = ws.join(' ');
  return stems.some((s) => (s.includes(' ') ? joined.includes(norm(s)) : ws.some((w) => w.startsWith(norm(s)))));
}

// Colour stems must be followed by an adjective ending, so "сер" matches "серая" but not "сердце"/"серьги".
const ADJ_END = /^(еньк|оват|ист)?(ый|ий|ая|яя|ое|ее|ые|ие|ого|его|ой|ей|ую|юю|ым|им|ых|их|ому|ему|ыми|ими|ою|ь|о|е|)$/; // "о|е": compound colours like "чёрно-белый"
function colorHits(text, stems) {
  return words(text).some((w) => stems.some((s) => w.startsWith(norm(s)) && ADJ_END.test(w.slice(norm(s).length))));
}

export function extractFromText(text = '') {
  const attrs = {};
  const species = Object.keys(SPECIES).find((k) => hits(text, SPECIES[k]));
  if (species) attrs.species = species;
  const colors = Object.keys(COLORS).filter((k) => colorHits(text, COLORS[k]));
  if (colors.length) attrs.colors = colors;
  const size = SIZES.find(([, stems]) => hits(text, stems));
  if (size) attrs.size = size[0];
  const fur = Object.keys(FUR).find((k) => hits(text, FUR[k]));
  if (fur) attrs.fur = fur;
  return attrs;
}

/** Text wins over the photo: the user wrote it on purpose, CLIP only guesses. */
export const mergeAttrs = (fromText, fromImage = {}) => ({ ...fromImage, ...fromText });

/** English CLIP prompt from attributes, for text→photo matching. */
export function describeEn(a) {
  const parts = [EN.size[a.size], (a.colors ?? []).map((c) => EN.colors[c]).join(' and '), EN.fur[a.fur], a.species ?? 'pet'];
  return `a photo of a ${parts.filter(Boolean).join(' ')}`;
}

/** Search tokens for a query: canonical attributes + word stems. */
export function stem(w) {
  return w.length > 5 ? w.slice(0, w.length > 7 ? -2 : -1) : w;
}

/** Only known attribute keys and values are stored (used by the ads routes before saving). */
export function validAttrs(a = {}) {
  const out = {};
  if (['cat', 'dog', 'bird', 'rabbit'].includes(a.species)) out.species = a.species;
  if (Array.isArray(a.colors)) out.colors = a.colors.filter((c) => typeof c === 'string').slice(0, 4);
  if ([0, 0.5, 1, 1.5, 2].includes(a.size)) out.size = a.size;
  if (['long', 'short'].includes(a.fur)) out.fur = a.fur;
  return out;
}
