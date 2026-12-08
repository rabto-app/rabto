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
import { ROUTING_MODE, isFirstTaker, OPEN_WINDOW_MINUTES, MAX_BROADCAST_ROUNDS } from './routing.config';

// الطلب بيفضل مفتوح للصنايعي مدة محددة (OPEN_WINDOW_MINUTES)، وبعدها بيتقفل عند اللي ماردش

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

        const routing = await this.broadcast(request.id);

        return this.detail(request.id, user, { routing, trade, area });
    }

    // ============ التوزيع: الطلب بيروح لكل الصنايعية المطابقين مرة واحدة ============
    // المطابقة: معتمد + متاح + شغال في التخصص ده + مغطي المنطقة دي + ماخدش الطلب ده قبل كده
    // ولو فاتت مهلة حد ومردش، بيرجعله تاني في الجولة اللي بعدها (بحد أقصى MAX_BROADCAST_ROUNDS)
    async broadcast(requestId: string) {
        const request = await this.prisma.request.findUniqueOrThrow({
            where: { id: requestId },
            select: {
                id: true, code: true, tradeId: true, areaId: true, status: true, broadcasts: true,
                trade: { select: { nameAr: true } },
                area: { select: { nameAr: true } },
            },
        });
        if (request.status !== 'SEARCHING') {
            return { matched: false, providers: 0, candidatesConsidered: 0, reason: 'الطلب مش في مرحلة البحث' };
        }

        const matchWhere = {
            status: 'VERIFIED' as const,
            available: true,
            user: { status: 'ACTIVE' as const, deletedAt: null },
            trades: { some: { tradeId: request.tradeId } },
            areas: { some: { areaId: request.areaId } },
        };

        // 1) اللي ماشافوش الطلب قبل كده
        const fresh = await this.prisma.providerProfile.findMany({
            where: { ...matchWhere, assignments: { none: { requestId } } },
            select: { id: true, userId: true },
            take: 100,
        });

        // 2) اللي فاتتهم المهلة ومردوش (اللي رفضوا مش بنرجع لهم)
        const canRetry = request.broadcasts < MAX_BROADCAST_ROUNDS;
        const retry = canRetry
            ? await this.prisma.providerProfile.findMany({
                  where: { ...matchWhere, assignments: { some: { requestId, status: 'EXPIRED' } } },
                  select: { id: true, userId: true },
                  take: 100,
              })
            : [];

        const total = fresh.length + retry.length;
        if (total === 0) {
            return {
                matched: false,
                providers: 0,
                candidatesConsidered: 0,
                reason: 'مفيش صنايعي معتمد متاح للتخصص والمنطقة دي دلوقتي',
            };
        }

        const expiresAt = new Date(Date.now() + OPEN_WINDOW_MINUTES * 60 * 1000);

        if (fresh.length) {
            await this.prisma.requestAssignment.createMany({
                data: fresh.map((c) => ({ requestId, providerId: c.id, status: 'OFFERED' as const, expiresAt })),
                skipDuplicates: true,
            });
        }
        if (retry.length) {
            // بنرجّع نفس السطر لـ OFFERED بمهلة جديدة، مش بنعمل سطر تاني
            await this.prisma.requestAssignment.updateMany({
                where: { requestId, providerId: { in: retry.map((r) => r.id) }, status: 'EXPIRED' },
                data: { status: 'OFFERED', expiresAt, respondedAt: null, reason: null },
            });
        }

        await this.prisma.request.update({
            where: { id: requestId },
            data: { broadcasts: { increment: 1 } },
        });

        const text = isFirstTaker()
            ? `عندك طلب ${request.code} (${request.trade.nameAr} — ${request.area.nameAr}). أول واحد يستلمه بياخده.`
            : `عندك طلب ${request.code} (${request.trade.nameAr} — ${request.area.nameAr}). ابعت سعرك للعميل.`;

        for (const c of fresh) {
            await this.notifications.push(c.userId, 'request.assigned', 'طلب جديد في منطقتك', text, {
                requestId, code: request.code, expiresAt,
            });
        }
        for (const c of retry) {
            await this.notifications.push(c.userId, 'request.assigned', 'الطلب لسه مفتوح', text, {
                requestId, code: request.code, expiresAt,
            });
        }

        return {
            matched: true,
            providers: total,
            candidatesConsidered: total,
            expiresAt,
            round: request.broadcasts + 1,
            rearmed: retry.length,
        };
    }

    // لما كل العروض المفتوحة تقفل (رفض أو مهلة) بنحاول نبعت تاني
    async afterAssignmentClosed(requestId: string) {
        const open = await this.prisma.requestAssignment.count({ where: { requestId, status: 'OFFERED' } });
        if (open > 0) return { matched: true, providers: open, skipped: 'فيه صنايعية لسه مستنيين ردهم' };
        return this.broadcast(requestId);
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
            return { role: 'CUSTOMER', routingMode: ROUTING_MODE, count: rows.length, requests: rows.map(shapeRequest) };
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
                routingMode: ROUTING_MODE,
                visitPrice: profile.visitPrice ?? null,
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
                customer: { select: { id: true, name: true, phone: true } },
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

        // رقم العميل بيظهر للصنايعي اللي الطلب بقى بتاعه بس — عشان يقدر يكلمه قبل ما ينزل
        const claimedByMe = user.role === 'PROVIDER' && request.assignedProviderId === user.id;

        return {
            ...shapeRequest(request),
            routingMode: ROUTING_MODE,
            customer: {
                id: request.customer.id,
                name: request.customer.name,
                phone: claimedByMe ? request.customer.phone ?? null : null,
            },
            assignments: request.assignments,
            offers: request.offers,
            ...extra,
        };
    }

    // ============ أول صنايعي يستلم الطلب بياخده (قاعدة المرحلة الأولى) ============
    async claim(user: AuthUser, requestId: string) {
        if (!isFirstTaker()) {
            throw new BadRequestException('الاستلام المباشر مقفول دلوقتي — ابعت سعرك والعميل يختار');
        }
        const { request, profile, assignment } = await this.loadAssigned(user, requestId);
        if (assignment.status !== 'OFFERED') throw new ConflictException('العرض ده مش مفتوح خلاص');
        if (request.status !== 'SEARCHING') throw new ConflictException('الطلب اتاخد خلاص');

        if (profile.available === false) {
            throw new BadRequestException('إنت مش متاح دلوقتي — شغّل الاستلام من ملفك الأول');
        }
        const price = profile.visitPrice ?? null;
        if (price == null) {
            throw new BadRequestException('حدد سعر الكشف في ملفك الأول — العميل لازم يشوف السعر قبل ما توصل');
        }

        // القفل على حالة الطلب: لو اتنين دوسوا استلام في نفس اللحظة واحد بس بيكسب
        const won = await this.prisma.$transaction(async (tx) => {
            const upd = await tx.request.updateMany({
                where: { id: request.id, status: 'SEARCHING' },
                data: { status: 'ACCEPTED', assignedProviderId: user.id, agreedAmount: price },
            });
            if (upd.count === 0) return false;
            await tx.requestAssignment.updateMany({
                where: { requestId: request.id, providerId: profile.id, status: 'OFFERED' },
                data: { status: 'ACCEPTED', respondedAt: new Date() },
            });
            await tx.requestAssignment.updateMany({
                where: { requestId: request.id, status: 'OFFERED', NOT: { providerId: profile.id } },
                data: { status: 'DECLINED', respondedAt: new Date(), reason: 'الطلب اتاخد من صنايعي تاني' },
            });
            await tx.offer.updateMany({
                where: { requestId: request.id, status: 'PENDING' },
                data: { status: 'REJECTED', respondedAt: new Date() },
            });
            return true;
        });
        if (!won) throw new ConflictException('الطلب اتاخد من صنايعي تاني قبل ما تلحق');

        await this.notifications.push(
            request.customerId,
            'request.claimed',
            'صنايعي استلم طلبك',
            `صنايعي استلم طلبك ${request.code}. سعر الكشف ${price / 100} جنيه، والباقي بعد المعاينة.`,
            { requestId: request.id, code: request.code, visitPrice: price },
        );

        return this.detail(request.id, user, { claimed: true, visitPrice: price });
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

        // باقي الصنايعية عندهم الطلب مفتوح برضه؛ لو مفيش حد فاضل بنبعت لصنايعية جداد
        const routing = await this.afterAssignmentClosed(request.id);
        return this.detail(request.id, user, { routing, declinedProviderId: profile.id });
    }

    // ============ عرض السعر ============
    async createOffer(user: AuthUser, requestId: string, dto: CreateOfferDto) {
        if (isFirstTaker()) {
            throw new BadRequestException('الاستلام المباشر شغال دلوقتي — استلم الطلب بدل ما تبعت سعر');
        }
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

        const won = await this.prisma.$transaction(async (tx) => {
            const upd = await tx.request.updateMany({
                where: { id: request.id, status: 'SEARCHING' },
                data: { status: 'ACCEPTED', agreedAmount: offer.amount, assignedProviderId: offer.provider.userId },
            });
            if (upd.count === 0) return false;
            await tx.offer.update({
                where: { id: offer.id },
                data: { status: 'ACCEPTED', respondedAt: new Date() },
            });
            await tx.offer.updateMany({
                where: { requestId: request.id, status: 'PENDING', NOT: { id: offer.id } },
                data: { status: 'REJECTED', respondedAt: new Date() },
            });
            await tx.requestAssignment.updateMany({
                where: { requestId: request.id, providerId: offer.provider.id, status: 'OFFERED' },
                data: { status: 'ACCEPTED', respondedAt: new Date() },
            });
            await tx.requestAssignment.updateMany({
                where: { requestId: request.id, status: 'OFFERED', NOT: { providerId: offer.provider.id } },
                data: { status: 'DECLINED', respondedAt: new Date(), reason: 'العميل اختار صنايعي تاني' },
            });
            return true;
        });
        if (!won) throw new ConflictException('الطلب اتقفل خلاص');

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

        // بنجيب اللي معاهم الطلب قبل ما نقفله، عشان نبلغهم بعد كده
        const holders = await this.prisma.requestAssignment.findMany({
            where: { requestId: request.id, status: { in: ['OFFERED', 'ACCEPTED'] } },
            select: { provider: { select: { userId: true } } },
        });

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

        // كل اللي كان معاه الطلب مفتوح لازم يعرف إنه اتلغى، واللي استلمه كمان
        const tell = new Set<string>(holders.map((h) => h.provider.userId));
        if (request.assignedProviderId) tell.add(request.assignedProviderId);
        for (const userId of tell) {
            await this.notifications.push(
                userId,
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
        // اللي بيحرك حالة الطلب هو الصنايعي اللي الطلب بقى بتاعه، مش أي حد وصله
        if (request.assignedProviderId !== user.id) {
            throw new ForbiddenException('الطلب ده مش بتاعك — حد تاني استلمه');
        }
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
            select: { id: true, status: true, visitPrice: true, available: true },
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
