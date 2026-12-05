// Scores two ads and explains why. Each signal yields 0..1 plus a human-readable reason;
// missing signals (no photo, no location) are skipped and the weights renormalized.
import { cosine } from './ai.js';
import { RU } from './attrs.js';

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
  if (!ea || !eb) return null;
  // Raw CLIP cosine: image↔image is ~0.6 for unrelated pets and 0.9+ for the same one;
  // text↔image (a "хочу приютить" description without photo) lives in a lower 0.18–0.32 band.
  const [lo, span] = fromText ? [0.18, 0.14] : [0.6, 0.32];
  const value = Math.min(1, Math.max(0, (cosine(ea, eb) - lo) / span));
  return { value, reason: `${fromText ? 'фото похоже на описание' : 'фото похожи'} на ${Math.round(value * 100)}%` };
}

function placeScore(a, b) {
  if (a.lat == null || b.lat == null) return null;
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

const WEIGHTS = { photo: 0.4, color: 0.2, size: 0.1, place: 0.15, time: 0.15 };

/** a = the ad we search for, b = candidate. Returns { score, reasons } or null if species differ. */
export function compare(a, b) {
  const [aa, ba] = [a.attrs ?? {}, b.attrs ?? {}];
  if (aa.species && ba.species && aa.species !== ba.species) return null;
  const adoption = a.category === 'adopt_wish' || b.category === 'adopt_wish';
  const lostAd = a.category === 'lost' ? a : b;
  const parts = {
    photo: photoScore(a.embedding, b.embedding, (a.category === 'adopt_wish' && !a.photo) || (b.category === 'adopt_wish' && !b.photo)),
    color: colorScore(aa.colors, ba.colors),
    size: sizeScore(aa.size, ba.size),
    // A wish to adopt is not about where/when, only how the pet looks.
    place: adoption ? null : placeScore(a, b),
    time: adoption ? null : timeScore(lostAd, lostAd === a ? b : a),
  };
  let sum = 0, weight = 0;
  const reasons = [];
  if (aa.species && ba.species) reasons.push({ ok: true, text: `вид: ${RU.species[aa.species]}` });
  if (aa.fur && ba.fur) reasons.push({ ok: aa.fur === ba.fur, text: aa.fur === ba.fur ? RU.fur[aa.fur] : `шерсть: ${RU.fur[aa.fur]} / ${RU.fur[ba.fur]}` });
  for (const [k, p] of Object.entries(parts)) {
    if (!p) continue;
    sum += WEIGHTS[k] * p.value;
    weight += WEIGHTS[k];
    reasons.push({ ok: p.value >= 0.5, text: p.reason });
  }
  if (!weight) return null;
  let score = sum / weight;
  if (aa.fur && ba.fur && aa.fur !== ba.fur) score *= 0.85;
  // Colours the users confirmed and that clearly differ outweigh a vaguely similar photo.
  if (parts.color?.value === 0) score *= 0.7;
  // One signal alone (e.g. only colour) is weak evidence — don't let it reach 100%.
  if (weight < 0.3) score *= 0.7;
  return { score: Math.round(score * 100) / 100, reasons };
}

export function rank(ad, candidates, min = 0.35) {
  return candidates
    .map((c) => ({ ad: c, ...compare(ad, c) }))
    .filter((m) => m.score >= min)
    .sort((x, y) => y.score - x.score);
}
