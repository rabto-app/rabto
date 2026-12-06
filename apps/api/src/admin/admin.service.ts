import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ALL_PERMISSIONS, PERMISSIONS, PermissionKey } from '../common/permissions';
import { isUuid } from '../common/utils/uuid';

const PAGE_SIZE = 20;

type Actor = { id: string; role: string };

@Injectable()
export class AdminService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly notifications: NotificationsService,
    ) {}

    // ===== الهوية والصلاحيات =====
    async me(user: Actor) {
        if (user.role === 'ADMIN') {
            return { id: user.id, role: 'ADMIN', permissions: ALL_PERMISSIONS, all: true };
        }
        const rows = await this.prisma.adminPermission.findMany({
            where: { userId: user.id },
            select: { permission: true },
        });
        return { id: user.id, role: 'STAFF', permissions: rows.map((r) => r.permission), all: false };
    }

    permissionCatalog() {
        return { permissions: PERMISSIONS };
    }

    private async audit(
        actorId: string | null,
        action: string,
        entity: string,
        entityId: string | null,
        meta: Record<string, unknown>,
        req?: any,
    ) {
        await this.prisma.auditLog.create({
            data: {
                actorId: actorId ?? undefined,
                action,
                entity,
                entityId: entityId ?? undefined,
                ip: req?.ip,
                userAgent: req?.headers?.['user-agent'],
                meta: meta as any,
            },
        });
    }

    // ===== الصنايعية =====
    private providerWhere(status?: string, q?: string, area?: string) {
        const where: any = { user: { deletedAt: null } };
        if (status) where.status = status;
        if (area) {
            const t = area.trim();
            where.OR = [
                ...(where.OR || []),
                { areas: { some: { area: { slug: t } } } },
                { areas: { some: { area: { centerAr: t } } } },
                { areaText: { contains: t, mode: 'insensitive' } },
            ];
        }
        if (q && q.trim()) {
            const t = q.trim();
            where.OR = [
                { user: { name: { contains: t, mode: 'insensitive' } } },
                { user: { email: { contains: t, mode: 'insensitive' } } },
                { user: { phone: { contains: t } } },
                { workshopName: { contains: t, mode: 'insensitive' } },
            ];
        }
        return where;
    }

    private csv(rows: (string | number | null | undefined)[][]) {
        const cell = (v: string | number | null | undefined) => {
            let s = v == null ? '' : String(v);
            if (/^[=+\-@]/.test(s)) s = "'" + s; // منع تنفيذ معادلات في Excel
            return '"' + s.replace(/"/g, '""') + '"';
        };
        // BOM عشان Excel يقرأ العربي صح
        return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
    }

    async providersCsv(status?: string, q?: string, area?: string) {
        const rows = await this.prisma.providerProfile.findMany({
            where: this.providerWhere(status, q, area),
            select: {
                status: true, workshopName: true, workingHours: true, areaText: true, createdAt: true,
                user: { select: { name: true, phone: true, email: true } },
                trades: { select: { trade: { select: { nameAr: true } } } },
                areas: { select: { area: { select: { nameAr: true, centerAr: true } } } },
            },
            orderBy: { createdAt: 'asc' },
            take: 5000,
        });
        const head = ['الاسم', 'الموبايل', 'الإيميل', 'التخصصات', 'المناطق', 'اسم الورشة', 'مواعيد الشغل', 'الحالة', 'تاريخ التسجيل'];
        const body = rows.map((r) => [
            r.user.name, r.user.phone, r.user.email,
            r.trades.map((t) => t.trade.nameAr).join(' - '),
            r.areas.map((a) => (a.area.centerAr ? `${a.area.nameAr} (${a.area.centerAr})` : a.area.nameAr)).join(' - ') || r.areaText || '',
            r.workshopName, r.workingHours, r.status, r.createdAt.toISOString(),
        ]);
        return this.csv([head, ...body]);
    }

    private shopWhere(status?: string, q?: string, area?: string) {
        const where: any = { deletedAt: null };
        if (status) where.status = status;
        if (area) {
            const t = area.trim();
            where.OR = [
                ...(where.OR || []),
                { area: { slug: t } },
                { area: { centerAr: t } },
                { areaText: { contains: t, mode: 'insensitive' } },
            ];
        }
        if (q && q.trim()) {
            const t = q.trim();
            where.OR = [
                { nameAr: { contains: t, mode: 'insensitive' } },
                { category: { contains: t, mode: 'insensitive' } },
                { phone: { contains: t } },
                { owner: { name: { contains: t, mode: 'insensitive' } } },
            ];
        }
        return where;
    }

    async shops(status: string | undefined, q: string | undefined, page = 1, area?: string) {
        const where = this.shopWhere(status, q, area);
        const [count, rows] = await Promise.all([
            this.prisma.shop.count({ where }),
            this.prisma.shop.findMany({
                where,
                select: {
                    id: true, nameAr: true, category: true, phone: true, workingHours: true, areaText: true, status: true,
                    isOpen: true, createdAt: true, area: { select: { nameAr: true, centerAr: true } },
                    owner: { select: { name: true, email: true, phone: true } },
                },
                orderBy: { createdAt: 'asc' },
                skip: (page - 1) * PAGE_SIZE,
                take: PAGE_SIZE,
            }),
        ]);
        return { count, page, pageSize: PAGE_SIZE, shops: rows };
    }

    async shopsCsv(status?: string, q?: string, area?: string) {
        const rows = await this.prisma.shop.findMany({
            where: this.shopWhere(status, q, area),
            select: {
                nameAr: true, category: true, phone: true, workingHours: true, areaText: true, status: true, createdAt: true,
                area: { select: { nameAr: true, centerAr: true } }, owner: { select: { name: true, email: true, phone: true } },
            },
            orderBy: { createdAt: 'asc' },
            take: 5000,
        });
        const head = ['اسم المحل', 'النوع', 'المنطقة', 'موبايل المحل', 'مواعيد الشغل', 'اسم صاحب المحل', 'موبايل صاحب المحل', 'الحالة', 'تاريخ التسجيل'];
        const body = rows.map((r) => [
            r.nameAr, r.category,
            r.area ? (r.area.centerAr ? `${r.area.nameAr} (${r.area.centerAr})` : r.area.nameAr) : r.areaText || '',
            r.phone, r.workingHours, r.owner.name, r.owner.phone, r.status, r.createdAt.toISOString(),
        ]);
        return this.csv([head, ...body]);
    }

    async providers(status: string | undefined, page = 1, q?: string, area?: string) {
        const where: any = this.providerWhere(status, q, area);
        const [count, rows] = await Promise.all([
            this.prisma.providerProfile.count({ where }),
            this.prisma.providerProfile.findMany({
                where,
                select: {
                    id: true, status: true, bio: true, workshopName: true, workingHours: true, areaText: true, available: true,
                    ratingAvg: true, jobsCount: true, createdAt: true, approvedAt: true,
                    user: { select: { id: true, name: true, email: true, phone: true, status: true, createdAt: true } },
                    trades: { select: { trade: { select: { nameAr: true } } } },
                    areas: { select: { area: { select: { nameAr: true, centerAr: true } } } },
                    _count: { select: { assignments: true, offers: true, ratings: true } },
                },
                orderBy: { createdAt: 'asc' },
                skip: (page - 1) * PAGE_SIZE,
                take: PAGE_SIZE,
            }),
        ]);
        return {
            count, page, pageSize: PAGE_SIZE,
            providers: rows.map((r) => ({
                ...r,
                trades: r.trades.map((t) => t.trade.nameAr),
                areas: r.areas.map((a) => (a.area.centerAr ? `${a.area.nameAr} (${a.area.centerAr})` : a.area.nameAr)),
            })),
        };
    }

    // ===== الطلبات ومتابعة التوجيه =====
    async requests(opts: { status?: string; q?: string; page?: number }) {
        const page = opts.page && opts.page > 0 ? opts.page : 1;
        const where: any = {};
        if (opts.status) where.status = opts.status;
        if (opts.q) where.code = { contains: opts.q, mode: 'insensitive' };
        const [count, rows] = await Promise.all([
            this.prisma.request.count({ where }),
            this.prisma.request.findMany({
                where,
                select: {
                    id: true, code: true, status: true, note: true, place: true, timing: true,
                    agreedAmount: true, reroutes: true, createdAt: true, closedAt: true,
                    customer: { select: { id: true, name: true } },
                    provider: { select: { id: true, name: true } },
                    trade: { select: { nameAr: true } },
                    area: { select: { nameAr: true } },
                    assignments: { select: { status: true, providerId: true, expiresAt: true } },
                    _count: { select: { offers: true, messages: true, complaints: true } },
                    rating: { select: { stars: true } },
                },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * PAGE_SIZE,
                take: PAGE_SIZE,
            }),
        ]);
        return {
            count, page, pageSize: PAGE_SIZE,
            requests: rows.map((r) => ({
                id: r.id, code: r.code, status: r.status, note: r.note,
                place: r.place, timing: r.timing, agreedAmount: r.agreedAmount,
                reroutes: r.reroutes, createdAt: r.createdAt, closedAt: r.closedAt,
                customer: r.customer, provider: r.provider,
                trade: r.trade.nameAr, area: r.area.nameAr,
                offers: r._count.offers, messages: r._count.messages, complaints: r._count.complaints,
                stars: r.rating?.stars ?? null,
                assignment: r.assignments[0]
                    ? { status: r.assignments[0].status, expiresAt: r.assignments[0].expiresAt }
                    : null,
                assignmentsCount: r.assignments.length,
            })),
        };
    }

    async requestDetail(id: string) {
        if (!isUuid(id)) throw new NotFoundException('الطلب مش موجود');
        const r = await this.prisma.request.findUnique({
            where: { id },
            select: {
                id: true, code: true, status: true, note: true, place: true, timing: true,
                agreedAmount: true, reroutes: true, cancelReason: true,
                createdAt: true, updatedAt: true, closedAt: true,
                customer: { select: { id: true, name: true, email: true, phone: true } },
                provider: { select: { id: true, name: true, email: true, phone: true } },
                trade: { select: { nameAr: true } },
                area: { select: { nameAr: true } },
                assignments: {
                    select: {
                        id: true, status: true, offeredAt: true, respondedAt: true, expiresAt: true, reason: true,
                        provider: { select: { id: true, ratingAvg: true, jobsCount: true, user: { select: { name: true } } } },
                    },
                    orderBy: { offeredAt: 'asc' },
                },
                offers: {
                    select: {
                        id: true, amount: true, note: true, etaMinutes: true, status: true, createdAt: true,
                        provider: { select: { user: { select: { name: true } } } },
                    },
                    orderBy: { createdAt: 'asc' },
                },
                rating: { select: { stars: true, comment: true, createdAt: true } },
                complaints: { select: { id: true, subject: true, status: true, createdAt: true } },
                _count: { select: { messages: true } },
            },
        });
        if (!r) throw new NotFoundException('الطلب مش موجود');
        return {
            ...r,
            trade: r.trade.nameAr,
            area: r.area.nameAr,
            messages: r._count.messages,
            assignments: r.assignments.map((a) => ({
                ...a,
                providerName: a.provider.user.name,
                ratingAvg: a.provider.ratingAvg,
                jobsCount: a.provider.jobsCount,
                provider: undefined,
            })),
            offers: r.offers.map((o) => ({ ...o, providerName: o.provider.user.name, provider: undefined })),
        };
    }

    // ===== الشكاوى =====
    async complaints(status: string | undefined, page = 1) {
        const where: any = {};
        if (status) where.status = status;
        const [count, rows] = await Promise.all([
            this.prisma.complaint.count({ where }),
            this.prisma.complaint.findMany({
                where,
                select: {
                    id: true, subject: true, body: true, status: true, resolutionNote: true,
                    createdAt: true, closedAt: true,
                    request: { select: { id: true, code: true, status: true } },
                    customer: { select: { id: true, name: true, email: true } },
                    handledBy: { select: { id: true, name: true } },
                },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * PAGE_SIZE,
                take: PAGE_SIZE,
            }),
        ]);
        return { count, page, pageSize: PAGE_SIZE, complaints: rows };
    }

    async claimComplaint(actor: Actor, id: string, req?: any) {
        if (!isUuid(id)) throw new NotFoundException('الشكوى مش موجودة');
        const c = await this.prisma.complaint.findUnique({ where: { id } });
        if (!c) throw new NotFoundException('الشكوى مش موجودة');
        if (c.status === 'CLOSED') throw new BadRequestException('الشكوى مقفولة خلاص');
        const updated = await this.prisma.complaint.update({
            where: { id },
            data: { status: 'IN_PROGRESS', handledById: actor.id },
            select: { id: true, status: true, handledById: true },
        });
        await this.audit(actor.id, 'complaint.claim', 'complaint', id, { from: c.status, to: 'IN_PROGRESS' }, req);
        return updated;
    }

    async closeComplaint(actor: Actor, id: string, note: string | undefined, req?: any) {
        if (!isUuid(id)) throw new NotFoundException('الشكوى مش موجودة');
        const c = await this.prisma.complaint.findUnique({
            where: { id },
            select: { id: true, status: true, customerId: true, subject: true, request: { select: { code: true } } },
        });
        if (!c) throw new NotFoundException('الشكوى مش موجودة');
        if (c.status === 'CLOSED') throw new BadRequestException('الشكوى مقفولة خلاص');
        const updated = await this.prisma.complaint.update({
            where: { id },
            data: { status: 'CLOSED', handledById: actor.id, resolutionNote: note ?? null, closedAt: new Date() },
            select: { id: true, status: true, resolutionNote: true, closedAt: true },
        });
        await this.audit(actor.id, 'complaint.close', 'complaint', id, { from: c.status, to: 'CLOSED', note: note ?? null }, req);
        await this.notifications.push(
            c.customerId,
            'complaint.closed',
            'شكواك اتقفلت',
            `شكوى طلب ${c.request.code}: ${note ? note : 'تمت المراجعة والقفل'}`,
            { complaintId: id },
        );
        return updated;
    }

    // ===== الحسابات =====
    async accounts(opts: { role?: string; status?: string; q?: string; page?: number }) {
        const page = opts.page && opts.page > 0 ? opts.page : 1;
        const where: any = { deletedAt: null };
        if (opts.role) where.role = opts.role;
        if (opts.status) where.status = opts.status;
        if (opts.q) {
            where.OR = [
                { name: { contains: opts.q, mode: 'insensitive' } },
                { email: { contains: opts.q, mode: 'insensitive' } },
                { phone: { contains: opts.q } },
            ];
        }
        const [count, rows] = await Promise.all([
            this.prisma.user.count({ where }),
            this.prisma.user.findMany({
                where,
                select: {
                    id: true, name: true, email: true, phone: true, role: true, status: true,
                    suspendedReason: true, createdAt: true,
                    providerProfile: { select: { id: true, status: true, ratingAvg: true, jobsCount: true } },
                    _count: { select: { customerRequests: true, ownedShops: true, permissions: true } },
                },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * PAGE_SIZE,
                take: PAGE_SIZE,
            }),
        ]);
        return { count, page, pageSize: PAGE_SIZE, accounts: rows };
    }

    async suspendUser(actor: Actor, id: string, reason: string | undefined, req?: any) {
        if (!isUuid(id)) throw new NotFoundException('الحساب مش موجود');
        if (id === actor.id) throw new BadRequestException('مش ممكن توقف حسابك إنت');
        const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: { id: true, role: true, status: true, name: true } });
        if (!user) throw new NotFoundException('الحساب مش موجود');
        if (user.role === 'ADMIN') throw new BadRequestException('حساب المدير الأساسي مش بيتوقف من اللوحة');
        if (user.status === 'SUSPENDED') throw new BadRequestException('الحساب موقوف بالفعل');
        const updated = await this.prisma.user.update({
            where: { id },
            data: { status: 'SUSPENDED', suspendedReason: reason ?? null },
            select: { id: true, status: true, suspendedReason: true },
        });
        // الجلسات بتتلغي فورًا، والتوكن القديم بيترفض من الفحص على الخادم
        await this.prisma.session.deleteMany({ where: { userId: id } });
        await this.audit(actor.id, 'user.suspend', 'user', id, { from: user.status, to: 'SUSPENDED', reason: reason ?? null }, req);
        await this.notifications.push(id, 'account.suspended', 'حسابك اتوقف', reason ? `السبب: ${reason}` : 'تم إيقاف الحساب مؤقتًا. تواصل مع الإدارة.', {});
        return updated;
    }

    async reactivateUser(actor: Actor, id: string, req?: any) {
        if (!isUuid(id)) throw new NotFoundException('الحساب مش موجود');
        const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: { id: true, status: true } });
        if (!user) throw new NotFoundException('الحساب مش موجود');
        if (user.status === 'ACTIVE') throw new BadRequestException('الحساب نشط بالفعل');
        const updated = await this.prisma.user.update({
            where: { id },
            data: { status: 'ACTIVE', suspendedReason: null },
            select: { id: true, status: true },
        });
        await this.audit(actor.id, 'user.reactivate', 'user', id, { from: user.status, to: 'ACTIVE' }, req);
        await this.notifications.push(id, 'account.reactivated', 'حسابك اتنشّط تاني', 'تقدر تدخل وتستخدم التطبيق عادي.', {});
        return updated;
    }

    // ===== الموظفين والصلاحيات =====
    async staff() {
        const rows = await this.prisma.user.findMany({
            where: { role: 'STAFF', deletedAt: null },
            select: {
                id: true, name: true, email: true, status: true, createdAt: true, suspendedReason: true,
                permissions: { select: { permission: true, createdAt: true } },
            },
            orderBy: { createdAt: 'asc' },
        });
        return {
            count: rows.length,
            staff: rows.map((r) => ({
                id: r.id, name: r.name, email: r.email, status: r.status, createdAt: r.createdAt,
                suspendedReason: r.suspendedReason,
                permissions: r.permissions.map((p) => p.permission),
            })),
        };
    }

    private cleanPermissions(input: string[] | undefined): PermissionKey[] {
        if (!input) return [];
        const allowed = new Set<string>(ALL_PERMISSIONS);
        const bad = input.filter((p) => !allowed.has(p));
        if (bad.length > 0) throw new BadRequestException('صلاحية غير معروفة: ' + bad.join(', '));
        return Array.from(new Set(input)) as PermissionKey[];
    }

    async createStaff(actor: Actor, dto: { email: string; name: string; password: string; permissions?: string[] }, req?: any) {
        const email = dto.email.toLowerCase().trim();
        const exists = await this.prisma.user.findUnique({ where: { email } });
        if (exists) throw new BadRequestException('الإيميل ده مستخدم بالفعل');
        if (!dto.password || dto.password.length < 8) throw new BadRequestException('كلمة السر 8 حروف على الأقل');
        const perms = this.cleanPermissions(dto.permissions);
        const user = await this.prisma.user.create({
            data: {
                email,
                name: dto.name,
                passwordHash: await bcrypt.hash(dto.password, 10),
                role: 'STAFF',
                status: 'ACTIVE',
            },
            select: { id: true, email: true, name: true, role: true },
        });
        if (perms.length > 0) {
            await this.prisma.adminPermission.createMany({
                data: perms.map((permission) => ({ userId: user.id, permission, grantedById: actor.id })),
            });
        }
        await this.audit(actor.id, 'staff.create', 'user', user.id, { email, permissions: perms }, req);
        return { ...user, permissions: perms };
    }

    async updateStaffPermissions(actor: Actor, id: string, permissions: string[], req?: any) {
        if (!isUuid(id)) throw new NotFoundException('الموظف مش موجود');
        const user = await this.prisma.user.findFirst({ where: { id, role: 'STAFF', deletedAt: null }, select: { id: true } });
        if (!user) throw new NotFoundException('الموظف مش موجود');
        const perms = this.cleanPermissions(permissions);
        const before = await this.prisma.adminPermission.findMany({ where: { userId: id }, select: { permission: true } });
        await this.prisma.$transaction([
            this.prisma.adminPermission.deleteMany({ where: { userId: id } }),
            this.prisma.adminPermission.createMany({
                data: perms.map((permission) => ({ userId: id, permission, grantedById: actor.id })),
            }),
        ]);
        await this.audit(
            actor.id, 'staff.permissions', 'user', id,
            { from: before.map((b) => b.permission), to: perms }, req,
        );
        return { id, permissions: perms };
    }

    async deactivateStaff(actor: Actor, id: string, req?: any) {
        if (!isUuid(id)) throw new NotFoundException('الموظف مش موجود');
        if (id === actor.id) throw new BadRequestException('مش ممكن توقف حسابك إنت');
        const user = await this.prisma.user.findFirst({ where: { id, role: 'STAFF', deletedAt: null }, select: { id: true, status: true } });
        if (!user) throw new NotFoundException('الموظف مش موجود');
        const updated = await this.prisma.user.update({
            where: { id },
            data: { status: 'SUSPENDED', suspendedReason: 'إيقاف موظف من لوحة الإدارة' },
            select: { id: true, status: true },
        });
        await this.prisma.session.deleteMany({ where: { userId: id } });
        await this.audit(actor.id, 'staff.deactivate', 'user', id, { from: user.status, to: 'SUSPENDED' }, req);
        return updated;
    }

    // ===== التقارير =====
    async stats() {
        const since = new Date(Date.now() - 13 * 24 * 60 * 60 * 1000);
        since.setHours(0, 0, 0, 0);
        const [
            usersByRole, usersByStatus, providersByStatus, requestsByStatus, offersByStatus,
            shopsByStatus, complaintsByStatus, ratingsAgg, productsTotal, productsActive,
            recentRequests, topAreas, topProviders, requestsTotal, rerouted,
        ] = await Promise.all([
            this.prisma.user.groupBy({ by: ['role'], _count: { _all: true }, where: { deletedAt: null } }),
            this.prisma.user.groupBy({ by: ['status'], _count: { _all: true }, where: { deletedAt: null } }),
            this.prisma.providerProfile.groupBy({ by: ['status'], _count: { _all: true } }),
            this.prisma.request.groupBy({ by: ['status'], _count: { _all: true } }),
            this.prisma.offer.groupBy({ by: ['status'], _count: { _all: true } }),
            this.prisma.shop.groupBy({ by: ['status'], _count: { _all: true } }),
            this.prisma.complaint.groupBy({ by: ['status'], _count: { _all: true } }),
            this.prisma.rating.aggregate({ _count: { _all: true }, _avg: { stars: true } }),
            this.prisma.product.count(),
            this.prisma.product.count({ where: { active: true } }),
            this.prisma.request.findMany({
                where: { createdAt: { gte: since } },
                select: { createdAt: true, status: true },
            }),
            this.prisma.request.groupBy({ by: ['areaId'], _count: { _all: true }, orderBy: { _count: { areaId: 'desc' } }, take: 5 }),
            this.prisma.providerProfile.findMany({
                where: { status: 'VERIFIED' },
                select: { ratingAvg: true, jobsCount: true, user: { select: { name: true } } },
                orderBy: [{ jobsCount: 'desc' }, { ratingAvg: 'desc' }],
                take: 5,
            }),
            this.prisma.request.count(),
            this.prisma.request.count({ where: { reroutes: { gt: 0 } } }),
        ]);

        const areaNames = await this.prisma.area.findMany({
            where: { id: { in: topAreas.map((a) => a.areaId) } },
            select: { id: true, nameAr: true },
        });
        const areaMap = new Map(areaNames.map((a) => [a.id, a.nameAr]));

        // آخر 14 يوم: بنجمع في JS عشان ما نكتبش SQL خاص بقاعدة معينة
        const days: { day: string; total: number; done: number; cancelled: number }[] = [];
        for (let i = 13; i >= 0; i--) {
            const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
            const key = d.toISOString().slice(0, 10);
            days.push({ day: key, total: 0, done: 0, cancelled: 0 });
        }
        const index = new Map(days.map((d) => [d.day, d]));
        for (const r of recentRequests) {
            const key = r.createdAt.toISOString().slice(0, 10);
            const row = index.get(key);
            if (!row) continue;
            row.total += 1;
            if (r.status === 'DONE' || r.status === 'RATED') row.done += 1;
            if (r.status === 'CANCELLED') row.cancelled += 1;
        }

        const map = (rows: { _count: { _all: number } }[], key: string) =>
            rows.map((r: any) => ({ key: r[key], count: r._count._all }));

        return {
            generatedAt: new Date().toISOString(),
            users: { byRole: map(usersByRole, 'role'), byStatus: map(usersByStatus, 'status') },
            providers: { byStatus: map(providersByStatus, 'status') },
            requests: {
                total: requestsTotal,
                rerouted,
                byStatus: map(requestsByStatus, 'status'),
                last14: days,
            },
            offers: { byStatus: map(offersByStatus, 'status') },
            shops: { byStatus: map(shopsByStatus, 'status') },
            products: { total: productsTotal, active: productsActive },
            complaints: { byStatus: map(complaintsByStatus, 'status') },
            ratings: { count: ratingsAgg._count._all, avg: Number((ratingsAgg._avg.stars ?? 0).toFixed(2)) },
            topAreas: topAreas.map((a) => ({ area: areaMap.get(a.areaId) ?? '—', count: a._count._all })),
            topProviders: topProviders.map((p) => ({ name: p.user.name, jobs: p.jobsCount, rating: Number(p.ratingAvg.toFixed(2)) })),
        };
    }

    async auditLog(page = 1) {
        const [count, rows] = await Promise.all([
            this.prisma.auditLog.count(),
            this.prisma.auditLog.findMany({
                select: {
                    id: true, action: true, entity: true, entityId: true, meta: true, createdAt: true,
                    actor: { select: { name: true, email: true, role: true } },
                },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * PAGE_SIZE,
                take: PAGE_SIZE,
            }),
        ]);
        return { count, page, pageSize: PAGE_SIZE, entries: rows };
    }
}
