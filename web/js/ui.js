import {
  api, ATTR, attrsText, ago, BREEDS_BY_SPECIES, CATEGORY, CITIES, CITY_REGIONS, DECISION_LABELS, DISTRICT, isExternal, money, photoUrl, safeUrl, SOURCE,
} from './api.js';

/**
 * <select> of the 90 cities grouped by region. `byName` stores the city's name (the profile keeps names), otherwise its key;
 * `empty` adds a first option with no value («Все города» in filters, «Не указан» in forms).
 */
export const citySelect = (name, value, { empty, byName = false } = {}) => html`<select name="${name}" aria-label="Город">
  ${empty ? html`<option value="">${empty}</option>` : ''}
  ${CITY_REGIONS.map(([region, cities]) => html`<optgroup label="${region}">${Object.entries(cities).map(([k, n]) => {
    const v = byName ? n : k;
    return html`<option value="${v}" ${v === value ? 'selected' : ''}>${n}</option>`;
  })}</optgroup>`)}
</select>`;

// shortcut: city centres come from OpenStreetMap's Nominatim (only the city name is sent, at most once per city per page
// load); fine for a few users, move to stored coordinates of the 90 cities if the site gets busy.
const centres = {};
/** Centre of a city for the map, or null if the geocoder can't be reached. */
export function cityCentre(key) {
  if (!CITIES[key]) return Promise.resolve(null);
  centres[key] ??= fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=kz&city=${encodeURIComponent(CITIES[key])}`)
    .then((r) => r.json()).then(([p]) => (p ? { lat: Number(p.lat), lng: Number(p.lon) } : null)).catch(() => null);
  return centres[key];
}

// Every interpolated value is escaped unless it is itself html``: user text never becomes markup.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const part = (v) => (v instanceof Html ? v.s : Array.isArray(v) ? v.map(part).join('') : v == null || v === false ? '' : esc(v));
export const html = (strs, ...vals) => new Html(strs.reduce((out, s, i) => out + s + (i < vals.length ? part(vals[i]) : ''), ''));

// Line icons (24×24, stroke = currentColor) instead of emoji.
const ICONS = {
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  clip: '<path d="m21.4 11-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l8-8"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
};
export const icon = (name) => html([`<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`]);

// Through html`` so an array of cards joins without String(array)'s commas.
export const render = (root, tpl) => { root.innerHTML = String(html`${tpl}`); };

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function toast(text, bad = false) {
  const t = Object.assign(document.createElement('div'), { className: `toast${bad ? ' bad' : ''}`, textContent: text });
  document.body.append(t);
  setTimeout(() => t.remove(), 4000);
}

/** Runs an action, shows its error as a toast; returns the result or undefined. */
export async function attempt(fn) {
  try { return await fn(); } catch (e) { toast(e.message, true); }
}

export const badge = (category) => html`<span class="badge" style="background:${CATEGORY[category].color}">${CATEGORY[category].short}</span>`;

/** «OLX», «Telegram»… on ads moved here from another platform. */
export const sourceBadge = (source) => {
  const p = SOURCE[source] ?? SOURCE.other;
  return html`<span class="src-badge" style="color:${p.color};border-color:${p.color}">${p.short}</span>`;
};

export function adCard(ad, right = '') {
  const attrs = attrsText(ad.attrs);
  const place = [CITIES[ad.city], (ad.district && DISTRICT[ad.district]?.short) || ad.address].filter(Boolean).join(', ');
  return html`<a class="card ad-card${ad.status === 'closed' ? ' closed' : ''}" href="#/ad/${ad.id}">
    ${ad.photo ? html`<img src="${photoUrl(ad.photo)}" alt="" loading="lazy">` : html`<div class="noimg">Нет фото</div>`}
    <div class="ad-body">
      <b class="ad-title">${ad.title}</b>
      <div class="row wrap">${badge(ad.category)}${isExternal(ad) ? sourceBadge(ad.source) : ''}${ad.status === 'closed' ? html`<span class="muted">закрыто</span>` : ''}<span class="grow"></span>${right}</div>
      ${ad.description ? html`<p class="ad-desc">${ad.description}</p>` : ''}
      ${attrs ? html`<span class="muted">${attrs}</span>` : ''}
      ${ad.reward ? html`<span class="reward">Награда ${money(ad.reward)}</span>` : ''}
      <span class="muted small">${[place, ago(ad.lost_at ?? ad.created_at)].filter(Boolean).join(' · ')}</span>
    </div>
  </a>`;
}

/** What the other side's «yes» means to the viewer, by the viewer's own ad (as mobile MatchDecision). */
const OTHER_CONFIRMED = {
  lost: 'Нашедший считает, что это ваш питомец',
  found: 'Хозяин считает, что это его питомец',
  adopt_wish: 'Хозяин питомца готов отдать его вам',
  rehome: 'Этот человек хочет приютить вашего питомца',
};

/** A suggested ad with the reasons it matched; buttons get data-decide="confirmed|rejected" data-id. */
export function matchCard({ ad, score, reasons, signals, match, ownCategory }) {
  const pct = Math.round(score * 100);
  const labels = ownCategory && DECISION_LABELS[ownCategory];
  const why = signals?.length
    ? [...signals].sort((x, y) => y.weight - x.weight).map((s) => html`<li class="${s.ok ? '' : 'bad'}">
        <span class="meter"><i style="width:${Math.round(s.value * 100)}%"></i></span>${s.text}</li>`)
    : reasons.map((r) => html`<li class="${r.ok ? '' : 'bad'}">${r.ok ? '✓' : '✗'} ${r.text}</li>`);
  // Both ads are the viewer's (their own ad + a post they imported): confirming gives the post's contact.
  const own = match?.mine && match.other && match.other.user_id === match.mine.user_id;
  return html`<div class="match">
    ${adCard(ad, html`<b class="pct ${pct >= 70 ? 'ok' : ''}">${pct}%</b>`)}
    ${match?.other_status === 'confirmed' && ownCategory ? html`<div class="other-yes">${OTHER_CONFIRMED[ownCategory]}</div>` : ''}
    <div class="why"><span class="muted">Почему похоже:</span><ul>${why}</ul></div>
    ${match && labels ? html`<div class="row">
      <button class="btn ghost" data-decide="rejected" data-id="${match.id}">${labels.reject}</button>
      <button class="btn ok" data-decide="confirmed" data-id="${match.id}" data-own="${own ? 1 : ''}">${match.status === 'confirmed' ? 'Вы подтвердили · написать' : labels.accept}</button>
    </div>` : ''}
  </div>`;
}

/** Wires decision buttons inside root. A confirmed Lapka pair opens the chat, an external one shows the contact. */
export function bindDecisions(root, onChanged) {
  for (const b of $$('[data-decide]', root)) {
    b.onclick = async () => {
      b.disabled = true;
      const r = await attempt(() => api(`/matches/${b.dataset.id}`, { body: { status: b.dataset.decide } }));
      if (r?.chat_id) location.hash = `#/chats/${r.chat_id}`;
      else if (r?.contact) {
        const c = r.contact;
        const head = b.dataset.own ? 'Оба объявления ваши. Свяжитесь с автором поста по телефону или ссылке.'
          : `Автор объявления не пользуется Лапкой — свяжитесь напрямую (${SOURCE[c.source]?.short ?? c.source}).`;
        alert([head, c.phone, safeUrl(c.source_url)].filter(Boolean).join('\n'));
      }
      if (r) onChanged();
      b.disabled = false;
    };
  }
}

