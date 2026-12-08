// اختبار قاعدة توزيع الطلبات (المرحلة 13):
// الطلب بيوصل لكل الصنايعية المطابقين مرة واحدة، وأول واحد يستلم بياخده بسعر الكشف.
// نفس السكربت بيشتغل في وضع العروض كمان: CHECK_MODE=OFFERS
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const HOST = process.env.HOST || 'http://127.0.0.1:3111';
const ADMIN_PASSWORD = process.env.ADMIN_SEED_PASSWORD || 'Passw0rd!23';
const OUT = process.env.OUT || '/downloads/rabto-ux13';
const MODE = (process.env.CHECK_MODE || 'FIRST_TAKER').toUpperCase();
const WITH_UI = process.env.UI !== '0';
const SHORT_TTL = process.env.SHORT_TTL === '1';
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (n, e, g) => {
    if (String(e) === String(g)) { console.log(`PASS  ${n} (${g})`); pass++; }
    else { console.log(`FAIL  ${n} (expected [${e}], got [${g}])`); fail++; }
};

async function call(method, path, { token, body } = {}) {
    const res = await fetch(HOST + '/api/v1' + path, {
        method,
        headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    let json = null;
    try { json = await res.json(); } catch { /* 204 */ }
    return { status: res.status, json };
}

console.log(`=== وضع التوزيع: ${MODE} ===`);

// ===== 1) الإدارة =====
const admin = await call('POST', '/auth/login', { body: { identifier: 'admin@rabto.local', password: ADMIN_PASSWORD } });
check('admin login', 200, admin.status);
const ATOK = admin.json?.accessToken;

async function makeProvider({ phone, name, tradeSlug, areaSlug, visitPrice }) {
    const reg = await call('POST', '/auth/register', {
        body: { name, phone, password: 'Passw0rd!23', role: 'PROVIDER', tradeSlugs: [tradeSlug], areaSlugs: [areaSlug], workshopName: name, visitPrice },
    });
    let token = reg.status === 201 ? reg.json.accessToken : null;
    if (!token) {
        // نفس الحساب موجود من تشغيل سابق على نفس القاعدة
        const lg = await call('POST', '/auth/login', { body: { identifier: phone, password: 'Passw0rd!23' } });
        token = lg.json?.accessToken;
    }
    check(`provider ready: ${name}`, true, !!token);
    const me = await call('GET', '/providers/me', { token });
    if (reg.status === 201 && visitPrice != null) check(`visit price saved for ${name}`, visitPrice, me.json?.visitPrice);
    const ap = await call('POST', `/admin/providers/${me.json.id}/approve`, { token: ATOK });
    check(`approve ${name}`, 201, ap.status);
    return { token, profileId: me.json.id, name, phone };
}

// نفس المنطقة والتخصص → لازم ياخدوا الطلب
const P1 = await makeProvider({ phone: '01000000091', name: 'صنايعي أ', tradeSlug: 'electrical', areaSlug: 'maabda', visitPrice: 5000 });
const P2 = await makeProvider({ phone: '01000000092', name: 'صنايعي ب', tradeSlug: 'electrical', areaSlug: 'maabda', visitPrice: 7000 });
// منطقة تانية ونفس التخصص → مش من حقه يشوف الطلب
const P3 = await makeProvider({ phone: '01000000093', name: 'صنايعي ج', tradeSlug: 'electrical', areaSlug: 'assiut', visitPrice: 6000 });
// نفس المنطقة وتخصص تاني → برضه مش من حقه
const P4 = await makeProvider({ phone: '01000000094', name: 'صنايعي د', tradeSlug: 'carpentry', areaSlug: 'maabda', visitPrice: 4000 });

const cust = await call('POST', '/auth/login', { body: { identifier: '01000000020', password: 'Passw0rd!23' } });
check('customer login', 200, cust.status);
const CTOK = cust.json?.accessToken;

// ===== 2) الطلب بيتبعت للكل مرة واحدة =====
const r1 = await call('POST', '/requests', { token: CTOK, body: { tradeSlug: 'electrical', areaSlug: 'maabda', note: 'حنفية الحمام بتنقط', timing: 'now' } });
check('request created', 201, r1.status);
const id1 = r1.json?.id;
check('mode echoed to the app', MODE, r1.json?.routingMode);
check('broadcast matched', true, r1.json?.routing?.matched);
const sentTo = (r1.json?.assignments || []).map((a) => a.provider.id);
check('P1 got it', true, sentTo.includes(P1.profileId));
check('P2 got it', true, sentTo.includes(P2.profileId));
check('other area excluded', false, sentTo.includes(P3.profileId));
check('other trade excluded', false, sentTo.includes(P4.profileId));
check('one open assignment per matched provider', r1.json?.routing?.providers, (r1.json?.assignments || []).filter((a) => a.status === 'OFFERED').length);
check('nobody assigned yet', null, r1.json?.assignedProviderId ?? null);

check('other-area provider cannot see it', 404, (await call('GET', '/requests/' + id1, { token: P3.token })).status);
check('other-trade provider cannot see it', 404, (await call('GET', '/requests/' + id1, { token: P4.token })).status);
check('matched provider opens it', 200, (await call('GET', '/requests/' + id1, { token: P1.token })).status);

const jobs1 = await call('GET', '/requests/me', { token: P1.token });
check('provider sees it in his jobs list', 1, (jobs1.json?.requests || []).filter((r) => r.id === id1).length);
check('jobs list carries the mode', MODE, jobs1.json?.routingMode);
check('provider visit price in list', 5000, jobs1.json?.visitPrice);

// ===== 3) الاستلام (أو العروض) =====
if (MODE === 'FIRST_TAKER') {
    const claim = await call('POST', `/requests/${id1}/claim`, { token: P1.token });
    check('first provider claims', 201, claim.status);
    check('request accepted', 'ACCEPTED', claim.json?.status);
    check('price recorded from visit price', 5000, claim.json?.agreedAmount);
    check('claim flagged', true, claim.json?.claimed);

    const claim2 = await call('POST', `/requests/${id1}/claim`, { token: P2.token });
    check('second provider loses the race (409)', 409, claim2.status);

    const after = await call('GET', '/requests/' + id1, { token: CTOK });
    check('customer sees the visit price', 5000, after.json?.agreedAmount);
    const loser = (after.json?.assignments || []).find((a) => a.provider.id === P2.profileId);
    check('loser assignment declined', 'DECLINED', loser?.status);
    check('loser told why', true, /اتاخد/.test(String(loser?.reason || '')));
    const winner = (after.json?.assignments || []).find((a) => a.provider.id === P1.profileId);
    check('winner assignment accepted', 'ACCEPTED', winner?.status);

    // رقم العميل: للصنايعي اللي استلم بس
    const p1view = await call('GET', '/requests/' + id1, { token: P1.token });
    check('claiming provider sees the customer phone', true, /^01\d{9}$/.test(String(p1view.json?.customer?.phone || '')));
    const p2view = await call('GET', '/requests/' + id1, { token: P2.token });
    check('other matched provider gets no phone', null, p2view.json?.customer?.phone ?? null);

    // مينفعش يستلم من غير سعر كشف
    const P6 = await makeProvider({ phone: '01000000096', name: 'صنايعي و', tradeSlug: 'electrical', areaSlug: 'maabda' });
    const r6 = await call('POST', '/requests', { token: CTOK, body: { tradeSlug: 'electrical', areaSlug: 'maabda', note: 'من غير سعر كشف', timing: 'now' } });
    check('request for the no-price provider', 201, r6.status);
    const claim6 = await call('POST', `/requests/${r6.json.id}/claim`, { token: P6.token });
    check('claim refused without a visit price', 400, claim6.status);
    check('refusal says why', true, /سعر الكشف/.test(String(claim6.json?.message || '')));

    // الصنايعي يوقف الطلبات بنفسه
    const off = await call('PUT', '/providers/me', { token: P2.token, body: { available: false } });
    check('provider goes unavailable', 200, off.status);
    check('unavailable flag saved', false, off.json?.available);
    const r7 = await call('POST', '/requests', { token: CTOK, body: { tradeSlug: 'electrical', areaSlug: 'maabda', note: 'تجربة الإيقاف', timing: 'now' } });
    check('request while one provider is off', 201, r7.status);
    check('unavailable provider not broadcast to', false, (r7.json?.assignments || []).map((a) => a.provider.id).includes(P2.profileId));
    const claimOff = await call('POST', `/requests/${r7.json.id}/claim`, { token: P2.token });
    check('unavailable provider cannot claim it', 404, claimOff.status);
    await call('PUT', '/providers/me', { token: P1.token, body: { available: false } });
    const claimOff2 = await call('POST', `/requests/${r7.json.id}/claim`, { token: P1.token });
    check('offline provider refused on an open request', 400, claimOff2.status);
    await call('PUT', '/providers/me', { token: P1.token, body: { available: true } });
    const claimOn = await call('POST', `/requests/${r7.json.id}/claim`, { token: P1.token });
    check('back online and claims', 201, claimOn.status);
    await call('PUT', '/providers/me', { token: P2.token, body: { available: true } });

    const offerTry = await call('POST', `/requests/${id1}/offers`, { token: P2.token, body: { amount: 9000 } });
    check('offers closed while first-taker runs', 400, offerTry.status);
} else {
    const claimTry = await call('POST', `/requests/${id1}/claim`, { token: P1.token });
    check('claim closed while offers run', 400, claimTry.status);

    const off = await call('POST', `/requests/${id1}/offers`, { token: P2.token, body: { amount: 9000, etaMinutes: 45 } });
    check('provider B sends a price', 201, off.status);

    const acc = await call('POST', `/requests/${id1}/offers/${off.json.id}/accept`, { token: CTOK });
    check('customer picks B', 201, acc.status);
    check('agreed amount is the offer', 9000, acc.json?.agreedAmount);
    const other = (acc.json?.assignments || []).find((a) => a.provider.id === P1.profileId);
    check('other provider closed', 'DECLINED', other?.status);
}

// ===== 4) المهلة: الطلب بيرجع للسوق لصنايعي جديد =====
if (SHORT_TTL) {
    const r2 = await call('POST', '/requests', { token: CTOK, body: { tradeSlug: 'electrical', areaSlug: 'maabda', note: 'تجربة المهلة', timing: 'now' } });
    check('second request created', 201, r2.status);
    const firstWindow = (r2.json?.assignments || []).map((a) => a.expiresAt);
    const sentCount = (r2.json?.assignments || []).length;
    await sleep(6000);
    await call('POST', '/admin/assignments/sweep', { token: ATOK });
    const d2 = await call('GET', '/requests/' + r2.json.id, { token: CTOK });
    const open2 = (d2.json?.assignments || []).filter((a) => a.status === 'OFFERED');
    check('request re-armed to the same providers', sentCount, open2.length);
    check('fresh window after re-arm', true, open2.every((a) => new Date(a.expiresAt) > new Date(firstWindow[0])));
    check('nobody lost their row', sentCount, (d2.json?.assignments || []).length);
    check('request still searching', 'SEARCHING', d2.json?.status);

    const P5 = await makeProvider({ phone: '01000000095', name: 'صنايعي هـ', tradeSlug: 'electrical', areaSlug: 'maabda', visitPrice: 5500 });
    await sleep(2500);
    await call('POST', '/admin/assignments/sweep', { token: ATOK });
    const p5jobs = await call('GET', '/requests/me', { token: P5.token });
    check('new provider picked up the open request', 1, (p5jobs.json?.requests || []).filter((r) => r.id === r2.json.id).length);
    const p1again = await call('GET', '/requests/me', { token: P1.token });
    check('old provider keeps one row for it', 1, (p1again.json?.requests || []).filter((r) => r.id === r2.json.id).length);
}

// ===== 5) الواجهة: الصنايعي بيشوف الزرار والعميل بيشوف سعر الكشف =====
if (WITH_UI && MODE === 'FIRST_TAKER') {
    const r3 = await call('POST', '/requests', { token: CTOK, body: { tradeSlug: 'electrical', areaSlug: 'maabda', note: 'لمبة الصالة مش بتولع', timing: 'now' } });
    check('ui request created', 201, r3.status);

    const browser = await puppeteer.launch({
        executablePath: '/usr/bin/google-chrome',
        headless: true,
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=ar'],
        defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    });
    const errors = [];
    const newPage = async () => {
        const ctx = await browser.createBrowserContext();
        const page = await ctx.newPage();
        page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
        return page;
    };
    const shot = async (p, n) => { await sleep(400); await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); console.log('saved ' + n + '.png'); };
    const body = (p) => p.evaluate(() => document.body.innerText);

    const login = async (p, phone) => {
        await p.goto(HOST + '/app/', { waitUntil: 'networkidle2' });
        await p.waitForSelector('#auth:not([hidden])');
        await p.type('#l-email', phone);
        await p.type('#l-pass', 'Passw0rd!23');
        await p.click('#login-form button[type=submit]');
        await p.waitForSelector('#main:not([hidden])', { timeout: 15000 });
    };

    const prov = await newPage();
    await login(prov, '01000000092');
    await prov.evaluate(() => { [...document.querySelectorAll('#tabs a')].find((x) => x.dataset.tab === 'jobs').click(); });
    await sleep(1200);
    const jobsText = await body(prov);
    check('jobs tab shows the claim button', true, /استلم الطلب/.test(jobsText));
    check('jobs tab shows the visit price', true, /سعر الكشف بتاعك/.test(jobsText));
    await shot(prov, '01-provider-jobs-claim');

    await prov.evaluate((id) => document.querySelector(`[data-take="${id}"]`).click(), r3.json.id);
    await sleep(2000);
    const afterClaim = await body(prov);
    check('provider lands on the claimed request', true, /أنا في الطريق/.test(afterClaim));
    check('provider page shows the customer phone', true, /تليفون العميل/.test(afterClaim));
    await shot(prov, '02-provider-claimed');

    const cus = await newPage();
    await login(cus, '01000000020');
    await cus.waitForSelector(`[data-open="${r3.json.id}"]`, { timeout: 15000 });
    await cus.click(`[data-open="${r3.json.id}"]`);
    await cus.waitForFunction(() => /سعر الكشف|بنبلغ/.test(document.body.innerText), { timeout: 15000 });
    await sleep(800);
    const cusText = await body(cus);
    check('customer sees the visit price', true, /سعر الكشف/.test(cusText));
    check('customer sees the provider', true, /الصنايعي:/.test(cusText));
    await shot(cus, '03-customer-sees-price');

    // شاشة الملف: مفتاح الاستلام
    await prov.evaluate(() => { [...document.querySelectorAll('#tabs a')].find((x) => x.dataset.tab === 'profile').click(); });
    await sleep(1500);
    check('profile has the availability switch', true, /الاستلام/.test(await body(prov)));
    await shot(prov, '04-provider-availability');
    await prov.click('#p-avail');
    await sleep(1800);
    check('switch flips to unavailable', true, /مش متاح/.test(await body(prov)));
    await shot(prov, '05-provider-unavailable');

    check('no page errors in the app', 0, errors.length);
    if (errors.length) console.log(errors.join('\n'));
    await browser.close();
}

console.log(`\n${pass} passed, ${fail} failed (${MODE})`);
process.exit(fail === 0 ? 0 : 1);
