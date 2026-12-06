// بيانات أساسية للتطوير: التخصصات والمناطق (بيانات وهمية، مفيش أي بيانات شخصية)
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const trades = [
    { slug: 'electrical', nameAr: 'كهرباء', shortAr: 'كه' },
    { slug: 'plumbing', nameAr: 'سباكة', shortAr: 'سب' },
    { slug: 'carpentry', nameAr: 'نجارة', shortAr: 'نج' },
    { slug: 'hvac', nameAr: 'تكييف وتبريد', shortAr: 'تك' },
    { slug: 'painting', nameAr: 'نقاشة ودهانات', shortAr: 'نق' },
    { slug: 'metalwork', nameAr: 'حدادة وألميتال', shortAr: 'حد' },
    { slug: 'satellite', nameAr: 'دش وصيانة أجهزة', shortAr: 'دش' },
    { slug: 'moving', nameAr: 'نقل وأثاث', shortAr: 'نق' },
];

const areas = [
    { slug: 'maabda', nameAr: 'المعابدة', centerAr: 'مركز أبنوب', governorateAr: 'أسيوط', lat: 27.2167, lon: 31.1167 },
    { slug: 'abnub', nameAr: 'أبنوب', centerAr: 'مركز أبنوب', governorateAr: 'أسيوط', lat: 27.2667, lon: 31.1500 },
    { slug: 'bani-salem', nameAr: 'بني سالم', centerAr: 'مركز أبنوب', governorateAr: 'أسيوط', lat: 27.3167, lon: 31.1000 },
    { slug: 'assiut', nameAr: 'أسيوط', centerAr: 'مركز أسيوط', governorateAr: 'أسيوط', lat: 27.1809, lon: 31.1837 },
    { slug: 'dairut', nameAr: 'ديروط', centerAr: 'مركز ديروط', governorateAr: 'أسيوط', lat: 27.5500, lon: 30.8167 },
];

for (const t of trades) {
    await prisma.trade.upsert({ where: { slug: t.slug }, update: { nameAr: t.nameAr, shortAr: t.shortAr }, create: t });
}
for (const a of areas) {
    await prisma.area.upsert({ where: { slug: a.slug }, update: { nameAr: a.nameAr, centerAr: a.centerAr, governorateAr: a.governorateAr, lat: a.lat ?? null, lon: a.lon ?? null }, create: a });
}
console.log('trades: ' + (await prisma.trade.count()) + ' · areas: ' + (await prisma.area.count()));
await prisma.$disconnect();
