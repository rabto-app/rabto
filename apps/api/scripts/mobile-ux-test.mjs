// اختبار تسجيل خطوة بخطوة + الأتوفيل + زر الموقع (مسموح/مرفوض) على مقاس موبايل
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const HOST = process.env.HOST || 'http://localhost:3000';
const OUT = process.env.OUT || '/downloads/rabto-ux';
mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (n, e, g) => { if (String(e) === String(g)) { console.log(`PASS  ${n} (${g})`); pass++; } else { console.log(`FAIL  ${n} (expected [${e}], got [${g}])`); fail++; } };

const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=ar'],
    defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});
const errors = [];
async function newPage(geo) {
    const ctx = await browser.createBrowserContext();
    if (geo) await ctx.overridePermissions(HOST, ['geolocation']);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push('console: ' + m.text()); });
    if (geo) await page.setGeolocation(geo);
    return page;
}
const shot = async (p, n) => { await wait(300); await p.screenshot({ path: `${OUT}/${n}.png` }); console.log('saved ' + n + '.png'); };

// ===== 1) التسجيل خطوة بخطوة + الأتوفيل =====
const a = await newPage();
await a.goto(HOST + '/app/', { waitUntil: 'networkidle2' });
await a.waitForSelector('#auth:not([hidden])');
await a.evaluate(() => document.querySelector('#switch').click());
await a.waitForSelector('#r-name');

const attrs = await a.evaluate(() => ({
    name: document.querySelector('#r-name').getAttribute('autocomplete'),
    email: document.querySelector('#r-email').getAttribute('autocomplete'),
    emailType: document.querySelector('#r-email').getAttribute('type'),
    phone: document.querySelector('#r-phone').getAttribute('autocomplete'),
    phoneType: document.querySelector('#r-phone').getAttribute('type'),
    pass: document.querySelector('#r-pass').getAttribute('autocomplete'),
    loginUser: document.querySelector('#l-email').getAttribute('autocomplete'),
    loginPass: document.querySelector('#l-pass').getAttribute('autocomplete'),
}));
check('أسماء الأتوفيل للاسم', 'name', attrs.name);
check('أسماء الأتوفيل للإيميل', 'email', attrs.email);
check('نوع حقل الإيميل', 'email', attrs.emailType);
check('أسماء الأتوفيل للموبايل', 'tel', attrs.phone);
check('نوع حقل الموبايل', 'tel', attrs.phoneType);
check('كلمة السر new-password', 'new-password', attrs.pass);
check('دخول: username', 'username', attrs.loginUser);
check('دخول: current-password', 'current-password', attrs.loginPass);

check('الخطوة 1 ظاهرة', true, await a.evaluate(() => !document.querySelector('#r-step-1').hidden));
check('الخطوة 2 مخفية', true, await a.evaluate(() => document.querySelector('#r-step-2').hidden));
await shot(a, 'ux-01-step1');

// التالي من غير بيانات → رسالة خطأ ولسه في الخطوة 1
await a.evaluate(() => document.querySelector('#r-next-1').click());
await wait(400);
check('التالي من غير اسم بيمنع', true, await a.evaluate(() => !document.querySelector('#r-err').hidden && !document.querySelector('#r-step-1').hidden));
check('رسالة الخطأ بتظهر', true, (await a.evaluate(() => document.querySelector('#r-err').textContent)).length > 5);

await a.focus('#r-name'); await a.keyboard.type('عميل الموبايل');
await a.focus('#r-email'); await a.keyboard.type('ux1@rabto.local');
await a.evaluate(() => document.querySelector('#r-next-1').click());
await wait(500);
check('الخطوة 2 بعد التالي', true, await a.evaluate(() => !document.querySelector('#r-step-2').hidden && document.querySelector('#r-step-1').hidden));
check('الخطوة 3 لسه مخفية', true, await a.evaluate(() => document.querySelector('#r-step-3').hidden));

await a.focus('#r-phone'); await a.keyboard.type('01000009999');
await a.focus('#r-pass'); await a.keyboard.type('App#2026pass');
await shot(a, 'ux-02-step2');
await a.evaluate(() => document.querySelector('#r-next-2').click());
await wait(500);
check('الخطوة 3 بعد التالي', true, await a.evaluate(() => !document.querySelector('#r-step-3').hidden));
check('زرار رجوع موجود', true, await a.evaluate(() => !!document.querySelector('#r-back-3')));
await shot(a, 'ux-03-step3');

await a.evaluate(() => document.querySelector('#register-form').requestSubmit());
await a.waitForSelector('#main:not([hidden])', { timeout: 20000 });
await wait(600);
check('الحساب اتعمل بالخطوات', true, await a.evaluate(() => !document.querySelector('#main').hidden));

