/* تطبيق RABTO للموبايل (عميل + صنايعي) — نفس الـ API الحقيقي، مفيش بيانات ثابتة هنا. */
const API = (window.RABTO_API_BASE || '') + '/api/v1';
const K = { token: 'rabto_app_token', refresh: 'rabto_app_refresh', expires: 'rabto_app_expires', user: 'rabto_app_user' };
const state = {
  token: localStorage.getItem(K.token) || null,
  refresh: localStorage.getItem(K.refresh) || null,
  expires: Number(localStorage.getItem(K.expires) || 0),
  me: JSON.parse(localStorage.getItem(K.user) || 'null'),
  tab: null, poll: null,
};
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (piastres) => (piastres == null ? '—' : new Intl.NumberFormat('ar-EG-u-nu-latn').format(Math.round(piastres / 100)) + ' جنيه');
const when = (d) => (d ? new Date(d).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const ST = { SEARCHING: 'بيدور على صنايعي', ACCEPTED: 'اتقبل', ON_WAY: 'في الطريق', WORKING: 'شغال', DONE: 'خلص', RATED: 'اتقيّم', CANCELLED: 'ملغي', OFFERED: 'مستني رد', DECLINED: 'رفض', EXPIRED: 'انتهى', PENDING: 'مستني', VERIFIED: 'معتمد', REJECTED: 'مرفوض' };
const badge = (s) => `<span class="badge ${esc(s)}">${esc(ST[s] || s)}</span>`;

function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function saveSession(data) {
  state.token = data.accessToken;
  state.refresh = data.refreshToken;
  state.expires = Date.now() + (data.accessExpiresIn || 900) * 1000;
  if (data.user) {
    state.me = { ...(state.me || {}), ...data.user };
    localStorage.setItem(K.user, JSON.stringify(state.me));
  }
  localStorage.setItem(K.token, state.token);
  localStorage.setItem(K.refresh, state.refresh);
  localStorage.setItem(K.expires, String(state.expires));
}

async function refreshSession() {
  if (!state.refresh) return false;
  try {
    const res = await fetch(API + '/auth/refresh', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: state.refresh }),
    });
    if (!res.ok) return false;
    saveSession(await res.json());
    return true;
  } catch { return false; }
}

function logout() {
  state.token = state.refresh = null; state.expires = 0; state.me = null;
  [K.token, K.refresh, K.expires, K.user].forEach((k) => localStorage.removeItem(k));
  clearInterval(state.poll);
  $('#main').hidden = true; $('#auth').hidden = false;
  if (window.__regReset) window.__regReset();
}

async function api(path, opts = {}) {
  const { method = 'GET', body, auth = true, retried = false } = opts;
  if (auth && state.refresh && state.expires && Date.now() > state.expires - 60000) await refreshSession();
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && state.token) headers.Authorization = 'Bearer ' + state.token;
  const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) {
    if (res.status === 401 && auth && !retried) {
      if (await refreshSession()) return api(path, { ...opts, retried: true });
      logout();
    }
    const raw = data && (data.message || data.error);
    const msg = Array.isArray(raw) ? raw.join('، ') : raw || `خطأ ${res.status}`;
    const e = new Error(msg); e.status = res.status; throw e;
  }
  return data;
}

async function doLogin(identifier, pass) {
  const data = await api('/auth/login', { method: 'POST', body: { identifier, password: pass }, auth: false });
  saveSession(data);
}

async function doRegister(body) {
  const data = await api('/auth/register', { method: 'POST', body, auth: false });
  saveSession(data);
}

function role() { return (state.me && state.me.role) || null; }

// أيقونات التبويبات — SVG عشان تترسم على كل الأجهزة
const ICONS = {
  mine: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1.2" fill="currentColor" stroke="none"/></svg>',
  shops: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 9h16v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9Z"/><path d="M3 9l1.6-4.2A1 1 0 0 1 5.5 4h13a1 1 0 0 1 .9.8L21 9"/><path d="M9 20v-5h6v5"/></svg>',
  me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c1.2-3.6 4-5.4 7.5-5.4S18.3 16.4 19.5 20"/></svg>',
  jobs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M8.5 10h7M8.5 14h7M8.5 18h4"/></svg>',
  profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M14.5 6.5a3.5 3.5 0 1 0 4.2 4.2l2.3 2.3-4.2 4.2-2.3-2.3a3.5 3.5 0 0 1-4.2-4.2Z"/><path d="M12.3 13.7 4 22l-2-2 8.3-8.3"/></svg>',
};

