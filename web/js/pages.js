import {
  ago, api, ATTR, attrsText, CATEGORY, CITIES, cityKey, dateTime, DISTRICT, districtShort, isExternal, isVideo, money, noteLink, photoUrl, PLATFORMS, safeUrl, SOURCE,
} from './api.js';

const MAX_MEDIA = 10; // server: MAX_MEDIA in routes/ads.js
/** All photos and videos of an ad, one at a time: swipe (or scroll) sideways, arrows on a computer, dots show which one. */
const carousel = (files, alt) => html`<div class="carousel">
  <div class="slides">${files.map((f) => html`<div class="slide">${isVideo(f)
    ? html`<video src="${photoUrl(f)}#t=0.1" controls preload="metadata"></video>` /* #t: Safari then draws a frame instead of a blank box */
    : html`<img src="${photoUrl(f)}" alt="${alt}" data-file="${f}">`}</div>`)}</div>
  ${files.length > 1 ? html`<button type="button" class="nav prev" data-slide="-1" aria-label="Предыдущее">‹</button>
    <button type="button" class="nav next" data-slide="1" aria-label="Следующее">›</button>
    <div class="dots">${files.map((_, i) => html`<span class="${i ? '' : 'on'}"></span>`)}</div>` : ''}</div>`;
/** Arrows and dots; with `files`, a click on a photo opens it full screen. Returns a function that moves by n slides. */
function bindCarousel(root, files) {
  const box = $('.carousel .slides', root);
  if (!box) return () => {};
  const dots = $$('.carousel .dots span', root);
  const go = (n) => box.scrollBy({ left: n * box.clientWidth, behavior: 'smooth' });
  box.onscroll = () => { const i = Math.round(box.scrollLeft / box.clientWidth); dots.forEach((d, j) => d.classList.toggle('on', i === j)); };
  for (const b of $$('.carousel [data-slide]', root)) b.onclick = () => go(Number(b.dataset.slide));
  if (files) $$('.slide img', box).forEach((img) => { img.onclick = () => openViewer(files, files.indexOf(img.dataset.file)); });
  return go;
}

/** Photos and videos full screen over the page (no new tab): swipe or ←/→, Esc or × closes, videos play here. */
function openViewer(files, start) {
  const v = document.createElement('div');
  v.className = 'viewer';
  render(v, html`<button type="button" class="viewer-x" aria-label="Закрыть">×</button>${carousel(files, '')}`);
  document.body.append(v);
  const go = bindCarousel(v);
  $('.slides', v).scrollLeft = start * $('.slides', v).clientWidth;
  const keys = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
  const close = () => { v.remove(); document.removeEventListener('keydown', keys); };
  document.addEventListener('keydown', keys);
  $('.viewer-x', v).onclick = close;
  v.onclick = (e) => { if (e.target === v || e.target.classList.contains('slide')) close(); }; // a click beside the photo
}

/** An ad's extra photos and videos as tiles; `remove` adds a × to each (the create/edit form). A click opens the viewer. */
const mediaGrid = (files, remove) => html`<div class="media-grid">${files.map((f, i) => html`<div class="media-item${isVideo(f) ? ' video' : ''}" data-view="${i}">
  ${isVideo(f) ? html`<video src="${photoUrl(f)}#t=0.1" preload="metadata" muted></video>` /* #t: Safari then draws a frame instead of a blank box */
    : html`<img src="${photoUrl(f)}" alt="" loading="lazy">`}
  ${remove ? html`<button type="button" class="media-x" data-remove="${f}" title="Убрать">×</button>` : ''}</div>`)}</div>`;
const bindGrid = (root, files) => $$('[data-view]', root).forEach((t) => { t.onclick = (e) => { if (!e.target.closest('.media-x')) openViewer(files, Number(t.dataset.view)); }; });
import { askLogin, initial, session, signOut } from './app.js';
import {
  $, $$, adCard, adMarkers, ALMATY, attempt, badge, bindChips, bindDecisions, chips, chipValue, cityCentre, citySelect, here, html, icon, makeMap,
  matchCard, mountAttrs, readAttrs, recognitionSummary, render, sourceBadge, toast,
} from './ui.js';
import { importPage } from './import.js';

import { admin } from './admin.js';
import { printFlyer, privacy, smartSearch, support } from './more.js';

const CATS = Object.fromEntries(Object.entries(CATEGORY).map(([k, v]) => [k, v.label]));