export function chips(name, options, value, multi = false) {
  const on = (k) => (multi ? (value ?? []).map(String).includes(k) : String(value) === k);
  // Integer-like keys ("0", "1") come before "0.5" in object order, so numeric options are sorted back.
  const entries = Object.entries(options).sort(([a], [b]) => (isNaN(a) || isNaN(b) ? 0 : a - b));
  return html`<div class="chips" data-chips="${name}" data-multi="${multi ? 1 : ''}">${entries.map(([k, label]) =>
    html`<button type="button" class="chip${on(k) ? ' on' : ''}" data-v="${k}" aria-pressed="${on(k)}">${label}</button>`)}</div>`;
}

/** Click on a chip: single chips toggle off when pressed again. Reads values back with chipValue(). */
export function bindChips(root, onChange) {
  // root is either one chips box or a container of several
  for (const box of root.matches('[data-chips]') ? [root] : $$('[data-chips]', root)) {
    box.onclick = (e) => {
      const b = e.target.closest('.chip');
      if (!b) return;
      if (!box.dataset.multi) for (const o of $$('.chip', box)) if (o !== b) o.classList.remove('on');
      b.classList.toggle('on');
      onChange?.(box.dataset.chips);
    };
  }
}

export function chipValue(root, name, numeric = false) {
  const box = $(`[data-chips="${name}"]`, root);
  const vals = $$('.chip.on', box).map((b) => (numeric ? Number(b.dataset.v) : b.dataset.v));
  return box.dataset.multi ? vals : vals[0];
}

