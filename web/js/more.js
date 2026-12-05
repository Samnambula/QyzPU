import { ago, api, attrsText, dateTime, money, photoUrl } from './api.js';
import { $, attempt, bindChips, chips, chipValue, here, html, icon, matchCard, render, toast } from './ui.js';

// --- smart search by photo (mobile: app/smart-search.tsx) ---------------------
// "I'm looking for" → which ads to search through.
const MODES = { lost: 'Ищу своего питомца', found: 'Нашёл животное', adopt_wish: 'Хочу приютить' };

export async function smartSearch(root) {
  const st = { mode: 'lost', file: null, preview: null, text: '', result: null };

  const draw = () => {
    render(root, html`<h1>Умный поиск по фото</h1>
      <p class="muted">Загрузите фото и/или опишите животное своими словами — сравним внешность, место и время со всеми объявлениями и объясним каждое совпадение.</p>
      <div class="smart card">
        ${chips('mode', MODES, st.mode)}
        <div class="smart-row">
          ${st.mode !== 'adopt_wish' ? html`<label class="photo-drop smart-photo" title="Выберите, перетащите или вставьте фото (Ctrl+V)">
            ${st.preview ? html`<img src="${st.preview}" alt="Фото для поиска">` : html`<span>Выберите, перетащите<br>или вставьте фото (Ctrl+V)</span>`}
            <input type="file" accept="image/*" hidden></label>` : ''}
          <div class="smart-text">
            <textarea name="text" rows="5" maxlength="3000" placeholder="${st.mode === 'adopt_wish' ? 'Например: небольшая пушистая рыжая кошка' : 'Например: средний рыжий пёс, синий ошейник'}">${st.text}</textarea>
            <div class="row">
              ${st.preview ? html`<button type="button" class="btn ghost" data-clear>Убрать фото</button>` : ''}
              <span class="grow"></span>
              <button class="btn" data-go>${icon('search')}Найти похожих</button>
            </div>
          </div>
        </div>
      </div>
      <section data-results>${st.result ? results(st.result) : ''}</section>`);

    bindChips(root, () => { st.mode = chipValue(root, 'mode'); st.result = null; save(); draw(); });
    const ta = $('[name=text]', root);
    ta.oninput = () => { st.text = ta.value; };
    const input = $('[type=file]', root);
    if (input) {
      input.onchange = () => input.files[0] && setFile(input.files[0]);
      const drop = $('.smart-photo', root);
      drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
      drop.ondragleave = () => drop.classList.remove('over');
      drop.ondrop = (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f?.type.startsWith('image/')) setFile(f); };
    }
    const clear = $('[data-clear]', root);
    if (clear) clear.onclick = () => { st.file = null; st.preview = null; draw(); };
    $('[data-go]', root).onclick = search;
  };
  const save = () => { st.text = $('[name=text]', root)?.value ?? st.text; };
  const setFile = (f) => {
    save();
    if (st.preview) URL.revokeObjectURL(st.preview);
    st.file = f;
    st.preview = URL.createObjectURL(f);
    draw();
  };

  const search = async () => {
    save();
    const file = st.mode === 'adopt_wish' ? null : st.file;
    if (!file && !st.text.trim()) return toast('Добавьте фото или описание', true);
    const btn = $('[data-go]', root);
    btn.disabled = true;
    btn.textContent = 'Ищем…';
    const fd = new FormData();
    if (file) fd.append('photo', file);
    fd.append('text', st.text);
    fd.append('category', st.mode);
    // Like mobile: use the location only if the user already allowed it, never prompt for a search.
    const perm = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null);
    const p = perm?.state === 'granted' ? await here() : null;
    if (p) { fd.append('lat', p.lat); fd.append('lng', p.lng); }
    st.result = await attempt(() => api('/smart-search', { form: fd })) ?? st.result;
    draw();
  };

  // Paste a screenshot or a copied picture straight into the page.
  const onPaste = (e) => {
    const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
    if (f && st.mode !== 'adopt_wish') { e.preventDefault(); setFile(f); }
  };
  document.addEventListener('paste', onPaste);
  draw();
  return () => { document.removeEventListener('paste', onPaste); if (st.preview) URL.revokeObjectURL(st.preview); };
}