const TABS = {
  CUSTOMER: [
    { key: 'mine', icon: '🧰', label: 'طلباتي' },
    { key: 'shops', icon: '🏪', label: 'المحلات' },
    { key: 'me', icon: '👤', label: 'حسابي' },
  ],
  SHOP_OWNER: [
    { key: 'myshop', icon: '🏪', label: 'محلي' },
    { key: 'me', icon: '👤', label: 'حسابي' },
  ],
  PROVIDER: [
    { key: 'jobs', icon: '📋', label: 'الشغل' },
    { key: 'profile', icon: '🛠️', label: 'ملفي' },
    { key: 'me', icon: '👤', label: 'حسابي' },
  ],
};

function showMain() {
  $('#boot').hidden = true;
  $('#auth').hidden = true;
  $('#main').hidden = false;
  const isProvider = role() === 'PROVIDER';
  const isShop = role() === 'SHOP_OWNER';
  $('#hello').textContent = isProvider ? 'أهلاً يا صنايعي' : isShop ? 'أهلاً يا صاحب المحل' : 'أهلاً بيك';
  $('#sub').textContent = isProvider ? 'شغلك اللي جاي وعروضك' : isShop ? 'بيانات محلك' : 'اطلب خدمة وتابع الصنايعي';
  $('#tabs').innerHTML = (TABS[role()] || TABS.CUSTOMER)
    .map((t) => `<a data-tab="${t.key}">${ICONS[t.key] || ''}${esc(t.label)}</a>`).join('');
  document.querySelectorAll('#tabs a').forEach((a) => { a.onclick = () => tab(a.dataset.tab); });
  tab((TABS[role()] || TABS.CUSTOMER)[0].key);
}

function tab(key) {
  state.tab = key;
  clearInterval(state.poll);
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === key));
  if (key === 'mine') return screenMine();
  if (key === 'jobs') return screenJobs();
  if (key === 'shops') return screenShops();
  if (key === 'profile') return screenProviderProfile();
  if (key === 'myshop') return screenMyShop();
  if (key === 'me') return screenMe();
}

function loading() { $('#view').innerHTML = '<div class="empty">جاري التحميل…</div>'; }
function errorBox(e) { $('#view').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }

async function screenMine() {
  loading();
  try {
    const data = await api('/requests/me');
    const rows = data.requests || [];
    $('#view').innerHTML = `
      ${rows.length ? rows.map((r) => `
        <div class="item" data-open="${r.id}">
          <div class="row"><span class="title">${esc(r.trade?.nameAr || r.trade || '')} — ${esc(r.area?.nameAr || r.area || '')}</span>${badge(r.status)}</div>
          <div class="muted">${esc(r.note || '')}</div>
          <div class="row"><span class="muted">${esc(r.code || '')} · ${when(r.createdAt)}</span></div>
        </div>`).join('') : '<div class="empty">مفيش طلبات لسه. اطلب أول خدمة من الزرار اللي تحت.</div>'}
      <button class="fab" id="new-req" title="طلب جديد">+</button>`;
    document.querySelectorAll('[data-open]').forEach((el) => { el.onclick = () => openRequest(el.dataset.open); });
    $('#new-req').onclick = newRequestForm;
  } catch (e) { errorBox(e); }
}

