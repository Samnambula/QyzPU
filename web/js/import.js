import { api, CATEGORY, districtShort, photoUrl, PLATFORMS } from './api.js';
import { $, attempt, bindChips, chips, chipValue, citySelect, html, icon, mountAttrs, render, toast } from './ui.js';

// «Добавить с другой площадки» (mobile: app/import.tsx). Parse: POST /api/import/parse (contract §4.4), save: POST /api/ads.
const CATEGORIES = Object.fromEntries(Object.entries(CATEGORY).map(([k, v]) => [k, v.short]));
const localInput = (ts) => new Date(ts - new Date(ts).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);

export async function importPage(root) {
  // duplicate: { id, title } of an ad already in the catalog (Beka, round 3: parse → duplicate_of, save → 409)
  const st = { text: '', source: undefined, url: '', draft: null, photo: null, duplicate: null };
  let attrsUi = null;

  // Values typed into the draft form survive a redraw (photo upload, «Разобрать заново»).
  const sync = () => {
    const f = $('form.post', root);
    if (f) Object.assign(st, { text: f.text.value, url: f.url.value.trim(), source: chipValue(f, 'source') });
    const d = st.draft, g = $('form.draft', root);
    if (!d || !g) return;
    Object.assign(d, {
      category: chipValue(g, 'category') ?? null, title: g.title.value, description: g.description.value, phone: g.phone.value,
      address: g.address.value, city: g.city.value || null, attrs: attrsUi.get(),
      district: g.city.value === 'almaty' ? chipValue(g, 'district') ?? null : null, // districts are Almaty's
    });
    if (g.lost_at?.value) d.lost_at = new Date(g.lost_at.value).getTime();
  };

  const draw = () => {
    const d = st.draft;
    const dated = d && (d.category === 'lost' || d.category === 'found');
    render(root, html`<div class="import">
      <h1>Добавить с другой площадки</h1>
      <p class="muted">Хозяин и нашедший часто пишут на разных площадках. Вставьте текст поста — мы разберём его, найдём похожие объявления и сообщим их авторам.</p>
      <form class="post card">
        <label class="label" for="imp-text">Текст объявления</label>
        <textarea id="imp-text" name="text" rows="7" maxlength="5000" required placeholder="Скопируйте сюда текст поста целиком, вместе с телефоном">${st.text}</textarea>
        <label class="label">Площадка</label>${chips('source', PLATFORMS, st.source)}
        <label class="label" for="imp-url">Ссылка на пост (необязательно)</label>
        <input id="imp-url" name="url" type="url" maxlength="500" value="${st.url}" placeholder="https://t.me/…" autocomplete="off">
        <button class="btn" data-parse>${d ? 'Разобрать заново' : 'Разобрать'}</button>
      </form>
      ${d ? html`<form class="draft card">
        <h2 class="flush">Проверьте черновик</h2>
        ${st.duplicate ? html`<div class="duplicate" role="alert">
          <b>Этот пост уже перенесли</b>
          <span>В каталоге уже есть «${st.duplicate.title}». Если это то же животное, откройте его — так у хозяина не будет копий.</span>
          <div class="row wrap">
            <a class="btn" href="#/ad/${st.duplicate.id}">Открыть</a>
            <button type="button" class="btn ghost" data-force>Это другое животное — сохранить</button>
          </div>
        </div>` : ''}
        <label class="label">Категория</label>${chips('category', CATEGORIES, d.category)}
        <label class="label" for="imp-title">Название</label>
        <input id="imp-title" name="title" maxlength="120" value="${d.title ?? ''}" required>
        <label class="label" for="imp-desc">Описание</label>
        <textarea id="imp-desc" name="description" rows="5" maxlength="3000">${d.description ?? ''}</textarea>
        <label class="label" for="imp-phone">Телефон автора</label>
        <input id="imp-phone" name="phone" type="tel" value="${d.phone ?? ''}" placeholder="Нет в тексте — свяжутся по ссылке">
        ${dated ? html`<label class="label" for="imp-date">${d.category === 'lost' ? 'Когда потерялся' : 'Когда нашли'}</label>
          <input id="imp-date" name="lost_at" type="datetime-local" value="${localInput(d.lost_at ?? Date.now())}" max="${localInput(Date.now())}">` : ''}
        <label class="label">Город</label>${citySelect('city', d.city ?? '', { empty: 'Не указан' })}
        <div data-districts ${d.city === 'almaty' ? '' : 'hidden'}><label class="label">Район Алматы</label>${chips('district', districtShort, d.district)}</div>
        <label class="label" for="imp-addr">Адрес или ориентир</label>
        <input id="imp-addr" name="address" maxlength="200" value="${d.address ?? ''}" placeholder="ул. Розыбакиева, у ТРЦ">
        <div class="attrs-box"></div>
        <label class="label">Фото (необязательно)</label>
        <label class="photo-drop import-photo">${st.photo ? html`<img src="${photoUrl(st.photo)}" alt="Фото из поста">` : html`<span>Добавить фото из поста</span>`}
          <input type="file" name="photo" accept="image/*" hidden></label>
        <button class="btn big" data-save>${icon('plus')}Сохранить в каталог</button>
      </form>` : ''}
    </div>`);

    const post = $('form.post', root);
    bindChips(post);
    post.onsubmit = async (e) => {
      e.preventDefault();
      sync();
      if (!st.text.trim()) return toast('Вставьте текст поста', true);
      const btn = $('[data-parse]', post);
      btn.disabled = true;
      const r = await attempt(() => api('/import/parse', { body: { text: st.text, source: st.source, source_url: st.url || undefined } }));
      btn.disabled = false;
      if (!r) return;
      st.draft = r.draft;
      st.duplicate = r.duplicate_of ?? null; // absent until the server supports duplicates: no banner
      st.photo = null;
      draw();
      if (!r.draft.category) toast('Выберите категорию: из текста не понятно, потерян питомец или найден', true);
      $('form.draft', root)?.scrollIntoView({ behavior: 'smooth' });
    };

    const form = $('form.draft', root);
    if (!form) return;
    attrsUi = mountAttrs($('.attrs-box', form), d.attrs ?? {});
    // The date field appears only for lost/found, so a category change redraws the form.
    bindChips($('[data-chips="category"]', form), () => { sync(); draw(); });
    bindChips($('[data-chips="district"]', form));
    form.city.onchange = () => { $('[data-districts]', form).hidden = form.city.value !== 'almaty'; };

    const file = $('[name=photo]', form);
    file.onchange = async () => {
      if (!file.files[0]) return;
      sync();
      const fd = new FormData();
      fd.append('photo', file.files[0]);
      fd.append('text', d.description ?? '');
      const a = await attempt(() => api('/analyze', { form: fd }));
      if (!a) return;
      st.photo = a.photo;
      d.attrs = { ...a.attrs, ...d.attrs }; // what came from the text (and the user's edits) wins over the photo's guesses
      draw();
    };

    /** force: the user said it's another animal, save even if the server sees a duplicate. */
    const save = async (force = false) => {
      sync();
      if (!d.category) return toast('Выберите категорию', true);
      const btn = $('[data-save]', form);
      btn.disabled = true;
      const dated2 = d.category === 'lost' || d.category === 'found';
      try {
        const ad = await api('/ads', {
          body: { ...d, lost_at: dated2 ? d.lost_at ?? Date.now() : null, photo: st.photo, phone: d.phone?.trim() || null, ...(force && { force: true }) },
        });
        location.hash = `#/ad/${ad.id}`;
      } catch (err) {
        btn.disabled = false;
        if (err.status === 409 && err.data?.duplicate_of) { // already in the catalog: show the banner instead of a toast
          st.duplicate = err.data.duplicate_of;
          draw();
          $('.duplicate', root)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else toast(err.message, true);
      }
    };
    form.onsubmit = (e) => { e.preventDefault(); save(); };
    const force = $('[data-force]', form);
    if (force) force.onclick = () => save(true);
  };
  draw();
}
