import { Body, Controller, Get, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { AssignmentSweeperService } from '../requests/assignment-sweeper.service';
import { MarketService } from '../market/market.service';
import { isUuid } from '../common/utils/uuid';

class RejectDto {
    @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminController {
    constructor(
        private readonly prisma: PrismaService,
        private readonly sweeper: AssignmentSweeperService,
        private readonly market: MarketService,
    ) {}

    // مسار محمي: بيتأكد إن الحماية على الخادم مش في الواجهة
    @Roles(Role.ADMIN)
    @Get('ping')
    ping(@CurrentUser() user: AuthUser) {
        return { ok: true, message: 'إنت داخل كمدير من الخادم', user: user.email, role: user.role };
    }

    @Roles(Role.ADMIN)
    @Get('users')
    async users() {
        const rows = await this.prisma.user.findMany({
            where: { deletedAt: null },
            select: { id: true, email: true, name: true, role: true, status: true, createdAt: true },
            orderBy: { createdAt: 'asc' },
            take: 50,
        });
        return { count: rows.length, users: rows };
    }

    // قائمة الصنايعية المستنيين الاعتماد
    @Roles(Role.ADMIN)
    @Get('providers/pending')
    async pending() {
        const rows = await this.prisma.providerProfile.findMany({
            where: { status: 'PENDING', user: { deletedAt: null } },
            select: {
                id: true, createdAt: true, bio: true, workshopName: true,
                user: { select: { id: true, name: true, email: true, createdAt: true } },
                trades: { select: { trade: { select: { slug: true, nameAr: true } } } },
                areas: { select: { area: { select: { slug: true, nameAr: true } } } },
            },
            orderBy: { createdAt: 'asc' },
        });
        return { count: rows.length, pending: rows };
    }

    // تشغيل تقفيل العروض المنتهية فورًا (نفس اللي بيحصل تلقائيًا كل شوية)
    @Roles(Role.ADMIN)
    @Post('assignments/sweep')
    async sweep() {
        return this.sweeper.runOnce();
    }

    // ===== دليل المحلات (RABTO Market) =====
    @Roles(Role.ADMIN)
    @Get('shops/pending')
    pendingShops() {
        return this.market.pendingShops();
    }

    @Roles(Role.ADMIN)
    @Post('shops/:id/approve')
    approveShop(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        return this.market.decide(user, id, 'VERIFIED');
    }

    @Roles(Role.ADMIN)
    @Post('shops/:id/reject')
    rejectShop(@Param('id') id: string, @Body() dto: RejectDto, @CurrentUser() user: AuthUser) {
        return this.market.decide(user, id, 'REJECTED', dto.reason);
    }

    // اعتماد صنايعي
    @Roles(Role.ADMIN)
    @Post('providers/:id/approve')
    async approve(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: any) {
        if (!isUuid(id)) throw new NotFoundException('الصنايعي مش موجود');
        const profile = await this.prisma.providerProfile.findUnique({ where: { id } });
        if (!profile) throw new NotFoundException('الصنايعي مش موجود');
        const updated = await this.prisma.providerProfile.update({
            where: { id },
            data: { status: 'VERIFIED', approvedById: user.id, approvedAt: new Date() },
            select: { id: true, status: true, approvedAt: true },
        });
        await this.prisma.auditLog.create({
            data: {
                actorId: user.id,
                action: 'provider.approve',
                entity: 'provider_profile',
                entityId: id,
                ip: req.ip,
                userAgent: req.headers?.['user-agent'],
                meta: { from: profile.status, to: 'VERIFIED' },
            },
        });
        return updated;
    }

    // رفض صنايعي
    @Roles(Role.ADMIN)
    @Post('providers/:id/reject')
    async reject(@Param('id') id: string, @Body() dto: RejectDto, @CurrentUser() user: AuthUser, @Req() req: any) {
        if (!isUuid(id)) throw new NotFoundException('الصنايعي مش موجود');
        const profile = await this.prisma.providerProfile.findUnique({ where: { id } });
        if (!profile) throw new NotFoundException('الصنايعي مش موجود');
        const updated = await this.prisma.providerProfile.update({
            where: { id },
            data: { status: 'REJECTED' },
            select: { id: true, status: true },
        });
        await this.prisma.auditLog.create({
            data: {
                actorId: user.id,
                action: 'provider.reject',
                entity: 'provider_profile',
                entityId: id,
                ip: req.ip,
                userAgent: req.headers?.['user-agent'],
                meta: { from: profile.status, to: 'REJECTED', reason: dto.reason ?? null },
            },
        });
        return updated;
    }
}
