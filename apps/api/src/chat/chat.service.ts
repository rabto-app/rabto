import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { isUuid } from '../common/utils/uuid';

type Access = {
    request: { id: string; code: string; status: string; customerId: string; assignedProviderId: string | null };
    as: 'CUSTOMER' | 'PROVIDER' | 'ADMIN';
};

@Injectable()
export class ChatService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly notifications: NotificationsService,
    ) {}

    // الشات جوه الطلب: العميل صاحبه، أو الصنايعي اللي الطلب اتوجه له، أو المدير للاطلاع
    private async access(user: AuthUser, requestId: string): Promise<Access> {
        if (!isUuid(requestId)) throw new NotFoundException('الطلب مش موجود');
        const request = await this.prisma.request.findUnique({
            where: { id: requestId },
            select: { id: true, code: true, status: true, customerId: true, assignedProviderId: true },
        });
        if (!request) throw new NotFoundException('الطلب مش موجود');

        if (user.role === 'ADMIN') return { request, as: 'ADMIN' };
        if (request.customerId === user.id) return { request, as: 'CUSTOMER' };

        if (user.role === 'PROVIDER') {
            const profile = await this.prisma.providerProfile.findUnique({
                where: { userId: user.id },
                select: { id: true },
            });
            if (profile) {
                const assignment = await this.prisma.requestAssignment.findFirst({
                    where: { requestId: request.id, providerId: profile.id },
                    select: { id: true },
                });
                if (assignment) return { request, as: 'PROVIDER' };
            }
        }
        throw new NotFoundException('الطلب مش موجود');
    }

    async list(user: AuthUser, requestId: string, since?: string) {
        const { request } = await this.access(user, requestId);
        const where: any = { requestId: request.id };
        if (since) {
            const d = new Date(since);
            if (!Number.isNaN(d.getTime())) where.sentAt = { gt: d };
        }
        const messages = await this.prisma.message.findMany({
            where,
            orderBy: { sentAt: 'asc' },
            select: {
                id: true,
                body: true,
                sentAt: true,
                readAt: true,
                sender: { select: { id: true, name: true, role: true } },
            },
            take: 200,
        });
        return {
            requestId: request.id,
            code: request.code,
            count: messages.length,
            messages,
        };
    }

    async send(user: AuthUser, requestId: string, body: string) {
        const { request, as } = await this.access(user, requestId);
        if (as === 'ADMIN') throw new ForbiddenException('المدير بيقرا الشات بس ومش بيبعت رسايل');
        if (request.status === 'CANCELLED') throw new ConflictException('الطلب ملغي — الشات مقفول');

        const text = body.trim();
        if (!text) throw new ConflictException('الرسالة فاضية');

        const message = await this.prisma.message.create({
            data: { requestId: request.id, senderId: user.id, body: text },
            select: { id: true, body: true, sentAt: true },
        });

        // العميل بيبلغ اللي مستلم الطلب، ولو محدش استلمه بعد بيبلغ كل اللي الطلب مفتوح عندهم
        let targets: string[] = [];
        if (as === 'CUSTOMER') {
            if (request.assignedProviderId) {
                targets = [request.assignedProviderId];
            } else {
                const open = await this.prisma.requestAssignment.findMany({
                    where: { requestId: request.id, status: 'OFFERED' },
                    select: { provider: { select: { userId: true } } },
                });
                targets = open.map((a) => a.provider.userId);
            }
        } else {
            targets = [request.customerId];
        }
        for (const target of targets) {
            await this.notifications.push(
                target,
                'message.received',
                as === 'CUSTOMER' ? 'رسالة من العميل' : 'رسالة من الصنايعي',
                `${user.name}: ${text.length > 80 ? text.slice(0, 80) + '…' : text}`,
                { requestId: request.id, messageId: message.id },
            );
        }
        return message;
    }

    // تعليم رسايل الطرف التاني إنها اتقرأت
    async markRead(user: AuthUser, requestId: string) {
        const { request } = await this.access(user, requestId);
        const res = await this.prisma.message.updateMany({
            where: { requestId: request.id, readAt: null, NOT: { senderId: user.id } },
            data: { readAt: new Date() },
        });
        return { updated: res.count };
    }
}
