// Recognition (owner: Askar, docs/team/01-askar.md): photo + text → attributes, and embeddings for matching.
import express from 'express';
import { join } from 'node:path';
import { analyzeImage, textEmbeddings } from '../ai.js';
import { describeEn, extractFromText, mergeAttrs } from '../attrs.js';
import { CATEGORIES, str, upload, UPLOADS } from '../common.js';

export const recognitionRouter = express.Router();

// Russian needs gender and case agreement: "Пропала рыжая кошка", "Хочу приютить рыжего котёнка".
// [nominative, accusative (animate), gender]
const NOUNS = {
  cat: ['кошка', 'кошку', 'f'], dog: ['собака', 'собаку', 'f'], bird: ['птица', 'птицу', 'f'], rabbit: ['кролик', 'кролика', 'm'],
  pet: ['питомец', 'питомца', 'm'],
};
const YOUNG_NOUNS = { cat: ['котёнок', 'котёнка', 'm'], dog: ['щенок', 'щенка', 'm'], bird: ['птенец', 'птенца', 'm'], rabbit: ['крольчонок', 'крольчонка', 'm'] };
const BREED_NOUNS = {
  husky: ['хаски', 'хаски', 'm'], shepherd: ['овчарка', 'овчарку', 'f'], labrador: ['лабрадор', 'лабрадора', 'm'], corgi: ['корги', 'корги', 'm'],
  spitz: ['шпиц', 'шпица', 'm'], pug: ['мопс', 'мопса', 'm'], poodle: ['пудель', 'пуделя', 'm'], dachshund: ['такса', 'таксу', 'f'],
  yorkie: ['йорк', 'йорка', 'm'], alabai: ['алабай', 'алабая', 'm'], sphynx: ['сфинкс', 'сфинкса', 'm'], maine_coon: ['мейн-кун', 'мейн-куна', 'm'],
  // Cat breeds that are adjectives in Russian: "британская кошка".
  british: ['британская кошка', 'британскую кошку', 'f'], scottish: ['шотландская кошка', 'шотландскую кошку', 'f'],
  siamese: ['сиамская кошка', 'сиамскую кошку', 'f'], persian: ['персидская кошка', 'персидскую кошку', 'f'],
};
// colour: [masc nom, fem nom, masc acc animate, fem acc]
const COLOR_FORMS = {
  black: ['чёрный', 'чёрная', 'чёрного', 'чёрную'], white: ['белый', 'белая', 'белого', 'белую'], gray: ['серый', 'серая', 'серого', 'серую'],
  ginger: ['рыжий', 'рыжая', 'рыжего', 'рыжую'], brown: ['коричневый', 'коричневая', 'коричневого', 'коричневую'],
  cream: ['бежевый', 'бежевая', 'бежевого', 'бежевую'], tricolor: ['трёхцветный', 'трёхцветная', 'трёхцветного', 'трёхцветную'],
  tabby: ['полосатый', 'полосатая', 'полосатого', 'полосатую'],
};
const VERB = { lost: ['Пропал', 'Пропала'], found: ['Найден', 'Найдена'] };

/** Short ad title from category and attributes, or null when there's nothing to say. */
export function titleSuggestion(category, a = {}) {
  const color = a.colors?.[0];
  const breed = a.breed && a.breed !== 'mixed' && a.age !== 'young' ? BREED_NOUNS[a.breed] : null;
  if (!a.species && !color && !breed) return null;
  const [nom, acc, gender] = breed ?? (a.age === 'young' ? YOUNG_NOUNS[a.species] : null) ?? NOUNS[a.species ?? 'pet'];
  const accusative = category === 'adopt_wish';
  const adj = color ? COLOR_FORMS[color][(accusative ? 2 : 0) + (gender === 'f' ? 1 : 0)] : null;
  const phrase = [adj, accusative ? acc : nom].filter(Boolean).join(' ');
  const collar = a.marks?.includes('collar') && (category === 'lost' || category === 'found') ? ' в ошейнике' : '';
  const title = VERB[category] ? `${VERB[category][gender === 'f' ? 1 : 0]} ${phrase}${collar}`
    : category === 'rehome' ? `Ищет дом ${phrase}`
      : category === 'adopt_wish' ? `Хочу приютить ${phrase}`
        : `${phrase}${collar}`;
  return title[0].toUpperCase() + title.slice(1);
}

/** Where each attribute came from: the photo, the text, or both. */
function sourcesOf(attrs, fromText, fromImage) {
  return Object.fromEntries(Object.keys(attrs).map((k) => {
    const t = fromText[k] !== undefined;
    const p = fromImage[k] !== undefined;
    return [k, t && p ? 'both' : t ? 'text' : 'photo'];
  }));
}

/** Photo + text → suggested attributes the user then confirms or corrects (contract §4.2). */
recognitionRouter.post('/analyze', upload.single('photo'), async (req, res) => {
  const text = str(req.body.text, 3000, 'Текст') ?? '';
  const category = CATEGORIES.includes(req.body.category) ? req.body.category : null;
  const fromText = extractFromText(text);
  const image = req.file ? await analyzeImage(req.file.path) : null; // null without a photo or without the model
  const fromImage = image?.attrs ?? {};
  const attrs = mergeAttrs(fromText, fromImage);
  res.json({
    photo: req.file?.filename ?? null,
    attrs,
    fromText,
    fromImage,
    confidence: image?.confidence ?? {},
    sources: sourcesOf(attrs, fromText, fromImage),
    title_suggestion: titleSuggestion(category, attrs),
  });
});

export async function embeddingFor(ad) {
  if (ad.photo) return (await analyzeImage(join(UPLOADS, ad.photo)))?.embedding ?? null;
  // No photo (typical for "хочу приютить"): describe the dream pet in words and match it against photos.
  if (ad.category === 'adopt_wish') return (await textEmbeddings([describeEn(ad.attrs)]).catch(() => null))?.[0] ?? null;
  return null;
}
