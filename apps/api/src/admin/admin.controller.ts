import { BadRequestException, Body, Controller, Get, Header, NotFoundException, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Perm, PermissionsGuard } from '../common/permissions';
import { PrismaService } from '../prisma/prisma.service';
import { AssignmentSweeperService } from '../requests/assignment-sweeper.service';
import { MarketService } from '../market/market.service';
import { AdminService } from './admin.service';
import { NotificationsService } from '../notifications/notifications.service';
import { isUuid } from '../common/utils/uuid';

class RejectDto {
    @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

class CloseComplaintDto {
    @IsOptional() @IsString() @MaxLength(500) note?: string;
}

/**
 * لوحة الإدارة: كل مسار هنا محمي على الخادم.
 * - ADMIN: كل حاجة.
 * - STAFF: بس الصلاحيات الممنوحة له في جدول admin_permissions.
 */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Roles(Role.ADMIN, Role.STAFF)
export class AdminController {
    constructor(
        private readonly prisma: PrismaService,
        private readonly sweeper: AssignmentSweeperService,
        private readonly market: MarketService,
        private readonly admin: AdminService,
        private readonly notifications: NotificationsService,
    ) {}

    // ===== هوية اللوحة وصلاحياتها =====
    @Get('me')
    me(@CurrentUser() user: AuthUser) {
        return this.admin.me(user);
    }

    @Get('permissions')
    permissions() {
        return this.admin.permissionCatalog();
    }

    // مسار محمي قديم: بيتأكد إن الحماية على الخادم مش في الواجهة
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

    // ===== الصنايعية =====
    @Perm('providers.review')
    @Get('providers')
    providers(@Query('status') status?: string, @Query('page') page?: string, @Query('q') q?: string, @Query('area') area?: string) {
        return this.admin.providers(status, Number(page) || 1, q, area);
    }

    @Perm('providers.review')
    @Get('providers-export')
    @Header('Content-Type', 'text/csv; charset=utf-8')
    @Header('Content-Disposition', 'attachment; filename="rabto-providers.csv"')
    providersExport(@Query('status') status?: string, @Query('q') q?: string, @Query('area') area?: string) {
        return this.admin.providersCsv(status, q, area);
    }

    @Perm('providers.review')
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

    @Perm('providers.review')
    @Post('providers/:id/approve')
    async approve(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: any) {
        if (!isUuid(id)) throw new NotFoundException('الصنايعي مش موجود');
        const profile = await this.prisma.providerProfile.findUnique({
            where: { id },
            include: { _count: { select: { trades: true, areas: true } } },
        });
        if (!profile) throw new NotFoundException('الصنايعي مش موجود');
        if (!profile._count.trades || !profile._count.areas) {
            throw new BadRequestException('مينفعش يتعتمد قبل ما يحدد تخصصه ومناطق شغله');
        }
        const updated = await this.prisma.providerProfile.update({
            where: { id },
            data: { status: 'VERIFIED', approvedById: user.id, approvedAt: new Date() },
            select: { id: true, status: true, approvedAt: true },
        });
        await this.notifications.push(
            profile.userId,
            'provider.approved',
            'تم اعتماد حسابك في RABTO',
            'حسابك معتمد دلوقتي، وأي طلب في تخصصك ومنطقتك هيوصلك هنا وفي الإشعارات.',
            { providerId: id, url: '/app/' },
        );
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

    @Perm('providers.review')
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

    // تشغيل تقفيل العروض المنتهية فورًا (نفس اللي بيحصل تلقائيًا كل شوية)
    @Perm('requests.view')
    @Post('assignments/sweep')
    async sweep() {
        return this.sweeper.runOnce();
    }

    // ===== دليل المحلات (RABTO Market) =====
    @Perm('shops.review')
    @Get('shops')
    shops(@Query('status') status?: string, @Query('q') q?: string, @Query('page') page?: string, @Query('area') area?: string) {
        return this.admin.shops(status, q, Number(page) || 1, area);
    }

    @Perm('shops.review')
    @Get('shops-export')
    @Header('Content-Type', 'text/csv; charset=utf-8')
    @Header('Content-Disposition', 'attachment; filename="rabto-shops.csv"')
    shopsExport(@Query('status') status?: string, @Query('q') q?: string, @Query('area') area?: string) {
        return this.admin.shopsCsv(status, q, area);
    }

    @Perm('shops.review')
    @Get('shops/pending')
    pendingShops() {
        return this.market.pendingShops();
    }

    @Perm('shops.review')
    @Post('shops/:id/approve')
    approveShop(@Param('id') id: string, @CurrentUser() user: AuthUser) {
        return this.market.decide(user, id, 'VERIFIED');
    }

    @Perm('shops.review')
    @Post('shops/:id/reject')
    rejectShop(@Param('id') id: string, @Body() dto: RejectDto, @CurrentUser() user: AuthUser) {
        return this.market.decide(user, id, 'REJECTED', dto.reason);
    }

    // ===== الطلبات ومتابعة التوجيه =====
    @Perm('requests.view')
    @Get('requests')
    requests(@Query('status') status?: string, @Query('q') q?: string, @Query('page') page?: string) {
        return this.admin.requests({ status, q, page: Number(page) || 1 });
    }

    @Perm('requests.view')
    @Get('requests/:id')
    requestDetail(@Param('id') id: string) {
        return this.admin.requestDetail(id);
    }

    // ===== الشكاوى =====
    @Perm('complaints.manage')
    @Get('complaints')
    complaints(@Query('status') status?: string, @Query('page') page?: string) {
        return this.admin.complaints(status, Number(page) || 1);
    }

    @Perm('complaints.manage')
    @Post('complaints/:id/claim')
    claimComplaint(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: any) {
        return this.admin.claimComplaint(user, id, req);
    }

    @Perm('complaints.manage')
    @Post('complaints/:id/close')
    closeComplaint(@Param('id') id: string, @Body() dto: CloseComplaintDto, @CurrentUser() user: AuthUser, @Req() req: any) {
        return this.admin.closeComplaint(user, id, dto.note, req);
    }

    // ===== سجل الإدارة =====
    @Perm('reports.view')
    @Get('audit')
    audit(@Query('page') page?: string) {
        return this.admin.auditLog(Number(page) || 1);
    }

    @Perm('reports.view')
    @Get('stats')
    stats() {
        return this.admin.stats();
    }
}