// --- attributes: editor with recognition hints (mobile AttrEditor + RecognitionSummary) ---
const UNSURE = 0.5;
const HINT_NAMES = { species: 'вид', colors: 'окрас', fur: 'шерсть', age: 'возраст', breed: 'порода', marks: 'приметы', size: 'размер' };

/** "по фото · 87%" / "из текста" next to a section title; "проверьте" when the photo guess is weak. */
function attrTitle(title, k, hints) {
  const source = hints?.sources?.[k];
  const conf = hints?.confidence?.[k];
  const fromPhoto = source === 'photo' || source === 'both';
  const unsure = fromPhoto && source !== 'both' && conf != null && conf < UNSURE;
  const note = !source ? '' : source === 'text' ? 'из текста'
    : `${source === 'both' ? 'фото + текст' : 'по фото'}${conf != null ? ` · ${Math.round(conf * 100)}%` : ''}`;
  return html`<div class="attr-title"><span class="label">${title}</span>${note ? html`<span class="hint">${note}</span>` : ''}${unsure ? html`<span class="hint warn-text">проверьте</span>` : ''}</div>`;
}

export function attrEditor(a, hints) {
  const breeds = a.species && BREEDS_BY_SPECIES[a.species];
  return html`
    ${attrTitle('Вид', 'species', hints)}${chips('species', ATTR.species, a.species)}
    ${breeds ? html`${attrTitle('Порода', 'breed', hints)}${chips('breed', Object.fromEntries([...breeds, 'mixed'].map((b) => [b, ATTR.breed[b]])), a.breed)}` : ''}
    ${attrTitle('Возраст', 'age', hints)}${chips('age', ATTR.age, a.age)}
    ${attrTitle('Размер', 'size', hints)}${chips('size', ATTR.size, a.size)}
    ${attrTitle('Окрас (можно несколько)', 'colors', hints)}${chips('colors', ATTR.colors, a.colors, true)}
    ${attrTitle('Шерсть', 'fur', hints)}${chips('fur', ATTR.fur, a.fur)}
    ${attrTitle('Приметы (можно несколько)', 'marks', hints)}${chips('marks', ATTR.marks, a.marks, true)}`;
}

/** Reads the editor back. Fields not on screen (e.g. breed for a species without breeds) keep their value from `base`. */
export function readAttrs(root, base = {}) {
  const has = (k) => !!$(`[data-chips="${k}"]`, root);
  const one = (k, numeric) => (has(k) ? chipValue(root, k, numeric) : base[k]);
  const many = (k) => { if (!has(k)) return base[k]; const v = chipValue(root, k); return v.length ? v : undefined; };
  return { ...base, species: one('species'), breed: one('breed'), age: one('age'), size: one('size', true), colors: many('colors'), fur: one('fur'), marks: many('marks') };
}