// --- feed --------------------------------------------------------------------
// Kept between visits so «назад» from an ad returns to the same search.
const DEFAULT_FEED = {
  category: 'all', city: undefined, district: undefined, source: 'all', species: undefined, size: undefined, colors: [], fur: undefined,
  reward: false, period: 'all', sort: 'new', radius: 0,
};
const feed = { q: '', ...DEFAULT_FEED, colors: [] };
let myPos = null, filtersOpen = false;
const activeCount = () => Object.entries(DEFAULT_FEED).filter(([k, v]) => (Array.isArray(v) ? feed[k].length : feed[k] !== v)).length;
// «Площадка» filter: as mobile FilterSheet (server: source=<key> or source=external).
const SOURCES = { all: 'Все', lapka: 'Лапка', external: 'С других площадок', ...PLATFORMS };

async function ads(root) {
  render(root, html`<div class="feed">
    <div class="searchbar">
      <button class="btn ghost${filtersOpen ? ' on' : ''}" data-toggle aria-expanded="${filtersOpen}" aria-controls="feed-filters">${icon('filter')}Фильтры<b class="count" data-active hidden></b></button>
      <label class="search">${icon('search')}<input type="search" name="q" placeholder="Рыжий кот с белой грудкой" value="${feed.q}" aria-label="Поиск"></label>
      <a class="btn ghost" href="#/search" title="Найти похожих по фото и описанию">Поиск по фото</a>
      <a class="btn outline" href="#/import" title="Перенести пост с OLX, Telegram, Instagram или WhatsApp">${icon('plus')}Добавить с другой площадки</a>
    </div>
    <div class="feed-body">
    <aside class="filters card" id="feed-filters" aria-label="Фильтры" ${filtersOpen ? '' : 'hidden'}>
      <div class="filter-grid">
        <div><label class="label">Город</label>${citySelect('city', feed.city, { empty: 'Все города' })}</div>
        <div><label class="label">Категория</label>${chips('category', { all: 'Все', ...CATS }, feed.category)}</div>
        <div data-districts ${feed.city === 'almaty' ? '' : 'hidden'}><label class="label">Район Алматы</label>${chips('district', districtShort, feed.district)}</div>
        <div><label class="label">Площадка</label>${chips('source', SOURCES, feed.source)}</div>
        <div><label class="label">Вид</label>${chips('species', ATTR.species, feed.species)}</div>
        <div><label class="label">Размер</label>${chips('size', ATTR.size, feed.size)}</div>
        <div><label class="label">Окрас</label>${chips('colors', ATTR.colors, feed.colors, true)}</div>
        <div><label class="label">Шерсть</label>${chips('fur', ATTR.fur, feed.fur)}</div>
        <div class="selects">
          <label><span class="label">Период</span><select name="period">${[['all', 'За всё время'], ['1', 'За сутки'], ['3', 'За 3 дня'], ['7', 'За неделю'], ['30', 'За месяц']].map(([v, l]) => html`<option value="${v}" ${feed.period === v ? 'selected' : ''}>${l}</option>`)}</select></label>
          <label><span class="label">Рядом со мной</span><select name="radius">${[[0, 'Любое расстояние'], [1, 'До 1 км'], [3, 'До 3 км'], [5, 'До 5 км'], [10, 'До 10 км']].map(([v, l]) => html`<option value="${v}" ${feed.radius === v ? 'selected' : ''}>${l}</option>`)}</select></label>
          <label><span class="label">Сортировка</span><select name="sort">${[['new', 'Сначала новые'], ['old', 'Сначала старые'], ['near', 'Ближе ко мне'], ['reward', 'По награде']].map(([v, l]) => html`<option value="${v}" ${feed.sort === v ? 'selected' : ''}>${l}</option>`)}</select></label>
        </div>
      </div>
      <div class="row">
        <label class="check grow"><input type="checkbox" name="reward" ${feed.reward ? 'checked' : ''}> Только с наградой</label>
        <button class="btn ghost" data-reset>Сбросить фильтры</button>
      </div>
    </aside>
    <section class="feed-list"><div class="muted small" data-count></div><div class="grid rows" data-list></div></section>
    </div>
  </div>`);

  const box = $('.filters', root);
  $('[data-toggle]', root).onclick = (e) => {
    filtersOpen = !filtersOpen;
    box.hidden = !filtersOpen;
    e.currentTarget.classList.toggle('on', filtersOpen);
    e.currentTarget.setAttribute('aria-expanded', filtersOpen);
  };
  const read = () => {
    feed.q = $('[name=q]', root).value.trim();
    feed.category = chipValue(box, 'category') ?? 'all';
    feed.city = $('[name=city]', box).value || undefined;
    // Districts are Almaty's: shown only for it, and a district picked before switching city no longer applies.
    $('[data-districts]', box).hidden = feed.city !== 'almaty';
    feed.district = feed.city === 'almaty' ? chipValue(box, 'district') : undefined;
    feed.source = chipValue(box, 'source') ?? 'all';
    const { species, size, colors, fur } = readAttrs(box);
    Object.assign(feed, { species, size, colors, fur });
    feed.colors ??= [];
    feed.period = $('[name=period]', box).value;
    feed.radius = Number($('[name=radius]', box).value);
    feed.sort = $('[name=sort]', box).value;
    feed.reward = $('[name=reward]', box).checked;
    const n = activeCount(), b = $('[data-active]', root);
    b.hidden = !n;
    b.textContent = n;
  };
  const load = async () => {
    read();
    const p = {};
    if (feed.category !== 'all') p.category = feed.category;
    if (feed.city) p.city = feed.city;
    if (feed.district) p.district = feed.district;
    if (feed.source !== 'all') p.source = feed.source;
    if (feed.q) p.q = feed.q;
    if (feed.species) p.species = feed.species;
    if (feed.size != null) p.size = feed.size;
    if (feed.colors.length) p.colors = feed.colors.join(',');
    if (feed.fur) p.fur = feed.fur;
    if (feed.reward) p.reward = 1;
    if (feed.period !== 'all') p.since = Date.now() - Number(feed.period) * 864e5;
    if (feed.sort !== 'new') p.sort = feed.sort;
    if (feed.radius || feed.sort === 'near') {
      myPos ??= await here();
      if (myPos) Object.assign(p, myPos, feed.radius ? { radius: feed.radius } : {});
      else toast('Нет доступа к геолокации — фильтр по расстоянию не применится', true);
    }
    const list = await attempt(() => api(`/ads?${new URLSearchParams(p)}`)) ?? [];
    $('[data-count]', root).textContent = `Найдено: ${list.length}`;
    render($('[data-list]', root), list.length ? list.map((a) => adCard(a)) : html`<div class="empty">Ничего не нашлось — попробуйте ослабить фильтры</div>`);
  };

  bindChips(box, load);
  for (const el of $$('select, [type=checkbox]', box)) el.onchange = load;
  let t;
  $('[name=q]', root).oninput = () => { clearTimeout(t); t = setTimeout(load, 300); };
  $('[data-reset]', box).onclick = () => {
    Object.assign(feed, DEFAULT_FEED, { colors: [] });
    ads(root);
  };
  await load();
  return () => clearTimeout(t);
}

