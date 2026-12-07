// اختبار واجهة المرحلة 8: تسجيل صنايعي، تسجيل صاحب محل، شاشة الانتظار، وقوائم الإدارة
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const HOST = process.env.HOST || 'http://127.0.0.1:3111';
const OUT = process.env.OUT || '/downloads/rabto-ux8';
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
async function newPage() {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push('console: ' + m.text()); });
    return page;
}
const shot = async (p, n) => { await wait(350); await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); console.log('saved ' + n + '.png'); };
const text = (p) => p.evaluate(() => document.body.innerText);

// ===== 1) تسجيل صنايعي من الواجهة =====
const a = await newPage();
await a.goto(HOST + '/app/', { waitUntil: 'networkidle2' });
await a.waitForSelector('#auth:not([hidden])');
await a.evaluate(() => document.querySelector('#switch').click());
await a.waitForSelector('#r-name:not([hidden])');
check('login placeholder', 'رقم الموبايل (أو الإيميل)', await a.$eval('#l-email', (e) => e.getAttribute('placeholder')));
check('step1 has phone', true, await a.$eval('#r-phone', (e) => !e.hidden && e.required));
await a.type('#r-name', 'سيد النجار');
await a.type('#r-phone', '01033334444');
await shot(a, '01-provider-signup-step1');
await a.click('#r-next-1');
await a.waitForSelector('#r-step-2:not([hidden])');
check('no email field at signup', 0, await a.$$eval('#r-email', (e) => e.length));
await a.type('#r-pass', 'Passw0rd!23');
await a.click('#r-next-2');
await a.waitForSelector('#r-step-3:not([hidden])');
await a.waitForFunction(() => document.querySelectorAll('input[name=role]').length > 0);
const roles = await a.$$eval('input[name=role]', (els) => els.map((e) => e.value));
check('customer signup off, two roles offered', 'PROVIDER,SHOP_OWNER', roles.join(','));
check('no customer radio', 0, roles.filter((r) => r === 'CUSTOMER').length);
check('provider preselected', true, await a.$eval('input[value=PROVIDER]', (e) => e.checked));
await shot(a, '02-signup-role-choice');
await a.evaluate(() => { const r = document.querySelector('input[value=PROVIDER]'); r.click(); });
await a.click('#r-next-3');
await a.waitForSelector('#r-step-4:not([hidden])');
await a.waitForSelector('#r-trades .chip');
const tradeCount = await a.$$eval('#r-trades .chip', (e) => e.length);
check('trades loaded', 8, tradeCount);
await a.evaluate(() => { [...document.querySelectorAll('#r-trades .chip')].find((c) => c.dataset.t === 'carpentry').click(); });
// منتقي المراكز والقرى: نختار مركز أبنوب وبعدين ندوّر على المعابدة
await a.waitForFunction(() => document.querySelectorAll('#r-area-markaz option').length > 5);
const markazCount = await a.$$eval('#r-area-markaz option', (e) => e.length - 1);
check('markaz list loaded', 11, markazCount);
await a.select('#r-area-markaz', 'أبنوب');
await a.waitForSelector('#r-area-list .chip');
await a.type('#r-area-q', 'المعابدة');
await a.waitForFunction(() => [...document.querySelectorAll('#r-area-list .chip')].some((c) => c.textContent.includes('المعابدة')));
await a.evaluate(() => { [...document.querySelectorAll('#r-area-list .chip')].find((c) => c.textContent.includes('المعابدة')).click(); });
const picked = await a.$$eval('#r-area-picked .chip', (e) => e.map((x) => x.textContent));
check('area picked from list', 1, picked.length);
check('picked area is Maabda', true, picked[0].includes('المعابدة'));
await a.type('#r-workshop', 'ورشة سيد');
await a.type('#r-hours', 'كل يوم من 9 الصبح لـ 9 بالليل');
await shot(a, '03-provider-signup-details');
await a.click('#register-form button[type=submit]');
await a.waitForSelector('#main:not([hidden])', { timeout: 15000 });
check('provider inside app', 'أهلاً يا صنايعي', await a.$eval('#hello', (e) => e.textContent.trim()));
await a.waitForSelector('.notice', { timeout: 10000 });
const noticeText = await a.$eval('.notice', (e) => e.innerText);
check('pending notice shown', true, /مستني موافقة الإدارة/.test(noticeText));
await shot(a, '04-provider-pending-screen');
// الإشعارات: الجرس بيفتح الشاشة
await a.click('#bell');
await wait(1200);
check('notifications screen opens', true, /الإشعارات/.test(await a.evaluate(() => document.body.innerText)));
await shot(a, '14-notifications-screen');
await a.evaluate(() => { const t = [...document.querySelectorAll('#tabs a')].find((x) => x.dataset.tab === 'me'); if (t) t.click(); });
await wait(1500);
check('push card present on account screen', true, !!(await a.$('#push-card:not([hidden])')));
await shot(a, '15-account-push-card');
await a.evaluate(() => { const t = [...document.querySelectorAll('#tabs a')].find((x) => x.dataset.tab === 'profile'); t.click(); });
await wait(900);
check('profile shows workshop', 'ورشة سيد', await a.$eval('#p-workshop', (e) => e.value));
check('profile shows hours', 'كل يوم من 9 الصبح لـ 9 بالليل', await a.$eval('#p-hours', (e) => e.value));
await shot(a, '05-provider-profile');