async function newRequestForm() {
  const [trades, areas] = await Promise.all([api('/trades'), api('/areas')]);
  const tradeList = Array.isArray(trades) ? trades : trades.trades || [];
  const areaList = Array.isArray(areas) ? areas : areas.areas || [];
  sheet(`
    <h2>طلب خدمة جديدة</h2>
    <label class="muted">الخدمة</label>
    <select id="f-trade">${tradeList.map((t) => `<option value="${esc(t.slug)}">${esc(t.nameAr)}</option>`).join('')}</select>
    <label class="muted">المنطقة</label>
    <div class="loc-row">
      <button class="btn loc" type="button" id="f-loc"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" style="vertical-align:-3px;margin-left:4px"><path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/></svg>استخدم موقعي</button>
      <span class="muted" id="f-loc-state"></span>
    </div>
    <p class="loc-note" id="f-loc-note" hidden></p>
    <select id="f-area">${areaList.map((a) => `<option value="${esc(a.slug)}">${esc(a.nameAr)}</option>`).join('')}</select>
    <label class="muted">المشكلة باختصار</label>
    <textarea id="f-note" placeholder="مثال: حنفية الحمام بتنقط من يومين"></textarea>
    <label class="muted">المكان</label>
    <select id="f-place"><option value="home">البيت</option><option value="workshop">الورشة</option><option value="other">مكان تاني</option></select>
    <button class="btn primary" id="f-send">اطلب دلوقتي</button>
  `);
  // زر الموقع: بيطلب إذن الموبايل ويختار أقرب منطقة، والقائمة اليدوية تفضل شغالة كبديل
  $('#f-loc').onclick = () => {
    const state = $('#f-loc-state'), note = $('#f-loc-note');
    if (!navigator.geolocation) {
      note.className = 'loc-note warn'; note.hidden = false;
      note.textContent = 'المتصفح ده مش بيدعم تحديد الموقع — اختار منطقتك من القائمة.';
      return;
    }
    state.textContent = 'بنجيب موقعك…';
    note.hidden = true;
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const { latitude, longitude } = pos.coords;
      try {
        const res = await api(`/areas/nearest?lat=${latitude}&lon=${longitude}`);
        if (!res.area) {
          state.textContent = '';
          note.className = 'loc-note warn'; note.hidden = false;
          note.textContent = 'مقدرناش نحدد أقرب منطقة — اختار منطقتك من القائمة.';
          return;
        }
        $('#f-area').value = res.area.slug;
        state.textContent = '';
        note.className = 'loc-note ok'; note.hidden = false;
        const distTxt = res.distanceKm == null ? '' : res.distanceKm < 0.5 ? ' — إنت جوه نطاقها' : ` (على بعد ${res.distanceKm} كم)`;
        note.textContent = `أقرب منطقة لموقعك: ${res.area.nameAr}${distTxt}. لو مش صح اختار غيرها من القائمة.`;
      } catch (e) {
        state.textContent = '';
        note.className = 'loc-note warn'; note.hidden = false;
        note.textContent = 'حصلت مشكلة في تحديد المنطقة — اختار منطقتك من القائمة.';
      }
    }, (err) => {
      state.textContent = '';
      note.className = 'loc-note warn'; note.hidden = false;
      note.textContent = err && err.code === 1
        ? 'مش مسموح بالموقع — عادي، اختار منطقتك من القائمة.'
        : 'مقدرناش نجيب موقعك دلوقتي — اختار منطقتك من القائمة.';
    }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
  };
  $('#f-send').onclick = async () => {
    try {
      const created = await api('/requests', { method: 'POST', body: {
        tradeSlug: $('#f-trade').value, areaSlug: $('#f-area').value,
        note: $('#f-note').value.trim(), place: $('#f-place').value, timing: 'now',
      } });
      closeSheet();
      toast('الطلب اتبعت، بندوّر على صنايعي', 'ok');
      openRequest(created.id);
    } catch (e) { toast(e.message, 'err'); }
  };
}

// رقم ملف الصنايعي بتاعي (بنطلبه مرة واحدة وبعدها بنخزنه)
async function myProfileId() {
  if (state.me.providerId) return state.me.providerId;
  const me = await api('/providers/me');
  state.me.providerId = me.id;
  return me.id;
}