const results = (r) => html`
  ${attrsText(r.attrs) ? html`<p class="muted">Распознали: ${attrsText(r.attrs)}</p>` : ''}
  <h2>${r.results.length ? `Найдено: ${r.results.length}` : 'Похожих объявлений пока нет'}</h2>
  <div class="grid wide">${r.results.map((x) => matchCard(x))}</div>`;

// --- technical support (mobile: app/support.tsx) ------------------------------
// Keys must match SUPPORT_TOPICS in server/src/index.js.
export const TOPICS = { app: 'Ошибка в приложении', ad: 'Проблема с объявлением', fraud: 'Мошенничество', account: 'Аккаунт и вход', other: 'Другое' };

export async function support(root, _id, query) {
  const adId = query.get('ad');
  const tickets = await api('/support');
  render(root, html`<h1>Техническая поддержка</h1>
    <div class="two">
      <form class="card" data-support>
        <p class="note-box">Опишите проблему — ответим в течение рабочего дня. Не присылайте коды из SMS, пароли и данные карт.</p>
        ${adId ? html`<p class="muted small">Обращение по объявлению <a href="#/ad/${adId}">№${adId}</a></p>` : ''}
        <label class="label">Тема</label>${chips('topic', TOPICS, adId ? 'ad' : 'app')}
        <label class="label">Сообщение</label>
        <textarea name="text" rows="6" maxlength="3000" required placeholder="Что случилось и на каком экране?"></textarea>
        <button class="btn">Отправить в поддержку</button>
      </form>
      <div>
        <h2 class="flush">Мои обращения</h2>
        ${tickets.length ? tickets.map((t) => html`<div class="card ticket-card">
          <div class="row"><b class="grow">№${t.id} · ${TOPICS[t.topic] ?? t.topic}</b>
            <span class="${t.status === 'answered' ? 'ok-text' : 'muted'}">${t.status === 'answered' ? 'Есть ответ' : 'В работе'}</span></div>
          <p class="pre">${t.text}</p>
          <span class="muted small">${ago(t.created_at)}</span>
          ${t.reply ? html`<div class="reply"><b>Ответ поддержки</b><p class="pre">${t.reply}</p></div>` : ''}
        </div>`) : html`<p class="muted">Обращений пока нет</p>`}
      </div>
    </div>`);
  const form = $('[data-support]', root);
  const ta = $('[name=text]', form);
  bindChips(form, () => {
    ta.placeholder = chipValue(form, 'topic') === 'fraud' ? 'Что произошло? Просили ли предоплату, коды, данные карты?' : 'Что случилось и на каком экране?';
  });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('button.btn', form);
    btn.disabled = true;
    const ok = await attempt(() => api('/support', { body: { topic: chipValue(form, 'topic') ?? 'other', text: ta.value.trim(), ad_id: adId ? Number(adId) : null } }));
    btn.disabled = false;
    if (!ok) return;
    toast('Обращение отправлено. Ответ придёт в уведомления и появится здесь.');
    history.replaceState(null, '', '#/support');
    support(root, _id, new URLSearchParams());
  };
}

