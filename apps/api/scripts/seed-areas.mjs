// تحميل قائمة المراكز والقرى في أسيوط من ملف واحد قابل للتعديل: src/geo/areas.json
// بيحافظ على روابط المناطق القديمة (المعابدة، أبنوب، أسيوط، ديروط) عشان الحسابات الموجودة تفضل شغالة.
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';

const prisma = new PrismaClient();
const data = JSON.parse(readFileSync(new URL('../src/geo/areas.json', import.meta.url), 'utf8'));

const AR = { ا: 'a', أ: 'a', إ: 'i', آ: 'a', ب: 'b', ت: 't', ث: 'th', ج: 'j', ح: 'h', خ: 'kh', د: 'd', ذ: 'dh', ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's', ض: 'd', ط: 't', ظ: 'z', ع: 'a', غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h', و: 'w', ي: 'y', ى: 'a', ة: 'a', ء: '', ئ: 'e', ؤ: 'o' };
const slugify = (s) => {
    const out = [...s.normalize('NFKD')].map((c) => AR[c] ?? (/[a-z0-9]/i.test(c) ? c.toLowerCase() : /[\u064B-\u0652]/.test(c) ? '' : '-')).join('');
    return out.replace(/-+/g, '-').replace(/^-|-$/g, '') || 'area';
};

// الروابط القديمة اللي الحسابات الحالية متعلقة بيها
const LEGACY = {
    'أبنوب|المعابدة': 'maabda',
    'أبنوب|أبنوب': 'abnub',
    'أسيوط|أسيوط': 'assiut',
    'ديروط|ديروط': 'dairut',
};

const used = new Set();
const plan = [];
for (const row of data) {
    const mslug = slugify(row.markaz);
    for (const village of row.villages) {
        let slug = LEGACY[`${row.markaz}|${village}`] || `${mslug}-${slugify(village)}`;
        let n = 2;
        while (used.has(slug)) slug = `${mslug}-${slugify(village)}-${n++}`;
        used.add(slug);
        plan.push({ slug, nameAr: village, centerAr: row.markaz, governorateAr: 'أسيوط' });
    }
}

let created = 0, updated = 0;
for (const a of plan) {
    const ex = await prisma.area.findUnique({ where: { slug: a.slug } });
    await prisma.area.upsert({
        where: { slug: a.slug },
        update: { nameAr: a.nameAr, centerAr: a.centerAr, governorateAr: a.governorateAr, active: true, deletedAt: null },
        create: { ...a, active: true },
    });
    if (ex) updated++; else created++;
}
// بني سالم مش في القائمة المعتمدة — بنوقفها بدل ما نمسحها (مفيش حساب أو طلب يضيع)
const dead = await prisma.area.updateMany({ where: { slug: 'bani-salem' }, data: { active: false } });
console.log(`areas: ${plan.length} (created ${created}, updated ${updated}) · markazs ${data.length} · deactivated ${dead.count}`);
await prisma.$disconnect();
