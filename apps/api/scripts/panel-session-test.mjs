// اختبار تجديد الجلسة في لوحة الإدارة — بمتصفح حقيقي على اللوحة نفسها
import puppeteer from 'puppeteer-core';

const HOST = process.env.HOST || 'http://localhost:3000';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, expected, got) => {
    if (String(expected) === String(got)) { console.log(`PASS  ${name} (${got})`); pass++; }
    else { console.log(`FAIL  ${name} (expected [${expected}], got [${got}])`); fail++; }
};

const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=ar'],
    defaultViewport: { width: 1280, height: 900 },
});
const page = await browser.newPage();

await page.goto(HOST + '/admin/', { waitUntil: 'networkidle2' });
await page.focus('#email');
await page.keyboard.type('admin@rabto.local');
await page.focus('#password');
await page.keyboard.type(process.env.ADMIN_PASSWORD || 'Admin#2026pass');
await page.evaluate(() => document.querySelector('#login-form').requestSubmit());
await page.waitForSelector('#app:not([hidden])', { timeout: 15000 });
await wait(800);

const first = await page.evaluate(() => ({ token: state.token, refresh: state.refreshToken, expires: state.expiresAt }));
check('التوكن متخزن', true, !!first.token);
check('الـ refresh متخزن', true, !!first.refresh);
check('وقت الانتهاء متسجل', true, first.expires > Date.now());

// 1) توكن منتهي + وقت انتهاء فات: لازم يجدّد قبل الطلب ويكمّل من غير ما يطلب دخول
await page.evaluate(() => { state.token = 'expired.token.value'; state.expiresAt = Date.now() - 1000; });
await page.evaluate(() => render());
await wait(1500);
const afterProactive = await page.evaluate(() => ({
    token: state.token,
    loginHidden: document.querySelector('#login').hidden,
    hasCards: !!document.querySelector('.cards, table'),
}));
check('جدّد التوكن قبل ما ينتهي', true, afterProactive.token !== 'expired.token.value');
check('اللوحة لسه مفتوحة', true, afterProactive.loginHidden);
check('الصفحة اتحمّلت بعد التجديد', true, afterProactive.hasCards);

// 2) توكن تالف ووقت الانتهاء لسه بعيد: الخادم بيرفض 401، والواجهة بتجدّد وتعيد الطلب
await page.evaluate(() => { state.token = 'garbage-token'; state.expiresAt = Date.now() + 3600 * 1000; });
const reactive = await page.evaluate(async () => {
    try {
        const me = await api('/admin/me');
        return { ok: true, role: me.role, token: state.token };
    } catch (e) {
        return { ok: false, error: e.message, status: e.status };
    }
});
check('401 بيتعالج بالتجديد', true, reactive.ok);
check('الطلب اتعاد ونجح', 'ADMIN', reactive.role || '');
check('التوكن اتغيّر', true, reactive.token !== 'garbage-token');

// 3) توكنين تالفين: لازم يخرج لشاشة الدخول
await page.evaluate(() => { state.token = 'garbage'; state.refreshToken = 'garbage-refresh'; state.expiresAt = Date.now() + 3600 * 1000; });
const dead = await page.evaluate(async () => {
    try { await api('/admin/me'); return { ok: true }; } catch { return { ok: false }; }
});
await wait(400);
const loginVisible = await page.evaluate(() => !document.querySelector('#login').hidden && document.querySelector('#app').hidden);
check('الطلب فشل بعد فشل التجديد', false, dead.ok);
check('رجع لشاشة الدخول', true, loginVisible);

console.log(`\nRESULT pass=${pass} fail=${fail}`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