// --- privacy policy (mobile: app/privacy.tsx); readable before sign-in too ----
// Template text for the hackathon prototype — have a lawyer review it before a real launch.
const SECTIONS = [
  ['Общие положения', [
    '«Лапка» — сервис для поиска потерянных и найденных животных и для пристройства питомцев.',
    'Политика объясняет, какие данные мы собираем, зачем и как их защищаем.',
    'Документ подготовлен с учётом Закона РК «О персональных данных и их защите».',
    'Пользуясь сервисом, вы подтверждаете, что ознакомились с Политикой и согласны с ней.',
  ]],
  ['Какие данные мы собираем', [
    'Имя, номер телефона и город — для входа и связи по объявлениям.',
    'Объявления: фото животного, описание, место и время, размер награды.',
    'Переписка в чатах и прикреплённые к ней файлы.',
    'Геолокация — только когда вы сами отмечаете место или включаете фильтр «рядом со мной».',
  ]],
  ['Зачем мы используем данные', [
    'Чтобы показывать объявления и находить похожих животных.',
    'Чтобы присылать уведомления о совпадениях и новых сообщениях.',
    'Чтобы люди могли связаться друг с другом по объявлению.',
    'Мы не продаём данные и не показываем рекламу.',
  ]],
  ['Что видят другие пользователи', [
    'В объявлении видны его текст, фото, район и телефон, который вы указали для связи.',
    'Переписка видна только участникам чата.',
  ]],
  ['Как мы защищаем данные', [
    'Вход по паролю (хранится как хэш scrypt) или по одноразовому коду из SMS; код хранится в виде хэша и действует 5 минут.',
    'Сессии хранятся в виде хэшей; кнопка «Выйти» завершает сессию на сервере.',
    'На сайте вход хранится в защищённой cookie: скрипты страницы её не видят, а другие сайты не могут отправить её вместо вас.',
    'Сообщения в чатах шифруются на сервере (AES-256-GCM).',
    'Ссылки на файлы случайные, их нельзя подобрать.',
    'Число попыток входа и запросов ограничено.',
  ]],
  ['Cookie и локальное хранилище', [
    'Сервис не использует рекламные и аналитические cookie.',
    'Сайт ставит одну cookie — lapka_session: в ней хранится вход, она живёт 30 дней или до нажатия «Выйти».',
    'В локальном хранилище браузера — только отметки о вашем согласии и о том, что вы прочли уведомление о cookie.',
    'Это нужно, чтобы не входить заново при каждом посещении.',
    'Удалить их можно, выйдя из аккаунта или очистив данные сайта в браузере.',
  ]],
  ['Сроки хранения', ['Объявления — пока вы их не закроете или не удалите аккаунт.', 'Коды из SMS — 5 минут.', 'Сессии входа — 30 дней.']],
  ['Ваши права', [
    'Изменить имя и город в профиле.',
    'Закрыть или отредактировать свои объявления.',
    'Отозвать согласие и попросить удалить ваши данные, написав в поддержку.',
  ]],
  ['Безопасность общения', [
    'Никогда не сообщайте коды из SMS, данные карт, пароли и ИИН.',
    'Не переводите предоплату незнакомцам «за находку».',
    'Сотрудники сервиса никогда не запрашивают эти данные.',
  ]],
];

export const privacyHtml = () => html`<article class="privacy">
  <h1>Политика конфиденциальности</h1>
  ${SECTIONS.map(([title, points], i) => html`<h2>${i + 1}. ${title}</h2>
    <ol>${points.map((p, j) => html`<li><span class="muted">${i + 1}.${j + 1}.</span> ${p}</li>`)}</ol>`)}
  <p class="muted">Редакция от 5 декабря 2026 г.</p>
</article>`;

export function privacy(root) {
  render(root, privacyHtml());
}

// --- first-visit consent (mobile: app/welcome.tsx) ------------------------------
const RULES = [
  'Не сообщайте никому коды из SMS — сотрудники «Лапки» их никогда не спрашивают.',
  'Не отправляйте в чатах данные банковских карт, пароли, ИИН и фото документов.',
  'Не указывайте в объявлении домашний адрес — достаточно района или ориентира.',
  'Не переводите предоплату «за находку» незнакомцам: сначала убедитесь, что питомец ваш.',
  'Встречайтесь в людных местах и сообщайте о подозрительных сообщениях.',
];
export const CONSENT_KEY = 'consent_v1';
const COOKIE_NOTICE_KEY = 'cookie_notice_v1';

/** Notice for visitors who haven't consented yet: the site sets only one strictly necessary cookie (sign-in), so it informs, not asks. */
export function cookieNotice() {
  if (localStorage.getItem(COOKIE_NOTICE_KEY) || localStorage.getItem(CONSENT_KEY) || $('.cookie-notice')) return;
  const box = Object.assign(document.createElement('div'), { className: 'cookie-notice card', role: 'region' });
  box.setAttribute('aria-label', 'Уведомление о cookie');
  render(box, html`<span>Мы используем только необходимые cookie — для входа и работы сайта, без рекламы и трекинга. Подробнее — в <a href="#/privacy">политике конфиденциальности</a>.</span>
    <button class="btn">Понятно</button>`);
  $('button', box).onclick = () => { localStorage.setItem(COOKIE_NOTICE_KEY, String(Date.now())); box.remove(); };
  document.body.append(box);
}