// ===== 2) زر الموقع — مسموح =====
const b = await newPage({ latitude: 27.2667, longitude: 31.1500 }); // مركز أبنوب
await b.goto(HOST + '/app/', { waitUntil: 'networkidle2' });
await b.waitForSelector('#auth:not([hidden])');
await b.focus('#l-email'); await b.keyboard.type('ux1@rabto.local');
await b.focus('#l-pass'); await b.keyboard.type('App#2026pass');
await b.evaluate(() => document.querySelector('#login-form').requestSubmit());
await b.waitForSelector('#main:not([hidden])', { timeout: 20000 });
await b.waitForSelector('#new-req', { timeout: 20000 });
await b.evaluate(() => document.querySelector('#new-req').click());
await b.waitForSelector('#f-loc');
check('زرار الموقع ظاهر', true, await b.evaluate(() => !!document.querySelector('#f-loc')));
check('القائمة اليدوية ظاهرة كبديل', true, await b.evaluate(() => !!document.querySelector('#f-area')));
await shot(b, 'ux-04-location-button');

await b.evaluate(() => document.querySelector('#f-loc').click());
await b.waitForFunction(() => { const n = document.querySelector('#f-loc-note'); return n && !n.hidden && n.textContent.length > 5; }, { timeout: 15000 });
const granted = await b.evaluate(() => ({ note: document.querySelector('#f-loc-note').textContent, area: document.querySelector('#f-area').value, cls: document.querySelector('#f-loc-note').className }));
check('الموقع المسموح اختار أبنوب', 'abnub', granted.area);
check('رسالة نجاح فيها اسم المنطقة', true, granted.note.includes('أبنوب'));
check('الرسالة من نوع نجاح', true, granted.cls.includes('ok'));
await shot(b, 'ux-05-location-granted');

await b.focus('#f-note'); await b.keyboard.type('تجربة زر الموقع');
await b.evaluate(() => document.querySelector('#f-send').click());
await b.waitForSelector('#chat', { timeout: 20000 });
await wait(500);
const created = await b.evaluate(async () => { const r = await api('/requests/me'); return { n: r.requests.length, area: r.requests[0].area && r.requests[0].area.slug }; });
check('الطلب اتعمل بمنطقة أبنوب', 'abnub', created.area);

// ===== 3) زر الموقع — مرفوض =====
const c = await newPage(null); // من غير إذن → الرفض
await c.goto(HOST + '/app/', { waitUntil: 'networkidle2' });
await c.waitForSelector('#auth:not([hidden])');
await c.focus('#l-email'); await c.keyboard.type('ux1@rabto.local');
await c.focus('#l-pass'); await c.keyboard.type('App#2026pass');
await c.evaluate(() => document.querySelector('#login-form').requestSubmit());
await c.waitForSelector('#main:not([hidden])', { timeout: 20000 });
await c.waitForSelector('#new-req', { timeout: 20000 });
await c.evaluate(() => document.querySelector('#new-req').click());
await c.waitForSelector('#f-loc');
await c.evaluate(() => document.querySelector('#f-loc').click());
await c.waitForFunction(() => { const n = document.querySelector('#f-loc-note'); return n && !n.hidden && n.textContent.length > 5; }, { timeout: 15000 });
const denied = await c.evaluate(() => ({ note: document.querySelector('#f-loc-note').textContent, cls: document.querySelector('#f-loc-note').className, options: document.querySelectorAll('#f-area option').length }));
check('الرفض بيعرض رسالة', true, denied.note.includes('مش مسموح') || denied.note.includes('مقدرناش'));
check('الرسالة من نوع تحذير', true, denied.cls.includes('warn'));
check('القائمة اليدوية لسه فيها كل المناطق', 5, denied.options);
await shot(c, 'ux-06-location-denied');

// يكمل يدوي: يختار أسيوط ويبعت
await c.select('#f-area', 'assiut');
await c.focus('#f-note'); await c.keyboard.type('تجربة من غير موقع');
await c.evaluate(() => document.querySelector('#f-send').click());
await c.waitForSelector('#chat', { timeout: 20000 });
await wait(500);
const manual = await c.evaluate(async () => { const r = await api('/requests/me'); return r.requests[0].area && r.requests[0].area.slug; });
check('الاختيار اليدوي اشتغل بعد الرفض', 'assiut', manual);
await shot(c, 'ux-07-manual-area');

// ===== 4) الخروج يرجّع التسجيل لأول خطوة =====
await c.evaluate(() => document.querySelector('#logout').click());
await wait(400);
const afterOut = await c.evaluate(() => ({
  auth: !document.querySelector('#auth').hidden,
  s1: !document.querySelector('#r-step-1').hidden,
  s3: document.querySelector('#r-step-3').hidden,
  name: document.querySelector('#r-name').value,
  email: document.querySelector('#r-email').value,
  pass: document.querySelector('#r-pass').value,
}));
check('بعد الخروج شاشة الدخول ظاهرة', true, afterOut.auth);
check('بعد الخروج التسجيل رجع للخطوة 1', true, afterOut.s1 && afterOut.s3);
check('بعد الخروج الحقول اتفضّت', '||', [afterOut.name, afterOut.email, afterOut.pass].join('|'));

console.log('console/page errors: ' + (errors.length ? JSON.stringify(errors.slice(0, 4)) : 'none'));
console.log(`\nRESULT pass=${pass} fail=${fail}`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
