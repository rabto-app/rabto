import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { isUuid } from '../common/utils/uuid';

class CreateComplaintDto {
    @IsString() @MinLength(3) @MaxLength(120) subject!: string;
    @IsOptional() @IsString() @MaxLength(1000) body?: string;
}

/** شكاوى العملاء على طلب معيّن — الإدارة بترد عليها من اللوحة */
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class ComplaintsController {
    constructor(
        private readonly prisma: PrismaService,
        private readonly notifications: NotificationsService,
    ) {}

    @Roles(Role.CUSTOMER)
    @Post('requests/:id/complaints')
    async create(@Param('id') id: string, @Body() dto: CreateComplaintDto, @CurrentUser() user: AuthUser) {
        if (!isUuid(id)) throw new NotFoundException('الطلب مش موجود');
        const request = await this.prisma.request.findUnique({
            where: { id },
            select: { id: true, code: true, status: true, customerId: true },
        });
        if (!request || request.customerId !== user.id) throw new NotFoundException('الطلب مش موجود');
        if (request.status === 'SEARCHING' || request.status === 'ACCEPTED') {
            throw new BadRequestException('الشكوى بتبدأ بعد ما الصنايعي يبدأ الشغل');
        }
        const complaint = await this.prisma.complaint.create({
            data: { requestId: id, customerId: user.id, subject: dto.subject, body: dto.body ?? null },
            select: { id: true, subject: true, status: true, createdAt: true },
        });
        await this.notifications.push(
            user.id,
            'complaint.received',
            'شكواك وصلت',
            `استلمنا شكوى طلب ${request.code} وهنراجعها.`,
            { complaintId: complaint.id },
        );
        return complaint;
    }

    @Get('complaints/my')
    async mine(@CurrentUser() user: AuthUser) {
        const rows = await this.prisma.complaint.findMany({
            where: { customerId: user.id },
            select: {
                id: true, subject: true, body: true, status: true, resolutionNote: true,
                createdAt: true, closedAt: true, request: { select: { id: true, code: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 50,
        });
        return { count: rows.length, complaints: rows };
    }
}