async function openRequest(id) {
  clearInterval(state.poll);
  loading();
  try {
    const r = await api('/requests/' + id);
    const isCustomer = r.customer && r.customer.id === state.me.id;
    const offers = r.offers || [];
    const myId = role() === 'PROVIDER' ? await myProfileId() : null;
    const mineOffer = offers.find((o) => o.provider && o.provider.id === myId);
    const myAssignment = (r.assignments || []).find((a) => a.provider && a.provider.id === myId);
    const isAssigned = !!myAssignment && myAssignment.status === 'ACCEPTED';
    const canOffer = role() === 'PROVIDER' && r.status === 'SEARCHING' && !mineOffer && !!myAssignment && myAssignment.status === 'OFFERED';

    $('#view').innerHTML = `
      <div class="item">
        <div class="row"><span class="title">${esc(r.trade?.nameAr || r.trade || '')}</span>${badge(r.status)}</div>
        <div>${esc(r.note || '')}</div>
        <div class="muted">${esc(r.code || '')} · ${esc(r.area?.nameAr || r.area || '')} · ${when(r.createdAt)}</div>
        ${r.agreedAmount ? `<div class="price">المتفق عليه: ${money(r.agreedAmount)}</div>` : ''}
        ${(() => { const a = (r.assignments || []).find((x) => x.status === 'ACCEPTED'); return a ? `<div class="muted">الصنايعي: ${esc(a.provider?.user?.name || a.provider?.workshopName || '')}</div>` : ''; })()}
      </div>

      ${offers.length ? `<div class="item"><div class="title">العروض (${offers.length})</div>
        ${offers.map((o) => `<div class="row" style="border-top:1px solid var(--line);padding-top:8px">
          <span>${money(o.amount)} ${badge(o.status)}</span>
          ${isCustomer && o.status === 'PENDING' && r.status === 'SEARCHING' ? `<button class="btn primary small" data-accept="${o.id}">اقبل السعر</button>` : ''}
        </div>${o.note ? `<div class="muted">${esc(o.note)}</div>` : ''}`).join('')}
      </div>` : ''}

      <div class="actions">
        ${canOffer ? `<button class="btn gold" id="offer">اعرض سعرك</button>` : ''}
        ${isAssigned && r.status === 'ACCEPTED' ? `<button class="btn primary" id="st-onway">أنا في الطريق</button>` : ''}
        ${isAssigned && r.status === 'ON_WAY' ? `<button class="btn primary" id="st-working">بدأت الشغل</button>` : ''}
        ${isAssigned && r.status === 'WORKING' ? `<button class="btn primary" id="st-done">خلصت</button>` : ''}
        ${isCustomer && r.status === 'DONE' ? `<button class="btn gold" id="rate">قيّم الصنايعي</button>` : ''}
        ${isCustomer && ['SEARCHING', 'ACCEPTED', 'ON_WAY', 'WORKING'].includes(r.status) ? `<button class="btn danger" id="cancel">إلغاء الطلب</button>` : ''}
        ${isCustomer && ['DONE', 'RATED', 'CANCELLED', 'WORKING'].includes(r.status) ? `<button class="btn" id="complain">شكوى</button>` : ''}
      </div>

      <div class="item">
        <div class="title">الشات</div>
        <div class="chat" id="chat"><div class="empty">جاري التحميل…</div></div>
        <div class="row" style="gap:6px;margin-top:8px">
          <input id="msg" placeholder="اكتب رسالة…" />
          <button class="btn primary small" id="send">إرسال</button>
        </div>
      </div>
      <button class="btn ghost" id="back">رجوع</button>`;

    $('#back').onclick = () => tab(state.tab);
    const accept = document.querySelector('[data-accept]');
    if (accept) accept.onclick = async () => {
      try { await api(`/requests/${id}/offers/${accept.dataset.accept}/accept`, { method: 'POST' }); toast('قبلت العرض', 'ok'); openRequest(id); }
      catch (e) { toast(e.message, 'err'); }
    };
    if ($('#offer')) $('#offer').onclick = () => offerForm(id);
    if ($('#st-onway')) $('#st-onway').onclick = () => move(id, 'on-way', 'تمام، في الطريق');
    if ($('#st-working')) $('#st-working').onclick = () => move(id, 'working', 'بدأت الشغل');
    if ($('#st-done')) $('#st-done').onclick = () => move(id, 'done', 'الشغل خلص');
    if ($('#rate')) $('#rate').onclick = () => rateForm(id);
    if ($('#cancel')) $('#cancel').onclick = () => cancelForm(id);
    if ($('#complain')) $('#complain').onclick = () => complaintForm(id);
    $('#send').onclick = () => sendMessage(id);
    $('#msg').onkeydown = (e) => { if (e.key === 'Enter') sendMessage(id); };

    loadChat(id);
    state.poll = setInterval(() => loadChat(id), 6000);
  } catch (e) { errorBox(e); }
}

async function move(id, action, msg) {
  try { await api(`/requests/${id}/${action}`, { method: 'POST' }); toast(msg, 'ok'); openRequest(id); }
  catch (e) { toast(e.message, 'err'); }
}

function offerForm(id) {
  sheet(`
    <h2>عرض سعر</h2>
    <label class="muted">السعر بالجنيه</label>
    <input id="o-amount" type="number" min="1" placeholder="250" />
    <label class="muted">مدة التنفيذ بالدقايق (اختياري)</label>
    <input id="o-eta" type="number" min="1" placeholder="60" />
    <label class="muted">ملاحظة (اختياري)</label>
    <input id="o-note" placeholder="مثال: السعر شامل الخامات" />
    <button class="btn primary" id="o-send">ابعت العرض</button>
  `);
  $('#o-send').onclick = async () => {
    const amount = Number($('#o-amount').value);
    if (!amount || amount < 1) return toast('اكتب سعر صحيح', 'err');
    try {
      await api(`/requests/${id}/offers`, { method: 'POST', body: {
        amount: Math.round(amount * 100),
        etaMinutes: Number($('#o-eta').value) || undefined,
        note: $('#o-note').value.trim() || undefined,
      } });
      closeSheet(); toast('العرض اتبعت للعميل', 'ok'); openRequest(id);
    } catch (e) { toast(e.message, 'err'); }
  };
}

function rateForm(id) {
  let stars = 5;
  sheet(`
    <h2>قيّم الصنايعي</h2>
    <div class="stars" id="stars">${[1, 2, 3, 4, 5].map((n) => `<span data-n="${n}" class="${n <= stars ? 'on' : ''}">★</span>`).join('')}</div>
    <textarea id="rate-note" placeholder="اكتب تجربتك (اختياري)"></textarea>
    <button class="btn primary" id="rate-send">ابعت التقييم</button>
  `);
  document.querySelectorAll('#stars span').forEach((s) => {
    s.onclick = () => {
      stars = Number(s.dataset.n);
      document.querySelectorAll('#stars span').forEach((x) => x.classList.toggle('on', Number(x.dataset.n) <= stars));
    };
  });
  $('#rate-send').onclick = async () => {
    try {
      await api(`/requests/${id}/rating`, { method: 'POST', body: { stars, comment: $('#rate-note').value.trim() || undefined } });
      closeSheet(); toast('شكرًا على تقييمك', 'ok'); openRequest(id);
    } catch (e) { toast(e.message, 'err'); }
  };
}

