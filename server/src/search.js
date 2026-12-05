// Loose text search: matches by normalized attributes ("рыжий котик" finds an ad with
// species=cat, colors=[ginger]), by word stems, and tolerates one-letter typos.
import { extractFromText, words, stem } from './attrs.js';
import { DISTRICTS } from './catalog.js';

function lev1(a, b) {
  // true when edit distance <= 1
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

export function searchScore(query, ad) {
  const q = extractFromText(query);
  const a = ad.attrs ?? {};
  if (q.species && a.species && q.species !== a.species) return 0;
  let score = 0;
  if (q.species && q.species === a.species) score += 3;
  if (q.colors && a.colors) score += 2 * q.colors.filter((c) => a.colors.includes(c)).length;
  if (q.size != null && a.size != null) score += Math.abs(q.size - a.size) <= 0.5 ? 1 : 0;
  if (q.fur && q.fur === a.fur) score += 1;
  const adWords = words(`${ad.title} ${ad.description} ${ad.address ?? ''} ${DISTRICTS[ad.district]?.name ?? ''}`);
  for (const t of words(query)) {
    const s = stem(t);
    if (adWords.some((w) => w.startsWith(s) || (w.length > 3 && s.startsWith(stem(w))))) score += 1;
    else if (t.length >= 4 && adWords.some((w) => lev1(t, w))) score += 0.7;
  }
  return score;
}