/**
 * Renders the attribute editor into `box` and keeps it live: a new species redraws the breed row and drops
 * a breed of another species («беспородный» fits any). Returns { get, set } for the current attributes.
 */
export function mountAttrs(box, initial = {}, hints) {
  let a = { ...initial };
  const draw = () => {
    render(box, attrEditor(a, hints));
    bindChips(box, (name) => {
      a = readAttrs(box, a);
      if (name !== 'species') return;
      if (a.breed !== 'mixed' && !BREEDS_BY_SPECIES[a.species]?.includes(a.breed)) a.breed = undefined;
      draw();
    });
  };
  draw();
  return {
    get: () => (a = readAttrs(box, a)),
    set: (next, nextHints = hints) => { a = { ...next }; hints = nextHints; draw(); },
  };
}

/** "Распознали: …" after POST /api/analyze, with the photo guesses the model wasn't sure about. */
export function recognitionSummary(attrs, hints) {
  const text = attrsText(attrs);
  const unsure = Object.entries(hints?.sources ?? {})
    .filter(([k, src]) => src === 'photo' && (hints.confidence?.[k] ?? 1) < UNSURE).map(([k]) => HINT_NAMES[k] ?? k);
  return html`<div class="recognized" aria-live="polite">
    <b>${text ? `Распознали: ${text}` : 'Ничего не распознали — отметьте признаки вручную'}</b>
    ${text ? html`<span class="muted small">Проверьте и поправьте — ниже видно, что взято с фото, а что из текста.</span>` : ''}
    ${unsure.length ? html`<span class="warn-text">Не уверены по фото: ${unsure.join(', ')}</span>` : ''}
  </div>`;
}

// --- map: Leaflet + 2GIS tiles, as in mobile MapView (no API key) ---
export const ALMATY = { lat: 43.238, lng: 76.889 };

export function makeMap(el, { center = ALMATY, zoom = 12, markers = [], pick, onPick, onMarker, still } = {}) {
  const map = L.map(el, { scrollWheelZoom: !still, dragging: !still }).setView([center.lat, center.lng], zoom);
  L.tileLayer('https://tile{s}.maps.2gis.com/tiles?x={x}&y={y}&z={z}&v=1', { subdomains: '0123', maxZoom: 18, attribution: '© 2ГИС' }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  const setMarkers = (list) => {
    layer.clearLayers();
    for (const m of list) {
      L.circleMarker([m.lat, m.lng], { radius: 10, color: '#fff', weight: 2, fillColor: m.color, fillOpacity: 0.95 })
        .addTo(layer).bindTooltip(m.title).on('click', () => onMarker?.(m.id));
    }
  };
  setMarkers(markers);
  let pin = pick ? L.marker([pick.lat, pick.lng]).addTo(map) : null;
  const setPick = (p) => { if (pin) pin.setLatLng([p.lat, p.lng]); else pin = L.marker([p.lat, p.lng]).addTo(map); map.setView([p.lat, p.lng], Math.max(map.getZoom(), 14), { animate: false }); }; // animated pan + remove() on navigation throws in Leaflet
  if (onPick) map.on('click', (e) => { const p = { lat: e.latlng.lat, lng: e.latlng.lng }; setPick(p); onPick(p); });
  return { map, setMarkers, setPick };
}

export const adMarkers = (ads) => ads.filter((a) => a.lat != null && a.lng != null)
  .map((a) => ({ id: a.id, lat: a.lat, lng: a.lng, color: CATEGORY[a.category].color, title: a.title }));

/** Browser geolocation as a promise of {lat, lng}, or null if refused. */
export const here = () => new Promise((ok) => navigator.geolocation
  ? navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), () => ok(null), { timeout: 10e3 })
  : ok(null));