function cancelForm(id) {
  sheet(`<h2>إلغاء الطلب</h2><textarea id="c-reason" placeholder="سبب الإلغاء"></textarea>
    <button class="btn danger" id="c-send">إلغاء الطلب</button>`);
  $('#c-send').onclick = async () => {
    try { await api(`/requests/${id}/cancel`, { method: 'POST', body: { reason: $('#c-reason').value.trim() || undefined } }); closeSheet(); toast('الطلب اتلغى', 'ok'); openRequest(id); }
    catch (e) { toast(e.message, 'err'); }
  };
}

function complaintForm(id) {
  sheet(`<h2>شكوى</h2><input id="cp-subject" placeholder="موضوع الشكوى" />
    <textarea id="cp-body" placeholder="تفاصيل الشكوى (اختياري)"></textarea>
    <button class="btn primary" id="cp-send">ابعت الشكوى</button>`);
  $('#cp-send').onclick = async () => {
    try {
      await api(`/requests/${id}/complaints`, { method: 'POST', body: { subject: $('#cp-subject').value.trim(), body: $('#cp-body').value.trim() || undefined } });
      closeSheet(); toast('الشكوى وصلت للإدارة', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };
}

async function loadChat(id) {
  const box = $('#chat');
  if (!box) return;
  try {
    const data = await api(`/requests/${id}/messages`);
    const msgs = data.messages || [];
    box.innerHTML = msgs.length
      ? msgs.map((m) => `<div class="msg ${m.senderId === state.me.id ? 'me' : ''}">${esc(m.body)}<span class="t">${when(m.sentAt || m.createdAt)}</span></div>`).join('')
      : '<div class="empty">مفيش رسايل لسه</div>';
    box.scrollTop = box.scrollHeight;
  } catch (e) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

async function sendMessage(id) {
  const input = $('#msg');
  const body = input.value.trim();
  if (!body) return;
  try {
    await api(`/requests/${id}/messages`, { method: 'POST', body: { body } });
    input.value = '';
    loadChat(id);
  } catch (e) { toast(e.message, 'err'); }
}

async function pendingNotice() {
  try {
    const me = await api('/providers/me');
    if (me.status === 'PENDING') return `<div class="item notice"><div class="title">حسابك مستني موافقة الإدارة</div>
      <div class="muted">استلمنا بياناتك (تخصصك ومناطق شغلك). الإدارة بتراجعها، وبعد الاعتماد الطلبات المناسبة ليك هتظهر هنا في تبويب «الشغل». مفيش حاجة مطلوبة منك دلوقتي.</div></div>`;
    if (me.status === 'REJECTED') return `<div class="item notice"><div class="title">الحساب اترفض</div><div class="muted">كلّم الإدارة لو حابب تعرف السبب.</div></div>`;
  } catch {}
  return '';
}

async function screenJobs() {
  loading();
  try {
    const notice = await pendingNotice();
    const data = await api('/requests/me');
    const rows = data.requests || [];
    $('#view').innerHTML = notice + (rows.length ? rows.map((r) => `
      <div class="item" data-open="${r.id}">
        <div class="row"><span class="title">${esc(r.trade?.nameAr || r.trade || '')} — ${esc(r.area?.nameAr || r.area || '')}</span>${badge(r.status)}</div>
        <div class="muted">${esc(r.note || '')}</div>
        <div class="row"><span class="muted">${esc(r.code || '')}</span>
          ${r.assignmentStatus ? `<span class="muted">توجيه: ${esc(ST[r.assignmentStatus] || r.assignmentStatus)}</span>` : ''}</div>
      </div>`).join('') : '<div class="empty">مفيش شغل موجه لك دلوقتي.</div>');
    document.querySelectorAll('[data-open]').forEach((el) => { el.onclick = () => openRequest(el.dataset.open); });
  } catch (e) { errorBox(e); }
}

async function screenProviderProfile() {
  loading();
  try {
    const [me, trades, areas] = await Promise.all([api('/providers/me'), api('/trades'), api('/areas')]);
    const tradeList = Array.isArray(trades) ? trades : trades.trades || [];
    const areaList = Array.isArray(areas) ? areas : areas.areas || [];
    const myTrades = me.trades.map((t) => t.trade.slug);
    const myAreas = me.areas.map((a) => a.area.slug);
    $('#view').innerHTML = `
      <div class="item">
        <div class="row"><span class="title">ملفي</span>${badge(me.status)}</div>
        <div class="muted">${esc(me.workshopName || 'من غير اسم ورشة')} · التقييم ${me.ratingAvg ? me.ratingAvg.toFixed(1) : '—'} · ${me.jobsCount} شغل مكتمل</div>
      </div>
      <div class="item"><div class="title">تخصصاتي</div>
        <div class="chips" id="t-chips">${tradeList.map((t) => `<span class="chip ${myTrades.includes(t.slug) ? 'on' : ''}" data-t="${esc(t.slug)}">${esc(t.nameAr)}</span>`).join('')}</div>
      </div>
      <div class="item"><div class="title">مناطق شغلي</div>
        <div class="chips" id="a-chips">${areaList.map((a) => `<span class="chip ${myAreas.includes(a.slug) ? 'on' : ''}" data-a="${esc(a.slug)}">${esc(a.nameAr)}</span>`).join('')}</div>
      </div>
      <div class="item"><div class="title">بيانات الورشة</div>
        <label class="muted">اسم الورشة</label><input id="p-workshop" value="${esc(me.workshopName || '')}" />
        <label class="muted">مواعيد الشغل</label><input id="p-hours" value="${esc(me.workingHours || '')}" placeholder="مثال: كل يوم من 9 لـ 9، الجمعة إجازة" /></div>
      <button class="btn primary" id="save-profile">حفظ الملف</button>`;
    $('#save-profile').onclick = async () => {
      const tradeSlugs = Array.from(document.querySelectorAll('#t-chips .chip.on')).map((c) => c.dataset.t);
      const areaSlugs = Array.from(document.querySelectorAll('#a-chips .chip.on')).map((c) => c.dataset.a);
      try {
        await api('/providers/me', { method: 'PUT', body: { tradeSlugs, areaSlugs, workshopName: $('#p-workshop').value.trim() || undefined, workingHours: $('#p-hours').value.trim() || undefined } });
        toast('الملف اتحفظ', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    };
    document.querySelectorAll('.chip').forEach((c) => { c.onclick = () => c.classList.toggle('on'); });
  } catch (e) { errorBox(e); }
}

async function screenShops() {
  loading();
  try {
    const data = await api('/shops');
    $('#view').innerHTML = `
      <input id="shop-q" placeholder="دوّر على محل أو منتج…" />
      <div id="shop-list"></div>`;
    const draw = (shops) => {
      $('#shop-list').innerHTML = shops.length ? shops.map((s) => `
        <div class="item shop-card" data-shop="${esc(s.slug)}">
          <div class="shop-logo">${esc(s.nameAr.slice(0, 1))}</div>
          <div style="flex:1">
            <div class="title">${esc(s.nameAr)}</div>
            <div class="muted">${esc(s.category)} · ${esc(s.area?.nameAr || '')}${s.isOpen ? '' : ' · مقفول مؤقتًا'}</div>
          </div>
        </div>`).join('') : '<div class="empty">مفيش محلات مطابقة</div>';
      document.querySelectorAll('[data-shop]').forEach((el) => { el.onclick = () => openShop(el.dataset.shop); });
    };
    draw(data.shops || []);
    $('#shop-q').oninput = async (e) => {
      const q = e.target.value.trim();
      const res = await api('/shops?q=' + encodeURIComponent(q));
      draw(res.shops || []);
    };
  } catch (e) { errorBox(e); }
}

async function openShop(slug) {
  loading();
  try {
    const shop = await api('/shops/' + encodeURIComponent(slug));
    const products = { products: shop.products || [] };
    $('#view').innerHTML = `
      <div class="item">
        <div class="row"><span class="title">${esc(shop.nameAr)}</span>${shop.isOpen ? '' : '<span class="badge SUSPENDED">مقفول</span>'}</div>
        <div class="muted">${esc(shop.category)} · ${esc(shop.area?.nameAr || '')}</div>
        ${shop.descriptionAr ? `<div>${esc(shop.descriptionAr)}</div>` : ''}
        ${shop.phone ? `<div class="muted">تليفون: ${esc(shop.phone)}</div>` : ''}
        ${shop.workingHours ? `<div class="muted">مواعيد الشغل: ${esc(shop.workingHours)}</div>` : ''}
      </div>
      <div class="item"><div class="title">المنتجات (${(products.products || []).length})</div>
        ${(products.products || []).map((p) => `<div class="row" style="border-top:1px solid var(--line);padding-top:8px">
          <span>${esc(p.nameAr)}</span><span class="price">${money(p.priceEgp * 100)}</span></div>`).join('') || '<div class="muted">مفيش منتجات</div>'}
      </div>
      <button class="btn ghost" id="back">رجوع</button>`;
    $('#back').onclick = () => tab('shops');
  } catch (e) { errorBox(e); }
}

async function screenMyShop() {
  loading();
  try {
    const data = await api('/market/my-shops');
    const shops = data.shops || [];
    $('#view').innerHTML = shops.map((s) => `
      <div class="item">
        <div class="row"><span class="title">${esc(s.nameAr)}</span>${badge(s.status)}</div>
        <div class="muted">${esc(s.category)} · ${esc(s.area?.nameAr || '')}</div>
        ${s.phone ? `<div class="muted">تليفون: ${esc(s.phone)}</div>` : ''}
        ${s.workingHours ? `<div class="muted">مواعيد الشغل: ${esc(s.workingHours)}</div>` : ''}
      </div>
      ${s.status === 'PENDING' ? `<div class="item notice"><div class="title">محلك مستني موافقة الإدارة</div>
        <div class="muted">استلمنا بيانات المحل. الإدارة بتراجعها، وبعد الاعتماد المحل هيظهر للناس في دليل المحلات. مفيش حاجة مطلوبة منك دلوقتي.</div></div>` : ''}
      ${s.status === 'VERIFIED' ? '<div class="item notice"><div class="title">محلك معتمد وظاهر في الدليل</div></div>' : ''}
      ${s.status === 'REJECTED' ? '<div class="item notice"><div class="title">طلب المحل اترفض</div><div class="muted">كلّم الإدارة لو حابب تعرف السبب.</div></div>' : ''}
    `).join('') || '<div class="empty">مفيش محل مسجّل على حسابك.</div>';
  } catch (e) { errorBox(e); }
}

function screenMe() {
  $('#view').innerHTML = `
    <div class="item">
      <div class="row"><span class="title">${esc(state.me.name || state.me.email || 'حسابي')}</span><span class="badge">${role() === 'PROVIDER' ? 'صنايعي' : role() === 'SHOP_OWNER' ? 'صاحب محل' : 'عميل'}</span></div>
      <div class="muted">${esc(state.me.phone || '')}</div>
      <div class="muted">${esc(state.me.email || '')}</div>
    </div>
    <div class="item">
      <div class="title">عن التطبيق</div>
      <div class="muted">RABTO — كل خدماتك في مكان واحد. أسيوط · أبنوب · المعابدة.</div>
      <div class="muted">إشعارات الموبايل (Push) لسه مش مفعّلة — محتاجة موافقة على حساب خدمة.</div>
    </div>
    <button class="btn danger" id="out">خروج من الحساب</button>`;
  $('#out').onclick = logout;
}

function sheet(html) { $('#sheet-body').innerHTML = html; $('#sheet').hidden = false; }
function closeSheet() { $('#sheet').hidden = true; $('#sheet-body').innerHTML = ''; }

async function boot() {
  $('#switch').onclick = () => {
    const login = $('#login-form'), reg = $('#register-form');
    login.hidden = !login.hidden; reg.hidden = !reg.hidden;
    $('#switch').textContent = login.hidden ? 'عندي حساب — دخول' : 'معنديش حساب — أعمل حساب جديد';
  };
  $('#login-form').onsubmit = async (e) => {
    e.preventDefault(); $('#l-err').hidden = true;
    try { await doLogin($('#l-email').value.trim(), $('#l-pass').value); showMain(); }
    catch (err) { $('#l-err').textContent = err.message; $('#l-err').hidden = false; }
  };
  // ===== التسجيل خطوة بخطوة =====
  const phoneOk = (p) => /^01[0125][0-9]{8}$/.test(p);
  const normPhone = (raw) => {
    let s = String(raw).replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[\s\-()]/g, '');
    if (s.startsWith('+')) s = s.slice(1);
    if (s.startsWith('0020')) s = s.slice(4);
    if (s.startsWith('20') && s.length === 12) s = '0' + s.slice(2);
    if (/^1[0125][0-9]{8}$/.test(s)) s = '0' + s;
    return s;
  };
  const pickedRole = () => document.querySelector('input[name=role]:checked').value;
  const regStep = (n) => {
    for (const i of [1, 2, 3, 4]) $('#r-step-' + i).hidden = i !== n;
    const total = pickedRole() === 'CUSTOMER' ? 3 : 4;
    document.querySelectorAll('#r-steps .dot').forEach((d, i) => { d.hidden = i >= total; d.classList.toggle('on', i < n); });
    $('#r-err').hidden = true;
    const first = $('#r-step-' + n).querySelector('input:not([type=radio])');
    if (first) setTimeout(() => first.focus(), 50);
  };
  const regError = (msg) => { $('#r-err').textContent = msg; $('#r-err').hidden = false; };
  window.__regReset = () => {
    $('#register-form').reset();
    const note = $('#f-loc-note'); if (note) { note.hidden = true; note.textContent = ''; }
    const st = $('#f-loc-state'); if (st) st.textContent = '';
    regStep(1);
  };
  let lists = null;
  const loadLists = async () => {
    if (lists) return lists;
    const [t, a] = await Promise.all([api('/trades', { auth: false }), api('/areas', { auth: false })]);
    lists = { trades: Array.isArray(t) ? t : t.trades || [], areas: Array.isArray(a) ? a : a.areas || [] };
    $('#r-trades').innerHTML = lists.trades.map((x) => `<span class="chip" data-t="${esc(x.slug)}">${esc(x.nameAr)}</span>`).join('');
    $('#r-areas').innerHTML = lists.areas.map((x) => `<span class="chip" data-a="${esc(x.slug)}">${esc(x.nameAr)}</span>`).join('');
    $('#r-shop-area').innerHTML = '<option value="">اختار المنطقة</option>' + lists.areas.map((x) => `<option value="${esc(x.slug)}">${esc(x.nameAr)}</option>`).join('');
    document.querySelectorAll('#r-trades .chip, #r-areas .chip').forEach((c) => { c.onclick = () => c.classList.toggle('on'); });
    return lists;
  };
  $('#r-next-1').onclick = () => {
    const name = $('#r-name').value.trim();
    if (name.length < 2) return regError('اكتب اسمك (حرفين على الأقل)');
    if (!phoneOk(normPhone($('#r-phone').value))) return regError('رقم الموبايل لازم يكون 11 رقم بيبدأ بـ 01');
    regStep(2);
  };
  $('#r-next-2').onclick = () => {
    const email = $('#r-email').value.trim();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) return regError('الإيميل مش مظبوط، أو سيبه فاضي');
    if ($('#r-pass').value.length < 8) return regError('كلمة السر لازم 8 حروف على الأقل');
    regStep(3);
  };
  $('#r-next-3').onclick = async () => {
    const r = pickedRole();
    if (r === 'CUSTOMER') return $('#register-form').requestSubmit();
    try { await loadLists(); } catch (e) { return regError(e.message); }
    $('#r-prov-box').hidden = r !== 'PROVIDER';
    $('#r-shop-box').hidden = r !== 'SHOP_OWNER';
    regStep(4);
  };
  document.querySelectorAll('input[name=role]').forEach((el) => { el.onchange = () => regStep(3); });
  $('#r-back-2').onclick = () => regStep(1);
  $('#r-back-3').onclick = () => regStep(2);
  $('#r-back-4').onclick = () => regStep(3);
  $('#register-form').onsubmit = async (e) => {
    e.preventDefault(); $('#r-err').hidden = true;
    const r = pickedRole();
    const body = { name: $('#r-name').value.trim(), phone: normPhone($('#r-phone').value), password: $('#r-pass').value, role: r };
    const email = $('#r-email').value.trim();
    if (email) body.email = email;
    if (r !== 'CUSTOMER') {
      const hours = $('#r-hours').value.trim();
      if (hours) body.workingHours = hours;
    }
    if (r === 'PROVIDER') {
      body.tradeSlugs = Array.from(document.querySelectorAll('#r-trades .chip.on')).map((c) => c.dataset.t);
      body.areaSlugs = Array.from(document.querySelectorAll('#r-areas .chip.on')).map((c) => c.dataset.a);
      if (!body.tradeSlugs.length) return regError('اختار تخصصك على الأقل');
      if (!body.areaSlugs.length) return regError('اختار منطقة شغل على الأقل');
      const w = $('#r-workshop').value.trim(); if (w) body.workshopName = w;
    }
    if (r === 'SHOP_OWNER') {
      body.shopName = $('#r-shop-name').value.trim();
      body.shopCategory = $('#r-shop-cat').value.trim();
      body.shopAreaSlug = $('#r-shop-area').value;
      if (body.shopName.length < 2) return regError('اكتب اسم المحل');
      if (body.shopCategory.length < 2) return regError('اكتب نوع المحل');
      if (!body.shopAreaSlug) return regError('اختار منطقة المحل');
    }
    try {
      await doRegister(body);
      showMain();
    } catch (err) { regError(err.message); }
  };
  $('#logout').onclick = logout;
  $('#sheet').onclick = (e) => { if (e.target.id === 'sheet') closeSheet(); };

  if (navigator.serviceWorker) navigator.serviceWorker.register('/app/sw.js').catch(() => {});

  if (state.token || state.refresh) {
    try {
      if (!state.token || Date.now() > state.expires - 60000) {
        if (!(await refreshSession())) throw new Error('الجلسة انتهت');
      }
      showMain(); return;
    } catch { logout(); }
  }
  $('#boot').hidden = true;
  $('#auth').hidden = false;
}

boot();
