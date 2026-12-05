import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
    constructor(private readonly jwt: JwtService, private readonly prisma: PrismaService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const header: string | undefined = request.headers?.authorization;
        if (!header || !header.startsWith('Bearer ')) {
            throw new UnauthorizedException('مطلوب تسجيل الدخول');
        }
        const token = header.slice('Bearer '.length).trim();
        let payload: { sub: string };
        try {
            payload = await this.jwt.verifyAsync(token);
        } catch {
            throw new UnauthorizedException('الجلسة منتهية أو التوكن غير صالح');
        }
        // الفحص على الخادم: الحساب موجود وحالته نشطة
        const user = await this.prisma.user.findFirst({
            where: { id: payload.sub, deletedAt: null },
            select: { id: true, email: true, name: true, role: true, status: true },
        });
        if (!user) throw new UnauthorizedException('الحساب غير موجود');
        if (user.status !== 'ACTIVE') throw new ForbiddenException('الحساب موقوف');
        request.user = { id: user.id, email: user.email, name: user.name, role: user.role };
        return true;
    }
}
