import { Controller, Get, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminController {
    constructor(private readonly prisma: PrismaService) {}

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
}
