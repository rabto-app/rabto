import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export type NotificationKind =
    | 'request.assigned'
    | 'offer.received'
    | 'offer.accepted'
    | 'request.on_way'
    | 'request.working'
    | 'request.done'
    | 'request.cancelled'
    | 'assignment.expired'
    | 'message.received'
    | 'rating.received'
    | 'shop.approved'
    | 'shop.rejected'
    | 'complaint.received'
    | 'complaint.closed'
    | 'account.suspended'
    | 'account.reactivated';

/**
 * الإشعارات في المرحلة دي:
 * 1) بتتخزن في جدول notifications لكل مستخدم (ده اللي التطبيق بيقراه).
 * 2) بتتكتب في لوج الخادم عشان تشوفها أثناء التطوير.
 * مفيش دفع إشعارات للموبايل (Push/FCM) لسه: محتاج حساب خدمة، وده مش اتعمل.
 */
@Injectable()
export class NotificationsService {
    private readonly logger = new Logger('Notifications');

    constructor(private readonly prisma: PrismaService) {}

    async push(userId: string, kind: NotificationKind, title: string, body: string, payload?: Record<string, unknown>) {
        const row = await this.prisma.notification.create({
            data: { userId, kind, title, body, payload: payload ? (payload as any) : undefined },
            select: { id: true, createdAt: true },
        });
        this.logger.log(`→ ${userId} | ${kind} | ${title}`);
        return row;
    }

    async list(userId: string, onlyUnread = false) {
        const where = { userId, ...(onlyUnread ? { readAt: null } : {}) };
        const [rows, unread] = await Promise.all([
            this.prisma.notification.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                select: { id: true, kind: true, title: true, body: true, payload: true, readAt: true, createdAt: true },
                take: 50,
            }),
            this.prisma.notification.count({ where: { userId, readAt: null } }),
        ]);
        return { count: rows.length, unreadCount: unread, notifications: rows };
    }

    async markRead(userId: string, id: string) {
        const res = await this.prisma.notification.updateMany({
            where: { id, userId, readAt: null },
            data: { readAt: new Date() },
        });
        return { updated: res.count };
    }

    async markAllRead(userId: string) {
        const res = await this.prisma.notification.updateMany({
            where: { userId, readAt: null },
            data: { readAt: new Date() },
        });
        return { updated: res.count };
    }
}
