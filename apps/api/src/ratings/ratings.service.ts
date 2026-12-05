import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { isUuid } from '../common/utils/uuid';
import { CreateRatingDto } from './dto/create-rating.dto';

@Injectable()
export class RatingsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly notifications: NotificationsService,
    ) {}

    // العميل يقيّم الصنايعي بعد ما الشغل يخلص، والتقييم بيدخل في ترتيب التوجيه
    async create(user: AuthUser, requestId: string, dto: CreateRatingDto) {
        if (!isUuid(requestId)) throw new NotFoundException('الطلب مش موجود');
        const request = await this.prisma.request.findUnique({
            where: { id: requestId },
            select: { id: true, code: true, status: true, customerId: true, assignedProviderId: true },
        });
        if (!request) throw new NotFoundException('الطلب مش موجود');
        if (request.customerId !== user.id) throw new NotFoundException('الطلب مش موجود');
        if (request.status !== 'DONE') {
            throw new ConflictException('التقييم بعد ما الشغل يخلص بس');
        }
        if (!request.assignedProviderId) throw new ConflictException('الطلب مش مرتبط بصنايعي');

        const existing = await this.prisma.rating.findUnique({ where: { requestId: request.id }, select: { id: true } });
        if (existing) throw new ConflictException('الطلب ده اتقيّم بالفعل');

        const profile = await this.prisma.providerProfile.findUnique({
            where: { userId: request.assignedProviderId },
            select: { id: true, ratingAvg: true },
        });
        if (!profile) throw new ConflictException('الطلب مش مرتبط بصنايعي');

        const rating = await this.prisma.rating.create({
            data: {
                requestId: request.id,
                customerId: user.id,
                providerId: profile.id,
                stars: dto.stars,
                comment: dto.comment ?? null,
            },
            select: { id: true, stars: true, comment: true, createdAt: true },
        });

        // متوسط التقييم بيتحسب من كل تقييمات الصنايعي وبيتخزن في ملفه
        const agg = await this.prisma.rating.aggregate({
            where: { providerId: profile.id },
            _avg: { stars: true },
            _count: { _all: true },
        });
        const avg = Math.round((agg._avg.stars ?? 0) * 100) / 100;
        await this.prisma.providerProfile.update({ where: { id: profile.id }, data: { ratingAvg: avg } });
        await this.prisma.request.update({ where: { id: request.id }, data: { status: 'RATED' } });

        await this.notifications.push(
            request.assignedProviderId,
            'rating.received',
            'وصلك تقييم جديد',
            `العميل قيّمك ${dto.stars} من 5${dto.comment ? ': ' + dto.comment : ''}. متوسطك بقى ${avg}.`,
            { requestId: request.id, stars: dto.stars, ratingAvg: avg },
        );

        return {
            rating,
            providerRatingAvg: avg,
            ratingsCount: agg._count._all,
            previousRatingAvg: profile.ratingAvg,
        };
    }

    // تقييمات الصنايعي للعرض العام
    async forProvider(providerId: string) {
        if (!isUuid(providerId)) throw new NotFoundException('الصنايعي مش موجود');
        const profile = await this.prisma.providerProfile.findUnique({
            where: { id: providerId },
            select: { id: true, ratingAvg: true, jobsCount: true },
        });
        if (!profile) throw new NotFoundException('الصنايعي مش موجود');

        const rows = await this.prisma.rating.findMany({
            where: { providerId },
            orderBy: { createdAt: 'desc' },
            select: {
                id: true, stars: true, comment: true, createdAt: true,
                customer: { select: { name: true } },
            },
            take: 20,
        });
        return {
            providerId,
            ratingAvg: profile.ratingAvg,
            jobsCount: profile.jobsCount,
            count: rows.length,
            ratings: rows.map((r) => ({
                id: r.id,
                stars: r.stars,
                comment: r.comment,
                createdAt: r.createdAt,
                customerName: r.customer.name,
            })),
        };
    }
}
