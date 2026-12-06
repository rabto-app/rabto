// بيانات تجريبية للوحة الإدارة — كلها وهمية (أسماء وإيميلات @rabto.local).
// مفيش أي بيانات شخصية حقيقية. بتشتغل على قاعدة التطوير بس.
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const PASSWORD = process.env.DEMO_PASSWORD || 'Demo#2026pass';
const hash = await bcrypt.hash(PASSWORD, 10);

const existing = await prisma.user.findUnique({ where: { email: 'demo.c1@rabto.local' } });
if (existing) {
    console.log('demo data already present (demo.c1@rabto.local) — skipped');
    await prisma.$disconnect();
    process.exit(0);
}

const trade = async (slug) => (await prisma.trade.findUnique({ where: { slug } })).id;
const area = async (slug) => (await prisma.area.findUnique({ where: { slug } })).id;

const mkUser = (email, name, role = 'CUSTOMER', phone = null) =>
    prisma.user.create({ data: { email, name, role, phone, passwordHash: hash }, select: { id: true, name: true } });

// ===== موظفين بصلاحيات مختلفة =====
const staffReview = await mkUser('demo.staff.review@rabto.local', 'نيرة (مراجعة الصنايعية والمحلات)', 'STAFF');
const staffSupport = await mkUser('demo.staff.support@rabto.local', 'أحمد (خدمة العملاء)', 'STAFF');
await prisma.adminPermission.createMany({
    data: [
        { userId: staffReview.id, permission: 'providers.review' },
        { userId: staffReview.id, permission: 'shops.review' },
        { userId: staffReview.id, permission: 'requests.view' },
        { userId: staffSupport.id, permission: 'complaints.manage' },
    ],
});

// ===== عملاء =====
const customers = [];
const names = ['أحمد محمود', 'منى سيد', 'كريم عبد الله', 'هدى فتحي', 'طارق إبراهيم', 'سارة حسن'];
for (let i = 0; i < names.length; i++) {
    customers.push(await mkUser(`demo.c${i + 1}@rabto.local`, names[i], 'CUSTOMER', `0100000010${i + 1}`));
}

// ===== صنايعية =====
const providerSpecs = [
    { n: 'محمود السباك', t: 'plumbing', a: 'maabda', status: 'VERIFIED', rating: 4.8, jobs: 27, workshop: 'ورشة محمود للسباكة' },
    { n: 'عم رجب الكهربائي', t: 'electrical', a: 'abnub', status: 'VERIFIED', rating: 4.6, jobs: 19, workshop: null },
    { n: 'أسطى سامي النجار', t: 'carpentry', a: 'assiut', status: 'VERIFIED', rating: 4.2, jobs: 11, workshop: 'نجارة سامي' },
    { n: 'محمد التكييف', t: 'hvac', a: 'maabda', status: 'VERIFIED', rating: 5.0, jobs: 8, workshop: null },
    { n: 'حسن النقاش', t: 'painting', a: 'bani-salem', status: 'PENDING', rating: 0, jobs: 0, workshop: null },
    { n: 'عبد الرحمن الحداد', t: 'metalwork', a: 'abnub', status: 'PENDING', rating: 0, jobs: 0, workshop: 'حدادة عبد الرحمن' },
    { n: 'مصطفى الدش', t: 'satellite', a: 'dairut', status: 'PENDING', rating: 0, jobs: 0, workshop: null },
    { n: 'إبراهيم النقل', t: 'moving', a: 'assiut', status: 'REJECTED', rating: 0, jobs: 0, workshop: null },
];
const providers = [];
for (let i = 0; i < providerSpecs.length; i++) {
    const s = providerSpecs[i];
    const u = await mkUser(`demo.p${i + 1}@rabto.local`, s.n, 'PROVIDER', `0100000020${i + 1}`);
    const profile = await prisma.providerProfile.create({
        data: {
            userId: u.id, status: s.status, workshopName: s.workshop, bio: `${s.n} — خدمة في ${'أسيوط'} وأبنوب`,
            ratingAvg: s.rating, jobsCount: s.jobs, available: s.status === 'VERIFIED',
            approvedAt: s.status === 'VERIFIED' ? new Date(Date.now() - 20 * 864e5) : null,
            trades: { create: [{ tradeId: await trade(s.t) }] },
            areas: { create: [{ areaId: await area(s.a) }] },
        },
        select: { id: true, userId: true, status: true },
    });
    providers.push({ ...profile, name: s.n, trade: s.t, area: s.a });
}

