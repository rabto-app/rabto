import { ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_DAYS = 30;

@Injectable()
export class AuthService {
    constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService) {}

    private hashToken(token: string): string {
        return createHash('sha256').update(token).digest('hex');
    }

    private async issueTokens(user: { id: string; email: string | null; role: Role; name: string }, meta: { ip?: string; userAgent?: string }) {
        const accessToken = await this.jwt.signAsync(
            { sub: user.id, role: user.role, email: user.email },
            { expiresIn: ACCESS_TTL_SECONDS },
        );
        const refreshToken = randomBytes(48).toString('base64url');
        const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);
        await this.prisma.session.create({
            data: {
                userId: user.id,
                refreshHash: this.hashToken(refreshToken),
                expiresAt,
                ip: meta.ip,
                userAgent: meta.userAgent,
            },
        });
        return {
            accessToken,
            refreshToken,
            accessExpiresIn: ACCESS_TTL_SECONDS,
            user: { id: user.id, email: user.email, name: user.name, role: user.role },
        };
    }

    async register(dto: RegisterDto, meta: { ip?: string; userAgent?: string }) {
        const email = dto.email.toLowerCase().trim();
        const existing = await this.prisma.user.findUnique({ where: { email } });
        if (existing) throw new ConflictException('الإيميل ده مستخدم بالفعل');

        const role = (dto.role === 'PROVIDER' ? 'PROVIDER' : 'CUSTOMER') as Role;
        const passwordHash = await bcrypt.hash(dto.password, 10);

        // رقم الموبايل اختياري، ولو موجود لازم يكون مش مستخدم قبل كده
        const phone = dto.phone ? dto.phone.replace(/\s+/g, '') : null;
        if (phone) {
            const phoneTaken = await this.prisma.user.findUnique({ where: { phone } });
            if (phoneTaken) throw new ConflictException('رقم الموبايل ده مستخدم بالفعل');
        }

        const user = await this.prisma.user.create({
            data: {
                email,
                name: dto.name.trim(),
                passwordHash,
                role,
                phone,
                ...(role === 'PROVIDER' ? { providerProfile: { create: { status: 'PENDING' } } } : {}),
            },
            select: { id: true, email: true, name: true, role: true },
        });
        return this.issueTokens(user, meta);
    }

    async login(dto: LoginDto, meta: { ip?: string; userAgent?: string }) {
        const email = dto.email.toLowerCase().trim();
        const user = await this.prisma.user.findFirst({ where: { email, deletedAt: null } });
        if (!user || !user.passwordHash) throw new UnauthorizedException('الإيميل أو كلمة السر غلط');
        const ok = await bcrypt.compare(dto.password, user.passwordHash);
        if (!ok) throw new UnauthorizedException('الإيميل أو كلمة السر غلط');
        if (user.status !== 'ACTIVE') throw new ForbiddenException('الحساب موقوف');
        return this.issueTokens({ id: user.id, email: user.email, role: user.role, name: user.name }, meta);
    }

    async refresh(refreshToken: string, meta: { ip?: string; userAgent?: string }) {
        const session = await this.prisma.session.findFirst({
            where: {
                refreshHash: this.hashToken(refreshToken),
                revokedAt: null,
                expiresAt: { gt: new Date() },
            },
            include: { user: true },
        });
        if (!session) throw new UnauthorizedException('الجلسة منتهية، سجّل الدخول تاني');
        if (session.user.status !== 'ACTIVE') throw new ForbiddenException('الحساب موقوف');

        // تدوير التوكن: الجلسة القديمة تتقفل وتتفتح واحدة جديدة
        await this.prisma.session.update({
            where: { id: session.id },
            data: { revokedAt: new Date(), lastUsedAt: new Date() },
        });
        return this.issueTokens(
            { id: session.user.id, email: session.user.email, role: session.user.role, name: session.user.name },
            meta,
        );
    }

    async logout(refreshToken: string) {
        const session = await this.prisma.session.findFirst({
            where: { refreshHash: this.hashToken(refreshToken), revokedAt: null },
        });
        if (session) {
            await this.prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
        }
        return { ok: true };
    }
}