// --- map ---------------------------------------------------------------------
// Where animals were last seen (same filters as mobile map tab; «хочу приютить» has no place).
const MAP_FILTERS = { all: 'Все', lost: 'Потерялись', found: 'Найдены', rehome: 'Ищут дом' };
const MAP_SOURCES = { all: 'Все площадки', lapka: 'Лапка', external: 'С других площадок' };

async function mapPage(root) {
  render(root, html`<div class="map-page">
    <div class="row map-bar">${chips('category', MAP_FILTERS, 'all')}${chips('src', MAP_SOURCES, 'all')}<span class="map-city">${citySelect('city', '', { empty: 'Все города' })}</span><span class="muted small">Точки — где питомца видели в последний раз. Нажмите, чтобы открыть объявление.</span></div>
    <div class="map-full"></div>
  </div>`);
  const m = makeMap($('.map-full', root), { onMarker: (id) => { location.hash = `#/ad/${id}`; } });
  const all = await attempt(() => api('/ads')) ?? [];
  const draw = () => {
    const c = chipValue(root, 'category') ?? 'all', src = chipValue(root, 'src') ?? 'all', city = $('[name=city]', root).value;
    m.setMarkers(adMarkers(all.filter((a) => a.category !== 'adopt_wish' && (c === 'all' || a.category === c)
      && (src === 'all' || (src === 'external') === isExternal(a)) && (!city || a.city === city))));
  };
  bindChips(root, draw);
  $('[name=city]', root).onchange = async (e) => {
    draw();
    const c = e.target.value ? await cityCentre(e.target.value) : ALMATY;
    if (c && m.map.getContainer().isConnected) m.map.setView([c.lat, c.lng], e.target.value ? 12 : 11, { animate: false }); // the user may have left
  };
  draw();
  // Centre on the user only if they already allowed location; the map page never prompts.
  let alive = true;
  navigator.permissions?.query({ name: 'geolocation' }).then(async (p) => {
    const pos = p.state === 'granted' && await here();
    if (pos && alive) m.map.setView([pos.lat, pos.lng], 13, { animate: false }); // the map may be gone if the user left
  }, () => {});
  return () => { alive = false; m.map.remove(); };
}

// --- ad page -----------------------------------------------------------------
const OWN_TITLE = {
  lost: ['Похожие найденные животные', 'Пока совпадений нет. Как только кто-то опубликует похожее животное, придёт уведомление.'],
  found: ['Возможно, его ищет хозяин', 'Пока никто не ищет похожего питомца. Сообщим, когда объявление появится.'],
  adopt_wish: ['Подходящие питомцы', 'Пока никого похожего. Пришлём уведомление, когда появится.'],
  rehome: ['Хотят приютить похожего', 'Пока никто не ищет такого питомца. Сообщим, когда появится.'],
};