// ===== محلات =====
const shopSpecs = [
    { n: 'بقالة النور', cat: 'بقالة', area: 'maabda', status: 'VERIFIED', owner: 0, products: [
        { n: 'لبن جهينة 1 لتر', p: 35, c: 'بقالة' }, { n: 'أرز مصري 5 كيلو', p: 120, c: 'بقالة' }, { n: 'زيت عافية 1 لتر', p: 95, c: 'بقالة' },
    ] },
    { n: 'مكتبة الأمل', cat: 'مكتبة وأدوات مدرسية', area: 'abnub', status: 'VERIFIED', owner: 1, products: [
        { n: 'كشكول 60 ورقة', p: 12, c: 'مكتبة' }, { n: 'قلم جاف أزرق', p: 5, c: 'مكتبة' },
    ] },
    { n: 'مواد بناء المعابدة', cat: 'مواد بناء', area: 'maabda', status: 'PENDING', owner: 2, products: [] },
    { n: 'صيدلية الرحمة', cat: 'صيدلية', area: 'assiut', status: 'PENDING', owner: 3, products: [] },
];
const shops = [];
for (let i = 0; i < shopSpecs.length; i++) {
    const s = shopSpecs[i];
    const owner = await mkUser(`demo.shop${i + 1}@rabto.local`, `صاحب ${s.n}`, 'CUSTOMER', `0100000030${i + 1}`);
    const shop = await prisma.shop.create({
        data: {
            ownerId: owner.id, slug: `demo-shop-${i + 1}`, nameAr: s.n, category: s.cat,
            descriptionAr: `${s.n} — ${s.cat} في ${s.area}`, phone: `0100000030${i + 1}`,
            areaId: await area(s.area), status: s.status, isOpen: true,
            approvedAt: s.status === 'VERIFIED' ? new Date(Date.now() - 10 * 864e5) : null,
        },
        select: { id: true, nameAr: true },
    });
    for (const p of s.products) {
        await prisma.product.create({
            data: { shopId: shop.id, nameAr: p.n, priceEgp: p.p, unit: 'علبة', descriptionAr: null, active: true },
        });
    }
    shops.push(shop);
}

// ===== طلبات =====
const vp = providers.filter((p) => p.status === 'VERIFIED');
const mkRequest = async (opts) => {
    const created = new Date(Date.now() - (opts.daysAgo || 1) * 864e5);
    return prisma.request.create({
        data: {
            code: opts.code,
            customerId: opts.customerId,
            tradeId: await trade(opts.trade),
            areaId: await area(opts.area),
            note: opts.note,
            status: opts.status,
            assignedProviderId: opts.provider ? opts.provider.userId : null,
            agreedAmount: opts.amount ?? null,
            reroutes: opts.reroutes ?? 0,
            cancelReason: opts.cancelReason ?? null,
            createdAt: created,
            closedAt: opts.closed ? new Date(created.getTime() + 3 * 3600e3) : null,
        },
        select: { id: true, code: true },
    });
};

const reqs = [];
const plan = [
    { code: 'RB-000001', c: 0, trade: 'plumbing', area: 'maabda', note: 'حنفية الحمام بتنقط من يومين', status: 'RATED', provider: vp[0], amount: 15000, daysAgo: 9, closed: true, stars: 5, comment: 'شغل نضيف وجاي في الوقت' },
    { code: 'RB-000002', c: 1, trade: 'electrical', area: 'abnub', note: 'لمبة المطبخ مش بتولع', status: 'RATED', provider: vp[1], amount: 8000, daysAgo: 8, closed: true, stars: 4, comment: 'تمام بس اتأخر شوية' },
    { code: 'RB-000003', c: 2, trade: 'carpentry', area: 'assiut', note: 'باب الشقة عايز يتظبط', status: 'DONE', provider: vp[2], amount: 30000, daysAgo: 5, closed: true },
    { code: 'RB-000004', c: 3, trade: 'hvac', area: 'maabda', note: 'تكييف مش بيسقع', status: 'WORKING', provider: vp[3], amount: 25000, daysAgo: 2 },
    { code: 'RB-000005', c: 4, trade: 'plumbing', area: 'maabda', note: 'تسريب مياه في الحمام', status: 'ON_WAY', provider: vp[0], amount: 12000, daysAgo: 1 },
    { code: 'RB-000006', c: 5, trade: 'electrical', area: 'abnub', note: 'عايزة أركب نجف', status: 'ACCEPTED', provider: vp[1], amount: 6000, daysAgo: 1 },
    { code: 'RB-000007', c: 0, trade: 'hvac', area: 'maabda', note: 'تكييف بيخر مياه', status: 'SEARCHING', daysAgo: 0 },
    { code: 'RB-000008', c: 2, trade: 'plumbing', area: 'assiut', note: 'سيفون مكسور', status: 'SEARCHING', daysAgo: 0 },
    { code: 'RB-000009', c: 1, trade: 'painting', area: 'bani-salem', note: 'عايزة أدهن أوضة', status: 'CANCELLED', daysAgo: 4, cancelReason: 'غيّرت رأيي', closed: true },
    { code: 'RB-000010', c: 3, trade: 'moving', area: 'assiut', note: 'نقل عفش شقة', status: 'CANCELLED', daysAgo: 6, cancelReason: 'لقيت حد أرخص', closed: true },
    { code: 'RB-000011', c: 4, trade: 'electrical', area: 'abnub', note: 'قاطع الكهرباء بيفصل', status: 'RATED', provider: vp[1], amount: 9000, daysAgo: 12, closed: true, stars: 5, comment: 'سريع ومحترم' },
    { code: 'RB-000012', c: 5, trade: 'carpentry', area: 'assiut', note: 'دولاب عايز يتصلح', status: 'WORKING', provider: vp[2], amount: 20000, daysAgo: 3 },
];

