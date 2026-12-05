// Normalized animal attributes (keys: docs/team/CONTRACT.md §2.1): different words ("средний", "небольшой",
// "мысық", "ит") map to one set of keys, so ads written by different people can be compared.

// Stems are matched against word prefixes, which covers Russian endings (рыжий/рыжая/рыжего).
const SPECIES = {
  cat: ['кот', 'кош', 'кис', 'котен', 'котик', 'кошеч'],
  dog: ['соба', 'пес', 'пёс', 'пса', 'псу', 'псом', 'псы', 'псов', 'щен', 'псин', 'собач', 'песик', 'пёсик', 'дворняж', 'терьер', 'кобел', 'кобелё', 'сучк'], // not «сука»: a swear word
  bird: ['птиц', 'попуг', 'голубь', 'голубк', 'канаре', 'птен'],
  rabbit: ['крол', 'хомя', 'морская свин', 'шиншил', 'крыс'],
};
const COLORS = {
  black: ['черн', 'чёрн', 'угольн'],
  white: ['бел', 'белоснежн'],
  gray: ['сер', 'дымчат', 'голуб', 'пепельн'],
  ginger: ['рыж', 'оранжев', 'огненн', 'медн'],
  brown: ['коричнев', 'коричневат', 'шоколадн', 'бур', 'каштанов'],
  cream: ['бежев', 'палев', 'песочн', 'кремов', 'светл', 'золотист'],
  tricolor: ['трехцветн', 'трёхцветн', 'триколор', 'черепахов'],
  tabby: ['полосат', 'тигров', 'мраморн', 'пятнист'],
};
// Colour nouns: "кошечка-черепашка", "калико" — matched as prefixes, without the adjective-ending check.
const COLOR_NOUNS = { tricolor: ['черепаш', 'калико'] }; // черепашка, черепашечка (not черепаха — a turtle)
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
const AGE = {
  young: ['щен', 'котен', 'котят', 'малыш', 'детеныш', 'птенец', 'птенч', 'крольчон', 'крольчат'],
  adult: ['взросл', 'пожил'],
};
// Breed → species; a breed implies the species when the text names none. Order matters: "среднеазиатская
// овчарка" is an alabai, not a shepherd, so alabai is checked first.
export const BREEDS = {
  dog: {
    alabai: ['алабай', 'алабая', 'алабаю', 'алабаем', 'среднеазиатск'],
    husky: ['хаск'],
    shepherd: ['овчар'],
    labrador: ['лабрадор'],
    corgi: ['корги'],
    spitz: ['шпиц', 'померанск'],
    pug: ['мопс'],
    poodle: ['пудел'],
    dachshund: ['такса', 'таксу', 'таксы', 'таксой', 'таксик'], // whole words: "такси" (taxi) is not a dog
    yorkie: ['йорк'],
  },
  cat: {
    british: ['британ'],
    scottish: ['шотланд', 'вислоух', 'скоттиш'],
    siamese: ['сиам'],
    persian: ['персидск'], // not "перс…": Персик is a common cat name
    sphynx: ['сфинкс'],
    maine_coon: ['мейн кун', 'мейнкун'],
  },
};
const MIXED = ['дворняж', 'беспород', 'метис'];
// Typical adult size of a breed on the SIZES scale, used when the text names the breed but not the size.
// Breeds that vary a lot (poodle: toy…standard) and most cats (all about the same size) are left out.
const BREED_SIZE = { yorkie: 0, spitz: 0, pug: 0.5, corgi: 0.5, dachshund: 0.5, husky: 1, labrador: 1.5, shepherd: 2, alabai: 2, maine_coon: 1.5 };
const EXACT_BREED_WORDS = new Set(['такса', 'таксу', 'таксы', 'таксой', 'таксик', 'алабай', 'алабая', 'алабаю', 'алабаем']);

