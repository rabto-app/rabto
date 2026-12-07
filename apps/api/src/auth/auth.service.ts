import { BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CUSTOMER_SIGNUP_ENABLED } from '../common/signup.config';
import { isEgyptianMobile, normalizePhone } from '../common/utils/phone';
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

    private async issueTokens(user: { id: string; email: string | null; phone?: string | null; role: Role; name: string }, meta: { ip?: string; userAgent?: string }) {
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
            user: { id: user.id, email: user.email, phone: user.phone ?? null, name: user.name, role: user.role },
        };
    }

    async register(dto: RegisterDto, meta: { ip?: string; userAgent?: string }) {
        const wanted = dto.role || 'CUSTOMER';
        if (wanted === 'CUSTOMER' && !CUSTOMER_SIGNUP_ENABLED) {
            throw new ForbiddenException('تسجيل العملاء مقفول دلوقتي — التسجيل متاح للصنايعية وأصحاب المحلات');
        }
        const role = (['PROVIDER', 'SHOP_OWNER'].includes(wanted) ? wanted : 'CUSTOMER') as Role;
        const phone = normalizePhone(dto.phone);
        if (!isEgyptianMobile(phone)) {
            throw new BadRequestException('رقم الموبايل لازم يكون مصري، 11 رقم بيبدأ بـ 01');
        }
        const email = dto.email && dto.email.trim() ? dto.email.toLowerCase().trim() : null;
        if (email && (await this.prisma.user.findUnique({ where: { email } }))) {
            throw new ConflictException('الإيميل ده مستخدم بالفعل');
        }
        if (await this.prisma.user.findUnique({ where: { phone: phone! } })) {
            throw new ConflictException('رقم الموبايل ده مسجّل بالفعل، ادخل بيه');
        }

        let tradeIds: string[] = [];
        let areaIds: string[] = [];
        let shopAreaId: string | null = null;
        if (role === 'PROVIDER') {
            const tradeSlugs = dto.tradeSlugs || [];
            const areaSlugs = dto.areaSlugs || [];
            if (!tradeSlugs.length) throw new BadRequestException('اختار تخصصك على الأقل');
            if (!areaSlugs.length) throw new BadRequestException('اختار منطقة شغل على الأقل');
            const trades = await this.prisma.trade.findMany({
                where: { slug: { in: tradeSlugs }, active: true, deletedAt: null }, select: { id: true },
            });
            if (trades.length !== tradeSlugs.length) throw new BadRequestException('فيه تخصص غير معروف');
            const areas = await this.prisma.area.findMany({
                where: { slug: { in: areaSlugs }, active: true, deletedAt: null }, select: { id: true },
            });
            if (areas.length !== areaSlugs.length) throw new BadRequestException('فيه منطقة غير معروفة');
            tradeIds = trades.map((t) => t.id);
            areaIds = areas.map((a) => a.id);
        }
        if (role === 'SHOP_OWNER') {
            if (!dto.shopName || dto.shopName.trim().length < 2) throw new BadRequestException('اكتب اسم المحل');
            if (!dto.shopCategory || dto.shopCategory.trim().length < 2) throw new BadRequestException('اكتب نوع المحل');
            if (!dto.shopAreaSlug) throw new BadRequestException('اختار منطقة المحل');
            const area = await this.prisma.area.findFirst({
                where: { slug: dto.shopAreaSlug, active: true, deletedAt: null }, select: { id: true },
            });
            if (!area) throw new BadRequestException('المنطقة غير معروفة');
            shopAreaId = area.id;
        }

        const passwordHash = await bcrypt.hash(dto.password, 10);
        const hours = dto.workingHours?.trim() || null;
        const user = await this.prisma.user.create({
            data: {
                email,
                name: dto.name.trim(),
                passwordHash,
                role,
                phone,
                ...(role === 'PROVIDER'
                    ? {
                          providerProfile: {
                              create: {
                                  status: 'PENDING',
                                  workshopName: dto.workshopName?.trim() || null,
                                  workingHours: hours,
                                  visitPrice: dto.visitPrice ?? null,
                                  trades: { create: tradeIds.map((tradeId) => ({ tradeId })) },
                                  areas: { create: areaIds.map((areaId) => ({ areaId })) },
                              },
                          },
                      }
                    : {}),
                ...(role === 'SHOP_OWNER'
                    ? {
                          ownedShops: {
                              create: {
                                  slug: 'shop-' + randomBytes(5).toString('hex'),
                                  nameAr: dto.shopName!.trim(),
                                  category: dto.shopCategory!.trim(),
                                  phone,
                                  workingHours: hours,
                                  areaId: shopAreaId,
                                  status: 'PENDING',
                              },
                          },
                      }
                    : {}),
            },
            select: { id: true, email: true, phone: true, name: true, role: true },
        });
        return this.issueTokens(user, meta);
    }

    async login(dto: LoginDto, meta: { ip?: string; userAgent?: string }) {
        const raw = (dto.identifier ?? dto.email ?? '').trim();
        if (!raw) throw new BadRequestException('اكتب رقم الموبايل أو الإيميل');
        const isEmail = raw.includes('@');
        const where = isEmail ? { email: raw.toLowerCase() } : { phone: normalizePhone(raw) ?? '__none__' };
        const user = await this.prisma.user.findFirst({ where: { ...where, deletedAt: null } });
        const bad = 'رقم الموبايل أو كلمة السر غلط';
        if (!user || !user.passwordHash) throw new UnauthorizedException(bad);
        const ok = await bcrypt.compare(dto.password, user.passwordHash);
        if (!ok) throw new UnauthorizedException(bad);
        if (user.status !== 'ACTIVE') throw new ForbiddenException('الحساب موقوف');
        return this.issueTokens({ id: user.id, email: user.email, phone: user.phone, role: user.role, name: user.name }, meta);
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
            { id: session.user.id, email: session.user.email, phone: session.user.phone, role: session.user.role, name: session.user.name },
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
