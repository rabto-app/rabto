import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';

/**
 * صلاحيات لوحة الإدارة.
 * المدير الأساسي (ADMIN) عنده كل الصلاحيات دايمًا.
 * الموظف (STAFF) بياخد الصلاحيات دي من جدول admin_permissions، والفحص على الخادم في كل طلب.
 */
export const PERMISSIONS = [
    { key: 'providers.review', labelAr: 'اعتماد ورفض الصنايعية' },
    { key: 'shops.review', labelAr: 'اعتماد ورفض المحلات' },
    { key: 'requests.view', labelAr: 'متابعة الطلبات والتوجيه' },
    { key: 'complaints.manage', labelAr: 'متابعة الشكاوى وتقفيلها' },
    { key: 'users.manage', labelAr: 'إيقاف وتنشيط الحسابات' },
    { key: 'reports.view', labelAr: 'التقارير والإحصائيات' },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]['key'];

export const ALL_PERMISSIONS: PermissionKey[] = PERMISSIONS.map((p) => p.key);

export const PERMS_KEY = 'rabto_perms';
export const Perm = (...perms: PermissionKey[]) => SetMetadata(PERMS_KEY, perms);

@Injectable()
export class PermissionsGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,
        private readonly prisma: PrismaService,
    ) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const required = this.reflector.getAllAndOverride<PermissionKey[]>(PERMS_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (!required || required.length === 0) return true;

        const user = context.switchToHttp().getRequest().user;
        if (!user) throw new ForbiddenException('مالكش صلاحية الوصول للجزء ده');
        if (user.role === 'ADMIN') return true;
        if (user.role !== 'STAFF') throw new ForbiddenException('مالكش صلاحية الوصول للجزء ده');

        const rows = await this.prisma.adminPermission.findMany({
            where: { userId: user.id },
            select: { permission: true },
        });
        const have = new Set(rows.map((r) => r.permission));
        const missing = required.filter((p) => !have.has(p));
        if (missing.length > 0) {
            throw new ForbiddenException('الصلاحية دي مش متاحة لحسابك');
        }
        return true;
    }
}