export function welcome(onAccept) {
  document.body.innerHTML = String(html`<div class="auth"><div class="card auth-card wide-card">
    <a class="muted small" href="#/ads">← Вернуться к объявлениям</a>
    <img class="auth-logo" src="/logo.png" alt="Логотип Лапки"><h1>Добро пожаловать в Лапку</h1>
    <div class="rules"><b>Берегите свои личные данные</b><ul>${RULES.map((r) => html`<li>${r}</li>`)}</ul></div>
    <label class="check"><input type="checkbox" name="privacy"> <span>Я ознакомлен(а) с <a href="#/privacy" target="_blank">Политикой конфиденциальности</a> и согласен(на) на обработку моих персональных данных.</span></label>
    <label class="check"><input type="checkbox" name="cookies"> <span>Я согласен(на) на использование cookie и локального хранилища браузера — только для входа и работы сервиса, без рекламы и трекинга.</span></label>
    <button class="btn" disabled>Принять и продолжить</button>
    <p class="muted small center">Без согласия пользоваться сервисом нельзя: он хранит ваш телефон и объявления.</p>
  </div></div>`);
  const boxes = [$('[name=privacy]'), $('[name=cookies]')];
  const btn = $('.auth-card .btn');
  for (const b of boxes) b.onchange = () => { btn.disabled = !boxes.every((x) => x.checked); };
  btn.onclick = () => { localStorage.setItem(CONSENT_KEY, String(Date.now())); onAccept(); };
}

// --- A4 flyer (mobile: lib/flyer.ts) ---------------------------------------------
const HEAD = { lost: ['ПОТЕРЯЛСЯ ПИТОМЕЦ', '#C92A2A'], found: ['НАЙДЕН ПИТОМЕЦ', '#2B8A3E'], rehome: ['ИЩЕТ ДОМ', '#1971C2'], adopt_wish: ['ХОЧУ ПРИЮТИТЬ', '#9C36B5'] };

/** Prints an A4 flyer with tear-off phone strips; the browser's print dialog can save it as PDF. */
export function printFlyer(ad) {
  const [head, color] = HEAD[ad.category];
  const facts = [attrsText(ad.attrs), ad.lost_at && `${ad.category === 'lost' ? 'Потерялся' : 'Найден'}: ${dateTime(ad.lost_at)}`, ad.address && `Место: ${ad.address}`].filter(Boolean);
  const doc = html`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Листовка — ${ad.title}</title><style>
    @page { size: A4; margin: 12mm; }
    body { font-family: system-ui, Roboto, Arial, sans-serif; margin: 0; color: #111; }
    .head { background: ${color}; color: #fff; text-align: center; font-size: 44px; font-weight: 900; padding: 14px; letter-spacing: 1px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .photo { display: block; margin: 16px auto; max-width: 100%; max-height: 330px; border-radius: 8px; }
    h1 { text-align: center; font-size: 28px; margin: 10px 0; } ul { font-size: 18px; line-height: 1.5; }
    .desc { font-size: 17px; white-space: pre-wrap; }
    .reward { text-align: center; font-size: 30px; font-weight: 900; color: ${color}; margin: 12px 0; }
    .phone { text-align: center; font-size: 36px; font-weight: 900; margin: 12px 0; }
    .strips { display: flex; border-top: 2px dashed #555; margin-top: 18px; }
    .strip { flex: 1; writing-mode: vertical-rl; transform: rotate(180deg); text-align: center; font-size: 15px; font-weight: 700; padding: 8px 0; height: 150px; border-left: 1px dashed #555; }
  </style></head><body>
    <div class="head">${head}</div>
    ${ad.photo ? html`<img class="photo" src="${location.origin}${photoUrl(ad.photo)}" alt="">` : ''}
    <h1>${ad.title}</h1>
    <ul>${facts.map((f) => html`<li>${f}</li>`)}</ul>
    ${ad.description ? html`<div class="desc">${ad.description}</div>` : ''}
    ${ad.reward ? html`<div class="reward">ВОЗНАГРАЖДЕНИЕ ${money(ad.reward)}</div>` : ''}
    <div class="phone">Тел.: ${ad.phone}</div>
    <div class="strips">${Array.from({ length: 8 }, () => html`<div class="strip">${ad.phone}</div>`)}</div>
  </body></html>`;
  // A hidden iframe instead of window.open: no pop-up blocker, and the page itself stays as it is.
  const frame = Object.assign(document.createElement('iframe'), { style: 'position:fixed;width:0;height:0;border:0;right:0;bottom:0' });
  document.body.append(frame);
  frame.srcdoc = String(doc);
  frame.onload = async () => {
    const img = frame.contentDocument.querySelector('img');
    if (img && !img.complete) await new Promise((r) => { img.onload = img.onerror = r; });
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1000);
  };
}
