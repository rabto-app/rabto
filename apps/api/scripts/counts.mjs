// عدّاد سريع لحالة البيانات أثناء التطوير
import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const users = await p.user.groupBy({ by: ['role'], _count: { _all: true } });
const sessions = await p.session.count();
const revoked = await p.session.count({ where: { revokedAt: { not: null } } });
const providers = await p.providerProfile.groupBy({ by: ['status'], _count: { _all: true } });
const audits = await p.auditLog.groupBy({ by: ['action'], _count: { _all: true } });
const requests = await p.request.groupBy({ by: ['status'], _count: { _all: true } });
const assignments = await p.requestAssignment.groupBy({ by: ['status'], _count: { _all: true } });
const offers = await p.offer.groupBy({ by: ['status'], _count: { _all: true } });
const messagesCount = await p.message.count();
const unreadMessages = await p.message.count({ where: { readAt: null } });
const ratingsCount = await p.rating.count();
const ratingsAgg = await p.rating.aggregate({ _avg: { stars: true } });

console.log('users by role: ' + JSON.stringify(users.map((u) => [u.role, u._count._all])));
console.log('sessions: ' + sessions + ' (revoked: ' + revoked + ')');
console.log('provider profiles by status: ' + JSON.stringify(providers.map((x) => [x.status, x._count._all])));
console.log('audit log: ' + JSON.stringify(audits.map((a) => [a.action, a._count._all])));
console.log('requests by status: ' + JSON.stringify(requests.map((r) => [r.status, r._count._all])));
console.log('assignments by status: ' + JSON.stringify(assignments.map((a) => [a.status, a._count._all])));
console.log('offers by status: ' + JSON.stringify(offers.map((o) => [o.status, o._count._all])));
console.log('messages: ' + messagesCount + ' (unread: ' + unreadMessages + ')');
console.log('ratings: ' + ratingsCount + ' (avg: ' + (Math.round((ratingsAgg._avg.stars ?? 0) * 100) / 100) + ')');

// أهم رقم في المرحلة 3: مفيش طلب بيبقى مفتوح عنده أكتر من صنايعي واحد في نفس الوقت
const open = await p.requestAssignment.groupBy({ by: ['requestId'], where: { status: 'OFFERED' }, _count: { _all: true } });
const maxOpen = open.reduce((m, r) => Math.max(m, r._count._all), 0);
console.log('max open (OFFERED) assignments on a single request: ' + maxOpen + '  <- لازم تكون 1 أو أقل، عمرها ما تزيد عن 1');

const rows = await p.request.findMany({
    orderBy: { createdAt: 'asc' },
    select: {
        code: true, status: true, reroutes: true, agreedAmount: true,
        _count: { select: { assignments: true, offers: true } },
    },
});
console.log('requests (code | status | reroutes | agreed | assignments | offers):');
for (const r of rows) {
    console.log(`  ${r.code} | ${r.status} | ${r.reroutes} | ${r.agreedAmount ?? '-'} | ${r._count.assignments} | ${r._count.offers}`);
}
// ملفات الصنايعية: التقييم وعدد الشغل
const profiles = await p.providerProfile.findMany({
    orderBy: { ratingAvg: 'desc' },
    select: { ratingAvg: true, jobsCount: true, available: true, user: { select: { name: true } } },
});
console.log('provider profiles (name | rating | jobs | available):');
for (const pr of profiles) {
    console.log(`  ${pr.user.name} | ${pr.ratingAvg} | ${pr.jobsCount} | ${pr.available}`);
}

// مين اتوجه له كل طلب — إثبات إن التوجيه فردي مش بث
const detail = await p.request.findMany({
    orderBy: { createdAt: 'asc' },
    select: {
        code: true,
        assignments: {
            orderBy: { offeredAt: 'asc' },
            select: { status: true, provider: { select: { user: { select: { name: true } } } } },
        },
    },
});
console.log('who was offered each request:');
for (const r of detail) {
    const names = r.assignments.map((a) => `${a.provider.user.name} (${a.status})`).join(', ');
    console.log(`  ${r.code}: ${names || 'مفيش صنايعي مطابق'}`);
}
await p.$disconnect();
