/* لوحة إدارة RABTO — واجهة بتكلم الـ API الحقيقي. مفيش بيانات ثابتة هنا. */
const API = '/api/v1';
const TOKEN_KEY = 'rabto_admin_token';
const REFRESH_KEY = 'rabto_admin_refresh';
const EXPIRES_KEY = 'rabto_admin_expires';

const state = {
  token: sessionStorage.getItem(TOKEN_KEY) || null,
  refreshToken: sessionStorage.getItem(REFRESH_KEY) || null,
  expiresAt: Number(sessionStorage.getItem(EXPIRES_KEY) || 0),
  me: null, route: null, pages: {},
};

function saveSession(data) {
  state.token = data.accessToken;
  state.refreshToken = data.refreshToken;
  state.expiresAt = Date.now() + (data.accessExpiresIn || 900) * 1000;
  sessionStorage.setItem(TOKEN_KEY, state.token);
  sessionStorage.setItem(REFRESH_KEY, state.refreshToken);
  sessionStorage.setItem(EXPIRES_KEY, String(state.expiresAt));
}

/** بيجدّد الـ access token بالـ refresh token. بيرجّع true لو نجح. */
async function refreshSession() {
  if (!state.refreshToken) return false;
  try {
    const res = await fetch(API + '/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: state.refreshToken }),
    });
    if (!res.ok) return false;
    saveSession(await res.json());
    return true;
  } catch {
    return false;
  }
}

const SECTIONS = [
  { key: 'dashboard',  label: 'لوحة المعلومات', perm: 'reports.view' },
  { key: 'providers',  label: 'الصنايعية',      perm: 'providers.review' },
  { key: 'shops',      label: 'المحلات',        perm: 'shops.review' },
  { key: 'requests',   label: 'الطلبات',        perm: 'requests.view' },
  { key: 'complaints', label: 'الشكاوى',        perm: 'complaints.manage' },
  { key: 'accounts',   label: 'الحسابات',       perm: 'users.manage' },
  { key: 'staff',      label: 'الموظفين',       perm: 'admin' },
  { key: 'reports',    label: 'التقارير',       perm: 'reports.view' },
];

const STATUS_AR = {
  PENDING: 'مستني', VERIFIED: 'معتمد', REJECTED: 'مرفوض', SUSPENDED: 'موقوف',
  ACTIVE: 'نشط', SEARCHING: 'بيدور على صنايعي', ACCEPTED: 'اتقبل', ON_WAY: 'في الطريق',
  WORKING: 'شغال', DONE: 'خلص', RATED: 'اتقيّم', CANCELLED: 'ملغي',
  OFFERED: 'مستني رد', DECLINED: 'رفض', EXPIRED: 'انتهى', WITHDRAWN: 'اتسحب',
  OPEN: 'مفتوحة', IN_PROGRESS: 'شغال عليها', CLOSED: 'مقفولة',
  CUSTOMER: 'عميل', PROVIDER: 'صنايعي', SHOP_OWNER: 'صاحب محل', ADMIN: 'مدير', STAFF: 'موظف',
};

