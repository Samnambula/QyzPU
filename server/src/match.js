// Scores two ads and explains why. Each signal yields 0..1 plus a human-readable reason;
// missing signals (no location, no photo on either side) are skipped and the weights renormalized.
// A photo on one side only counts as neutral (0.5): otherwise leaving the photo out would score higher.
import { cosine } from './ai.js';
import { RU } from './attrs.js';
import { CITIES } from './catalog.js';

// Which category an ad is matched against.
export const COUNTERPART = { lost: 'found', found: 'lost', adopt_wish: 'rehome', rehome: 'adopt_wish' };
export const NOTIFY_THRESHOLD = 0.6;

// Colours that people (and CLIP) confuse count as half a match.
const NEAR = [['ginger', 'cream'], ['gray', 'black'], ['gray', 'white'], ['brown', 'black'], ['brown', 'ginger'], ['tabby', 'gray'], ['tabby', 'brown'], ['tricolor', 'ginger']];
const near = (a, b) => NEAR.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

export function haversineKm(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function colorScore(a = [], b = []) {
  if (!a.length || !b.length) return null;
  let best = 0;
  for (const x of a) for (const y of b) best = Math.max(best, x === y ? 1 : near(x, y) ? 0.5 : 0);
  const same = a.filter((c) => b.includes(c));
  const label = (cs) => cs.map((c) => RU.colors[c]).join(', ');
  return {
    value: best,
    reason: best === 1 ? `окрас совпадает: ${label(same)}`
      : best ? `окрас похож: «${label(a)}» ≈ «${label(b)}»` : `окрас отличается: «${label(a)}» и «${label(b)}»`,
  };
}

function sizeScore(a, b) {
  if (a == null || b == null) return null;
  const value = 1 - Math.abs(a - b) / 2;
  const [la, lb] = [RU.size[a], RU.size[b]];
  return { value, reason: a === b ? `размер совпадает: ${la}` : value >= 0.75 ? `размер близок: «${la}» ≈ «${lb}»` : `размер отличается: «${la}» и «${lb}»` };
}

function photoScore(ea, eb, fromText) {
  if (!ea && !eb) return null; // neither side has a photo: nothing to compare, the pair isn't penalised
  // Only one side has a photo: count it as a neutral photo, so leaving the photo out never beats attaching one.
  if (!ea || !eb) return { value: 0.5, ok: false, reason: 'у одного объявления нет фото — сравнить по фото нельзя' };
  // Raw CLIP cosine: image↔image is ~0.6 for unrelated pets and 0.9+ for the same one;
  // text↔image (a "хочу приютить" description without photo) lives in a lower 0.18–0.32 band.
  const [lo, span] = fromText ? [0.18, 0.14] : [0.6, 0.32];
  const value = Math.min(1, Math.max(0, (cosine(ea, eb) - lo) / span));
  return { value, reason: `${fromText ? 'фото похоже на описание' : 'фото похожи'} на ${Math.round(value * 100)}%` };
}

function placeScore(a, b) {
  if (a.lat == null || b.lat == null) {
    // No point on the map (typical for moved posts), but the cities are known and differ: that's far apart.
    if (a.city && b.city && a.city !== b.city) return { value: 0, reason: `разные города: ${CITIES[a.city] ?? a.city} и ${CITIES[b.city] ?? b.city}` };
    return null;
  }
  const km = haversineKm(a, b);
  const value = km <= 1 ? 1 : Math.max(0, 1 - (km - 1) / 14);
  return { value, reason: km < 1 ? `рядом: ${Math.round(km * 1000)} м` : `расстояние ${km.toFixed(1)} км` };
}

function timeScore(lost, found) {
  if (lost.lost_at == null || found.lost_at == null) return null;
  const days = (found.lost_at - lost.lost_at) / 864e5;
  // Found before it was lost is impossible, allow a day of slack for rough dates.
  const value = days < -1 ? 0 : days <= 3 ? 1 : Math.max(0, 1 - (days - 3) / 27);
  const d = Math.round(Math.abs(days));
  return { value, reason: days < -1 ? 'найден раньше, чем потерян' : d === 0 ? 'в тот же день' : `разница ${d} дн.` };
}

// Breed, age and marks only count when both sides state them: a missing word is not a missing trait.
const PERMANENT_MARKS = new Set(['tag', 'chip', 'heterochromia', 'short_tail', 'limp', 'white_chest', 'white_paws', 'spot']);
const label = (dict, k) => RU[dict]?.[k] ?? k; // Askar adds RU.breed/age/marks; until then show the key

function furScore(a, b) {
  if (!a || !b) return null;
  return a === b ? { value: 1, reason: RU.fur[a] } : { value: 0, reason: `шерсть: ${RU.fur[a]} / ${RU.fur[b]}` };
}

function breedScore(a, b) {
  if (!a || !b || a === 'mixed' || b === 'mixed') return null;
  return a === b ? { value: 1, reason: `порода совпадает: ${label('breed', a)}` }
    : { value: 0, reason: `порода отличается: «${label('breed', a)}» и «${label('breed', b)}»` };
}

function ageScore(a, b) {
  if (!a || !b) return null;
  // A puppy lost a month ago may be described as adult by the finder — differing age is weak evidence against.
  return a === b ? { value: 1, reason: `возраст совпадает: ${label('age', a)}` }
    : { value: 0.3, reason: `возраст: «${label('age', a)}» и «${label('age', b)}»` };
}

function marksScore(a = [], b = []) {
  if (!a.length || !b.length) return null;
  const same = a.filter((m) => b.includes(m));
  const text = (ms) => ms.map((m) => label('marks', m)).join(', ');
  if (same.some((m) => PERMANENT_MARKS.has(m))) return { value: 1, weight: 0.25, reason: `совпадают приметы: ${text(same)}` };
  // Collars and harnesses come off or get swapped, so they are weak evidence either way.
  if (same.length) return { value: 0.7, weight: 0.08, reason: `совпадают приметы: ${text(same)}` };
  return { value: 0.3, weight: 0.08, reason: `приметы разные: «${text(a)}» и «${text(b)}»` };
}

const WEIGHTS = { fur: 0.15, photo: 0.4, color: 0.2, size: 0.1, place: 0.15, time: 0.15, breed: 0.15, age: 0.05 };

/** a = the ad we search for, b = candidate. Returns { score, reasons, signals } or null if species differ. */
export function compare(a, b) {
  const [aa, ba] = [a.attrs ?? {}, b.attrs ?? {}];
  if (aa.species && ba.species && aa.species !== ba.species) return null;
  const adoption = a.category === 'adopt_wish' || b.category === 'adopt_wish';
  const lostAd = a.category === 'lost' ? a : b;
  const parts = {
    fur: furScore(aa.fur, ba.fur),
    photo: photoScore(a.embedding, b.embedding, (a.category === 'adopt_wish' && !a.photo) || (b.category === 'adopt_wish' && !b.photo)),
    color: colorScore(aa.colors, ba.colors),
    size: sizeScore(aa.size, ba.size),
    // A wish to adopt is not about where/when, only how the pet looks.
    place: adoption ? null : placeScore(a, b),
    time: adoption ? null : timeScore(lostAd, lostAd === a ? b : a),
    breed: breedScore(aa.breed, ba.breed),
    age: ageScore(aa.age, ba.age),
    marks: marksScore(aa.marks, ba.marks),
  };
  let sum = 0, weight = 0;
  const reasons = [];
  const signals = [];
  if (aa.species && ba.species) reasons.push({ ok: true, text: `вид: ${RU.species[aa.species]}` });
  for (const [key, p] of Object.entries(parts)) {
    if (!p) continue;
    const w = p.weight ?? WEIGHTS[key];
    sum += w * p.value;
    weight += w;
    const ok = p.ok ?? p.value >= 0.5; // a neutral stand-in (missing photo) is not evidence for the pair
    reasons.push({ ok, text: p.reason });
    signals.push({ key, value: Math.round(p.value * 100) / 100, weight: w, ok, text: p.reason });
  }
  if (!weight) return null;
  let score = sum / weight;
  // Colours the users confirmed and that clearly differ outweigh a vaguely similar photo.
  if (parts.color?.value === 0) score *= 0.7;
  // One signal alone (e.g. only colour) is weak evidence — don't let it reach 100%.
  if (weight - (parts.fur ? WEIGHTS.fur : 0) < 0.3) score *= 0.7;
  return { score: Math.round(score * 100) / 100, reasons, signals };
}

export function rank(ad, candidates, min = 0.35) {
  return candidates
    .map((c) => ({ ad: c, ...compare(ad, c) }))
    .filter((m) => m.score >= min)
    .sort((x, y) => y.score - x.score);
}
