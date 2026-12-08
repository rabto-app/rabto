/* تطبيق RABTO للموبايل (عميل + صنايعي) — نفس الـ API الحقيقي، مفيش بيانات ثابتة هنا. */
const API = (window.RABTO_API_BASE || '') + '/api/v1';
const K = { token: 'rabto_app_token', refresh: 'rabto_app_refresh', expires: 'rabto_app_expires', user: 'rabto_app_user' };
const state = {
  token: localStorage.getItem(K.token) || null,
  refresh: localStorage.getItem(K.refresh) || null,
  expires: Number(localStorage.getItem(K.expires) || 0),
  me: JSON.parse(localStorage.getItem(K.user) || 'null'),
  tab: null, poll: null, myVisitPrice: null,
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
  const bell = $('#bell');
  if (bell) bell.onclick = () => screenNotifications();
  unreadBadge();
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

// ===== المراكز والقرى (المصدر: /areas/tree) =====
// الأدوار المتاحة في التسجيل بتيجي من السيرفر (مفتاح واحد هناك)
const ROLE_LABEL = { CUSTOMER: 'عميل بيدور على خدمة', PROVIDER: 'صنايعي بيقدّم خدمة', SHOP_OWNER: 'صاحب محل' };
let SIGNUP_ROLES = ['PROVIDER', 'SHOP_OWNER'];
async function loadSignupRoles() {
  try {
    const c = await api('/signup-config', { auth: false });
    if (Array.isArray(c.roles) && c.roles.length) SIGNUP_ROLES = c.roles;
  } catch { /* لو فشلت، بنكمل بالافتراضي */ }
  const box = $('#r-roles');
  if (box) {
    box.innerHTML = SIGNUP_ROLES.map((r, i) => `<label class="role"><input type="radio" name="role" value="${esc(r)}" ${i === 0 ? 'checked' : ''} /> ${esc(ROLE_LABEL[r] || r)}</label>`).join('');
    box.querySelectorAll('input[name=role]').forEach((el) => { el.onchange = () => { if (window.__regStep) window.__regStep(3); }; });
  }
}

let AREA_TREE = null;
async function areaTree() {
  if (AREA_TREE) return AREA_TREE;
  const d = await api('/areas/tree', { auth: false });
  AREA_TREE = d.markazs || [];
  return AREA_TREE;
}
const areaBySlug = (slug) => {
  for (const m of AREA_TREE || []) for (const v of m.villages) if (v.slug === slug) return { ...v, markaz: m.markaz };
  return null;
};
// اختيار منطقة واحدة: مركز ← قرية بالبحث ← أو كتابة حرة لو المكان مش في القائمة
function areaPickerHtml(prefix, label) {
  return `
    <label class="muted">${esc(label || 'المنطقة')}</label>
    <select id="${prefix}-markaz"><option value="">اختار المركز</option></select>
    <input id="${prefix}-village" list="${prefix}-list" placeholder="دوّر على القرية أو الوحدة" autocomplete="off" disabled />
    <datalist id="${prefix}-list"></datalist>
    <input id="${prefix}-other" placeholder="أو اكتب منطقتك لو مش في القائمة (نجع/عزبة)" autocomplete="off" />
    <p class="loc-note ok" id="${prefix}-state" hidden></p>`;
}
function areaPickerWire(prefix) {
  const mk = $('#' + prefix + '-markaz');
  const vg = $('#' + prefix + '-village');
  const list = $('#' + prefix + '-list');
  const other = $('#' + prefix + '-other');
  const st = $('#' + prefix + '-state');
  areaTree().then((tree) => {
    mk.innerHTML = '<option value="">اختار المركز</option>' + tree.map((m) => `<option value="${esc(m.markaz)}">${esc(m.markaz)}</option>`).join('');
  });
  mk.onchange = () => {
    const m = (AREA_TREE || []).find((x) => x.markaz === mk.value);
    vg.disabled = !m;
    vg.value = '';
    list.innerHTML = m ? m.villages.map((v) => `<option value="${esc(v.nameAr)}" data-slug="${esc(v.slug)}"></option>`).join('') : '';
    st.hidden = true;
  };
  vg.oninput = () => {
    const m = (AREA_TREE || []).find((x) => x.markaz === mk.value);
    const hit = m && m.villages.find((v) => v.nameAr === vg.value.trim());
    st.hidden = !hit;
    if (hit) { st.textContent = `${hit.nameAr} — ${m.markaz}`; other.value = ''; }
  };
  other.oninput = () => {
    if (!other.value.trim()) { st.hidden = true; return; }
    const m = (AREA_TREE || []).find((x) => x.markaz === mk.value);
    vg.value = '';
    st.hidden = !m;
    if (m) st.textContent = `هنسجّل: ${other.value.trim()} — ${m.markaz}`;
  };
  return () => {
    const m = (AREA_TREE || []).find((x) => x.markaz === mk.value);
    const t = other.value.trim();
    if (!m) return null;
    if (t) return { slug: m.villages[0].slug, text: t };
    const hit = m.villages.find((v) => v.nameAr === vg.value.trim());
    if (hit) return { slug: hit.slug, text: null };
    return null;
  };
}

// اختيار أكتر من منطقة (الصنايعي): مركز ← بحث ← شرائح، مع كتابة حرة للمناطق اللي مش في القائمة
function areaMultiHtml(prefix) {
  return `
    <select id="${prefix}-markaz"><option value="">كل المراكز</option></select>
    <input id="${prefix}-q" placeholder="دوّر على القرية أو الوحدة" autocomplete="off" />
    <div class="chips picked" id="${prefix}-picked"></div>
    <div class="chips" id="${prefix}-list"></div>
    <input id="${prefix}-other" placeholder="منطقة تانية لو مش في القائمة (نجع/عزبة) — اختياري" autocomplete="off" />`;
}
function areaMultiWire(prefix, initial) {
  const picked = new Map((initial || []).map((sl) => [sl, true]));
  const mk = $('#' + prefix + '-markaz');
  const q = $('#' + prefix + '-q');
  const list = $('#' + prefix + '-list');
  const shown = $('#' + prefix + '-picked');
  const other = $('#' + prefix + '-other');
  const draw = () => {
    shown.innerHTML = [...picked.keys()].map((sl) => {
      const a = areaBySlug(sl);
      return `<span class="chip on" data-un="${esc(sl)}">${esc(a ? a.nameAr : sl)} ✕</span>`;
    }).join('');
    shown.querySelectorAll('[data-un]').forEach((c) => { c.onclick = () => { picked.delete(c.dataset.un); draw(); filter(); }; });
  };
  const filter = () => {
    const m = (AREA_TREE || []).find((x) => x.markaz === mk.value);
    const t = q.value.trim();
    const pool = m ? m.villages.map((v) => ({ ...v, markaz: m.markaz })) : (AREA_TREE || []).flatMap((x) => x.villages.map((v) => ({ ...v, markaz: x.markaz })));
    const hits = pool.filter((v) => (!t || v.nameAr.includes(t) || v.markaz.includes(t)) && !picked.has(v.slug)).slice(0, 40);
    list.innerHTML = hits.map((v) => `<span class="chip" data-add="${esc(v.slug)}">${esc(v.nameAr)} <small>${esc(v.markaz)}</small></span>`).join('');
    list.querySelectorAll('[data-add]').forEach((c) => {
      c.onclick = () => { if (picked.size >= 10) return toast('١٠ مناطق كفاية', 'err'); picked.set(c.dataset.add, true); draw(); filter(); };
    });
  };
  areaTree().then(() => {
    mk.innerHTML = '<option value="">كل المراكز</option>' + AREA_TREE.map((m) => `<option value="${esc(m.markaz)}">${esc(m.markaz)}</option>`).join('');
    draw(); filter();
  });
  mk.onchange = filter; q.oninput = filter;
  return () => ({ slugs: [...picked.keys()], text: other.value.trim() || null });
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
    ${areaPickerHtml('f', 'المنطقة')}
    <label class="muted">المشكلة باختصار</label>
    <textarea id="f-note" placeholder="مثال: حنفية الحمام بتنقط من يومين"></textarea>
    <label class="muted">المكان</label>
    <select id="f-place"><option value="home">البيت</option><option value="workshop">الورشة</option><option value="other">مكان تاني</option></select>
    <button class="btn primary" id="f-send">اطلب دلوقتي</button>
  `);
  const readArea = areaPickerWire('f');
  // زر الموقع: بيطلب إذن الموبايل ويختار أقرب منطقة، والاختيار اليدوي يفضل شغال كبديل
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
        const hit = areaBySlug(res.area.slug);
        if (hit) {
          $('#f-markaz').value = hit.markaz;
          $('#f-markaz').dispatchEvent(new Event('change'));
          $('#f-village').value = hit.nameAr;
          $('#f-village').dispatchEvent(new Event('input'));
        }
        state.textContent = '';
        note.className = 'loc-note ok'; note.hidden = false;
        const distTxt = res.distanceKm == null ? '' : res.distanceKm < 0.5 ? ' — إنت جوه نطاقها' : ` (على بعد ${res.distanceKm} كم)`;
        note.textContent = `أقرب منطقة لموقعك: ${res.area.nameAr}${hit ? ' — ' + hit.markaz : ''}${distTxt}. لو مش صح اختار غيرها.`;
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
      const area = readArea();
      if (!area) return toast('اختار منطقتك الأول (المركز والقرية)', 'err');
      const created = await api('/requests', { method: 'POST', body: {
        tradeSlug: $('#f-trade').value, areaSlug: area.slug, areaText: area.text || undefined,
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
    const mode = r.routingMode || 'FIRST_TAKER';
    const canTake = role() === 'PROVIDER' && r.status === 'SEARCHING' && !!myAssignment && myAssignment.status === 'OFFERED';
    const canClaim = canTake && mode === 'FIRST_TAKER';
    const canOffer = canTake && mode !== 'FIRST_TAKER' && !mineOffer;

    $('#view').innerHTML = `
      <div class="item">
        <div class="row"><span class="title">${esc(r.trade?.nameAr || r.trade || '')}</span>${badge(r.status)}</div>
        <div>${esc(r.note || '')}</div>
        <div class="muted">${esc(r.code || '')} · ${esc(r.area?.nameAr || r.area || '')} · ${when(r.createdAt)}</div>
        ${r.agreedAmount != null ? `<div class="price">${mode === 'FIRST_TAKER' ? 'سعر الكشف: ' + money(r.agreedAmount) + ' — والباقي بعد المعاينة' : 'المتفق عليه: ' + money(r.agreedAmount)}</div>` : ''}
        ${isCustomer && r.status === 'SEARCHING' ? `<div class="muted">${mode === 'FIRST_TAKER' ? 'بنبلغ كل الصنايعية المتاحين في منطقتك، وأول واحد يستلم الطلب هيظهر هنا بسعر الكشف.' : 'بنبلغ كل الصنايعية المتاحين في منطقتك، وأول ما حد يبعت سعره هتلاقيه هنا.'}</div>` : ''}
        ${(() => { const a = (r.assignments || []).find((x) => x.status === 'ACCEPTED'); return a ? `<div class="muted">الصنايعي: ${esc(a.provider?.user?.name || a.provider?.workshopName || '')}</div>` : ''; })()}
        ${isAssigned && r.customer?.phone ? `<div class="muted">تليفون العميل: <a href="tel:${esc(r.customer.phone)}" style="color:inherit;font-weight:700">${esc(r.customer.phone)}</a></div>` : ''}
        ${canClaim && state.myVisitPrice == null ? `<div class="muted">حدد سعر الكشف في ملفك الأول عشان تقدر تستلم الطلب.</div>` : ''}
      </div>

      ${offers.length ? `<div class="item"><div class="title">العروض (${offers.length})</div>
        ${offers.map((o) => `<div class="row" style="border-top:1px solid var(--line);padding-top:8px">
          <span>${money(o.amount)} ${badge(o.status)}</span>
          ${isCustomer && o.status === 'PENDING' && r.status === 'SEARCHING' ? `<button class="btn primary small" data-accept="${o.id}">اقبل السعر</button>` : ''}
        </div>${o.note ? `<div class="muted">${esc(o.note)}</div>` : ''}`).join('')}
      </div>` : ''}

      <div class="actions">
        ${canClaim ? `<button class="btn gold" id="claim">استلم الطلب${state.myVisitPrice != null ? ' — كشف ' + money(state.myVisitPrice) : ''}</button>` : ''}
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
    if ($('#claim')) $('#claim').onclick = async () => {
      $('#claim').disabled = true;
      try { await api(`/requests/${id}/claim`, { method: 'POST' }); toast('الطلب بقى بتاعك', 'ok'); openRequest(id); }
      catch (e) { toast(e.message, 'err'); $('#claim').disabled = false; }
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

async function pendingNotice(me) {
  try {
    me = me || await api('/providers/me');
    if (me.status === 'PENDING') return `<div class="item notice"><div class="title">حسابك مستني موافقة الإدارة</div>
      <div class="muted">استلمنا بياناتك (تخصصك ومناطق شغلك). الإدارة بتراجعها، وبعد الاعتماد الطلبات المناسبة ليك هتظهر هنا في تبويب «الشغل». مفيش حاجة مطلوبة منك دلوقتي.</div></div>`;
    if (me.status === 'REJECTED') return `<div class="item notice"><div class="title">الحساب اترفض</div><div class="muted">كلّم الإدارة لو حابب تعرف السبب.</div></div>`;
    if (me.available === false) return `<div class="item notice"><div class="title">إنت مش متاح دلوقتي</div><div class="muted">الطلبات الجديدة مش بتوصلك. من تبويب «ملفي» تقدر ترجع متاح في أي وقت.</div></div>`;
  } catch {}
  return '';
}

async function screenJobs() {
  loading();
  try {
    const me = await api('/providers/me').catch(() => null);
    const notice = await pendingNotice(me);
    const data = await api('/requests/me');
    const rows = data.requests || [];
    const mode = data.routingMode || 'FIRST_TAKER';
    state.myVisitPrice = data.visitPrice == null ? null : data.visitPrice;
    const hint = mode === 'FIRST_TAKER'
      ? `<div class="muted" style="padding:10px 4px">${state.myVisitPrice == null ? 'حدد سعر الكشف في ملفك عشان العميل يشوفه قبل ما توصل.' : 'سعر الكشف بتاعك: ' + money(state.myVisitPrice) + ' — أول واحد يستلم الطلب بياخده.'}</div>`
      : '';
    $('#view').innerHTML = notice + (rows.length ? rows.map((r) => {
      const open = r.assignmentStatus === 'OFFERED' && r.status === 'SEARCHING';
      return `
      <div class="item" data-open="${r.id}">
        <div class="row"><span class="title">${esc(r.trade?.nameAr || r.trade || '')} — ${esc(r.area?.nameAr || r.area || '')}</span>${badge(r.status)}</div>
        <div class="muted">${esc(r.note || '')}</div>
        <div class="row"><span class="muted">${esc(r.code || '')}</span>
          ${r.assignmentStatus ? `<span class="muted">توجيه: ${esc(ST[r.assignmentStatus] || r.assignmentStatus)}</span>` : ''}</div>
        ${open ? `<button class="btn ${mode === 'OFFERS' ? 'gold' : 'primary'} small" data-take="${r.id}" style="margin-top:8px">${mode === 'OFFERS' ? 'ابعت سعرك' : 'استلم الطلب'}</button>` : ''}
      </div>`;
    }).join('') + hint : '<div class="empty">مفيش شغل موجه لك دلوقتي.</div>');
    document.querySelectorAll('[data-open]').forEach((el) => { el.onclick = () => openRequest(el.dataset.open); });
    document.querySelectorAll('[data-take]').forEach((el) => {
      el.onclick = async (ev) => {
        ev.stopPropagation();
        const id = el.dataset.take;
        if (mode === 'OFFERS') { await openRequest(id); return offerForm(id); }
        el.disabled = true;
        try { await api(`/requests/${id}/claim`, { method: 'POST' }); toast('الطلب بقى بتاعك', 'ok'); openRequest(id); }
        catch (e) { toast(e.message, 'err'); el.disabled = false; }
      };
    });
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
        ${areaMultiHtml('p-area')}
      </div>
      <div class="item"><div class="title">الاستلام</div>
        <div class="muted" id="p-avail-note">${me.available === false ? 'إنت مش متاح دلوقتي — مفيش طلبات جديدة بتوصلك.' : 'إنت متاح — أي طلب في تخصصك ومنطقتك بيوصلك.'}</div>
        <button class="btn ${me.available === false ? 'ghost' : 'primary'} small" id="p-avail" style="margin-top:8px">${me.available === false ? 'رجّعني متاح للشغل' : 'وقّف الطلبات دلوقتي'}</button>
      </div>
      <div class="item"><div class="title">بيانات الورشة</div>
        <label class="muted">اسم الورشة</label><input id="p-workshop" value="${esc(me.workshopName || '')}" />
        <label class="muted">مواعيد الشغل</label><input id="p-hours" value="${esc(me.workingHours || '')}" placeholder="مثال: كل يوم من 9 لـ 9، الجمعة إجازة" />
        <label class="muted">سعر الكشف بالجنيه (العميل بيشوفه قبل ما توصل)</label>
        <input id="p-visit" type="number" min="0" inputmode="numeric" value="${me.visitPrice == null ? '' : Math.round(me.visitPrice / 100)}" placeholder="مثال: 50" /></div>
      <button class="btn primary" id="save-profile">حفظ الملف</button>`;
    const readProfileAreas = areaMultiWire('p-area', myAreas);
    $('#p-avail').onclick = async () => {
      const next = me.available === false;
      try {
        await api('/providers/me', { method: 'PUT', body: { available: next } });
        toast(next ? 'رجعت متاح للشغل' : 'وقفت الطلبات — تقدر ترجع في أي وقت', 'ok');
        screenProviderProfile();
      } catch (e) { toast(e.message, 'err'); }
    };
    $('#save-profile').onclick = async () => {
      const tradeSlugs = Array.from(document.querySelectorAll('#t-chips .chip.on')).map((c) => c.dataset.t);
      const picked = readProfileAreas();
      const areaSlugs = picked.slugs;
      try {
        const visitRaw = $('#p-visit').value.trim();
        const visitPrice = visitRaw === '' ? undefined : Math.round(Number(visitRaw) * 100);
        if (visitPrice !== undefined && (!Number.isFinite(visitPrice) || visitPrice < 0)) return toast('سعر الكشف غير صحيح', 'err');
        await api('/providers/me', { method: 'PUT', body: { tradeSlugs, areaSlugs, workshopName: $('#p-workshop').value.trim() || undefined, workingHours: $('#p-hours').value.trim() || undefined, areaText: picked.text || undefined, visitPrice } });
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
      <div class="muted">إشعارات الموبايل بتشتغل من غير أي خدمة مدفوعة: بتوصل حتى لو التطبيق مقفول، وأي إشعار فايت هتلاقيه في قائمة الإشعارات جوه التطبيق.</div>
    </div>
    <div class="item enable-card" id="push-card" hidden>
      <div class="title">شغّل إشعارات الموبايل</div>
      <div class="muted" id="push-note">عشان تعرف أول ما يوصلك طلب، حتى لو التطبيق مقفول.</div>
      <button class="btn primary small" id="push-on" style="margin-top:8px">تشغيل الإشعارات</button>
    </div>
    <button class="btn danger" id="out">خروج من الحساب</button>`;
  $('#out').onclick = logout;
  pushState().then((st) => {
    const card = $('#push-card');
    if (!card) return;
    if (st === 'ask' || st === 'off') {
      card.hidden = false;
      $('#push-on').onclick = async () => {
        const r = await enablePush();
        $('#push-note').textContent = r.ok ? 'الإشعارات شغالة على الجهاز ده.' : 'مقدرناش نشغل الإشعارات على المتصفح ده.';
        if (r.ok) $('#push-on').hidden = true;
      };
    } else if (st === 'on') {
      card.hidden = false;
      $('#push-note').textContent = 'الإشعارات شغالة على الجهاز ده.';
      $('#push-on').hidden = true;
    } else if (st === 'denied') {
      card.hidden = false;
      $('#push-note').textContent = 'الإشعارات مقفولة من إعدادات المتصفح. افتحها من إعدادات الموقع.';
      $('#push-on').hidden = true;
    } else {
      card.hidden = false;
      $('#push-note').textContent = 'على الآيفون: ضيف التطبيق للشاشة الرئيسية الأول، وبعدين شغّل الإشعارات من هنا.';
      $('#push-on').hidden = true;
    }
  });
}

// ===== الإشعارات داخل التطبيق + إشعارات الموبايل =====
async function unreadBadge() {
  try {
    const d = await api('/notifications?unread=1');
    const n = d.unreadCount || 0;
    const el = $('#bell-count');
    if (el) { el.textContent = n > 9 ? '9+' : String(n); el.hidden = !n; }
  } catch { /* مش مشكلة */ }
}

async function screenNotifications() {
  loading();
  try {
    const d = await api('/notifications');
    const rows = d.notifications || [];
    $('#view').innerHTML = `
      <div class="item"><div class="row"><span class="title">الإشعارات</span>
        <button class="btn ghost small" id="read-all">تحديد الكل كمقروء</button></div></div>
      ${rows.length ? rows.map((n) => `
        <div class="item notif ${n.readAt ? 'read' : ''}" data-n="${esc(n.id)}">
          <span class="dot"></span>
          <div style="flex:1">
            <div class="title">${esc(n.title)}</div>
            <div class="muted">${esc(n.body)}</div>
            <div class="t">${when(n.createdAt)}</div>
          </div>
        </div>`).join('') : '<div class="empty">مفيش إشعارات لسه.</div>'}
      <button class="btn ghost" id="back-main">رجوع</button>`;
    $('#read-all').onclick = async () => { await api('/notifications/read-all', { method: 'POST' }); unreadBadge(); screenNotifications(); };
    document.querySelectorAll('[data-n]').forEach((el) => {
      el.onclick = async () => { await api(`/notifications/${el.dataset.n}/read`, { method: 'POST' }); el.classList.add('read'); unreadBadge(); };
    });
    $('#back-main').onclick = () => tab((TABS[role()] || TABS.CUSTOMER)[0].key);
  } catch (e) { errorBox(e); }
}

// اشتراك إشعارات الموبايل — بيحصل مرة واحدة بإذن المستخدم
function urlB64ToUint8Array(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
async function enablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return { ok: false, why: 'unsupported' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, why: perm };
  const reg = await navigator.serviceWorker.ready;
  const cfg = await api('/push/public-key', { auth: false });
  if (!cfg.enabled) return { ok: false, why: 'disabled' };
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(cfg.publicKey) });
  await api('/push/subscribe', { method: 'POST', body: sub.toJSON() });
  return { ok: true };
}
async function pushState() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  return sub ? 'on' : (Notification.permission === 'granted' ? 'off' : 'ask');
}

function sheet(html) { $('#sheet-body').innerHTML = html; $('#sheet').hidden = false; }
function closeSheet() { $('#sheet').hidden = true; $('#sheet-body').innerHTML = ''; }

async function boot() {
  $('#switch').onclick = async () => {
    const login = $('#login-form'), reg = $('#register-form');
    login.hidden = !login.hidden; reg.hidden = !reg.hidden;
    if (!reg.hidden) loadSignupRoles();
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
  window.__regStep = regStep;
  window.__regReset = () => {
    $('#register-form').reset();
    const note = $('#f-loc-note'); if (note) { note.hidden = true; note.textContent = ''; }
    const st = $('#f-loc-state'); if (st) st.textContent = '';
    regStep(1);
  };
  let lists = null;
  let readAreas = null, readShopArea = null;
  const loadLists = async () => {
    if (lists) return lists;
    const t = await api('/trades', { auth: false });
    await areaTree();
    lists = { trades: Array.isArray(t) ? t : t.trades || [] };
    $('#r-trades').innerHTML = lists.trades.map((x) => `<span class="chip" data-t="${esc(x.slug)}">${esc(x.nameAr)}</span>`).join('');
    document.querySelectorAll('#r-trades .chip').forEach((c) => { c.onclick = () => c.classList.toggle('on'); });
    $('#r-area-picker').innerHTML = areaMultiHtml('r-area');
    $('#r-shop-picker').innerHTML = areaPickerHtml('s', 'المنطقة');
    readAreas = areaMultiWire('r-area');
    readShopArea = areaPickerWire('s');
    return lists;
  };
  $('#r-next-1').onclick = () => {
    const name = $('#r-name').value.trim();
    if (name.length < 2) return regError('اكتب اسمك (حرفين على الأقل)');
    if (!phoneOk(normPhone($('#r-phone').value))) return regError('رقم الموبايل لازم يكون 11 رقم بيبدأ بـ 01');
    regStep(2);
  };
  $('#r-next-2').onclick = () => {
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
  $('#r-back-2').onclick = () => regStep(1);
  $('#r-back-3').onclick = () => regStep(2);
  $('#r-back-4').onclick = () => regStep(3);
  $('#register-form').onsubmit = async (e) => {
    e.preventDefault(); $('#r-err').hidden = true;
    const r = pickedRole();
    const body = { name: $('#r-name').value.trim(), phone: normPhone($('#r-phone').value), password: $('#r-pass').value, role: r };
    if (r !== 'CUSTOMER') {
      const hours = $('#r-hours').value.trim();
      if (hours) body.workingHours = hours;
    }
    if (r === 'PROVIDER') {
      body.tradeSlugs = Array.from(document.querySelectorAll('#r-trades .chip.on')).map((c) => c.dataset.t);
      const ar = readAreas ? readAreas() : { slugs: [], text: null };
      body.areaSlugs = ar.slugs;
      if (ar.text) body.areaText = ar.text;
      if (!body.tradeSlugs.length) return regError('اختار تخصصك على الأقل');
      if (!body.areaSlugs.length) return regError('اختار منطقة شغل على الأقل');
      const w = $('#r-workshop').value.trim(); if (w) body.workshopName = w;
      const vp = $('#r-visit') ? $('#r-visit').value.trim() : '';
      if (vp !== '') {
        const piastres = Math.round(Number(vp) * 100);
        if (!Number.isFinite(piastres) || piastres < 0) return regError('سعر الكشف غير صحيح');
        body.visitPrice = piastres;
      }
    }
    if (r === 'SHOP_OWNER') {
      body.shopName = $('#r-shop-name').value.trim();
      body.shopCategory = $('#r-shop-cat').value.trim();
      const ar = readShopArea ? readShopArea() : null;
      if (!ar) return regError('اختار المركز والقرية بتاعة المحل');
      body.shopAreaSlug = ar.slug;
      if (ar.text) body.areaText = ar.text;
      if (body.shopName.length < 2) return regError('اكتب اسم المحل');
      if (body.shopCategory.length < 2) return regError('اكتب نوع المحل');
    }
    try {
      await doRegister(body);
      showMain();
    } catch (err) { regError(err.message); }
  };
  $('#logout').onclick = logout;
  $('#sheet').onclick = (e) => { if (e.target.id === 'sheet') closeSheet(); };

  // تحديث ذاتي: لما نسخة جديدة تاخد السيطرة، بنعمل reload مرة واحدة عشان الشاشة تبقى الجديدة
  if (navigator.serviceWorker) {
    navigator.serviceWorker.register('/app/sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'rabto-updated' && !window.__rabtoReloaded) {
        window.__rabtoReloaded = true;
        location.reload();
      }
    });
    let hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) { hadController = true; return; }
      if (!window.__rabtoReloaded) { window.__rabtoReloaded = true; location.reload(); }
    });
  }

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
