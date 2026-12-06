import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { CancelDto } from './dto/cancel.dto';
import { CreateOfferDto } from './dto/create-offer.dto';
import { CreateRequestDto } from './dto/create-request.dto';
import { DeclineDto } from './dto/decline.dto';

// العرض بيفضل مفتوح للصنايعي مدة محددة، وبعدها بيتحسب مرفوض ويتوجه لصنايعي تاني
const OFFER_TTL_MINUTES = Number(process.env.ASSIGNMENT_TTL_MINUTES ?? 10);

const providerPublic = {
    id: true,
    workshopName: true,
    bio: true,
    ratingAvg: true,
    jobsCount: true,
    user: { select: { name: true } },
} as const;

@Injectable()
export class RequestsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly notifications: NotificationsService,
    ) {}

    // ============ إنشاء طلب + توجيهه لصنايعي واحد بس ============
    async create(user: AuthUser, dto: CreateRequestDto) {
        const trade = await this.prisma.trade.findFirst({
            where: { slug: dto.tradeSlug, active: true, deletedAt: null },
            select: { id: true, nameAr: true, slug: true },
        });
        if (!trade) throw new BadRequestException('التخصص غير معروف');

        const area = await this.prisma.area.findFirst({
            where: { slug: dto.areaSlug, active: true, deletedAt: null },
            select: { id: true, nameAr: true, slug: true },
        });
        if (!area) throw new BadRequestException('المنطقة غير معروفة');

        if (dto.timing === 'scheduled' && !dto.scheduledAt) {
            throw new BadRequestException('لازم تحدد ميعاد الطلب');
        }
        const scheduledAt = dto.timing === 'scheduled' ? new Date(dto.scheduledAt as string) : null;
        if (scheduledAt && Number.isNaN(scheduledAt.getTime())) {
            throw new BadRequestException('الميعاد غير صحيح');
        }

        const request = await this.prisma.request.create({
            data: {
                code: await this.nextCode(),
                customerId: user.id,
                tradeId: trade.id,
                areaId: area.id,
                areaText: dto.areaText?.trim() || null,
                note: dto.note,
                place: dto.place ?? 'home',
                timing: dto.timing ?? 'now',
                scheduledAt,
                status: 'SEARCHING',
            },
            select: { id: true },
        });

        const routing = await this.assignOne(request.id);

        return this.detail(request.id, user, { routing, trade, area });
    }

    // التوجيه: صنايعي واحد بس، أعلى تقييم وأقل شغل مفتوح، ومش بيتكرر على نفس الطلب
    async assignOne(requestId: string) {
        const request = await this.prisma.request.findUniqueOrThrow({
            where: { id: requestId },
            select: {
                id: true, code: true, tradeId: true, areaId: true,
                trade: { select: { nameAr: true } },
                area: { select: { nameAr: true } },
            },
        });

        const candidates = await this.prisma.providerProfile.findMany({
            where: {
                status: 'VERIFIED',
                available: true,
                user: { status: 'ACTIVE', deletedAt: null },
                trades: { some: { tradeId: request.tradeId } },
                areas: { some: { areaId: request.areaId } },
                assignments: { none: { requestId } },
            },
            select: {
                id: true,
                userId: true,
                ratingAvg: true,
                jobsCount: true,
                workshopName: true,
                user: { select: { name: true } },
                _count: { select: { assignments: { where: { status: 'OFFERED' } } } },
            },
            take: 50,
        });

        const candidatesConsidered = candidates.length;
        if (candidatesConsidered === 0) {
            return { matched: false, candidatesConsidered, reason: 'مفيش صنايعي معتمد متاح للتخصص والمنطقة دي دلوقتي' };
        }

        candidates.sort((a, b) => {
            const load = a._count.assignments - b._count.assignments;
            if (load !== 0) return load;
            const rating = Number(b.ratingAvg) - Number(a.ratingAvg);
            if (rating !== 0) return rating;
            const jobs = b.jobsCount - a.jobsCount;
            if (jobs !== 0) return jobs;
            return a.id < b.id ? -1 : 1;
        });

        const chosen = candidates[0];
        const expiresAt = new Date(Date.now() + OFFER_TTL_MINUTES * 60 * 1000);

        await this.prisma.$transaction([
            this.prisma.requestAssignment.create({
                data: { requestId, providerId: chosen.id, status: 'OFFERED', expiresAt },
            }),
            this.prisma.request.update({
                where: { id: requestId },
                data: { assignedProviderId: chosen.userId },
            }),
        ]);

        // إشعار الصنايعي إن فيه طلب وصله
        await this.notifications.push(
            chosen.userId,
            'request.assigned',
            'طلب جديد وصلك',
            `عندك طلب ${request.code} (${request.trade.nameAr} — ${request.area.nameAr}). العرض مفتوح ${OFFER_TTL_MINUTES} دقيقة.`,
            { requestId, code: request.code, expiresAt },
        );

        return {
            matched: true,
            candidatesConsidered,
            providerId: chosen.id,
            providerName: chosen.user.name,
            workshopName: chosen.workshopName,
            expiresAt,
        };
    }

    private async nextCode(): Promise<string> {
        const count = await this.prisma.request.count();
        return `RB-${String(count + 1).padStart(6, '0')}`;
    }

    // ============ قراءة الطلبات ============
    async listMine(user: AuthUser) {
        if (user.role === 'CUSTOMER') {
            const rows = await this.prisma.request.findMany({
                where: { customerId: user.id },
                orderBy: { createdAt: 'desc' },
                select: listSelect,
                take: 50,
            });
            return { role: 'CUSTOMER', count: rows.length, requests: rows.map(shapeRequest) };
        }
        if (user.role === 'PROVIDER') {
            const profile = await this.providerProfileOf(user.id);
            const rows = await this.prisma.requestAssignment.findMany({
                where: { providerId: profile.id },
                orderBy: { offeredAt: 'desc' },
                select: {
                    status: true,
                    offeredAt: true,
                    expiresAt: true,
                    reason: true,
                    request: { select: listSelect },
                },
                take: 50,
            });
            return {
                role: 'PROVIDER',
                count: rows.length,
                requests: rows.map((r) => ({
                    assignmentStatus: r.status,
                    offeredAt: r.offeredAt,
                    expiresAt: r.expiresAt,
                    reason: r.reason,
                    ...shapeRequest(r.request),
                })),
            };
        }
        throw new ForbiddenException('المسار ده للعملاء والصنايعية');
    }

    async detail(requestId: string, user: AuthUser, extra: Record<string, unknown> = {}) {
        if (!isUuid(requestId)) throw new NotFoundException('الطلب مش موجود');
        const request = await this.prisma.request.findUnique({
            where: { id: requestId },
            select: {
                ...listSelect,
                customer: { select: { id: true, name: true } },
                assignments: {
                    orderBy: { offeredAt: 'asc' },
                    select: {
                        id: true, status: true, offeredAt: true, respondedAt: true, expiresAt: true, reason: true,
                        provider: { select: providerPublic },
                    },
                },
                offers: {
                    orderBy: { createdAt: 'asc' },
                    select: {
                        id: true, amount: true, note: true, etaMinutes: true, status: true, createdAt: true,
                        provider: { select: providerPublic },
                    },
                },
            },
        });
        if (!request) throw new NotFoundException('الطلب مش موجود');

        const isCustomer = request.customer.id === user.id;
        let isAssignedProvider = false;
        if (user.role === 'PROVIDER') {
            const profile = await this.providerProfileMaybe(user.id);
            isAssignedProvider = !!profile && request.assignments.some((a) => a.provider.id === profile.id);
        }
        if (user.role !== 'ADMIN' && !isCustomer && !isAssignedProvider) {
            // مش بنقول إن الطلب موجود لحد مش طرف فيه
            throw new NotFoundException('الطلب مش موجود');
        }

        return {
            ...shapeRequest(request),
            customer: request.customer,
            assignments: request.assignments,
            offers: request.offers,
            ...extra,
        };
    }

    // ============ الصنايعي يرفض أو يسيب العرض يفوت ============
    async decline(user: AuthUser, requestId: string, dto: DeclineDto) {
        const { request, profile, assignment } = await this.loadAssigned(user, requestId);
        if (assignment.status !== 'OFFERED') {
            throw new ConflictException('العرض ده مش مفتوح خلاص');
        }
        if (request.status !== 'SEARCHING') {
            throw new ConflictException('الطلب مش في مرحلة البحث');
        }

        await this.prisma.$transaction([
            this.prisma.requestAssignment.update({
                where: { id: assignment.id },
                data: { status: 'DECLINED', respondedAt: new Date(), reason: dto.reason ?? null },
            }),
            this.prisma.request.update({
                where: { id: request.id },
                data: { assignedProviderId: null, reroutes: { increment: 1 } },
            }),
        ]);

        // بنوجّهه لصنايعي تاني واحد بس، مش بنبعت لحد تاني في نفس الوقت
        const routing = await this.assignOne(request.id);
        return this.detail(request.id, user, { routing, declinedProviderId: profile.id });
    }

    // ============ عرض السعر ============
    async createOffer(user: AuthUser, requestId: string, dto: CreateOfferDto) {
        const { request, profile, assignment } = await this.loadAssigned(user, requestId);
        if (assignment.status !== 'OFFERED') throw new ConflictException('العرض ده مش مفتوح خلاص');
        if (request.status !== 'SEARCHING') throw new ConflictException('الطلب مش في مرحلة البحث');

        const existing = await this.prisma.offer.findFirst({
            where: { requestId: request.id, providerId: profile.id, status: 'PENDING' },
            select: { id: true },
        });
        if (existing) throw new ConflictException('عندك عرض مفتوح على الطلب ده بالفعل');

        const offer = await this.prisma.offer.create({
            data: {
                requestId: request.id,
                providerId: profile.id,
                amount: dto.amount,
                note: dto.note ?? null,
                etaMinutes: dto.etaMinutes ?? null,
            },
            select: { id: true, amount: true, note: true, etaMinutes: true, status: true, createdAt: true },
        });
        await this.prisma.requestAssignment.update({
            where: { id: assignment.id },
            data: { respondedAt: new Date() },
        });

        // إشعار العميل إن وصله عرض سعر
        await this.notifications.push(
            request.customerId,
            'offer.received',
            'عرض سعر جديد',
            `وصلك عرض بـ ${dto.amount / 100} جنيه على الطلب ${request.code}.`,
            { requestId: request.id, offerId: offer.id, amount: dto.amount },
        );

        return offer;
    }

    async listOffers(user: AuthUser, requestId: string) {
        const request = await this.detail(requestId, user);
        return { count: (request as any).offers.length, offers: (request as any).offers };
    }

    // ============ العميل يقبل السعر ============
    async acceptOffer(user: AuthUser, requestId: string, offerId: string) {
        if (!isUuid(offerId)) throw new NotFoundException('العرض مش موجود');
        const request = await this.prisma.request.findUnique({
            where: { id: requestId },
            select: { id: true, customerId: true, status: true, assignedProviderId: true },
        });
        if (!request) throw new NotFoundException('الطلب مش موجود');
        if (request.customerId !== user.id) throw new NotFoundException('الطلب مش موجود');
        if (request.status !== 'SEARCHING') throw new ConflictException('الطلب ده مش في مرحلة البحث');

        const offer = await this.prisma.offer.findUnique({
            where: { id: offerId },
            select: { id: true, requestId: true, amount: true, status: true, provider: { select: { id: true, userId: true } } },
        });
        if (!offer || offer.requestId !== request.id) throw new NotFoundException('العرض مش موجود');
        if (offer.status !== 'PENDING') throw new ConflictException('العرض ده مش مفتوح');
        if (offer.provider.userId !== request.assignedProviderId) {
            throw new ConflictException('العرض مش من الصنايعي المخصص للطلب');
        }

        await this.prisma.$transaction([
            this.prisma.offer.update({
                where: { id: offer.id },
                data: { status: 'ACCEPTED', respondedAt: new Date() },
            }),
            this.prisma.offer.updateMany({
                where: { requestId: request.id, status: 'PENDING', NOT: { id: offer.id } },
                data: { status: 'REJECTED', respondedAt: new Date() },
            }),
            this.prisma.requestAssignment.updateMany({
                where: { requestId: request.id, providerId: offer.provider.id, status: 'OFFERED' },
                data: { status: 'ACCEPTED', respondedAt: new Date() },
            }),
            this.prisma.request.update({
                where: { id: request.id },
                data: { status: 'ACCEPTED', agreedAmount: offer.amount, assignedProviderId: offer.provider.userId },
            }),
        ]);

        await this.notifications.push(
            offer.provider.userId,
            'offer.accepted',
            'العميل قبل عرضك',
            `العميل قبل ${offer.amount / 100} جنيه على الطلب. ابدأ المشوار وحدّث حالة الطلب.`,
            { requestId: request.id, amount: offer.amount },
        );

        return this.detail(request.id, user, { acceptedOfferId: offer.id, agreedAmount: offer.amount });
    }

    // ============ العميل يلغي ============
    async cancel(user: AuthUser, requestId: string, dto: CancelDto) {
        const request = await this.prisma.request.findUnique({
            where: { id: requestId },
            select: { id: true, customerId: true, status: true, assignedProviderId: true },
        });
        if (!request) throw new NotFoundException('الطلب مش موجود');
        if (request.customerId !== user.id) throw new NotFoundException('الطلب مش موجود');
        if (!['SEARCHING', 'ACCEPTED'].includes(request.status)) {
            throw new ConflictException('الطلب ده مش ممكن يتلغي في حالته الحالية');
        }

        await this.prisma.$transaction([
            this.prisma.request.update({
                where: { id: request.id },
                data: { status: 'CANCELLED', cancelReason: dto.reason ?? null, closedAt: new Date(), assignedProviderId: null },
            }),
            this.prisma.offer.updateMany({
                where: { requestId: request.id, status: 'PENDING' },
                data: { status: 'REJECTED', respondedAt: new Date() },
            }),
            this.prisma.requestAssignment.updateMany({
                where: { requestId: request.id, status: 'OFFERED' },
                data: { status: 'DECLINED', respondedAt: new Date(), reason: 'العميل لغى الطلب' },
            }),
        ]);

        if (request.assignedProviderId) {
            await this.notifications.push(
                request.assignedProviderId,
                'request.cancelled',
                'العميل لغى الطلب',
                `الطلب اتلغى${dto.reason ? ': ' + dto.reason : '.'}`,
                { requestId: request.id },
            );
        }

        return this.detail(request.id, user);
    }

    // ============ حالات التنفيذ: في الطريق، شغال، خلص ============
    private async moveStatus(user: AuthUser, requestId: string, from: string[], to: 'ON_WAY' | 'WORKING' | 'DONE') {
        const { request } = await this.loadAssigned(user, requestId);
        if (!from.includes(request.status)) {
            throw new ConflictException(`الطلب مش في الحالة اللي تسمح بالخطوة دي (حالته ${request.status})`);
        }

        await this.prisma.request.update({
            where: { id: request.id },
            data: {
                status: to,
                ...(to === 'DONE' ? { closedAt: new Date() } : {}),
            },
        });

        if (to === 'DONE') {
            await this.prisma.providerProfile.updateMany({
                where: { userId: user.id },
                data: { jobsCount: { increment: 1 } },
            });
        }

        const texts: Record<string, [string, string]> = {
            ON_WAY: ['الصنايعي في الطريق', 'الصنايعي بدأ المشوار ناحيتك.'],
            WORKING: ['الصنايعي بدأ الشغل', 'الصنايعي وصل وبدأ ينفذ الخدمة.'],
            DONE: ['الشغل خلص', 'الصنايعي خلص الخدمة. اتفقوا على السعر قبل كده، والدفع كاش.'],
        };
        const [title, body] = texts[to];
        await this.notifications.push(request.customerId, `request.${to.toLowerCase()}` as any, title, body, {
            requestId: request.id,
            status: to,
        });

        return this.detail(request.id, user);
    }

    onWay(user: AuthUser, requestId: string) {
        return this.moveStatus(user, requestId, ['ACCEPTED'], 'ON_WAY');
    }

    working(user: AuthUser, requestId: string) {
        return this.moveStatus(user, requestId, ['ON_WAY'], 'WORKING');
    }

    done(user: AuthUser, requestId: string) {
        return this.moveStatus(user, requestId, ['WORKING'], 'DONE');
    }

    // ============ أدوات داخلية ============
    private async providerProfileOf(userId: string) {
        const profile = await this.providerProfileMaybe(userId);
        if (!profile) throw new ForbiddenException('الحساب ده مش حساب صنايعي');
        return profile;
    }

    private providerProfileMaybe(userId: string) {
        return this.prisma.providerProfile.findUnique({
            where: { userId },
            select: { id: true, status: true },
        });
    }

    private async loadAssigned(user: AuthUser, requestId: string) {
        if (!isUuid(requestId)) throw new NotFoundException('الطلب مش موجود');
        const request = await this.prisma.request.findUnique({
            where: { id: requestId },
            select: { id: true, code: true, status: true, customerId: true, assignedProviderId: true },
        });
        if (!request) throw new NotFoundException('الطلب مش موجود');

        const profile = await this.providerProfileOf(user.id);
        const assignment = await this.prisma.requestAssignment.findFirst({
            where: { requestId: request.id, providerId: profile.id },
            orderBy: { offeredAt: 'desc' },
            select: { id: true, status: true },
        });
        if (!assignment) {
            // الصنايعي مش متخصص في الطلب ده — مش بنكشف له أي حاجة عنه
            throw new NotFoundException('الطلب مش موجود');
        }
        return { request, profile, assignment };
    }
}

const listSelect = {
    id: true,
    code: true,
    status: true,
    place: true,
    timing: true,
    scheduledAt: true,
    note: true,
    agreedAmount: true,
    reroutes: true,
    cancelReason: true,
    closedAt: true,
    createdAt: true,
    assignedProviderId: true,
    customerId: true,
    trade: { select: { slug: true, nameAr: true } },
    area: { select: { slug: true, nameAr: true } },
} as const;

function shapeRequest(r: any) {
    return {
        id: r.id,
        code: r.code,
        status: r.status,
        trade: r.trade,
        area: r.area,
        note: r.note,
        place: r.place,
        timing: r.timing,
        scheduledAt: r.scheduledAt,
        agreedAmount: r.agreedAmount,
        reroutes: r.reroutes,
        cancelReason: r.cancelReason,
        closedAt: r.closedAt,
        assignedProviderId: r.assignedProviderId,
        customerId: r.customerId,
        createdAt: r.createdAt,
    };
}

function isUuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
