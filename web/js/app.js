import { api, getToken, noteLink, setToken } from './api.js';
import { $, $$, attempt, html, icon, render, toast } from './ui.js';
import { pages } from './pages.js';
import { CONSENT_KEY, privacyHtml, welcome } from './more.js';

export const session = { user: null };

const NAV = [['ads', 'Объявления'], ['map', 'Карта'], ['mine', 'Мои объявления'], ['chats', 'Сообщения']];

export const initial = (name) => (name?.trim()[0] ?? '?').toUpperCase();

function shell() {
  if ($('#main')) return;
  document.body.innerHTML = String(html`
    <header class="top">
      <button class="menu" aria-controls="side" title="Меню">${icon('menu')}</button>
      <a class="logo" href="#/ads"><img src="/logo.png" alt="">Лапка</a>
      <span class="grow"></span>
      <a class="btn ghost help" href="#/support" data-nav="support" aria-label="Поддержка">${icon('help')}<span class="wide-only">Поддержка</span></a>
      <a class="bell" href="#/notifications" data-nav="notifications" title="Уведомления" aria-label="Уведомления">${icon('bell')}<b class="count" hidden></b></a>
      <a class="avatar" href="#/profile" data-nav="profile" title="Профиль" aria-label="Профиль"></a>
    </header>
    <div class="layout">
      <aside class="side" id="side"><nav>${[...NAV, ...(session.user.role === 'admin' ? [['admin', 'Админ-панель']] : [])]
        .map(([k, label]) => html`<a href="#/${k}" data-nav="${k}">${label}</a>`)}</nav></aside>
      <div class="scrim"></div>
      <main id="main"></main>
    </div>
    <a class="fab" href="#/new" aria-label="Создать объявление">${icon('plus')}<span class="wide-only">Создать объявление</span></a>`);
  $('.avatar').textContent = initial(session.user.name);
  const restore = () => setNav(!phone.matches && localStorage.getItem('nav') !== 'closed', false);
  restore();
  phone.onchange = restore;
  $('.menu').onclick = () => setNav(document.body.classList.contains('nav-closed'));
  $('.scrim').onclick = () => setNav(false);
  pollNotifications();
}

// On a phone the panel is a drawer over the page: closed at start, not remembered.
const phone = matchMedia('(max-width: 760px)');

/** Opens or closes the left panel; on a computer the choice is remembered between visits. */
function setNav(open, remember = !phone.matches) {
  document.body.classList.toggle('nav-closed', !open);
  $('.menu').setAttribute('aria-expanded', open);
  $('.menu').setAttribute('aria-label', open ? 'Скрыть меню' : 'Показать меню');
  if (remember) localStorage.setItem('nav', open ? 'open' : 'closed');
  // Leaflet sizes its maps on window resize, so tell it the page got wider/narrower after the slide.
  setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
}

// shortcut: polls every 15 s like the mobile app; switch both to push/WebSocket together.
let pollTimer;
function pollNotifications() {
  clearInterval(pollTimer);
  let lastId = null;
  const tick = () => api('/notifications').then((list) => {
    const n = list.filter((x) => !x.read).length;
    const b = $('.bell .count');
    if (b) { b.hidden = !n; b.textContent = n; }
    // Desktop banners like mobile's system notifications; the first load only remembers where we are.
    if (lastId != null && window.Notification?.permission === 'granted') {
      for (const x of list.filter((y) => y.id > lastId && !y.read).reverse()) {
        const note = new Notification('Лапка', { body: x.text, icon: '/logo.png', tag: `lapka-${x.id}` });
        note.onclick = () => { window.focus(); const href = noteLink(x); if (href) location.hash = href; note.close(); };
      }
    }
    lastId = Math.max(lastId ?? 0, ...list.map((x) => x.id));
  }, () => {});
  tick();
  pollTimer = setInterval(tick, 15e3);
}

let cleanup = null;
async function route() {
  const [path, query = ''] = location.hash.slice(2).split('?');
  const [name = 'ads', id] = path.split('/');
  cleanup?.();
  cleanup = null;
  if (!session.user) {
    // The policy is readable before sign-in: the consent screen and registration link to it.
    if (name === 'privacy') {
      document.body.innerHTML = '<div class="auth"><div class="card auth-card wide-card"></div></div>';
      return render($('.auth-card'), html`${privacyHtml()}<a class="btn" href="#/login">Назад</a>`);
    }
    if (!localStorage.getItem(CONSENT_KEY)) return welcome(route);
    document.body.innerHTML = '';
    return renderLogin();
  }
  shell();
  for (const a of $$('[data-nav]')) a.classList.toggle('on', a.dataset.nav === name);
  $('.fab').hidden = name === 'new' || name === 'chats';
  if (phone.matches && !document.body.classList.contains('nav-closed')) setNav(false); // a picked page closes the drawer
  $('#main').classList.toggle('bleed', name === 'map' || name === 'chats'); // edge-to-edge pages, no padding or page scroll
  const page = pages[name] ?? pages.ads;
  const main = $('#main');
  main.innerHTML = '<div class="loading">Загрузка…</div>';
  main.scrollTop = 0;
  try {
    cleanup = (await page(main, id, new URLSearchParams(query))) ?? null;
  } catch (e) {
    main.innerHTML = String(html`<div class="empty">${e.message}</div>`);
  }
}

export function signIn({ token, user }) {
  setToken(token);
  session.user = user;
  // Mobile asks for notification permission right after sign-in; the browser shows its own prompt.
  if (window.Notification?.permission === 'default') Notification.requestPermission().catch(() => {});
  location.hash = '#/ads';
  route();
}