// ===== 2) تسجيل صاحب محل من الواجهة =====
const b = await newPage();
await b.goto(HOST + '/app/', { waitUntil: 'networkidle2' });
await b.waitForSelector('#auth:not([hidden])');
await b.evaluate(() => document.querySelector('#switch').click());
await b.waitForSelector('#r-name:not([hidden])');
await b.type('#r-name', 'حسن المحلاوي');
await b.type('#r-phone', '01055556666');
await b.click('#r-next-1');
await b.waitForSelector('#r-step-2:not([hidden])');
await b.type('#r-pass', 'Passw0rd!23');
await b.click('#r-next-2');
await b.waitForSelector('#r-step-3:not([hidden])');
await b.evaluate(() => { document.querySelector('input[value=SHOP_OWNER]').click(); });
await b.click('#r-next-3');
await b.waitForSelector('#r-step-4:not([hidden])');
await b.waitForFunction(() => document.querySelectorAll('#s-markaz option').length > 5);
await b.type('#r-shop-name', 'بقالة الأمانة');
await b.type('#r-shop-cat', 'بقالة');
await b.select('#s-markaz', 'أبنوب');
await b.waitForFunction(() => document.querySelectorAll('#s-list option').length > 3);
await b.type('#s-village', 'المعابدة');
await b.evaluate(() => document.querySelector('#s-village').dispatchEvent(new Event('input')));
check('shop area resolved', true, (await b.$eval('#s-state', (e) => e.textContent)).includes('المعابدة'));
await b.type('#r-hours', 'من 8 الصبح لـ 11 بالليل');
await shot(b, '06-shop-signup-details');
await b.click('#register-form button[type=submit]');
await b.waitForSelector('#main:not([hidden])', { timeout: 15000 });
check('shop owner inside app', 'أهلاً يا صاحب المحل', await b.$eval('#hello', (e) => e.textContent.trim()));
await b.waitForSelector('.item', { timeout: 10000 });
const shopText = await text(b);
check('shop waiting notice', true, /محلك مستني موافقة الإدارة/.test(shopText));
await shot(b, '07-shop-pending-screen');

// ===== 3) الإدارة: القوائم والبحث والاعتماد =====
const c = await newPage();
await c.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
await c.goto(HOST + '/admin/', { waitUntil: 'networkidle2' });
await c.waitForSelector('#email');
await c.type('#email', 'admin@rabto.local');
await c.type('#password', 'Passw0rd!23');
await c.click('#login-form button[type=submit]');
await c.waitForSelector('#app:not([hidden])', { timeout: 15000 });
await c.evaluate(() => { [...document.querySelectorAll('#nav a')].find((a) => a.dataset.route === 'providers').click(); });
await c.waitForSelector('#prov-q', { timeout: 10000 });
await c.waitForSelector('#prov-area', { timeout: 10000 });
await wait(700);
const provText = await text(c);
check('admin provider list shows phone', true, /01033334444/.test(provText));
check('admin provider list shows hours', true, /كل يوم من 9 الصبح/.test(provText));
check('admin provider export button', true, !!(await c.$('#prov-export')));
check('admin area filter present', true, !!(await c.$('#prov-area')));
check('area shown with markaz', true, /المعابدة/.test(await text(c)));
await shot(c, '08-admin-providers');
// بحث
await c.type('#prov-q', '01033334444');
await c.click('#prov-search');
await wait(1200);
check('search finds provider by phone', true, /سيد النجار/.test(await text(c)));
await shot(c, '09-admin-provider-search');
// تصدير CSV
const client = await c.createCDPSession();
await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: OUT });
await c.click('#prov-export');
await wait(2500);
// المحلات
await c.evaluate(() => { [...document.querySelectorAll('#nav a')].find((a) => a.dataset.route === 'shops').click(); });
await c.waitForSelector('#shop-q', { timeout: 10000 });
await wait(800);
const shopAdmin = await text(c);
check('admin shop list shows phone', true, /01055556666/.test(shopAdmin));
check('admin shop list has all statuses', true, /الكل/.test(await c.$eval('#shop-status', (e) => e.innerText)));
await shot(c, '10-admin-shops');
// اعتماد الصنايعي والمحل
await c.evaluate(() => { [...document.querySelectorAll('#nav a')].find((a) => a.dataset.route === 'providers').click(); });
await c.waitForSelector('[data-approve]', { timeout: 10000 });
await c.evaluate(() => document.querySelector('[data-approve]').click());
await wait(1500);
check('provider approved', true, /معتمد/.test(await text(c)));
await shot(c, '11-admin-provider-approved');
await c.evaluate(() => { [...document.querySelectorAll('#nav a')].find((a) => a.dataset.route === 'shops').click(); });
await c.waitForSelector('[data-approve]', { timeout: 10000 });
await c.evaluate(() => document.querySelector('[data-approve]').click());
await wait(1500);
await c.evaluate(() => { const s = document.querySelector('#shop-status'); s.value = 'VERIFIED'; s.dispatchEvent(new Event('change')); });
await wait(1500);
check('shop approved and listed under VERIFIED', true, /بقالة الأمانة/.test(await text(c)));
// رفض محل معتمد، والتأكد إن زرار الاعتماد رجع للصف المرفوض (الرجوع عن الرفض)
await c.evaluate(() => { const rows = [...document.querySelectorAll('tbody tr')]; const row = rows.find((r) => r.textContent.includes('بقالة الأمانة')); if (row) row.querySelector('[data-reject]').click(); });
await wait(600);
await c.evaluate(() => { const b = document.querySelector('#ask-ok'); if (b) b.click(); });
await wait(1200);
await c.evaluate(() => { const s = document.querySelector('#shop-status'); s.value = 'REJECTED'; s.dispatchEvent(new Event('change')); });
await wait(1200);
check('rejected shop still offers approve', true, !!(await c.$('[data-approve]')));
await shot(c, '13-admin-shop-rejected-with-approve');
await shot(c, '12-admin-shops-verified');

console.log('page errors: ' + JSON.stringify(errors));
console.log(`RESULT PASS=${pass} FAIL=${fail}`);
await browser.close();