// Kazakh: whole words, not prefixes — short stems like "ит" (dog) would otherwise catch "итог".
// Includes the common case endings of the noun (иті, итім, иттер, …). Adjectives don't decline before a noun.
const KZ = {
  species: {
    cat: ['мысық', 'мысығы', 'мысығым', 'мысықтар', 'мысықты', 'мысықтың', 'мысыққа', 'мысықтан', 'мысықпен', 'мысығымен'],
    dog: ['ит', 'иті', 'итім', 'итті', 'иттер', 'иттің', 'итке', 'иттен', 'итпен', 'итіммен', 'күшік', 'күшігі', 'күшігім', 'күшіктер', 'күшікпен', 'күшігімен'],
  },
  young: ['күшік', 'күшігі', 'күшігім', 'күшіктер', 'күшікпен', 'күшігімен'],
  colors: { black: ['қара'], white: ['ақ'], gray: ['сұр'], ginger: ['сары', 'жирен'], brown: ['қоңыр'] },
};

// Marks (контракт: collar harness tag chip heterochromia white_chest white_paws spot short_tail limp).
// Single-word stems, or [first, second] pairs of neighbouring words in either order ("белая грудка", "хвост купирован").
const MARKS = {
  collar: ['ошейн'],
  harness: ['шлейк'],
  tag: ['жетон', 'адресник', 'медальон'],
  chip: ['чип', 'клейм'],
  heterochromia: ['гетерохром', ['разн', 'глаз'], ['разноцветн', 'глаз']],
  white_chest: [['бел', 'груд'], ['бел', 'галстук'], ['бел', 'манишк']],
  white_paws: [['бел', 'лап'], ['бел', 'носоч'], ['бел', 'носк'], ['бел', 'тапоч']],
  spot: ['=пятно', '=пятном', '=пятна', '=пятнами', 'пятнышк'], // whole words: not "пятнадцать"
  short_tail: [['купирован', 'хвост'], ['коротк', 'хвост'], ['без', 'хвост'], ['нет', 'хвост'], 'куцый', 'бобтейл'],
  limp: ['хрома', 'хромо', 'травм', 'перелом', 'трехлап'],
};
// Colour words describing these don't describe the coat: "рыжий кот с белой грудкой" is ginger, not white.
const NOT_COAT = ['ошейн', 'шлейк', 'поводк', 'жетон', 'адресн', 'глаз', 'груд', 'галстук', 'манишк', 'лап', 'носоч', 'носк', 'тапоч', 'пятн', 'ушк', 'нос', 'хвост'];

export const RU = {
  species: { cat: 'кошка', dog: 'собака', bird: 'птица', rabbit: 'грызун/кролик' },
  colors: { black: 'чёрный', white: 'белый', gray: 'серый', ginger: 'рыжий', brown: 'коричневый', cream: 'бежевый', tricolor: 'трёхцветный', tabby: 'полосатый' },
  size: { 0: 'маленький', 0.5: 'небольшой', 1: 'средний', 1.5: 'крупноватый', 2: 'крупный' },
  fur: { long: 'длинная шерсть', short: 'короткая шерсть' },
  age: { young: 'малыш', adult: 'взрослый' },
  breed: {
    husky: 'хаски', shepherd: 'овчарка', labrador: 'лабрадор', corgi: 'корги', spitz: 'шпиц', pug: 'мопс', poodle: 'пудель',
    dachshund: 'такса', yorkie: 'йоркширский терьер', alabai: 'алабай', british: 'британская', scottish: 'шотландская',
    siamese: 'сиамская', persian: 'персидская', sphynx: 'сфинкс', maine_coon: 'мейн-кун', mixed: 'беспородный',
  },
  marks: {
    collar: 'ошейник', harness: 'шлейка', tag: 'жетон/адресник', chip: 'чип/клеймо', heterochromia: 'разные глаза',
    white_chest: 'белая грудка', white_paws: 'белые лапки', spot: 'заметное пятно', short_tail: 'короткий хвост', limp: 'хромает',
  },
};
const EN = {
  colors: { black: 'black', white: 'white', gray: 'gray', ginger: 'ginger', brown: 'brown', cream: 'cream', tricolor: 'tricolor', tabby: 'tabby' },
  size: { 0: 'tiny', 0.5: 'small', 1: 'medium-sized', 1.5: 'large', 2: 'big' },
  fur: { long: 'long-haired fluffy', short: 'short-haired' },
  young: { cat: 'kitten', dog: 'puppy', bird: 'chick', rabbit: 'baby rabbit' },
  breed: {
    husky: 'husky', shepherd: 'German shepherd', labrador: 'labrador', corgi: 'corgi', spitz: 'spitz', pug: 'pug', poodle: 'poodle',
    dachshund: 'dachshund', yorkie: 'yorkshire terrier', alabai: 'central asian shepherd', british: 'british shorthair',
    scottish: 'scottish fold', siamese: 'siamese', persian: 'persian', sphynx: 'sphynx', maine_coon: 'maine coon', mixed: 'mixed-breed',
  },
};

