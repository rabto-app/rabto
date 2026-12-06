// إثبات إن التحديث بيوصل لوحده: صفحة مفتوحة على نسخة قديمة، بعد نشر جديد، بتاخد النسخة الجديدة
// من غير أي مسح كاش ولا رفع رقم نسخة.
import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync } from 'node:fs';

const HOST = process.env.HOST || 'http://127.0.0.1:3111';
const APP = '/tmp/rabto/apps/api/public/app/app.js';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (n, e, g) => { if (String(e) === String(g)) { console.log(`PASS  ${n} (${g})`); pass++; } else { console.log(`FAIL  ${n} (expected [${e}], got [${g}])`); fail++; } };

const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
await page.goto(HOST + '/app/', { waitUntil: 'networkidle2' });
await page.waitForSelector('#auth:not([hidden])');
await wait(2500);
const v1 = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()) ? 'registered' : 'none');
check('service worker registered', 'registered', v1);
const build1 = await page.evaluate(() => window.__RABTO_BUILD || 'none');
console.log('build on first open:', build1);

// نشر جديد: تعديل في app.js (زي أي deploy)
const original = readFileSync(APP, 'utf8');
writeFileSync(APP, original.replace("const API =", "window.__RABTO_BUILD = 'B';\nconst API ="));
console.log('deployed new app.js (marker B)');

// نفس التبويب، إعادة تحميل عادية — من غير أي مسح كاش
await page.reload({ waitUntil: 'networkidle2' });
await wait(6000);
const build2 = await page.evaluate(() => window.__RABTO_BUILD || 'none');
check('page picked up the new version by itself', 'B', build2);

// نرجّع الملف زي ما كان
writeFileSync(APP, original);
await page.reload({ waitUntil: 'networkidle2' });
await wait(5000);
const build3 = await page.evaluate(() => window.__RABTO_BUILD || 'none');
check('rolled back cleanly', 'none', build3);

console.log(`RESULT PASS=${pass} FAIL=${fail}`);
await browser.close();