async function adPage(root, id) {
  const ad = await api(`/ads/${id}`);
  const attrs = attrsText(ad.attrs);
  const hasPlace = ad.lat != null && ad.lng != null;
  const external = isExternal(ad);
  const original = safeUrl(ad.source_url);
  const when = ad.lost_at ? `${ad.category === 'lost' ? 'Потерялся' : ad.category === 'found' ? 'Найден' : ''} ${dateTime(ad.lost_at)}` : `Опубликовано ${dateTime(ad.created_at)}`;
  const slides = [ad.photo, ...(ad.media ?? [])].filter(Boolean); // the main photo first
  render(root, html`<div class="ad-page">
    <a class="muted" href="javascript:history.back()">← Назад</a>
    <div class="ad-layout">
      <div class="ad-media">
        ${slides.length ? carousel(slides, ad.title) : html`<div class="noimg big">Нет фото</div>`}
        ${hasPlace ? html`<div class="ad-map"></div>` : ''}
      </div>
      <div class="ad-info card">
        <div class="row wrap">${badge(ad.category)}${external ? sourceBadge(ad.source) : ''}${ad.status === 'closed' ? html`<span class="muted">Объявление закрыто</span>` : ''}</div>
        <h1>${ad.title}</h1>
        <div class="ad-facts">
          ${ad.city ? html`<b>${CITIES[ad.city] ?? ad.city}</b>` : ''}
          ${ad.district ? html`<b>${DISTRICT[ad.district]?.name ?? ad.district}</b>` : ''}
          <b>${when.trim()}</b>
        </div>
        ${external ? html`<div class="moved">
          <b>Перенесено с ${SOURCE[ad.source]?.name ?? SOURCE.other.name}</b>
          <span class="muted small">Автор этого объявления не пользуется Лапкой: свяжитесь с ним по телефону или в исходном посте.</span>
          ${original ? html`<a class="btn ghost" href="${original}" target="_blank" rel="noopener noreferrer">Открыть оригинал</a>` : ''}
        </div>` : ''}
        ${ad.reward ? html`<div class="reward big">Награда ${money(ad.reward)}</div>` : ''}
        ${attrs ? html`<b>${attrs}</b>` : ''}
        ${ad.description ? html`<p class="pre">${ad.description}</p>` : ''}
        ${ad.address ? html`<p class="muted">Адрес: ${ad.address}</p>` : ''}
        ${ad.lost_at ? html`<p class="muted small">Опубликовано ${ago(ad.created_at)}</p>` : ''}
        <div class="actions">
          ${ad.phone ? html`<a class="btn ghost" href="tel:${ad.phone}">${ad.phone}</a>` : session.user ? '' : html`<button class="btn ghost" data-login>Войдите, чтобы увидеть телефон</button>`}
          ${!ad.own && !external ? html`<button class="btn" data-chat>Написать</button>` : ''}
          ${ad.own ? html`
            <a class="btn ghost" href="#/new?id=${ad.id}">Редактировать</a>
            <button class="btn ghost" data-status>${ad.status === 'active' ? (ad.category === 'lost' ? 'Питомец нашёлся — закрыть' : 'Закрыть объявление') : 'Открыть снова'}</button>
            <button class="btn ghost danger" data-delete>Удалить объявление</button>` : ''}
          ${ad.category !== 'adopt_wish' ? html`<button class="btn ghost" data-print>Листовка для печати (PDF)</button>` : ''}
          <a class="muted small center" href="#/support?ad=${ad.id}">${ad.own ? 'Проблема с объявлением? Напишите в поддержку' : 'Пожаловаться или написать в поддержку'}</a>
        </div>
      </div>
    </div>
    <section class="matches" data-matches></section>
  </div>`);

  const m = hasPlace && makeMap($('.ad-map', root), { center: ad, zoom: 15, still: true, markers: adMarkers([ad]) });
  const on = (sel, fn) => { const el = $(sel, root); if (el) el.onclick = fn; };
  bindCarousel(root, slides);
  on('[data-login]', askLogin);
  on('[data-chat]', () => (session.user ? attempt(async () => { location.hash = `#/chats/${(await api(`/ads/${ad.id}/chat`, { body: {} })).id}`; }) : askLogin()));
  on('[data-status]', () => attempt(async () => { await api(`/ads/${ad.id}`, { method: 'PATCH', body: { status: ad.status === 'active' ? 'closed' : 'active' } }); adPage(root, id); }));
  on('[data-delete]', () => confirm('Удалить объявление? Его фото, совпадения и переписка по нему будут удалены навсегда. Это нельзя отменить.')
    && attempt(async () => { await api(`/ads/${ad.id}`, { method: 'DELETE' }); location.hash = '#/mine'; }));
  on('[data-print]', () => printFlyer(ad));

  const box = $('[data-matches]', root);
  if (ad.own) {
    const [title, empty] = OWN_TITLE[ad.category];
    render(box, html`<h2>${title}</h2>${ad.matches.length ? html`<div class="grid wide">${ad.matches.map((x) =>
      matchCard({ ad: x.other, score: x.score, reasons: x.reasons, signals: x.signals, match: x, ownCategory: ad.category }))}</div>` : html`<p class="muted">${empty}</p>`}`);
    bindDecisions(box, () => adPage(root, id));
  } else {
    const r = await api(`/ads/${ad.id}/similar`).catch(() => ({ results: [] }));
    if (r.results.length) render(box, html`<h2>Похожие объявления</h2><div class="grid wide">${r.results.map((x) => matchCard(x))}</div>`);
  }
  return () => m && m.map.remove();
}

