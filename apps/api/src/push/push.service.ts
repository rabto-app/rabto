import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as webpush from 'web-push';

/**
 * إشعارات الموبايل عبر Web Push — من غير أي خدمة مدفوعة.
 * مفاتيح VAPID بتتولد مرة واحدة على السيرفر وبتتخزن في قاعدة البيانات،
 * فمفيش حاجة تتحط في الإعدادات بإيد ومفيش مفتاح بيضيع بين النسخ.
 */
@Injectable()
export class PushService implements OnModuleInit {
    private readonly logger = new Logger('Push');
    private ready = false;
    publicKey = '';

    constructor(private readonly prisma: PrismaService) {}

    async onModuleInit() {
        try {
            let pub = process.env.VAPID_PUBLIC_KEY;
            let priv = process.env.VAPID_PRIVATE_KEY;
            if (!pub || !priv) {
                const saved = await this.prisma.appSetting.findMany({ where: { key: { in: ['vapid_public', 'vapid_private'] } } });
                const map = Object.fromEntries(saved.map((r) => [r.key, r.value]));
                pub = map.vapid_public;
                priv = map.vapid_private;
                if (!pub || !priv) {
                    const keys = webpush.generateVAPIDKeys();
                    pub = keys.publicKey;
                    priv = keys.privateKey;
                    await this.prisma.appSetting.upsert({ where: { key: 'vapid_public' }, update: { value: pub }, create: { key: 'vapid_public', value: pub } });
                    await this.prisma.appSetting.upsert({ where: { key: 'vapid_private' }, update: { value: priv }, create: { key: 'vapid_private', value: priv } });
                    this.logger.log('VAPID keys generated and stored');
                }
            }
            webpush.setVapidDetails('mailto:admin@rabto.local', pub!, priv!);
            this.publicKey = pub!;
            this.ready = true;
        } catch (e) {
            this.logger.error('push init failed: ' + (e as Error).message);
        }
    }

    async subscribe(userId: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent?: string) {
        if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return { ok: false };
        await this.prisma.pushSubscription.upsert({
            where: { endpoint: sub.endpoint },
            update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent },
            create: { userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent },
        });
        return { ok: true };
    }

    async unsubscribe(endpoint: string) {
        await this.prisma.pushSubscription.deleteMany({ where: { endpoint } });
        return { ok: true };
    }

    // بيتبعت لكل أجهزة المستخدم. الاشتراك الميت بيتشال لوحده.
    async sendToUser(userId: string, title: string, body: string, url?: string, tag?: string) {
        if (!this.ready) return { sent: 0 };
        const subs = await this.prisma.pushSubscription.findMany({ where: { userId } });
        let sent = 0;
        for (const s of subs) {
            try {
                await webpush.sendNotification(
                    { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
                    JSON.stringify({ title, body, url: url || '/app/', tag: tag || 'rabto' }),
                    { TTL: 3600 },
                );
                sent++;
                await this.prisma.pushSubscription.update({ where: { id: s.id }, data: { lastOkAt: new Date() } }).catch(() => {});
            } catch (e: any) {
                if (e?.statusCode === 404 || e?.statusCode === 410) {
                    await this.prisma.pushSubscription.deleteMany({ where: { id: s.id } }).catch(() => {});
                } else {
                    this.logger.warn(`push failed ${e?.statusCode || ''} ${e?.message || ''}`);
                }
            }
        }
        return { sent };
    }
}