export async function signOut() {
  await api('/auth/logout', { body: {} }).catch(() => {});
  setToken(null);
  session.user = null;
  clearInterval(pollTimer);
  document.body.innerHTML = '';
  location.hash = '#/login';
}

// --- login / registration (same flow as mobile/src/app/login.tsx) ---
const DEMO_PASSWORD = 'Lapka2026demo'; // must match server/src/seed.js; works only while the server runs with DEMO on
const DEMO = [['Аня', 'anya@demo.lapka.kz'], ['Ерлан', 'erlan@demo.lapka.kz'], ['Админ', 'admin@demo.lapka.kz']];

async function post(path, body) {
  return api(path, { body });
}

function renderLogin(mode = 'login', state = {}) {
  const tabs = html`<div class="tabs">
    ${[['login', 'Вход'], ['register', 'Регистрация'], ['sms', 'Вход по SMS']].map(([k, l]) => html`<button class="tab${mode === k ? ' on' : ''}" data-mode="${k}">${l}</button>`)}
  </div>`;
  const forms = {
    login: html`<form>
      <label class="label">Телефон или почта</label><input name="login" autocomplete="username" required>
      <label class="label">Пароль</label><input name="password" type="password" autocomplete="current-password" required>
      <button class="btn">Войти</button>
      <p class="muted small">Демо-аккаунты: ${DEMO.map(([l, login]) => html`<a href="#" data-demo="${login}">${l}</a> `)}</p>
    </form>`,
    register: html`<form>
      <label class="label">Имя</label><input name="name" required maxlength="60">
      <label class="label">Телефон</label><input name="phone" type="tel" required placeholder="+7 700 000 00 00">
      <label class="label">Почта</label><input name="email" type="email" required>
      <label class="label">Город</label><input name="city" maxlength="60" placeholder="Алматы">
      <label class="label">Пароль — не короче 8 символов, буквы и цифры</label><input name="password" type="password" autocomplete="new-password" required minlength="8">
      <label class="label">Повторите пароль</label><input name="again" type="password" autocomplete="new-password" required>
      <label class="check"><input type="checkbox" name="consent" required> <span>Согласен с <a href="#/privacy" target="_blank">политикой конфиденциальности</a> и обработкой персональных данных</span></label>
      <button class="btn">Зарегистрироваться</button>
    </form>`,
    verify: html`<form>
      <p>Мы отправили коды на ${state.phone} и на почту.</p>
      ${state.dev_phone_code ? html`<p class="muted small">Тестовый режим: SMS ${state.dev_phone_code}, письмо ${state.dev_email_code}</p>` : ''}
      <label class="label">Код из SMS</label><input name="phone_code" inputmode="numeric" required>
      <label class="label">Код из письма</label><input name="email_code" inputmode="numeric" required>
      <button class="btn">Подтвердить</button>
      <button type="button" class="btn ghost" data-resend>Отправить коды ещё раз</button>
    </form>`,
    sms: html`<form>
      <label class="label">Телефон</label><input name="phone" type="tel" required value="${state.phone ?? ''}">
      ${state.sent ? html`
        ${state.dev_code ? html`<p class="muted small">Тестовый режим: код ${state.dev_code}</p>` : ''}
        <label class="label">Код из SMS</label><input name="code" inputmode="numeric" required>
        <button class="btn">Войти</button>` : html`<button class="btn">Получить код</button>`}
    </form>`,
  };
  document.body.innerHTML = String(html`<div class="auth"><div class="card auth-card">
    <img class="auth-logo" src="/logo.png" alt="Логотип Лапки"><h1>Лапка</h1><p class="muted">Поиск потерянных животных</p>
    ${mode === 'verify' ? '' : tabs}${forms[mode]}
  </div></div>`);

  for (const b of $$('[data-mode]')) b.onclick = () => renderLogin(b.dataset.mode);
  for (const a of $$('[data-demo]')) a.onclick = (e) => { e.preventDefault(); attempt(async () => signIn(await post('/auth/login', { login: a.dataset.demo, password: DEMO_PASSWORD }))); };
  const resend = $('[data-resend]');
  if (resend) resend.onclick = () => attempt(async () => renderLogin('verify', { phone: state.phone, ...(await post('/auth/register/resend', { phone: state.phone })) }));

  const form = $('.auth form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const btn = $('button.btn:not(.ghost)', form);
    btn.disabled = true;
    try {
      if (mode === 'login') signIn(await post('/auth/login', { login: f.login, password: f.password }));
      if (mode === 'register') {
        if (f.password !== f.again) throw new Error('Пароли не совпадают');
        const r = await post('/auth/register', { name: f.name, phone: f.phone, email: f.email, city: f.city || null, password: f.password, consent: true });
        renderLogin('verify', { phone: f.phone, ...r });
      }
      if (mode === 'verify') signIn(await post('/auth/register/verify', { phone: state.phone, phone_code: f.phone_code, email_code: f.email_code }));
      if (mode === 'sms') {
        if (state.sent) signIn(await post('/auth/verify', { phone: f.phone, code: f.code }));
        else renderLogin('sms', { phone: f.phone, sent: true, ...(await post('/auth/request', { phone: f.phone })) });
      }
    } catch (err) {
      // Password is right but the account isn't confirmed yet: go to the codes step.
      if (err.data?.need_verify) return renderLogin('verify', err.data);
      toast(err.message, true);
      btn.disabled = false;
    }
  };
}

window.addEventListener('hashchange', route);

(async () => {
  if (getToken()) session.user = await api('/me').catch(() => null);
  if (!session.user) setToken(null);
  route();
})();