// --- create / edit -----------------------------------------------------------
const PLACEHOLDER = {
  lost: 'Пропала собака в Бостандыкском районе', found: 'Найдена кошка возле ТЦ',
  rehome: 'Отдам кота в добрые руки', adopt_wish: 'Хочу взять небольшую рыжую собаку',
};
const localInput = (ts) => new Date(ts - new Date(ts).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);

async function newAd(root, _id, query) {
  const id = query.get('id');
  const st = { category: 'lost', city: cityKey(session.user.city) ?? 'almaty', title: '', description: '', attrs: {}, photo: null, media: [], phone: session.user.phone, reward: '', lost_at: Date.now(), point: null, address: '' };
  if (id) {
    const ad = await api(`/ads/${id}`);
    Object.assign(st, ad, { reward: ad.reward ? String(ad.reward) : '', lost_at: ad.lost_at ?? Date.now(), point: ad.lat != null ? { lat: ad.lat, lng: ad.lng } : null, address: ad.address ?? '' });
  }
  let map = null;

  const draw = () => {
    map?.map.remove();
    const withPlace = st.category !== 'adopt_wish', withTime = st.category === 'lost' || st.category === 'found';
    render(root, html`<form class="new-ad">
      <h1>${id ? 'Редактирование' : 'Новое объявление'}</h1>
      <div class="two">
        <div>
          <div class="cat-pick"><label class="label">Что случилось</label>${chips('category', CATS, st.category)}</div>
          <label class="label">Город</label>${citySelect('city', st.city)}
          <label class="label">Название</label><input name="title" maxlength="120" value="${st.title}" placeholder="${PLACEHOLDER[st.category]}" required>
          <label class="label">${st.category === 'adopt_wish' ? 'Какого питомца вы ищете' : 'Описание животного'}</label>
          <textarea name="description" maxlength="3000" rows="5" placeholder="Окрас, размер, порода, приметы, ошейник, характер…">${st.description}</textarea>
          <div class="card attrs">
            <div class="row"><b class="grow">Признаки</b><button type="button" class="link" data-analyze>Распознать</button></div>
            ${st.recognized ? recognitionSummary(st.recognized, st.hints) : html`<p class="muted small">Нажмите «Распознать» — признаки определятся по фото и тексту.</p>`}
            <div class="attrs-box"></div>
          </div>
          ${withTime ? html`<label class="label">${st.category === 'lost' ? 'Дата и время, когда потерялся' : 'Дата и время, когда нашли'}</label>
            <input type="datetime-local" name="lost_at" value="${localInput(st.lost_at)}" max="${localInput(Date.now())}">` : ''}
          <label class="label">Телефон для связи</label><input name="phone" type="tel" value="${st.phone}" required>
          ${st.category === 'lost' ? html`<label class="label">Награда, ₸ (необязательно)</label><input name="reward" inputmode="numeric" value="${st.reward}" placeholder="Например, 20000">` : ''}
        </div>
        <div>
          ${st.category !== 'adopt_wish' ? html`<label class="label">Фото — по нему ищем похожих</label>
            <label class="photo-drop">${st.photo ? html`<img src="${photoUrl(st.photo)}" alt="">` : html`<span>Выберите или перетащите фото — можно сразу несколько, первое станет главным</span>`}
              <input type="file" name="photo" accept="image/*,video/*" multiple hidden></label>
            <label class="label">Ещё фото и видео (${st.media.length}/${MAX_MEDIA})</label>
            ${mediaGrid(st.media, true)}
            ${st.media.length < MAX_MEDIA ? html`<label class="btn ghost media-add">Добавить фото или видео
              <input type="file" name="media" accept="image/*,video/*" multiple hidden></label>` : ''}` : ''}
          ${withPlace ? html`<label class="label">${st.category === 'lost' ? 'Где видели в последний раз' : st.category === 'found' ? 'Где нашли' : 'Район'} — нажмите на карту</label>
            <div class="pick-map"></div>
            <button type="button" class="btn ghost" data-locate>Моё местоположение</button>
            <input name="address" maxlength="200" value="${st.address}" placeholder="Адрес или ориентир">` : ''}
        </div>
      </div>
      <button class="btn big" data-save>${id ? 'Сохранить изменения' : st.category === 'adopt_wish' ? 'Опубликовать и подобрать питомца' : 'Опубликовать'}</button>
    </form>`);

    const form = $('form', root);
    const attrsUi = mountAttrs($('.attrs-box', form), st.attrs, st.hints);
    const sync = () => {
      const f = new FormData(form);
      for (const k of ['city', 'title', 'description', 'phone', 'reward', 'address']) if (f.has(k)) st[k] = f.get(k);
      if (f.get('lost_at')) st.lost_at = new Date(f.get('lost_at')).getTime();
      st.attrs = attrsUi.get(); // keeps fields not on screen, so an edit never loses age/breed/marks
    };
    const catBox = $('.cat-pick', form);
    bindChips(catBox, () => {
      sync();
      st.category = chipValue(catBox, 'category') ?? st.category;
      draw();
    });

    if (withPlace) {
      map = makeMap($('.pick-map', form), { center: st.point ?? ALMATY, zoom: st.point ? 15 : 12, pick: st.point, onPick: (p) => { st.point = p; } });
      // Until a point is picked, the map shows the chosen city (it opens on Almaty).
      const toCity = async () => { const c = !st.point && st.city !== 'almaty' && await cityCentre(st.city); if (c && map?.map.getContainer().isConnected) map.map.setView([c.lat, c.lng], 12, { animate: false }); };
      $('[name=city]', form).onchange = () => { st.city = $('[name=city]', form).value; toCity(); };
      toCity();
      $('[data-locate]', form).onclick = async () => {
        const p = await here();
        if (!p) return toast('Нет доступа к геолокации', true);
        st.point = p;
        map.setPick(p);
      };
    }

    const analyze = async (file) => {
      sync();
      const fd = new FormData();
      if (file) fd.append('photo', file);
      fd.append('text', `${st.title} ${st.description}`);
      fd.append('category', st.category); // the suggested title depends on it
      const btn = $('[data-analyze]', form);
      btn.textContent = 'Распознаём…';
      const r = await attempt(() => api('/analyze', { form: fd }));
      if (r) {
        if (r.photo) st.photo = r.photo;
        // Keep what the user already chose by hand; fill in the rest.
        st.attrs = { ...r.attrs, ...Object.fromEntries(Object.entries(st.attrs).filter(([, v]) => v != null && (!Array.isArray(v) || v.length))) };
        st.recognized = r.attrs;
        st.hints = { confidence: r.confidence, sources: r.sources };
        if (r.title_suggestion && !st.title.trim()) st.title = r.title_suggestion; // only fill an empty title
      }
      draw();
    };
    $('[data-analyze]', form).onclick = () => analyze();
    // Extra photos and videos go up one by one right away; the ad then only carries their names.
    const addFiles = async (files) => {
      sync();
      const btn = $('.media-add', form);
      if (btn && files.length) btn.firstChild.textContent = 'Загружаем…';
      for (const f of files.slice(0, MAX_MEDIA - st.media.length)) {
        const fd = new FormData();
        fd.append('file', f);
        const r = await attempt(() => api('/media', { form: fd }));
        if (r) st.media.push(r.file);
      }
    };
    // Several files at once: the first photo is the main one (recognition and matching use it), the rest go to the gallery.
    const pickMany = async (files) => {
      const main = files.find((f) => f.type.startsWith('image/'));
      await addFiles(files.filter((f) => f !== main));
      if (main) analyze(main); else draw();
    };
    const fileInput = $('[name=photo]', form);
    if (fileInput) {
      fileInput.onchange = () => fileInput.files.length && pickMany([...fileInput.files]);
      const drop = $('.photo-drop', form);
      drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
      drop.ondragleave = () => drop.classList.remove('over');
      drop.ondrop = (e) => { e.preventDefault(); const files = [...e.dataTransfer.files].filter((f) => /^(image|video)\//.test(f.type)); if (files.length) pickMany(files); };
    }
    const mediaInput = $('[name=media]', form);
    if (mediaInput) mediaInput.onchange = async () => { await addFiles([...mediaInput.files]); draw(); };
    bindGrid(form, st.media);
    for (const b of $$('[data-remove]', form)) b.onclick = () => { sync(); st.media = st.media.filter((f) => f !== b.dataset.remove); draw(); };

    form.onsubmit = async (e) => {
      e.preventDefault();
      sync();
      if (withTime && !st.point) return toast('Отметьте на карте, где видели питомца', true);
      const btn = $('[data-save]', form);
      btn.disabled = true;
      const saved = await attempt(() => api(id ? `/ads/${id}` : '/ads', {
        method: id ? 'PUT' : 'POST',
        body: {
          category: st.category, city: st.city, title: st.title, description: st.description, phone: st.phone, attrs: st.attrs,
          photo: st.category === 'adopt_wish' ? null : st.photo,
          media: st.category === 'adopt_wish' ? [] : st.media,
          reward: st.category === 'lost' && st.reward ? Number(String(st.reward).replace(/\D/g, '')) : null,
          lost_at: withTime ? st.lost_at : null,
          lat: withPlace ? st.point?.lat : null, lng: withPlace ? st.point?.lng : null, address: withPlace ? st.address : null,
        },
      }));
      if (saved) location.hash = `#/ad/${saved.id ?? id}`;
      else btn.disabled = false;
    };
  };
  draw();
  return () => map?.map.remove();
}

// --- mine / matches ----------------------------------------------------------
/** My ads, and below them the matches for all of them (not a page of its own). */
async function mine(root, _id, query) {
  const status = query.get('status') ?? '';
  const [list, pairs] = await Promise.all([api('/ads?mine=1'), api(`/matches${status ? `?status=${status}` : ''}`)]);
  render(root, html`<h1>Мои объявления</h1>
    ${list.length ? html`<div class="grid rows">${list.map((a) => adCard(a))}</div>` : html`<div class="empty">У вас пока нет объявлений</div>`}
    <h2 id="matches">Совпадения</h2>
    <div class="tabs">${[['', 'Актуальные'], ['new', 'Новые'], ['confirmed', 'Подтверждённые'], ['rejected', 'Отклонённые']].map(([k, l]) =>
      html`<a class="tab${status === k ? ' on' : ''}" href="#/mine${k ? `?status=${k}` : ''}">${l}</a>`)}</div>
    ${pairs.length ? html`<div class="grid wide">${pairs.map((m) => html`<div>
      <p class="muted small">К вашему объявлению: <a href="#/ad/${m.mine.id}">${m.mine.title}</a></p>
      ${matchCard({ ad: m.other, score: m.score, reasons: m.reasons, signals: m.signals, match: m, ownCategory: m.mine.category })}
    </div>`)}</div>` : html`<p class="muted">Совпадений пока нет. Мы пришлём уведомление, как только найдётся похожее объявление.</p>`}`);
  if (status) $('#matches', root).scrollIntoView();
  bindDecisions(root, () => mine(root, _id, query));
}

// --- chats -------------------------------------------------------------------
async function chats(root, id) {
  const list = await api('/chats');
  const open = id && list.find((c) => String(c.id) === id);
  // On a phone only one pane shows: the list, or the open chat (has-chat) with a way back.
  render(root, html`<div class="chats${id ? ' has-chat' : ''}">
    <aside class="chat-list card">${list.length ? list.map((c) => html`<a href="#/chats/${c.id}" class="${String(c.id) === id ? 'on' : ''}">
      ${c.ad_photo ? html`<img src="${photoUrl(c.ad_photo)}" alt="">` : html`<span class="noimg small"></span>`}
      <span class="grow"><b>${c.other_name}</b><span class="muted small block">${c.ad_title}</span><span class="small block clip">${c.last_text ?? ''}</span></span>
    </a>`) : html`<p class="muted">Переписок пока нет</p>`}</aside>
    <section class="chat card">${id ? html`
      <a class="chat-back phone-only" href="#/chats">← Все чаты${open ? html` · <b>${open.other_name}</b>` : ''}</a>
      <div class="warn">Не сообщайте коды из SMS, данные карт и пароли. Не переводите предоплату незнакомцам.</div>
      <div class="messages"><p class="muted center">Напишите первое сообщение</p></div>
      <form class="composer">
        <label class="icon" title="Прикрепить файл" aria-label="Прикрепить файл">${icon('clip')}<input type="file" hidden></label>
        <textarea rows="1" maxlength="2000" placeholder="Сообщение (Enter — отправить, Shift+Enter — новая строка)"></textarea>
        <button class="btn">Отправить</button>
      </form>` : html`<div class="empty">Выберите переписку слева</div>`}</section>
  </div>`);
  if (!id) return;

  const box = $('.messages', root), form = $('.composer', root), ta = $('textarea', form);
  let lastId = 0;
  const add = (msgs) => {
    if (!msgs.length) return;
    if (!lastId) box.innerHTML = '';
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    for (const m of msgs) {
      if (m.id <= lastId) continue;
      lastId = m.id;
      const mine = m.user_id === session.user.id, url = m.file && photoUrl(m.file);
      box.insertAdjacentHTML('beforeend', String(html`<div class="bubble${mine ? ' mine' : ''}">
        ${url && m.file_type === 'image' ? html`<img src="${url}" alt="Фото" data-zoom="${m.file}">` : ''}
        ${url && m.file_type !== 'image' ? html`<a href="${url}" download>Файл: ${m.file_name}</a>` : ''}
        ${m.text ? html`<div class="pre">${m.text}</div>` : ''}
        <time>${new Date(m.created_at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
      </div>`));
    }
    if (atBottom || msgs.some((m) => m.user_id === session.user.id)) box.scrollTop = box.scrollHeight;
  };
  box.onclick = (e) => { const img = e.target.closest('img[data-zoom]'); if (img) openViewer([img.dataset.zoom], 0); }; // photo full screen, not a new tab
  // shortcut: polls every 3 s like the mobile app; switch to WebSocket if chats get busy.
  const tick = () => api(`/chats/${id}/messages?after=${lastId}`).then(add, () => {});
  await tick();
  box.scrollTop = box.scrollHeight;
  const timer = setInterval(tick, 3000);

  const send = async (file) => {
    const text = ta.value.trim();
    if (!text && !file) return;
    let opts = { body: { text } };
    if (file) { const fd = new FormData(); fd.append('file', file); fd.append('text', text); opts = { form: fd }; }
    const m = await attempt(() => api(`/chats/${id}/messages`, opts));
    if (m) { ta.value = ''; add([m]); }
  };
  form.onsubmit = (e) => { e.preventDefault(); send(); };
  ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
  $('[type=file]', form).onchange = (e) => { if (e.target.files[0]) send(e.target.files[0]); e.target.value = ''; };
  ta.focus();
  return () => clearInterval(timer);
}

// --- notifications -----------------------------------------------------------
async function notifications(root) {
  const list = await api('/notifications');
  render(root, html`<div class="row"><h1 class="grow">Уведомления</h1>${desktopNotifyButton()}</div>${list.length ? html`<div class="list card">${list.map((n) => {
    const href = noteLink(n);
    return html`<a class="note${n.read ? '' : ' unread'}" ${href ? html`href="${href}"` : ''}><span class="grow">${n.text}</span><span class="muted small">${dateTime(n.created_at)}</span></a>`;
  })}</div>` : html`<div class="empty">Уведомлений нет</div>`}`);
  bindNotifyButton(root);
  if (list.some((n) => !n.read)) {
    await api('/notifications/read', { body: {} }).catch(() => {});
    const b = $('.bell .count');
    if (b) b.hidden = true;
  }
}

// --- profile (mobile: app/(tabs)/profile.tsx) ----------------------------------
async function profile(root) {
  const me = await api('/me');
  render(root, html`<h1>Профиль</h1><div class="two">
    <div class="card profile-card">
      <div class="row">
        <span class="avatar big">${initial(me.name)}</span>
        <div class="grow"><h2 class="flush">${me.name}</h2>
          <span class="muted small block">${me.phone}${me.email ? ` · ${me.email}` : ''}</span>
          <span class="muted small block">Объявлений: ${me.stats?.total ?? 0}, активных: ${me.stats?.active ?? 0}</span></div>
      </div>
      <form data-me>
        <label class="label">Имя</label><input name="name" value="${me.name}" maxlength="60" required>
        <label class="label">Город</label>${citySelect('city', CITIES[cityKey(me.city)] ?? '', { empty: 'Не указан', byName: true })}
        <button class="btn">Сохранить</button>
      </form>
    </div>
    <div class="card links">
      <a class="btn ghost" href="#/notifications">Уведомления</a>
      ${desktopNotifyButton()}
      ${me.role === 'admin' ? html`<a class="btn" href="#/admin">Админ-панель</a>` : ''}
      <a class="btn ghost" href="#/support">Техническая поддержка</a>
      <a class="btn ghost" href="#/privacy">Политика конфиденциальности</a>
      <button type="button" class="btn ghost danger" data-logout>Выйти</button>
    </div>
  </div>`);
  $('[data-me]', root).onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const u = await attempt(() => api('/me', { method: 'PATCH', body: { name: f.name, city: f.city || null } }));
    if (u) { session.user = { ...session.user, ...u }; $('.top .avatar').textContent = initial(u.name); profile(root); toast('Сохранено'); }
  };
  $('[data-logout]', root).onclick = signOut;
  bindNotifyButton(root);
}

// Desktop banners for new notifications (mobile shows system notifications the same way).
const desktopNotifyButton = () => (window.Notification && Notification.permission === 'default'
  ? html`<button type="button" class="btn ghost" data-desktop-notify>Включить уведомления на рабочем столе</button>` : '');
function bindNotifyButton(root) {
  const b = $('[data-desktop-notify]', root);
  if (b) b.onclick = async () => { await Notification.requestPermission(); b.remove(); };
}

export const pages = {
  ads, map: mapPage, ad: adPage, new: newAd, mine, chats, notifications, profile, admin, search: smartSearch, support, privacy, import: importPage,
};
