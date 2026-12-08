import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateProviderProfileDto } from './dto/update-profile.dto';

const publicSelect = {
    id: true, bio: true, workshopName: true, workingHours: true, areaText: true, priceMode: true, visitPrice: true, ratingAvg: true, jobsCount: true,
    user: { select: { name: true } },
    trades: { select: { trade: { select: { slug: true, nameAr: true } } } },
    areas: { select: { area: { select: { slug: true, nameAr: true } } } },
} as const;

@Injectable()
export class ProvidersService {
    constructor(private readonly prisma: PrismaService) {}

    // البحث العام: المعتمدين بس، والحسابات النشطة بس
    async search(query: { tradeSlug?: string; areaSlug?: string }) {
        const where: any = {
            status: 'VERIFIED',
            available: true,
            user: { status: 'ACTIVE', deletedAt: null },
        };
        if (query.tradeSlug) where.trades = { some: { trade: { slug: query.tradeSlug } } };
        if (query.areaSlug) where.areas = { some: { area: { slug: query.areaSlug } } };

        const rows = await this.prisma.providerProfile.findMany({
            where,
            select: publicSelect,
            orderBy: { ratingAvg: 'desc' },
            take: 50,
        });
        return {
            count: rows.length,
            providers: rows.map((r) => ({
                id: r.id,
                name: r.user.name,
                workshopName: r.workshopName,
                workingHours: r.workingHours,
                areaText: r.areaText,
                bio: r.bio,
                priceMode: r.priceMode,
                visitPrice: r.visitPrice,
                ratingAvg: r.ratingAvg,
                jobsCount: r.jobsCount,
                trades: r.trades.map((t) => t.trade),
                areas: r.areas.map((a) => a.area),
            })),
        };
    }

    async publicProfile(id: string) {
        const p = await this.prisma.providerProfile.findFirst({
            where: { id, status: 'VERIFIED', user: { status: 'ACTIVE', deletedAt: null } },
            select: publicSelect,
        });
        if (!p) throw new NotFoundException('الصنايعي مش موجود أو لسه مش معتمد');
        return p;
    }

    async me(userId: string) {
        const p = await this.prisma.providerProfile.findUnique({
            where: { userId },
            select: {
                id: true, status: true, available: true, bio: true, workshopName: true, workingHours: true, areaText: true, priceMode: true,
                visitPrice: true, ratingAvg: true, jobsCount: true, approvedAt: true,
                trades: { select: { trade: { select: { slug: true, nameAr: true } } } },
                areas: { select: { area: { select: { slug: true, nameAr: true } } } },
            },
        });
        if (!p) throw new ForbiddenException('الحساب ده مش حساب صنايعي');
        return p;
    }

    async updateMine(userId: string, dto: UpdateProviderProfileDto) {
        const profile = await this.prisma.providerProfile.findUnique({ where: { userId } });
        if (!profile) throw new ForbiddenException('الحساب ده مش حساب صنايعي');

        let tradeIds: string[] | undefined;
        let areaIds: string[] | undefined;

        if (dto.tradeSlugs?.length) {
            const trades = await this.prisma.trade.findMany({
                where: { slug: { in: dto.tradeSlugs }, active: true, deletedAt: null },
                select: { id: true, slug: true },
            });
            if (trades.length !== dto.tradeSlugs.length) throw new BadRequestException('فيه تخصص غير معروف');
            tradeIds = trades.map((t) => t.id);
        }
        if (dto.areaSlugs?.length) {
            const areas = await this.prisma.area.findMany({
                where: { slug: { in: dto.areaSlugs }, active: true, deletedAt: null },
                select: { id: true, slug: true },
            });
            if (areas.length !== dto.areaSlugs.length) throw new BadRequestException('فيه منطقة غير معروفة');
            areaIds = areas.map((a) => a.id);
        }

        await this.prisma.$transaction(async (tx) => {
            await tx.providerProfile.update({
                where: { id: profile.id },
                data: {
                    bio: dto.bio ?? undefined,
                    workshopName: dto.workshopName ?? undefined,
                    workingHours: dto.workingHours ?? undefined,
                    areaText: dto.areaText ?? undefined,
                    priceMode: dto.priceMode ?? undefined,
                    visitPrice: dto.visitPrice ?? undefined,
                    available: dto.available ?? undefined,
                },
            });
            if (tradeIds) {
                await tx.providerTrade.deleteMany({ where: { providerId: profile.id } });
                await tx.providerTrade.createMany({ data: tradeIds.map((tradeId) => ({ providerId: profile.id, tradeId })) });
            }
            if (areaIds) {
                await tx.providerArea.deleteMany({ where: { providerId: profile.id } });
                await tx.providerArea.createMany({ data: areaIds.map((areaId) => ({ providerId: profile.id, areaId })) });
            }
        });

        return this.me(userId);
    }
}