// Kazakh letters (әғқңөұүһі) are part of words; without them "мысық" would be cut into pieces.
export const words = (text = '') => text.toLowerCase().replace(/ё/g, 'е').match(/[a-zа-яәғқңөұүһі0-9]+/g) ?? [];
const norm = (s) => s.replace(/ё/g, 'е');
const starts = (w, stems) => stems.some((s) => w.startsWith(norm(s)));

function hits(ws, stems) {
  const joined = ws.join(' ');
  return stems.some((s) => (s.includes(' ') ? joined.includes(norm(s)) : ws.some((w) => w.startsWith(norm(s)))));
}

// Colour stems must be followed by an adjective ending, so "сер" matches "серая" but not "сердце"/"серьги".
const ADJ_END = /^(еньк|оват|еват|ист)?(ый|ий|ая|яя|ое|ее|ые|ие|ого|его|ой|ей|ую|юю|ым|им|ых|их|ому|ему|ыми|ими|ою|ь|о|е|)$/; // "о|е": compound colours like "чёрно-белый"
function colorHit(ws, i, stems) {
  const w = ws[i];
  if (!stems.some((s) => w.startsWith(norm(s)) && ADJ_END.test(w.slice(norm(s).length)))) return false;
  // "чёрно-белый" is split into "черно" + "белый": look past compound halves to the noun they describe.
  let j = i + 1;
  while (j < ws.length && /о$/.test(ws[j - 1]) && j - i < 3 && Object.values(COLORS).flat().some((s) => ws[j].startsWith(norm(s)))) j++;
  return !(ws[j] && starts(ws[j], NOT_COAT));
}

// "=word" means the whole word, anything else is a prefix.
// "без ошейника", "не чипирован", "ошейника нет", "без жетона и ошейника": the mark is absent, not present.
const NEG = new Set(['без', 'не', 'нет', 'ни']);
function negated(ws, i) {
  if (NEG.has(ws[i - 1])) return true;
  if (['и', 'или', 'ни'].includes(ws[i - 1]) && [ws[i - 2], ws[i - 3]].some((w) => NEG.has(w))) return true; // "без жетона и ошейника"
  return ws[i + 1] === 'нет' || (ws[i + 2] === 'нет' && !NEG.has(ws[i + 1]));
}

/** Word positions where a mark pattern matches and isn't negated. */
function markHit(ws, pattern) {
  if (typeof pattern === 'string') {
    const hit = (w) => (pattern[0] === '=' ? w === pattern.slice(1) : w.startsWith(norm(pattern)));
    return ws.some((w, i) => hit(w) && !negated(ws, i));
  }
  const [a, b] = pattern;
  // "без хвоста" / "нет хвоста" is the short_tail mark itself, so a pair that starts with a negation isn't negated.
  const isNeg = NEG.has(a);
  return ws.some((w, i) => {
    const next = ws[i + 1];
    if (!next) return false;
    if (w.startsWith(a) && next.startsWith(b)) return isNeg || !negated(ws, i);
    if (w.startsWith(b) && next.startsWith(a)) return isNeg || !negated(ws, i);
    return false;
  });
}

