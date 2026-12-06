import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { isUuid } from '../common/utils/uuid';
import { CreateProductDto, CreateShopDto, UpdateProductDto, UpdateShopDto } from './dto/shop.dto';

const shopPublic = {
    id: true,
    slug: true,
    nameAr: true,
    category: true,
    descriptionAr: true,
    phone: true,
    workingHours: true,
    areaText: true,
    logoUrl: true,
    isOpen: true,
    createdAt: true,
    area: { select: { slug: true, nameAr: true } },
} as const;

const productPublic = {
    id: true,
    nameAr: true,
    descriptionAr: true,
    priceEgp: true,
    unit: true,
    imageUrl: true,
    createdAt: true,
} as const;

@Injectable()
export class MarketService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly notifications: NotificationsService,
    ) {}

    // ================= المحلات (صاحب المحل) =================
    async createShop(user: AuthUser, dto: CreateShopDto) {
        let areaId: string | undefined;
        if (dto.areaSlug) {
            const area = await this.prisma.area.findFirst({
                where: { slug: dto.areaSlug, active: true, deletedAt: null },
                select: { id: true },
            });
            if (!area) throw new BadRequestException('المنطقة غير معروفة');
            areaId = area.id;
        }

        const shop = await this.prisma.shop.create({
            data: {
                ownerId: user.id,
                slug: await this.uniqueSlug(),
                nameAr: dto.nameAr,
                category: dto.category,
                descriptionAr: dto.descriptionAr ?? null,
                phone: dto.phone ?? null,
                workingHours: dto.workingHours ?? null,
                areaText: dto.areaText ?? null,
                logoUrl: dto.logoUrl ?? null,
                areaId: areaId ?? null,
                status: 'PENDING',
            },
            select: { ...shopPublic, status: true },
        });
        return shop;
    }

    async myShops(user: AuthUser) {
        const shops = await this.prisma.shop.findMany({
            where: { ownerId: user.id, deletedAt: null },
            orderBy: { createdAt: 'desc' },
            select: {
                ...shopPublic,
                status: true,
                _count: { select: { products: { where: { deletedAt: null } } } },
            },
        });
        return {
            count: shops.length,
            shops: shops.map((s) => ({ ...s, productsCount: s._count.products })),
        };
    }

    async updateShop(user: AuthUser, shopId: string, dto: UpdateShopDto) {
        const shop = await this.ownedShop(user, shopId);

        let areaId: string | null | undefined;
        if (dto.areaSlug !== undefined) {
            if (dto.areaSlug === '') {
                areaId = null;
            } else {
                const area = await this.prisma.area.findFirst({
                    where: { slug: dto.areaSlug, active: true, deletedAt: null },
                    select: { id: true },
                });
                if (!area) throw new BadRequestException('المنطقة غير معروفة');
                areaId = area.id;
            }
        }

        return this.prisma.shop.update({
            where: { id: shop.id },
            data: {
                nameAr: dto.nameAr ?? undefined,
                category: dto.category ?? undefined,
                descriptionAr: dto.descriptionAr ?? undefined,
                phone: dto.phone ?? undefined,
                workingHours: dto.workingHours ?? undefined,
                areaText: dto.areaText ?? undefined,
                logoUrl: dto.logoUrl ?? undefined,
                isOpen: dto.isOpen ?? undefined,
                areaId,
            },
            select: { ...shopPublic, status: true },
        });
    }

    // ================= المنتجات =================
    async createProduct(user: AuthUser, shopId: string, dto: CreateProductDto) {
        const shop = await this.ownedShop(user, shopId);
        return this.prisma.product.create({
            data: {
                shopId: shop.id,
                nameAr: dto.nameAr,
                priceEgp: dto.priceEgp,
                unit: dto.unit ?? null,
                descriptionAr: dto.descriptionAr ?? null,
                imageUrl: dto.imageUrl ?? null,
            },
            select: productPublic,
        });
    }

    async updateProduct(user: AuthUser, shopId: string, productId: string, dto: UpdateProductDto) {
        const shop = await this.ownedShop(user, shopId);
        const product = await this.ownedProduct(shop.id, productId);
        return this.prisma.product.update({
            where: { id: product.id },
            data: {
                nameAr: dto.nameAr ?? undefined,
                priceEgp: dto.priceEgp ?? undefined,
                unit: dto.unit ?? undefined,
                descriptionAr: dto.descriptionAr ?? undefined,
                imageUrl: dto.imageUrl ?? undefined,
                active: dto.active ?? undefined,
            },
            select: { ...productPublic, active: true },
        });
    }

    async deleteProduct(user: AuthUser, shopId: string, productId: string) {
        const shop = await this.ownedShop(user, shopId);
        const product = await this.ownedProduct(shop.id, productId);
        await this.prisma.product.update({
            where: { id: product.id },
            data: { deletedAt: new Date(), active: false },
        });
        return { deleted: true, id: product.id };
    }

    async shopProducts(user: AuthUser, shopId: string) {
        const shop = await this.ownedShop(user, shopId);
        const products = await this.prisma.product.findMany({
            where: { shopId: shop.id, deletedAt: null },
            orderBy: { createdAt: 'desc' },
            select: { ...productPublic, active: true },
        });
        return { shopId: shop.id, count: products.length, products };
    }

    // ================= الدليل العام =================
    async listShops(query: { q?: string; category?: string; area?: string; page?: number; limit?: number }) {
        const { page, limit, skip } = this.paging(query);
        const where: any = { status: 'VERIFIED', deletedAt: null };
        if (query.category) where.category = { equals: query.category, mode: 'insensitive' };
        if (query.area) where.area = { slug: query.area };
        if (query.q) {
            where.OR = [
                { nameAr: { contains: query.q, mode: 'insensitive' } },
                { category: { contains: query.q, mode: 'insensitive' } },
                { products: { some: { nameAr: { contains: query.q, mode: 'insensitive' }, active: true, deletedAt: null } } },
            ];
        }

        const [total, rows] = await Promise.all([
            this.prisma.shop.count({ where }),
            this.prisma.shop.findMany({
                where,
                orderBy: [{ isOpen: 'desc' }, { createdAt: 'desc' }],
                skip,
                take: limit,
                select: {
                    ...shopPublic,
                    _count: { select: { products: { where: { active: true, deletedAt: null } } } },
                },
            }),
        ]);

        return {
            page,
            limit,
            total,
            count: rows.length,
            shops: rows.map((s) => ({ ...s, productsCount: s._count.products })),
        };
    }

    async listProducts(query: { q?: string; category?: string; area?: string; shop?: string; page?: number; limit?: number }) {
        const { page, limit, skip } = this.paging(query);
        const shopWhere: any = { status: 'VERIFIED', deletedAt: null };
        if (query.category) shopWhere.category = { equals: query.category, mode: 'insensitive' };
        if (query.area) shopWhere.area = { slug: query.area };
        if (query.shop) shopWhere.slug = query.shop;

        const where: any = { active: true, deletedAt: null, shop: shopWhere };
        if (query.q) where.nameAr = { contains: query.q, mode: 'insensitive' };

        const [total, rows] = await Promise.all([
            this.prisma.product.count({ where }),
            this.prisma.product.findMany({
                where,
                orderBy: [{ priceEgp: 'asc' }],
                skip,
                take: limit,
                select: {
                    ...productPublic,
                    shop: {
                        select: {
                            id: true, slug: true, nameAr: true, category: true, isOpen: true,
                            area: { select: { slug: true, nameAr: true } },
                        },
                    },
                },
            }),
        ]);

        return { page, limit, total, count: rows.length, products: rows };
    }

    async shopPage(idOrSlug: string, user?: AuthUser) {
        const shop = await this.findShop(idOrSlug, {
            ...shopPublic,
            status: true,
            ownerId: true,
            _count: { select: { products: { where: { active: true, deletedAt: null } } } },
        });
        if (!shop) throw new NotFoundException('المحل مش موجود');

        const isOwner = !!user && shop.ownerId === user.id;
        const isAdmin = user?.role === 'ADMIN';
        if (shop.status !== 'VERIFIED' && !isOwner && !isAdmin) {
            // محل لسه مستني الاعتماد مش بيتعرض للعامة
            throw new NotFoundException('المحل مش موجود');
        }

        const products = await this.prisma.product.findMany({
            where: { shopId: shop.id, active: true, deletedAt: null },
            orderBy: { createdAt: 'desc' },
            select: productPublic,
        });

        return {
            ...shop,
            productsCount: (shop as any)._count.products,
            products,
        };
    }

    async categories() {
        const rows = await this.prisma.shop.findMany({
            where: { status: 'VERIFIED', deletedAt: null },
            select: { category: true },
            distinct: ['category'],
            orderBy: { category: 'asc' },
        });
        return { count: rows.length, categories: rows.map((r) => r.category) };
    }

    // ================= الإدارة =================
    async pendingShops() {
        const shops = await this.prisma.shop.findMany({
            where: { status: 'PENDING', deletedAt: null },
            orderBy: { createdAt: 'asc' },
            select: {
                ...shopPublic,
                owner: { select: { id: true, name: true, email: true, phone: true } },
                _count: { select: { products: true } },
            },
        });
        return { count: shops.length, shops };
    }

    async decide(admin: AuthUser, shopId: string, decision: 'VERIFIED' | 'REJECTED', reason?: string) {
        if (!isUuid(shopId)) throw new NotFoundException('المحل مش موجود');
        const shop = await this.prisma.shop.findFirst({
            where: { id: shopId, deletedAt: null },
            select: { id: true, nameAr: true, status: true, ownerId: true },
        });
        if (!shop) throw new NotFoundException('المحل مش موجود');
        if (shop.status === 'VERIFIED' && decision === 'VERIFIED') {
            throw new BadRequestException('المحل معتمد بالفعل');
        }

        const updated = await this.prisma.shop.update({
            where: { id: shop.id },
            data: {
                status: decision,
                approvedById: admin.id,
                approvedAt: new Date(),
            },
            select: { id: true, status: true, approvedAt: true, nameAr: true },
        });

        await this.prisma.auditLog.create({
            data: {
                actorId: admin.id,
                action: decision === 'VERIFIED' ? 'shop.approve' : 'shop.reject',
                entity: 'shop',
                entityId: shop.id,
                meta: { from: shop.status, to: decision, reason: reason ?? null },
            },
        });

        await this.notifications.push(
            shop.ownerId,
            decision === 'VERIFIED' ? 'shop.approved' : 'shop.rejected',
            decision === 'VERIFIED' ? 'محلك اتعتمد' : 'محلك اترفض',
            decision === 'VERIFIED'
                ? `محل «${shop.nameAr}» ظهر في الدليل وبقى الناس تقدر تلاقيه.`
                : `محل «${shop.nameAr}» اترفض${reason ? ': ' + reason : '.'}`,
            { shopId: shop.id, status: decision },
        );

        return updated;
    }

    // ================= أدوات =================
    private paging(query: { page?: number; limit?: number }) {
        const page = Math.max(1, Number(query.page) || 1);
        const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
        return { page, limit, skip: (page - 1) * limit };
    }

    private async findShop(idOrSlug: string, select: any): Promise<any> {
        if (isUuid(idOrSlug)) {
            return this.prisma.shop.findFirst({ where: { id: idOrSlug, deletedAt: null }, select });
        }
        return this.prisma.shop.findFirst({ where: { slug: idOrSlug, deletedAt: null }, select });
    }

    // صاحب المحل بس هو اللي يقدر يعدّل — غير كده 404 (مش بنقول المحل موجود)
    private async ownedShop(user: AuthUser, shopId: string) {
        const shop = await this.findShop(shopId, { id: true, ownerId: true, status: true, nameAr: true });
        if (!shop || shop.ownerId !== user.id) throw new NotFoundException('المحل مش موجود');
        return shop;
    }

    private async ownedProduct(shopId: string, productId: string) {
        if (!isUuid(productId)) throw new NotFoundException('المنتج مش موجود');
        const product = await this.prisma.product.findFirst({
            where: { id: productId, shopId, deletedAt: null },
            select: { id: true },
        });
        if (!product) throw new NotFoundException('المنتج مش موجود');
        return product;
    }

    private async uniqueSlug(): Promise<string> {
        for (let i = 0; i < 5; i++) {
            const slug = 'shop-' + randomBytes(4).toString('hex');
            const exists = await this.prisma.shop.findUnique({ where: { slug }, select: { id: true } });
            if (!exists) return slug;
        }
        throw new ForbiddenException('مش قادر أولّد رابط للمحل، جرب تاني');
    }
}