const $ = (sel) => document.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (d) => (d ? new Date(d).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const badge = (s) => `<span class="badge ${esc(s)}">${esc(STATUS_AR[s] || s || '—')}</span>`;
async function downloadCsv(path, filename) {
  if (state.refreshToken && state.expiresAt && Date.now() > state.expiresAt - 60000) await refreshSession();
  const res = await fetch(API + path, { headers: { Authorization: 'Bearer ' + state.token } });
  if (!res.ok) { toast('تعذّر التصدير (' + res.status + ')', 'err'); return; }
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const num = (n) => new Intl.NumberFormat('ar-EG-u-nu-latn').format(n ?? 0);

function can(perm) {
  if (!state.me) return false;
  if (state.me.role === 'ADMIN') return true;
  if (perm === 'admin') return false;
  return (state.me.permissions || []).includes(perm);
}

function toast(msg, kind = '') {
  const box = document.createElement('div');
  box.className = 'toast ' + kind;
  box.textContent = msg;
  $('#toasts').appendChild(box);
  setTimeout(() => box.remove(), 5200);
}

async function api(path, opts = {}) {
  const { method = 'GET', body, auth = true, retried = false } = opts;
  // قبل أي طلب: لو التوكن قرب ينتهي بنجدده بدل ما الطلب يفشل
  if (auth && state.refreshToken && state.expiresAt && Date.now() > state.expiresAt - 60000) {
    await refreshSession();
  }
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && state.token) headers.Authorization = 'Bearer ' + state.token;
  const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) {
    // 401 مع توكن شغّال: بنجدد مرة واحدة ونعيد الطلب
    if (res.status === 401 && auth && !retried) {
      const refreshed = await refreshSession();
      if (refreshed) return api(path, { ...opts, retried: true });
      logout();
    }
    const raw = data && (data.message || data.error);
    const msg = Array.isArray(raw) ? raw.join('، ') : raw || `خطأ ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

function closeModal() { $('#modal').hidden = true; $('#modal-body').innerHTML = ''; }
function openModal(html) { $('#modal-body').innerHTML = html; $('#modal').hidden = false; }

function ask({ title, label, placeholder = '', required = false, danger = false, confirmText = 'تأكيد' }) {
  return new Promise((resolve) => {
    openModal(`
      <h3 style="margin-bottom:12px">${esc(title)}</h3>
      <label class="muted small">${esc(label)}</label>
      <textarea id="ask-input" placeholder="${esc(placeholder)}" style="width:100%;margin-top:8px"></textarea>
      <div class="row" style="margin-top:14px;justify-content:flex-start">
        <button id="ask-ok" class="btn ${danger ? 'danger' : 'primary'}">${esc(confirmText)}</button>
        <button id="ask-cancel" class="btn ghost">إلغاء</button>
      </div>`);
    const done = (value) => { closeModal(); resolve(value); };
    $('#ask-ok').onclick = () => {
      const v = $('#ask-input').value.trim();
      if (required && !v) { toast('اكتب السبب الأول', 'err'); return; }
      done(v);
    };
    $('#ask-cancel').onclick = () => done(null);
  });
}

async function login(email, password) {
  const data = await api('/auth/login', { method: 'POST', body: { email, password }, auth: false });
  saveSession(data);
  await loadMe();
}

async function loadMe() {
  state.me = await api('/admin/me');
  if (!['ADMIN', 'STAFF'].includes(state.me.role)) throw new Error('الحساب ده مش تابع للإدارة');
}

function logout() {
  state.token = null;
  state.refreshToken = null;
  state.expiresAt = 0;
  state.me = null;
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
  sessionStorage.removeItem(EXPIRES_KEY);
  $('#app').hidden = true;
  $('#login').hidden = false;
}

function renderShell() {
  $('#login').hidden = true;
  $('#app').hidden = false;
  const allowed = SECTIONS.filter((s) => can(s.perm));
  $('#nav').innerHTML = allowed
    .map((s) => `<a data-route="${s.key}" class="${state.route === s.key ? 'active' : ''}">${esc(s.label)}</a>`)
    .join('');
  $('#nav').querySelectorAll('a').forEach((a) => { a.onclick = () => navigate(a.dataset.route); });
  const label = state.me.role === 'ADMIN' ? 'مدير أساسي (كل الصلاحيات)' : 'موظف بصلاحيات محددة';
  $('#who').innerHTML = `<div>${state.me.role === 'ADMIN' ? 'المدير الأساسي' : 'موظف'}</div>
    <div style="opacity:.75">${esc(label)}</div>`;
}

function navigate(route) {
  const target = SECTIONS.find((s) => s.key === route);
  if (!target || !can(target.perm)) { toast('الصفحة دي مش ضمن صلاحياتك', 'err'); return; }
  state.route = route;
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === route));
  $('#page-title').textContent = target.label;
  render();
}

async function render() {
  const view = $('#view');
  view.innerHTML = '<div class="panel empty">جاري التحميل…</div>';
  try {
    if (state.route === 'dashboard') await viewDashboard(view);
    else if (state.route === 'providers') await viewProviders(view);
    else if (state.route === 'shops') await viewShops(view);
    else if (state.route === 'requests') await viewRequests(view);
    else if (state.route === 'complaints') await viewComplaints(view);
    else if (state.route === 'accounts') await viewAccounts(view);
    else if (state.route === 'staff') await viewStaff(view);
    else if (state.route === 'reports') await viewReports(view);
  } catch (e) {
    view.innerHTML = `<div class="panel empty">تعذّر تحميل الصفحة: ${esc(e.message)}${e.status ? ` (${e.status})` : ''}</div>`;
  }
}

async function viewDashboard(view) {
  const [stats, audit] = await Promise.all([api('/admin/stats'), api('/admin/audit')]);
  const get = (arr, k) => (arr.find((x) => x.key === k) || {}).count || 0;
  const reqs = stats.requests.byStatus;
  const maxDay = Math.max(1, ...stats.requests.last14.map((d) => d.total));

  view.innerHTML = `
    <div class="cards">
      <div class="card"><div class="k">إجمالي الطلبات</div><div class="v">${num(stats.requests.total)}</div>
        <div class="s">${num(stats.requests.rerouted)} طلب اتعاد توجيهه</div></div>
      <div class="card"><div class="k">طلبات شغالة دلوقتي</div>
        <div class="v">${num(get(reqs, 'SEARCHING') + get(reqs, 'ACCEPTED') + get(reqs, 'ON_WAY') + get(reqs, 'WORKING'))}</div>
        <div class="s">${num(get(reqs, 'SEARCHING'))} بيدور على صنايعي</div></div>
      <div class="card"><div class="k">صنايعية معتمدين</div><div class="v">${num(get(stats.providers.byStatus, 'VERIFIED'))}</div>
        <div class="s">${num(get(stats.providers.byStatus, 'PENDING'))} مستنيين الاعتماد</div></div>
      <div class="card"><div class="k">محلات معتمدة</div><div class="v">${num(get(stats.shops.byStatus, 'VERIFIED'))}</div>
        <div class="s">${num(get(stats.shops.byStatus, 'PENDING'))} مستنيين الاعتماد · ${num(stats.products.active)} منتج نشط</div></div>
      <div class="card"><div class="k">شكاوى مفتوحة</div><div class="v">${num(get(stats.complaints.byStatus, 'OPEN') + get(stats.complaints.byStatus, 'IN_PROGRESS'))}</div>
        <div class="s">${num(get(stats.complaints.byStatus, 'CLOSED'))} مقفولة</div></div>
      <div class="card"><div class="k">متوسط التقييم</div><div class="v">${stats.ratings.avg || '—'}</div>
        <div class="s">من ${num(stats.ratings.count)} تقييم</div></div>
    </div>

    <div class="grid2">
      <div class="panel">
        <h3>طلبات آخر 14 يوم</h3>
        <div class="bars">
          ${stats.requests.last14.map((d) => `<div class="bar" style="height:${Math.round((d.total / maxDay) * 100)}%"><b>${d.total}</b><span>${d.day.slice(5)}</span></div>`).join('')}
        </div>
        <div style="height:22px"></div>
      </div>
      <div class="panel">
        <h3>الطلبات حسب الحالة</h3>
        <table><tbody>
          ${['SEARCHING', 'ACCEPTED', 'ON_WAY', 'WORKING', 'DONE', 'RATED', 'CANCELLED']
            .map((k) => `<tr><td>${badge(k)}</td><td>${num(get(reqs, k))}</td></tr>`).join('')}
        </tbody></table>
      </div>
    </div>

    <div class="grid2">
      <div class="panel">
        <h3>أعلى المناطق طلبات</h3>
        <table><tbody>${stats.topAreas.map((a) => `<tr><td>${esc(a.area)}</td><td>${num(a.count)}</td></tr>`).join('') || '<tr><td class="muted">مفيش بيانات</td></tr>'}</tbody></table>
      </div>
      <div class="panel">
        <h3>أكتر صنايعية شغل</h3>
        <table><thead><tr><th>الاسم</th><th>شغل مكتمل</th><th>التقييم</th></tr></thead><tbody>
          ${stats.topProviders.map((p) => `<tr><td>${esc(p.name)}</td><td>${num(p.jobs)}</td><td>${p.rating || '—'}</td></tr>`).join('') || '<tr><td class="muted">مفيش بيانات</td></tr>'}
        </tbody></table>
      </div>
    </div>

    <div class="panel">
      <h3>آخر حركات الإدارة</h3>
      <table><thead><tr><th>الوقت</th><th>الحركة</th><th>الموظف</th><th>التفاصيل</th></tr></thead><tbody>
        ${audit.entries.slice(0, 8).map((e) => `<tr><td>${fmt(e.createdAt)}</td><td>${esc(e.action)}</td>
          <td>${esc(e.actor ? e.actor.name : 'النظام')}</td><td class="muted small">${esc(JSON.stringify(e.meta || {}))}</td></tr>`).join('') || '<tr><td class="muted">مفيش حركات</td></tr>'}
      </tbody></table>
    </div>`;
}

let AREA_TREE = null;
async function areaMarkazs() {
  if (AREA_TREE) return AREA_TREE;
  const d = await api('/areas/tree', { auth: false });
  AREA_TREE = (d.markazs || []).map((m) => m.markaz);
  return AREA_TREE;
}
function areaOptions(selected) {
  return ['', ...(AREA_TREE || [])].map((m) => `<option value="${esc(m)}" ${m === selected ? 'selected' : ''}>${m ? esc(m) : 'كل المراكز'}</option>`).join('');
}

async function viewProviders(view) {
  const page = state.pages.providers || 1;
  const status = state.pages.providersStatus ?? 'PENDING';
  const q = state.pages.providersQ || '';
  const ar = state.pages.providersArea || '';
  await areaMarkazs();
  const qs = `status=${status}&q=${encodeURIComponent(q)}&area=${encodeURIComponent(ar)}`;
  const data = await api(`/admin/providers?${qs}&page=${page}`);
  view.innerHTML = `
    <div class="panel">
      <div class="filters">
        <label class="muted small">الحالة</label>
        <select id="prov-status">
          ${[['', 'الكل'], ['PENDING', STATUS_AR.PENDING], ['VERIFIED', STATUS_AR.VERIFIED], ['REJECTED', STATUS_AR.REJECTED]].map(([s, l]) => `<option value="${s}" ${s === status ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <select id="prov-area">${areaOptions(ar)}</select>
        <input id="prov-q" placeholder="بحث بالاسم أو الموبايل أو الورشة" value="${esc(q)}" />
        <button class="btn small" id="prov-search">بحث</button>
        <button class="btn small" id="prov-export">تصدير CSV</button>
        <span class="muted small">${num(data.count)} صنايعي</span>
      </div>
    </div>
    <div class="panel">
      <table><thead><tr><th>الاسم</th><th>الموبايل</th><th>التخصصات</th><th>المناطق</th><th>مواعيد الشغل</th><th>التقييم</th><th>شغل</th><th>الحالة</th><th>إجراء</th></tr></thead>
      <tbody>
        ${data.providers.map((p) => `<tr>
          <td>${esc(p.user.name)}${p.workshopName ? `<div class="muted small">${esc(p.workshopName)}</div>` : ''}${p.user.email ? `<div class="muted small">${esc(p.user.email)}</div>` : ''}</td>
          <td dir="ltr">${esc(p.user.phone || '—')}</td>
          <td>${p.trades.map((t) => `<span class="chip">${esc(t)}</span>`).join(' ') || '—'}</td>
          <td>${p.areas.map((a) => `<span class="chip">${esc(a)}</span>`).join(' ') || '—'}</td>
          <td class="muted">${esc(p.workingHours || '—')}${p.areaText ? `<div class="muted small">منطقة مكتوبة: ${esc(p.areaText)}</div>` : ''}</td>
          <td>${p.ratingAvg ? p.ratingAvg.toFixed(1) : '—'}</td>
          <td>${num(p.jobsCount)}</td>
          <td>${badge(p.status)}</td>
          <td class="actions">
            ${p.status !== 'VERIFIED' ? `<button class="btn primary small" data-approve="${p.id}">اعتماد</button>` : ''}
            ${p.status !== 'REJECTED' ? `<button class="btn danger small" data-reject="${p.id}">رفض</button>` : ''}
            ${p.status === 'VERIFIED' || p.status === 'REJECTED' ? '' : ''}
          </td>
        </tr>`).join('') || '<tr><td colspan="9" class="empty">مفيش صنايعية في الحالة دي</td></tr>'}
      </tbody></table>
      <div class="pager">
        <button class="btn small" id="prev" ${page <= 1 ? 'disabled' : ''}>السابق</button>
        <span>صفحة ${page}</span>
        <button class="btn small" id="next" ${page * 20 >= data.count ? 'disabled' : ''}>التالي</button>
      </div>
    </div>`;

  $('#prov-status').onchange = (e) => { state.pages.providersStatus = e.target.value; state.pages.providers = 1; render(); };
  $('#prov-area').onchange = (e) => { state.pages.providersArea = e.target.value; state.pages.providers = 1; render(); };
  const doSearch = () => { state.pages.providersQ = $('#prov-q').value.trim(); state.pages.providers = 1; render(); };
  $('#prov-search').onclick = doSearch;
  $('#prov-q').onkeydown = (e) => { if (e.key === 'Enter') doSearch(); };
  $('#prov-export').onclick = () => downloadCsv(`/admin/providers-export?${qs}`, 'rabto-providers.csv');
  $('#prev').onclick = () => { state.pages.providers = page - 1; render(); };
  $('#next').onclick = () => { state.pages.providers = page + 1; render(); };
  view.querySelectorAll('[data-approve]').forEach((b) => {
    b.onclick = async () => {
      try { await api(`/admin/providers/${b.dataset.approve}/approve`, { method: 'POST' }); toast('اتعتمد', 'ok'); render(); }
      catch (e) { toast(e.message, 'err'); }
    };
  });
  view.querySelectorAll('[data-reject]').forEach((b) => {
    b.onclick = async () => {
      const reason = await ask({ title: 'رفض صنايعي', label: 'سبب الرفض (اختياري)', danger: true, confirmText: 'رفض' });
      if (reason === null) return;
      try { await api(`/admin/providers/${b.dataset.reject}/reject`, { method: 'POST', body: { reason } }); toast('اترفض', 'ok'); render(); }
      catch (e) { toast(e.message, 'err'); }
    };
  });
}

async function viewShops(view) {
  const page = state.pages.shops || 1;
  const status = state.pages.shopsStatus ?? 'PENDING';
  const q = state.pages.shopsQ || '';
  const ar = state.pages.shopsArea || '';
  await areaMarkazs();
  const qs = `status=${status}&q=${encodeURIComponent(q)}&area=${encodeURIComponent(ar)}`;
  const data = await api(`/admin/shops?${qs}&page=${page}`);
  view.innerHTML = `
    <div class="panel">
      <div class="filters">
        <label class="muted small">الحالة</label>
        <select id="shop-status">
          ${[['', 'الكل'], ['PENDING', STATUS_AR.PENDING], ['VERIFIED', STATUS_AR.VERIFIED], ['REJECTED', STATUS_AR.REJECTED], ['SUSPENDED', STATUS_AR.SUSPENDED]].map(([s, l]) => `<option value="${s}" ${s === status ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <select id="shop-area">${areaOptions(ar)}</select>
        <input id="shop-q" placeholder="بحث باسم المحل أو الموبايل أو النوع" value="${esc(q)}" />
        <button class="btn small" id="shop-search">بحث</button>
        <button class="btn small" id="shop-export">تصدير CSV</button>
        <span class="muted small">${num(data.count)} محل</span>
      </div>
    </div>
    <div class="panel">
      <table><thead><tr><th>المحل</th><th>النوع</th><th>المنطقة</th><th>موبايل</th><th>مواعيد الشغل</th><th>صاحبه</th><th>تاريخ التسجيل</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>
        ${(data.shops || []).map((s) => `<tr>
          <td>${esc(s.nameAr)}</td><td>${esc(s.category)}</td>
          <td>${esc((s.area && s.area.nameAr) || '—')}${s.area && s.area.centerAr ? `<div class="muted small">${esc(s.area.centerAr)}</div>` : ''}${s.areaText ? `<div class="muted small">مكتوبة: ${esc(s.areaText)}</div>` : ''}</td>
          <td dir="ltr">${esc(s.phone || (s.owner && s.owner.phone) || '—')}</td>
          <td class="muted">${esc(s.workingHours || '—')}</td>
          <td>${esc((s.owner && s.owner.name) || '—')}<div class="muted small">${esc((s.owner && s.owner.email) || '')}</div></td>
          <td>${fmt(s.createdAt)}</td>
          <td>${badge(s.status)}</td>
          <td class="actions">
            ${s.status !== 'VERIFIED' ? `<button class="btn primary small" data-approve="${s.id}">اعتماد</button>` : ''}
            ${s.status !== 'REJECTED' ? `<button class="btn danger small" data-reject="${s.id}">رفض</button>` : ''}
          </td>
        </tr>`).join('') || '<tr><td colspan="9" class="empty">مفيش محلات في الحالة دي</td></tr>'}
      </tbody></table>
      <div class="pager">
        <button class="btn small" id="sprev" ${page <= 1 ? 'disabled' : ''}>السابق</button>
        <span>صفحة ${page}</span>
        <button class="btn small" id="snext" ${page * 20 >= data.count ? 'disabled' : ''}>التالي</button>
      </div>
    </div>`;
  $('#shop-status').onchange = (e) => { state.pages.shopsStatus = e.target.value; state.pages.shops = 1; render(); };
  $('#shop-area').onchange = (e) => { state.pages.shopsArea = e.target.value; state.pages.shops = 1; render(); };
  const doSearch = () => { state.pages.shopsQ = $('#shop-q').value.trim(); state.pages.shops = 1; render(); };
  $('#shop-search').onclick = doSearch;
  $('#shop-q').onkeydown = (e) => { if (e.key === 'Enter') doSearch(); };
  $('#shop-export').onclick = () => downloadCsv(`/admin/shops-export?${qs}`, 'rabto-shops.csv');
  $('#sprev').onclick = () => { state.pages.shops = page - 1; render(); };
  $('#snext').onclick = () => { state.pages.shops = page + 1; render(); };
  view.querySelectorAll('[data-approve]').forEach((b) => {
    b.onclick = async () => {
      try { await api(`/admin/shops/${b.dataset.approve}/approve`, { method: 'POST' }); toast('المحل اتعمد', 'ok'); render(); }
      catch (e) { toast(e.message, 'err'); }
    };
  });
  view.querySelectorAll('[data-reject]').forEach((b) => {
    b.onclick = async () => {
      const reason = await ask({ title: 'رفض محل', label: 'سبب الرفض (اختياري)', danger: true, confirmText: 'رفض' });
      if (reason === null) return;
      try { await api(`/admin/shops/${b.dataset.reject}/reject`, { method: 'POST', body: { reason } }); toast('المحل اترفض', 'ok'); render(); }
      catch (e) { toast(e.message, 'err'); }
    };
  });
}

async function viewRequests(view) {
  const page = state.pages.requests || 1;
  const status = state.pages.requestsStatus || '';
  const q = state.pages.requestsQ || '';
  const data = await api(`/admin/requests?status=${encodeURIComponent(status)}&q=${encodeURIComponent(q)}&page=${page}`);
  view.innerHTML = `
    <div class="panel">
      <div class="filters">
        <input type="search" id="req-q" placeholder="رقم الطلب" value="${esc(q)}" />
        <select id="req-status">
          <option value="">كل الحالات</option>
          ${['SEARCHING', 'ACCEPTED', 'ON_WAY', 'WORKING', 'DONE', 'RATED', 'CANCELLED'].map((s) => `<option value="${s}" ${s === status ? 'selected' : ''}>${STATUS_AR[s]}</option>`).join('')}
        </select>
        <button class="btn small" id="req-search">بحث</button>
        <span style="flex:1"></span>
        <button class="btn gold small" id="sweep">تقفيل العروض المنتهية الآن</button>
      </div>
    </div>
    <div class="panel">
      <table><thead><tr><th>الطلب</th><th>العميل</th><th>الصنايعي</th><th>الخدمة</th><th>المنطقة</th><th>الحالة</th><th>عروض</th><th>رسايل</th><th>إعادة توجيه</th><th>التاريخ</th></tr></thead><tbody>
        ${data.requests.map((r) => `<tr data-open="${r.id}" style="cursor:pointer">
          <td><b>${esc(r.code)}</b><div class="muted small">${esc((r.note || '').slice(0, 40))}</div></td>
          <td>${esc((r.customer && r.customer.name) || '—')}</td>
          <td>${esc((r.provider && r.provider.name) || '—')}</td>
          <td>${esc(r.trade)}</td><td>${esc(r.area)}</td>
          <td>${badge(r.status)}${r.assignment ? `<div class="muted small">توجيه: ${esc(STATUS_AR[r.assignment.status] || r.assignment.status)}</div>` : ''}</td>
          <td>${num(r.offers)}</td><td>${num(r.messages)}</td><td>${num(r.reroutes)}</td>
          <td class="muted small">${fmt(r.createdAt)}</td>
        </tr>`).join('') || '<tr><td colspan="10" class="empty">مفيش طلبات</td></tr>'}
      </tbody></table>
      <div class="pager">
        <button class="btn small" id="prev" ${page <= 1 ? 'disabled' : ''}>السابق</button>
        <span>صفحة ${page} · ${num(data.count)} طلب</span>
        <button class="btn small" id="next" ${page * 20 >= data.count ? 'disabled' : ''}>التالي</button>
      </div>
    </div>`;

  const doSearch = () => {
    state.pages.requestsQ = $('#req-q').value.trim();
    state.pages.requestsStatus = $('#req-status').value;
    state.pages.requests = 1;
    render();
  };
  $('#req-search').onclick = doSearch;
  $('#req-q').onkeydown = (e) => { if (e.key === 'Enter') doSearch(); };
  $('#req-status').onchange = doSearch;
  $('#prev').onclick = () => { state.pages.requests = page - 1; render(); };
  $('#next').onclick = () => { state.pages.requests = page + 1; render(); };
  $('#sweep').onclick = async () => {
    try { const r = await api('/admin/assignments/sweep', { method: 'POST' }); toast(`اتقفل ${r.expired ?? 0} عرض منتهي`, 'ok'); render(); }
    catch (e) { toast(e.message, 'err'); }
  };
  view.querySelectorAll('[data-open]').forEach((tr) => { tr.onclick = () => openRequest(tr.dataset.open); });
}

async function openRequest(id) {
  try {
    const r = await api(`/admin/requests/${id}`);
    openModal(`
      <h3>طلب ${esc(r.code)} ${badge(r.status)}</h3>
      <dl class="kv" style="margin-top:12px">
        <dt>الخدمة</dt><dd>${esc(r.trade)} · ${esc(r.area)}</dd>
        <dt>العميل</dt><dd>${esc(r.customer.name)} <span class="muted">${esc(r.customer.email || '')}</span></dd>
        <dt>الصنايعي</dt><dd>${r.provider ? esc(r.provider.name) : '<span class="muted">لسه متحددش</span>'}</dd>
        <dt>الوصف</dt><dd>${esc(r.note)}</dd>
        <dt>المبلغ المتفق</dt><dd>${r.agreedAmount ? num(r.agreedAmount) + ' جنيه' : '—'}</dd>
        <dt>إعادة توجيه</dt><dd>${num(r.reroutes)}</dd>
        <dt>رسايل</dt><dd>${num(r.messages)}</dd>
        <dt>التاريخ</dt><dd>${fmt(r.createdAt)}${r.closedAt ? ' · اتقفل ' + fmt(r.closedAt) : ''}</dd>
        ${r.cancelReason ? `<dt>سبب الإلغاء</dt><dd>${esc(r.cancelReason)}</dd>` : ''}
        ${r.rating ? `<dt>التقييم</dt><dd>${'★'.repeat(r.rating.stars)} ${esc(r.rating.comment || '')}</dd>` : ''}
      </dl>
      <h3 style="margin-top:16px">التوجيه</h3>
      <ul class="timeline">
        ${r.assignments.map((a) => `<li><span>${esc(a.providerName)} ${badge(a.status)}</span>
          <span class="muted small">${fmt(a.offeredAt)}${a.reason ? ' · ' + esc(a.reason) : ''}</span></li>`).join('') || '<li class="muted">مفيش توجيه</li>'}
      </ul>
      <h3 style="margin-top:16px">العروض</h3>
      <ul class="timeline">
        ${r.offers.map((o) => `<li><span>${esc(o.providerName)} · ${num(o.amount)} جنيه ${badge(o.status)}</span>
          <span class="muted small">${fmt(o.createdAt)}</span></li>`).join('') || '<li class="muted">مفيش عروض</li>'}
      </ul>
      ${r.complaints.length ? `<h3 style="margin-top:16px">شكاوى</h3><ul class="timeline">${r.complaints.map((c) => `<li><span>${esc(c.subject)} ${badge(c.status)}</span><span class="muted small">${fmt(c.createdAt)}</span></li>`).join('')}</ul>` : ''}
    `);
  } catch (e) { toast(e.message, 'err'); }
}

async function viewComplaints(view) {
  const page = state.pages.complaints || 1;
  const status = state.pages.complaintsStatus || '';
  const data = await api(`/admin/complaints?status=${encodeURIComponent(status)}&page=${page}`);
  view.innerHTML = `
    <div class="panel">
      <div class="filters">
        <label class="muted small">الحالة</label>
        <select id="c-status">
          <option value="">كل الشكاوى</option>
          ${['OPEN', 'IN_PROGRESS', 'CLOSED'].map((s) => `<option value="${s}" ${s === status ? 'selected' : ''}>${STATUS_AR[s]}</option>`).join('')}
        </select>
        <span class="muted small">${num(data.count)} شكوى</span>
      </div>
    </div>
    <div class="panel">
      <table><thead><tr><th>الموضوع</th><th>الطلب</th><th>العميل</th><th>الحالة</th><th>المسؤول</th><th>التاريخ</th><th>إجراء</th></tr></thead><tbody>
        ${data.complaints.map((c) => `<tr>
          <td><b>${esc(c.subject)}</b><div class="muted small">${esc((c.body || '').slice(0, 60))}</div></td>
          <td class="code">${esc(c.request.code)}</td>
          <td>${esc(c.customer.name)}</td>
          <td>${badge(c.status)}${c.resolutionNote ? `<div class="muted small">${esc(c.resolutionNote)}</div>` : ''}</td>
          <td>${esc((c.handledBy && c.handledBy.name) || '—')}</td>
          <td class="muted small">${fmt(c.createdAt)}</td>
          <td class="actions">
            ${c.status !== 'CLOSED' ? `<button class="btn small" data-claim="${c.id}">استلام</button>
              <button class="btn primary small" data-close="${c.id}">قفل</button>` : '—'}
          </td>
        </tr>`).join('') || '<tr><td colspan="7" class="empty">مفيش شكاوى</td></tr>'}
      </tbody></table>
      <div class="pager">
        <button class="btn small" id="prev" ${page <= 1 ? 'disabled' : ''}>السابق</button>
        <span>صفحة ${page}</span>
        <button class="btn small" id="next" ${page * 20 >= data.count ? 'disabled' : ''}>التالي</button>
      </div>
    </div>`;
  $('#c-status').onchange = (e) => { state.pages.complaintsStatus = e.target.value; state.pages.complaints = 1; render(); };
  $('#prev').onclick = () => { state.pages.complaints = page - 1; render(); };
  $('#next').onclick = () => { state.pages.complaints = page + 1; render(); };
  view.querySelectorAll('[data-claim]').forEach((b) => {
    b.onclick = async () => {
      try { await api(`/admin/complaints/${b.dataset.claim}/claim`, { method: 'POST' }); toast('الشكوى بقت تحت إيدك', 'ok'); render(); }
      catch (e) { toast(e.message, 'err'); }
    };
  });
  view.querySelectorAll('[data-close]').forEach((b) => {
    b.onclick = async () => {
      const note = await ask({ title: 'قفل الشكوى', label: 'الرد اللي هيوصل للعميل', placeholder: 'مثال: اتواصلنا مع الصنايعي واتحل الموضوع', required: true, confirmText: 'قفل الشكوى' });
      if (note === null) return;
      try { await api(`/admin/complaints/${b.dataset.close}/close`, { method: 'POST', body: { note } }); toast('الشكوى اتقفلت ووصل الرد للعميل', 'ok'); render(); }
      catch (e) { toast(e.message, 'err'); }
    };
  });
}

async function viewAccounts(view) {
  const page = state.pages.accounts || 1;
  const role = state.pages.accountsRole || '';
  const status = state.pages.accountsStatus || '';
  const q = state.pages.accountsQ || '';
  const data = await api(`/admin/accounts?role=${role}&status=${status}&q=${encodeURIComponent(q)}&page=${page}`);
  view.innerHTML = `
    <div class="panel">
      <div class="filters">
        <input type="search" id="acc-q" placeholder="اسم / إيميل / تليفون" value="${esc(q)}" />
        <select id="acc-role">
          <option value="">كل الأدوار</option>
          ${['CUSTOMER', 'PROVIDER', 'SHOP_OWNER', 'STAFF', 'ADMIN'].map((r) => `<option value="${r}" ${r === role ? 'selected' : ''}>${STATUS_AR[r]}</option>`).join('')}
        </select>
        <select id="acc-status">
          <option value="">كل الحالات</option>
          ${['ACTIVE', 'SUSPENDED', 'PENDING'].map((s) => `<option value="${s}" ${s === status ? 'selected' : ''}>${STATUS_AR[s]}</option>`).join('')}
        </select>
        <button class="btn small" id="acc-search">بحث</button>
      </div>
    </div>
    <div class="panel">
      <table><thead><tr><th>الاسم</th><th>الإيميل / التليفون</th><th>الدور</th><th>الحالة</th><th>ملاحظات</th><th>التسجيل</th><th>إجراء</th></tr></thead><tbody>
        ${data.accounts.map((u) => `<tr>
          <td>${esc(u.name)}</td>
          <td>${esc(u.email || '—')}<div class="muted small">${esc(u.phone || '')}</div></td>
          <td>${badge(u.role)}</td>
          <td>${badge(u.status)}${u.suspendedReason ? `<div class="muted small">${esc(u.suspendedReason)}</div>` : ''}</td>
          <td class="muted small">${u.providerProfile ? `ملف صنايعي: ${STATUS_AR[u.providerProfile.status] || u.providerProfile.status}` : ''}${u._count.ownedShops ? ` · ${u._count.ownedShops} محل` : ''}${u._count.customerRequests ? ` · ${u._count.customerRequests} طلب` : ''}</td>
          <td class="muted small">${fmt(u.createdAt)}</td>
          <td class="actions">
            ${u.role === 'ADMIN' ? '<span class="muted small">محمي</span>' : (u.status === 'SUSPENDED'
              ? `<button class="btn primary small" data-reactivate="${u.id}">تنشيط</button>`
              : `<button class="btn danger small" data-suspend="${u.id}">إيقاف</button>`)}
          </td>
        </tr>`).join('') || '<tr><td colspan="7" class="empty">مفيش حسابات</td></tr>'}
      </tbody></table>
      <div class="pager">
        <button class="btn small" id="prev" ${page <= 1 ? 'disabled' : ''}>السابق</button>
        <span>صفحة ${page} · ${num(data.count)} حساب</span>
        <button class="btn small" id="next" ${page * 20 >= data.count ? 'disabled' : ''}>التالي</button>
      </div>
    </div>`;
  const doSearch = () => {
    state.pages.accountsQ = $('#acc-q').value.trim();
    state.pages.accountsRole = $('#acc-role').value;
    state.pages.accountsStatus = $('#acc-status').value;
    state.pages.accounts = 1;
    render();
  };
  $('#acc-search').onclick = doSearch;
  $('#acc-q').onkeydown = (e) => { if (e.key === 'Enter') doSearch(); };
  $('#acc-role').onchange = doSearch;
  $('#acc-status').onchange = doSearch;
  $('#prev').onclick = () => { state.pages.accounts = page - 1; render(); };
  $('#next').onclick = () => { state.pages.accounts = page + 1; render(); };
  view.querySelectorAll('[data-suspend]').forEach((b) => {
    b.onclick = async () => {
      const reason = await ask({ title: 'إيقاف حساب', label: 'سبب الإيقاف (هيوصل للمستخدم)', required: true, danger: true, confirmText: 'إيقاف الحساب' });
      if (reason === null) return;
      try { await api(`/admin/accounts/${b.dataset.suspend}/suspend`, { method: 'POST', body: { reason } }); toast('الحساب اتوقف وجلساته اتلغت', 'ok'); render(); }
      catch (e) { toast(e.message, 'err'); }
    };
  });
  view.querySelectorAll('[data-reactivate]').forEach((b) => {
    b.onclick = async () => {
      try { await api(`/admin/accounts/${b.dataset.reactivate}/reactivate`, { method: 'POST' }); toast('الحساب اتنشّط', 'ok'); render(); }
      catch (e) { toast(e.message, 'err'); }
    };
  });
}

async function viewStaff(view) {
  const [data, catalog] = await Promise.all([api('/admin/staff'), api('/admin/permissions')]);
  const perms = catalog.permissions;
  view.innerHTML = `
    <div class="panel">
      <h3>إضافة موظف</h3>
      <div class="filters" style="margin-bottom:10px">
        <input id="s-name" type="text" placeholder="الاسم" />
        <input id="s-email" type="text" placeholder="الإيميل" />
        <input id="s-pass" type="password" placeholder="كلمة سر مؤقتة (8+)" />
      </div>
      <div class="perm-grid" id="s-perms">
        ${perms.map((p) => `<label><input type="checkbox" value="${esc(p.key)}" /> ${esc(p.labelAr)}</label>`).join('')}
      </div>
      <div class="row" style="margin-top:12px">
        <button class="btn primary" id="s-create">إنشاء الموظف</button>
        <span class="muted small">الموظف بيدخل نفس اللوحة، وبيشوف بس الصفحات اللي عنده صلاحيتها.</span>
      </div>
    </div>
    <div class="panel">
      <h3>الموظفين (${num(data.count)})</h3>
      <table><thead><tr><th>الاسم</th><th>الإيميل</th><th>الصلاحيات</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>
        ${data.staff.map((s) => `<tr>
          <td>${esc(s.name)}</td><td>${esc(s.email)}</td>
          <td><div class="chips">${s.permissions.map((p) => `<span class="chip">${esc((perms.find((x) => x.key === p) || {}).labelAr || p)}</span>`).join('') || '<span class="muted small">بدون صلاحيات</span>'}</div></td>
          <td>${badge(s.status)}</td>
          <td class="actions">
            <button class="btn small" data-edit="${s.id}" data-name="${esc(s.name)}">تعديل الصلاحيات</button>
            ${s.status === 'ACTIVE' ? `<button class="btn danger small" data-off="${s.id}">إيقاف</button>` : ''}
          </td>
        </tr>`).join('') || '<tr><td colspan="5" class="empty">مفيش موظفين لسه</td></tr>'}
      </tbody></table>
    </div>`;

  $('#s-create').onclick = async () => {
    const permissions = Array.from(view.querySelectorAll('#s-perms input:checked')).map((i) => i.value);
    try {
      await api('/admin/staff', { method: 'POST', body: {
        name: $('#s-name').value.trim(), email: $('#s-email').value.trim(), password: $('#s-pass').value, permissions,
      } });
      toast('الموظف اتعمل', 'ok');
      render();
    } catch (e) { toast(e.message, 'err'); }
  };

  view.querySelectorAll('[data-edit]').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.edit;
      const current = data.staff.find((s) => s.id === id).permissions;
      openModal(`
        <h3>صلاحيات ${esc(b.dataset.name)}</h3>
        <div class="perm-grid" id="e-perms" style="margin-top:12px">
          ${perms.map((p) => `<label><input type="checkbox" value="${esc(p.key)}" ${current.includes(p.key) ? 'checked' : ''} /> ${esc(p.labelAr)}</label>`).join('')}
        </div>
        <div class="row" style="margin-top:14px">
          <button class="btn primary" id="e-save">حفظ</button>
          <button class="btn ghost" id="e-cancel">إلغاء</button>
        </div>`);
      $('#e-cancel').onclick = closeModal;
      $('#e-save').onclick = async () => {
        const permissions = Array.from(document.querySelectorAll('#e-perms input:checked')).map((i) => i.value);
        try {
          await api(`/admin/staff/${id}/permissions`, { method: 'PATCH', body: { permissions } });
          closeModal(); toast('الصلاحيات اتحدثت', 'ok'); render();
        } catch (e) { toast(e.message, 'err'); }
      };
    };
  });
  view.querySelectorAll('[data-off]').forEach((b) => {
    b.onclick = async () => {
      try { await api(`/admin/staff/${b.dataset.off}`, { method: 'DELETE' }); toast('الموظف اتوقف', 'ok'); render(); }
      catch (e) { toast(e.message, 'err'); }
    };
  });
}

async function viewReports(view) {
  const page = state.pages.reports || 1;
  const [stats, audit] = await Promise.all([api('/admin/stats'), api(`/admin/audit?page=${page}`)]);
  const table = (title, rows) => `<div class="panel"><h3>${esc(title)}</h3><table><tbody>
    ${rows.map((r) => `<tr><td>${esc(r.label)}</td><td><b>${num(r.count)}</b></td></tr>`).join('')}
  </tbody></table></div>`;
  const label = (key) => STATUS_AR[key] || key;
  view.innerHTML = `
    <div class="grid2">
      ${table('الحسابات حسب الدور', stats.users.byRole.map((r) => ({ label: label(r.key), count: r.count })))}
      ${table('الحسابات حسب الحالة', stats.users.byStatus.map((r) => ({ label: label(r.key), count: r.count })))}
      ${table('الصنايعية', stats.providers.byStatus.map((r) => ({ label: label(r.key), count: r.count })))}
      ${table('المحلات', stats.shops.byStatus.map((r) => ({ label: label(r.key), count: r.count })))}
      ${table('الطلبات', stats.requests.byStatus.map((r) => ({ label: label(r.key), count: r.count })))}
      ${table('العروض', stats.offers.byStatus.map((r) => ({ label: label(r.key), count: r.count })))}
      ${table('الشكاوى', stats.complaints.byStatus.map((r) => ({ label: label(r.key), count: r.count })))}
      ${table('ملخص', [
        { label: 'إجمالي الطلبات', count: stats.requests.total },
        { label: 'طلبات اتعاد توجيهها', count: stats.requests.rerouted },
        { label: 'منتجات نشطة', count: stats.products.active },
        { label: 'منتجات (كلها)', count: stats.products.total },
        { label: 'عدد التقييمات', count: stats.ratings.count },
        { label: 'متوسط التقييم', count: stats.ratings.avg },
      ])}
    </div>
    <div class="panel">
      <h3>سجل الإدارة (${num(audit.count)})</h3>
      <table><thead><tr><th>الوقت</th><th>الحركة</th><th>الموظف</th><th>الكيان</th><th>التفاصيل</th></tr></thead><tbody>
        ${audit.entries.map((e) => `<tr><td class="muted small">${fmt(e.createdAt)}</td><td>${esc(e.action)}</td>
          <td>${esc(e.actor ? `${e.actor.name} (${STATUS_AR[e.actor.role] || e.actor.role})` : 'النظام')}</td>
          <td class="muted small">${esc(e.entity || '—')}</td><td class="muted small">${esc(JSON.stringify(e.meta || {}))}</td></tr>`).join('')}
      </tbody></table>
      <div class="pager">
        <button class="btn small" id="prev" ${page <= 1 ? 'disabled' : ''}>السابق</button>
        <span>صفحة ${page}</span>
        <button class="btn small" id="next" ${page * 20 >= audit.count ? 'disabled' : ''}>التالي</button>
      </div>
    </div>`;
  $('#prev').onclick = () => { state.pages.reports = page - 1; render(); };
  $('#next').onclick = () => { state.pages.reports = page + 1; render(); };
}

async function boot() {
  $('#login-form').onsubmit = async (e) => {
    e.preventDefault();
    $('#login-error').hidden = true;
    try {
      await login($('#email').value.trim(), $('#password').value);
      start();
    } catch (err) {
      $('#login-error').textContent = err.message;
      $('#login-error').hidden = false;
    }
  };
  $('#logout').onclick = logout;
  $('#refresh').onclick = () => render();
  $('#modal-close').onclick = closeModal;
  $('#modal').onclick = (e) => { if (e.target.id === 'modal') closeModal(); };

  if (state.token || state.refreshToken) {
    try {
      if (!state.token || Date.now() > state.expiresAt - 60000) {
        if (!(await refreshSession())) throw new Error('الجلسة انتهت');
      }
      await loadMe(); start(); return;
    } catch { logout(); }
  }
  $('#login').hidden = false;
}

function start() {
  const allowed = SECTIONS.filter((s) => can(s.perm));
  if (allowed.length === 0) {
    $('#login').hidden = false;
    $('#login-error').textContent = 'الحساب ده ملوش أي صلاحية في اللوحة';
    $('#login-error').hidden = false;
    return;
  }
  state.route = allowed[0].key;
  renderShell();
  $('#page-title').textContent = allowed[0].label;
  render();
}

boot();