function breedOf(ws) {
  const joined = ws.join(' ');
  for (const [species, breeds] of Object.entries(BREEDS)) {
    for (const [breed, stems] of Object.entries(breeds)) {
      const hit = stems.some((s) => (s.includes(' ') ? joined.includes(s)
        : EXACT_BREED_WORDS.has(s) ? ws.includes(s) : ws.some((w) => w.startsWith(norm(s)))));
      if (hit) return { species, breed };
    }
  }
  return null;
}

/** Age in numbers: "3 мес" → young, "2 года" → adult. */
function ageFromNumbers(text) {
  const m = text.toLowerCase().match(/(\d{1,2})\s*(мес|год|лет|ай|жас)/);
  if (!m) return null;
  if (m[2] === 'мес' || m[2] === 'ай') return +m[1] < 12 ? 'young' : 'adult';
  return +m[1] >= 1 ? 'adult' : 'young';
}

// Words that start like a species stem but aren't animals: "который" (кот), "кошелёк" (кош), "кисть" (кис).
const NOT_SPECIES = ['котор', 'кошел', 'кист', 'кисел'];
// An animal after these words is a companion or a comparison, not the subject: "ладит с кошками", "кот как хаски".
const NOT_SUBJECT = new Set(['с', 'со', 'к', 'ко', 'от', 'без', 'как']);

/** Species of the ad: the earliest animal word in the text, skipping ones after NOT_SUBJECT words. */
const speciesOfWord = (w) => (starts(w, NOT_SPECIES) ? undefined
  : Object.keys(SPECIES).find((k) => starts(w, SPECIES[k])) ?? Object.keys(KZ.species).find((k) => KZ.species[k].includes(w)));

function mainSpecies(ws) {
  for (const [i, w] of ws.entries()) {
    const sp = !NOT_SUBJECT.has(ws[i - 1]) && speciesOfWord(w);
    if (sp) return sp;
  }
  // The only animal is inside such a phrase ("потерялся с собакой"): then it is the one.
  for (const w of ws) {
    const sp = speciesOfWord(w);
    if (sp) return sp;
  }
  // Two-word stems ("морская свинка") can't be matched word by word.
  return Object.keys(SPECIES).find((k) => SPECIES[k].some((st) => st.includes(' ') && ws.join(' ').includes(norm(st))));
}

/**
 * "похож на маленькую собачку", "как маленький кот", "размером с кошку": words in such a phrase describe the
 * other animal, so they don't give the size when that animal isn't the ad's species.
 */
function comparison(ws, species) {
  const skip = new Set();
  let asCat = false;
  ws.forEach((w, t) => {
    const start = w.startsWith('похож') ? (ws[t + 1] === 'на' ? t + 2 : t + 1)
      : w === 'как' ? t + 1
        : w.startsWith('размер') && (ws[t + 1] === 'с' || ws[t + 1] === 'со') ? t + 2 : -1;
    if (start < 0) return;
    const phrase = ws.slice(start, start + 3).map((x, j) => [start + j, x]);
    const other = phrase.find(([, x]) => { const sp = speciesOfWord(x); return sp && sp !== species; });
    if (!other) return;
    for (const [j] of phrase) if (j <= other[0]) skip.add(j);
    if (w.startsWith('размер') && speciesOfWord(other[1]) === 'cat') asCat = true;
  });
  return { skip, asCat };
}

