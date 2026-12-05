import { ago, api, dateTime } from './api.js';
import { session } from './app.js';
import { $, $$, attempt, badge, html, render, toast } from './ui.js';

// Same sections as mobile/src/app/admin.tsx. The server checks role = admin on every request; this only hides the UI.
const TABS = { support: 'Обращения', ads: 'Объявления', users: 'Пользователи' };
const STAT_LABELS = {
  users: 'Пользователей', blocked: 'Заблокировано', ads: 'Объявлений', active_ads: 'Активных объявлений',
  matches: 'Совпадений найдено', confirmed: 'Подтверждено владельцами', open_tickets: 'Открытых обращений',
};
const TOPICS = { app: 'Приложение', ad: 'Объявление', fraud: 'Мошенничество', account: 'Аккаунт', other: 'Другое' };

export async function admin(root, _id, query) {
  if (session.user.role !== 'admin') return render(root, html`<div class="empty">Раздел только для администратора</div>`);
  const tab = TABS[query.get('tab')] ? query.get('tab') : 'support';
  const q = query.get('q') ?? '';
  const stats = await api('/admin/stats');
  render(root, html`<h1>Админ-панель</h1>
    <div class="stats">${Object.entries(stats).map(([k, v]) => html`<div class="card stat"><b>${v}</b><span class="muted small">${STAT_LABELS[k] ?? k}</span></div>`)}</div>
    <div class="row admin-bar">
      <div class="tabs">${Object.entries(TABS).map(([k, l]) => html`<a class="tab${tab === k ? ' on' : ''}" href="#/admin?tab=${k}">${l}</a>`)}</div>
      <span class="grow"></span>
      ${tab !== 'support' ? html`<input type="search" class="admin-search" name="q" value="${q}" placeholder="${tab === 'ads' ? 'Поиск по объявлениям' : 'Имя, телефон или почта'}" aria-label="Поиск">` : ''}
    </div>
    <div data-list></div>`);

  const box = $('[data-list]', root);
  const load = async (text = q) => {
    const list = await attempt(() => api(`/admin/${tab}${tab === 'support' ? '' : `?q=${encodeURIComponent(text.trim())}`}`)) ?? [];
    ({ support: tickets, ads, users })[tab](box, list, () => admin(root, _id, query));
  };
  const search = $('[name=q]', root);
  let t;
  if (search) {
    search.oninput = () => {
      clearTimeout(t);
      // Keep the query in the address so «назад» from an opened ad returns to the same search.
      t = setTimeout(() => { history.replaceState(null, '', `#/admin?tab=${tab}&q=${encodeURIComponent(search.value)}`); load(search.value); }, 300);
    };
  }
  await load();
  return () => clearTimeout(t);
}

function tickets(box, list, reload) {
  render(box, list.length ? list.map((t) => html`<div class="card ticket-admin">
    <div class="row"><b class="grow">№${t.id} · ${t.user_name} · ${TOPICS[t.topic] ?? t.topic}</b>
      <span class="${t.status === 'open' ? 'reward' : 'ok-text'}">${t.status === 'open' ? 'Открыто' : 'Отвечено'}</span></div>
    ${t.ad_title ? html`<a class="small" href="#/ad/${t.ad_id}">Объявление: «${t.ad_title}»</a>` : ''}
    <p class="pre">${t.text}</p>
    <span class="muted small">${t.user_phone} · ${dateTime(t.created_at)}</span>
    ${t.reply ? html`<p class="reply pre"><b>Ответ:</b> ${t.reply}</p>` : html`<form class="row reply-form" data-id="${t.id}">
      <textarea name="reply" rows="2" maxlength="3000" placeholder="Ответ пользователю" required></textarea>
      <button class="btn">Ответить</button>
    </form>`}
  </div>`) : html`<div class="empty">Обращений нет</div>`);
  for (const f of $$('.reply-form', box)) {
    f.onsubmit = async (e) => {
      e.preventDefault();
      $('button', f).disabled = true;
      if (await attempt(() => api(`/admin/support/${f.dataset.id}/reply`, { body: { reply: f.reply.value.trim() } }))) { toast('Ответ отправлен'); reload(); }
      else $('button', f).disabled = false;
    };
  }
}

function ads(box, list, reload) {
  render(box, list.length ? html`<div class="table-scroll"><table class="card table">
    <thead><tr><th>№</th><th>Объявление</th><th>Категория</th><th>Автор</th><th>Создано</th><th>Статус</th><th></th></tr></thead>
    <tbody>${list.map((a) => html`<tr>
      <td>${a.id}</td><td><a href="#/ad/${a.id}">${a.title}</a></td><td>${badge(a.category)}</td><td>${a.user_name}</td>
      <td class="muted">${ago(a.created_at)}</td><td>${a.status === 'active' ? 'активно' : 'закрыто'}</td>
      <td><button class="btn ghost danger small-btn" data-del="${a.id}" data-title="${a.title}" data-user="${a.user_name}">Удалить</button></td>
    </tr>`)}</tbody></table></div>` : html`<div class="empty">Ничего не найдено</div>`);
  for (const b of $$('[data-del]', box)) {
    b.onclick = () => confirm(`Удалить объявление «${b.dataset.title}» (${b.dataset.user})? Автор получит уведомление. Это нельзя отменить.`)
      && attempt(async () => { await api(`/admin/ads/${b.dataset.del}`, { method: 'DELETE' }); toast('Объявление удалено'); reload(); });
  }
}

function users(box, list, reload) {
  render(box, list.length ? html`<div class="table-scroll"><table class="card table">
    <thead><tr><th>№</th><th>Имя</th><th>Телефон</th><th>Почта</th><th>Объявлений</th><th>Статус</th><th></th></tr></thead>
    <tbody>${list.map((u) => html`<tr class="${u.blocked ? 'blocked' : ''}">
      <td>${u.id}</td><td>${u.name}${u.role === 'admin' ? html` <span class="muted small">админ</span>` : ''}</td><td>${u.phone}</td><td>${u.email ?? ''}</td>
      <td>${u.ads}</td><td>${u.blocked ? 'заблокирован' : u.verified ? 'подтверждён' : 'не подтверждён'}</td>
      <td>${u.role !== 'admin' ? html`<button class="btn ghost small-btn ${u.blocked ? '' : 'danger'}" data-block="${u.id}" data-on="${u.blocked ? '' : 1}" data-name="${u.name}, ${u.phone}">${u.blocked ? 'Разблокировать' : 'Заблокировать'}</button>` : ''}</td>
    </tr>`)}</tbody></table></div>` : html`<div class="empty">Никого не найдено</div>`);
  for (const b of $$('[data-block]', box)) {
    const block = !!b.dataset.on;
    b.onclick = () => confirm(block ? `Заблокировать ${b.dataset.name}? Все сессии пользователя будут завершены.` : `Разблокировать ${b.dataset.name}?`)
      && attempt(async () => { await api(`/admin/users/${b.dataset.block}/block`, { body: { blocked: block } }); reload(); });
  }
}
