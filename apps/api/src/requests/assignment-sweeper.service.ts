import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RequestsService } from './requests.service';

const SWEEP_INTERVAL_SECONDS = Number(process.env.SWEEP_INTERVAL_SECONDS ?? 30);

/**
 * مهمة دورية: أي عرض سعر فاتت مهلته (expiresAt) بيتقفل EXPIRED،
 * والطلب بيتوجه تلقائيًا لصنايعي واحد تاني، ولو مفيش حد بيفضل مستني.
 */
@Injectable()
export class AssignmentSweeperService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger('Sweeper');
    private timer?: NodeJS.Timeout;
    private running = false;

    constructor(
        private readonly prisma: PrismaService,
        private readonly requests: RequestsService,
        private readonly notifications: NotificationsService,
    ) {}

    onModuleInit() {
        if (SWEEP_INTERVAL_SECONDS <= 0) {
            this.logger.warn('التقفيل التلقائي للعروض متوقف (SWEEP_INTERVAL_SECONDS=0)');
            return;
        }
        this.timer = setInterval(() => {
            this.runOnce().catch((e) => this.logger.error('sweep failed: ' + e.message));
        }, SWEEP_INTERVAL_SECONDS * 1000);
        this.logger.log(`التقفيل التلقائي شغال كل ${SWEEP_INTERVAL_SECONDS} ثانية`);
    }

    onModuleDestroy() {
        if (this.timer) clearInterval(this.timer);
    }

    // بتتنادى كمان يدويًا من مسار الإدارة عشان الاختبار والتشغيل اليدوي
    async runOnce() {
        if (this.running) return { skipped: true, expired: 0, rerouted: 0 };
        this.running = true;
        try {
            const now = new Date();
            const stale = await this.prisma.requestAssignment.findMany({
                where: { status: 'OFFERED', expiresAt: { lte: now } },
                select: {
                    id: true,
                    requestId: true,
                    provider: { select: { userId: true } },
                    request: { select: { code: true, status: true } },
                },
                take: 100,
            });

            let expired = 0;
            let rerouted = 0;
            for (const a of stale) {
                await this.prisma.$transaction([
                    this.prisma.requestAssignment.update({
                        where: { id: a.id },
                        data: { status: 'EXPIRED', respondedAt: now, reason: 'انتهت مهلة العرض' },
                    }),
                    this.prisma.request.update({
                        where: { id: a.requestId },
                        data: { assignedProviderId: null, reroutes: { increment: 1 } },
                    }),
                ]);
                expired++;
                await this.notifications.push(
                    a.provider.userId,
                    'assignment.expired',
                    'مهلة العرض خلصت',
                    `الطلب ${a.request.code} قفل عندك لأن ماردتش في الوقت.`,
                    { requestId: a.requestId, code: a.request.code },
                );

                const routing = await this.requests.afterAssignmentClosed(a.requestId);
                if (routing.matched) rerouted++;
            }

            // طلبات لسه بتدور ومفيش حد مستني ردها: بنحاول نبعت تاني لأي صنايعي اتاح أو اتضاف بعد كده
            const orphans = await this.prisma.request.findMany({
                where: { status: 'SEARCHING', assignments: { none: { status: 'OFFERED' } } },
                select: { id: true },
                orderBy: { createdAt: 'asc' },
                take: 50,
            });
            for (const o of orphans) {
                const routing = await this.requests.afterAssignmentClosed(o.id);
                if (routing.matched) rerouted++;
            }

            if (expired > 0 || orphans.length > 0) {
                this.logger.log(`sweep: ${expired} عرض منتهي، ${rerouted} اتعاد توجيههم، ${orphans.length} طلب مفتوح`);
            }
            return { skipped: false, expired, rerouted };
        } finally {
            this.running = false;
        }
    }
}