export function extractFromText(text = '') {
  const ws = words(text);
  const attrs = {};
  const breedHit = breedOf(ws);
  const species = mainSpecies(ws) ?? breedHit?.species;
  if (species) attrs.species = species;

  const colors = Object.keys(COLORS).filter((k) => ws.some((_, i) => colorHit(ws, i, COLORS[k]))
    || ws.some((w) => (KZ.colors[k] ?? []).includes(w))
    || ws.some((w) => starts(w, COLOR_NOUNS[k] ?? [])));
  if (colors.length) attrs.colors = colors;
  const cmp = comparison(ws, species);
  const sizeWords = ws.filter((w, i) => !w.startsWith('среднеазиат') && !cmp.skip.has(i)); // a breed, not a size
  const size = SIZES.find(([, stems]) => hits(sizeWords, stems));
  if (size) attrs.size = size[0];
  else if (cmp.asCat) attrs.size = 0.5; // "размером с кошку" — a small dog
  const fur = Object.keys(FUR).find((k) => hits(ws, FUR[k]));
  if (fur) attrs.fur = fur;

  const age = Object.keys(AGE).find((k) => hits(ws, AGE[k])) ?? (ws.some((w) => KZ.young.includes(w)) ? 'young' : null) ?? ageFromNumbers(text);
  if (age) attrs.age = age;
  // A breed of another species ("кот как хаски") is dropped rather than overriding the species.
  if (breedHit && breedHit.species === attrs.species) attrs.breed = breedHit.breed;
  else if (!breedHit && hits(ws, MIXED) && attrs.species) attrs.breed = 'mixed';
  // A husky is medium-sized even if nobody wrote it; a husky puppy isn't, so no guess for the young.
  if (attrs.size == null && attrs.age !== 'young' && BREED_SIZE[attrs.breed] != null) attrs.size = BREED_SIZE[attrs.breed];
  const marks = Object.keys(MARKS).filter((k) => MARKS[k].some((p) => markHit(ws, p)));
  if (marks.length) attrs.marks = marks;
  return attrs;
}

/** Text wins over the photo (the user wrote it on purpose, CLIP only guesses); marks from both are kept. */
export function mergeAttrs(fromText, fromImage = {}) {
  const merged = { ...fromImage, ...fromText };
  const marks = [...new Set([...(fromImage.marks ?? []), ...(fromText.marks ?? [])])];
  if (marks.length) merged.marks = marks;
  // The photo's breed guess belongs to the photo's species; drop it if the text names another species.
  if (merged.breed && merged.breed !== 'mixed' && merged.species && !BREEDS[merged.species]?.[merged.breed]) delete merged.breed;
  return merged;
}

/** English CLIP prompt from attributes, for text→photo matching. */
export function describeEn(a) {
  const noun = a.age === 'young' ? EN.young[a.species] : null;
  const breed = a.breed && a.breed !== 'mixed' ? EN.breed[a.breed] : null;
  const parts = [EN.size[a.size], (a.colors ?? []).map((c) => EN.colors[c]).join(' and '), EN.fur[a.fur], breed, noun ?? a.species ?? 'pet'];
  const collar = a.marks?.includes('collar') ? ' wearing a collar' : '';
  return `a photo of a ${parts.filter(Boolean).join(' ')}${collar}`;
}

/** Search tokens for a query: canonical attributes + word stems. */
export function stem(w) {
  return w.length > 5 ? w.slice(0, w.length > 7 ? -2 : -1) : w;
}

/** Only contract keys and values are stored (used by the ads routes before saving). */
export function validAttrs(a = {}) {
  const out = {};
  if (Object.hasOwn(SPECIES, a.species)) out.species = a.species;
  if (Array.isArray(a.colors)) {
    const colors = [...new Set(a.colors.filter((c) => Object.hasOwn(COLORS, c)))].slice(0, 4);
    if (colors.length) out.colors = colors;
  }
  if ([0, 0.5, 1, 1.5, 2].includes(a.size)) out.size = a.size;
  if (['long', 'short'].includes(a.fur)) out.fur = a.fur;
  if (['young', 'adult'].includes(a.age)) out.age = a.age;
  const breedSpecies = Object.keys(BREEDS).find((sp) => Object.hasOwn(BREEDS[sp], a.breed));
  if (a.breed === 'mixed' || (breedSpecies && (!out.species || out.species === breedSpecies))) out.breed = a.breed;
  if (Array.isArray(a.marks)) {
    const marks = [...new Set(a.marks.filter((m) => Object.hasOwn(MARKS, m)))];
    if (marks.length) out.marks = marks;
  }
  return out;
}