for (const p of plan) {
    const r = await mkRequest({
        code: p.code, customerId: customers[p.c].id, trade: p.trade, area: p.area, note: p.note,
        status: p.status, provider: p.provider, amount: p.amount, daysAgo: p.daysAgo,
        closed: p.closed, cancelReason: p.cancelReason, reroutes: p.status === 'SEARCHING' ? 1 : 0,
    });
    reqs.push({ ...r, plan: p });

    if (p.provider) {
        const offeredAt = new Date(Date.now() - p.daysAgo * 864e5);
        await prisma.requestAssignment.create({
            data: {
                requestId: r.id, providerId: p.provider.id,
                status: p.status === 'RATED' || p.status === 'DONE' ? 'ACCEPTED' : (p.status === 'SEARCHING' ? 'EXPIRED' : 'ACCEPTED'),
                offeredAt, respondedAt: new Date(offeredAt.getTime() + 5 * 60e3),
                expiresAt: new Date(offeredAt.getTime() + 30 * 60e3),
            },
        });
        if (p.amount) {
            await prisma.offer.create({
                data: {
                    requestId: r.id, providerId: p.provider.id, amount: p.amount,
                    status: p.status === 'CANCELLED' ? 'WITHDRAWN' : 'ACCEPTED',
                    createdAt: offeredAt, respondedAt: new Date(offeredAt.getTime() + 4 * 60e3),
                },
            });
        }
    }
    if (p.stars) {
        await prisma.rating.create({
            data: { requestId: r.id, customerId: customers[p.c].id, providerId: p.provider.id, stars: p.stars, comment: p.comment ?? null },
        });
    }
    // رسايل شات على الطلبات اللي فيها صنايعي
    if (p.provider) {
        await prisma.message.create({
            data: { requestId: r.id, senderId: customers[p.c].id, body: p.note, sentAt: new Date(Date.now() - p.daysAgo * 864e5 + 60e3) },
        });
        await prisma.message.create({
            data: { requestId: r.id, senderId: p.provider.userId, body: 'تمام، جاي أشوف المشكلة النهاردة', sentAt: new Date(Date.now() - p.daysAgo * 864e5 + 300e3) },
        });
    }
}

// ===== شكاوى =====
const rated = reqs.filter((r) => r.plan.status === 'RATED');
await prisma.complaint.create({
    data: {
        requestId: rated[0].id, customerId: customers[rated[0].plan.c].id,
        subject: 'الصنايعي طلب مبلغ أكبر من اللي اتفقنا عليه',
        body: 'اتفقنا على 150 جنيه وفي الآخر طلب 200.',
        status: 'OPEN',
    },
});
await prisma.complaint.create({
    data: {
        requestId: rated[1].id, customerId: customers[rated[1].plan.c].id,
        subject: 'الشغل محتاج إعادة',
        body: 'اللمبة فصلت تاني بعد يومين.',
        status: 'IN_PROGRESS',
        handledById: staffSupport.id,
    },
});
await prisma.complaint.create({
    data: {
        requestId: rated[2].id, customerId: customers[rated[2].plan.c].id,
        subject: 'تأخير عن الميعاد',
        body: 'قال هيجي 5 ووصل 8.',
        status: 'CLOSED',
        handledById: staffSupport.id,
        resolutionNote: 'اعتذرنا للعميل واتفقنا على خصم 10% في المرة الجاية',
        closedAt: new Date(Date.now() - 2 * 864e5),
    },
});

console.log('demo seed done:');
console.log('  users: ' + (await prisma.user.count()));
console.log('  providers: ' + (await prisma.providerProfile.count()));
console.log('  shops: ' + (await prisma.shop.count()) + ' · products: ' + (await prisma.product.count()));
console.log('  requests: ' + (await prisma.request.count()) + ' · offers: ' + (await prisma.offer.count()) + ' · ratings: ' + (await prisma.rating.count()));
console.log('  complaints: ' + (await prisma.complaint.count()));
console.log('  staff: ' + (await prisma.user.count({ where: { role: 'STAFF' } })) + ' · permissions: ' + (await prisma.adminPermission.count()));
console.log('demo password for all demo accounts: ' + PASSWORD);
await prisma.$disconnect();
