// صور حقيقية للوحة الإدارة: بيدخل بحساب حقيقي، بيمشي على الشاشات، وبيصوّرها.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const HOST = process.env.HOST || 'http://localhost:3000';
const OUT = process.env.OUT || '/downloads/rabto-shots';
const ADMIN = { email: 'admin@rabto.local', password: process.env.ADMIN_PASSWORD || 'Admin#2026pass' };
const STAFF = { email: 'demo.staff.review@rabto.local', password: 'Demo#2026pass' };

mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--lang=ar'],
    defaultViewport: { width: 1440, height: 1000 },
});

const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

async function shot(name, full = false) {
    await wait(350);
    await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
    console.log('saved ' + name + '.png');
}

async function login(cred) {
    await page.goto(HOST + '/admin/', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#login-form');
    await page.focus('#email');
    await page.keyboard.type(cred.email);
    await page.focus('#password');
    await page.keyboard.type(cred.password);
    await page.evaluate(() => document.querySelector('#login-form').requestSubmit());
    await page.waitForSelector('#app:not([hidden])', { timeout: 15000 });
    await wait(700);
}

async function go(route) {
    await page.evaluate((r) => document.querySelector(`#nav a[data-route="${r}"]`).click(), route);
    await page.waitForFunction(() => !document.querySelector('#view').textContent.includes('جاري التحميل'), { timeout: 15000 });
    await wait(500);
}

await page.goto(HOST + '/admin/', { waitUntil: 'networkidle2' });
await page.waitForSelector('#login-form');
await shot('01-login', false);

await login(ADMIN);
await shot('02-dashboard');

await go('providers');   await shot('03-providers-pending');
await page.select('#prov-status', 'VERIFIED');
await page.waitForFunction(() => !document.querySelector('#view').textContent.includes('جاري التحميل'));
await wait(500);
await shot('04-providers-verified');

await go('shops');       await shot('05-shops-pending');
await go('requests');    await shot('06-requests');

await page.evaluate(() => {
    const row = Array.from(document.querySelectorAll('tbody tr[data-open]'))
        .find((tr) => tr.textContent.includes('RB-000004'));
    (row || document.querySelector('tbody tr[data-open]')).click();
});
await page.waitForSelector('#modal:not([hidden])');
await shot('07-request-detail', false);
await page.click('#modal-close');
await wait(300);

await go('complaints');  await shot('08-complaints');
await go('accounts');    await shot('09-accounts');

const suspendBtn = await page.$('[data-suspend]');
if (suspendBtn) {
    await page.evaluate(() => document.querySelector('[data-suspend]').click());
    await page.waitForSelector('#ask-input');
    await page.focus('#ask-input');
    await page.keyboard.type('إساءة استخدام في الشات — مثال للعرض');
    await shot('10-suspend-reason', false);
    await page.evaluate(() => document.querySelector('#ask-cancel').click());
    await wait(300);
}

await go('staff');       await shot('11-staff');
await go('reports');     await shot('12-reports');

await page.evaluate(() => document.querySelector('#logout').click());
await wait(600);
await login(STAFF);
await shot('13-staff-view-limited');

await page.evaluate(() => navigate('accounts'));
await wait(400);
await shot('14-staff-denied-ui', false);

console.log('console/page errors: ' + (errors.length ? JSON.stringify(errors.slice(0, 5)) : 'none'));
await browser.close();
