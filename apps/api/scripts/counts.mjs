// عدّاد سريع لحالة البيانات أثناء التطوير
import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const users = await p.user.groupBy({ by: ['role'], _count: { _all: true } });
const sessions = await p.session.count();
const revoked = await p.session.count({ where: { revokedAt: { not: null } } });
const providers = await p.providerProfile.groupBy({ by: ['status'], _count: { _all: true } });
const audits = await p.auditLog.groupBy({ by: ['action'], _count: { _all: true } });
console.log('users by role: ' + JSON.stringify(users.map((u) => [u.role, u._count._all])));
console.log('sessions: ' + sessions + ' (revoked: ' + revoked + ')');
console.log('provider profiles by status: ' + JSON.stringify(providers.map((x) => [x.status, x._count._all])));
console.log('audit log: ' + JSON.stringify(audits.map((a) => [a.action, a._count._all])));
await p.$disconnect();
