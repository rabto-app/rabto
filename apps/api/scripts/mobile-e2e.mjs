// اختبار التطبيق على مقاس موبايل بمتصفح حقيقي: عميل بيطلب، صنايعي بيعرض، العميل بيقبل، الشغل بيكمل، وتقييم.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const HOST = process.env.HOST || 'http://localhost:3000';
const OUT = process.env.OUT || '/downloads/rabto-mobile';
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

// كل جهاز في جلسة متصفح مستقلة (زي ما كل موبايل عنده تخزينه الخاص)
async function newPage() {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push('console: ' + m.text()); });
    return page;
}
const shot = async (page, name) => { await wait(400); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('saved ' + name + '.png'); };

// ===== العميل =====
const c = await newPage();
await c.goto(HOST + '/app/', { waitUntil: 'networkidle2' });
await c.waitForSelector('#auth:not([hidden])');
await shot(c, '01-login');

await c.evaluate(() => document.querySelector('#switch').click());
await c.focus('#r-name'); await c.keyboard.type('عميل التطبيق');
await c.focus('#r-email'); await c.keyboard.type('app.cust1@rabto.local');
await c.focus('#r-pass'); await c.keyboard.type('App#2026pass');
await c.evaluate(() => document.querySelector('#register-form').requestSubmit());
await c.waitForSelector('#main:not([hidden])', { timeout: 15000 });
await wait(600);
check('تسجيل عميل جديد', true, await c.evaluate(() => !document.querySelector('#main').hidden));
await shot(c, '02-customer-home');

// طلب جديد
await c.evaluate(() => document.querySelector('#new-req').click());
await c.waitForSelector('#f-note');
await c.select('#f-trade', 'plumbing');
await c.select('#f-area', 'maabda');
await c.focus('#f-note'); await c.keyboard.type('حنفية المطبخ بتنقط وبتعمل صوت');
await shot(c, '03-new-request');
await c.evaluate(() => document.querySelector('#f-send').click());
await c.waitForSelector('#chat', { timeout: 20000 });
await wait(800);
check('الطلب اتفتح بعد الإنشاء', true, await c.evaluate(() => !!document.querySelector('#chat')));
await shot(c, '04-request-created');
const reqId = await c.evaluate(async () => {
    const r = await api('/requests/me');
    return r.requests[0].id;
});

// رسالة من العميل
await c.focus('#msg'); await c.keyboard.type('ممكن تيجي النهاردة؟');
await c.evaluate(() => document.querySelector('#send').click());
await wait(1200);
check('العميل بعت رسالة', true, await c.evaluate(() => document.querySelector('#chat').textContent.includes('ممكن تيجي')));

// ===== الصنايعي =====
const p = await newPage();
await p.goto(HOST + '/app/', { waitUntil: 'networkidle2' });
await p.waitForSelector('#auth:not([hidden])');
await p.focus('#l-email'); await p.keyboard.type('demo.p1@rabto.local');
await p.focus('#l-pass'); await p.keyboard.type('Demo#2026pass');
await p.evaluate(() => document.querySelector('#login-form').requestSubmit());
await p.waitForSelector('#main:not([hidden])', { timeout: 15000 });
await wait(800);
check('الصنايعي داخل على تبويب الشغل', 'jobs', await p.evaluate(() => document.querySelector('#tabs a.on').dataset.tab));
await shot(p, '05-provider-jobs');

// يفتح الطلب ويعرض سعر
await p.evaluate((id) => openRequest(id), reqId);
await p.waitForSelector('#chat', { timeout: 15000 });
await wait(500);
const hasOfferBtn = await p.evaluate(() => !!document.querySelector('#offer'));
check('زرار عرض السعر ظاهر للصنايعي', true, hasOfferBtn);
await shot(p, '06-provider-request');
await p.evaluate(() => document.querySelector('#offer').click());
await p.waitForSelector('#o-amount');
await p.focus('#o-amount'); await p.keyboard.type('250');
await p.focus('#o-note'); await p.keyboard.type('السعر شامل الخامات');
await shot(p, '07-provider-offer');
await p.evaluate(() => document.querySelector('#o-send').click());
await wait(1500);
check('العرض اتبعت', true, await p.evaluate(() => document.querySelector('#view').textContent.includes('250')));

// ===== العميل يقبل =====
await c.evaluate((id) => openRequest(id), reqId);
await c.waitForSelector('[data-accept]', { timeout: 15000 });
await shot(c, '08-customer-offer');
await c.evaluate(() => document.querySelector('[data-accept]').click());
await wait(1500);
check('العميل قبل العرض', true, await c.evaluate(() => document.querySelector('#view').textContent.includes('اتقبل')));

// ===== الصنايعي يكمل الشغل =====
await p.evaluate((id) => openRequest(id), reqId);
await p.waitForSelector('#st-onway', { timeout: 15000 });
await p.evaluate(() => document.querySelector('#st-onway').click());
await wait(1200);
await p.waitForSelector('#st-working', { timeout: 15000 });
await p.evaluate(() => document.querySelector('#st-working').click());
await wait(1200);
await p.waitForSelector('#st-done', { timeout: 15000 });
await shot(p, '09-provider-working');
await p.evaluate(() => document.querySelector('#st-done').click());
await wait(1500);

// ===== العميل يقيّم =====
await c.evaluate((id) => openRequest(id), reqId);
await c.waitForSelector('#rate', { timeout: 15000 });
await c.evaluate(() => document.querySelector('#rate').click());
await c.waitForSelector('#rate-send');
await shot(c, '10-rating');
await c.evaluate(() => document.querySelector('#rate-send').click());
await wait(1500);
check('التقييم اتسجل', true, await c.evaluate(() => document.querySelector('#view').textContent.includes('اتقيّم')));

// ===== المحلات =====
await c.evaluate(() => tab('shops'));
await c.waitForFunction(() => document.querySelectorAll('[data-shop]').length > 0, { timeout: 15000 });
await shot(c, '11-shops');
await c.evaluate(() => document.querySelector('[data-shop]').click());
await c.waitForFunction(() => document.querySelector('#view').textContent.includes('المنتجات'), { timeout: 15000 });
await wait(500);
await shot(c, '12-shop-products');
check('صفحة المحل فيها منتجات', true, await c.evaluate(() => !document.querySelector('#view').textContent.includes('مفيش منتجات')));

console.log('console/page errors: ' + (errors.length ? JSON.stringify(errors.slice(0, 4)) : 'none'));
console.log(`\nRESULT pass=${pass} fail=${fail}`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
