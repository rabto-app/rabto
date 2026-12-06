import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { AppModule } from './app.module';

async function bootstrap() {
    const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn', 'log'] });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.enableCors({ origin: true });
    // لوحة الإدارة: ملفات ثابتة من apps/api/public/admin (الواجهة بتحادث نفس الـ API)
    app.useStaticAssets(join(__dirname, '..', 'public', 'admin'), { prefix: '/admin', index: 'index.html' });
    // نسخة الـ service worker بتتولد من محتوى ملفات التطبيق — أي تعديل بيغيّرها لوحده
    const appDir = join(__dirname, '..', 'public', 'app');
    // أي ملف من ملفات الهيكل أو الأيقونات بيتغيّر = نسخة جديدة للـ service worker، من غير أي رقم يدوي
    const versionFiles = [
        'app.js', 'app.css', 'index.html', 'manifest.webmanifest',
        'icon.svg', 'icon-192.png', 'icon-512.png',
        'icon-192-maskable.png', 'icon-512-maskable.png', 'apple-touch-icon.png',
    ];
    const versionHash = createHash('sha1');
    for (const f of versionFiles) versionHash.update(readFileSync(join(appDir, f)));
    const swVersion = versionHash.digest('hex').slice(0, 10);
    app.getHttpAdapter().get('/app/sw.js', (_req: any, res: any) => {
        const tpl = readFileSync(join(appDir, 'sw.js'), 'utf8');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        res.send(tpl.replace('__SW_VERSION__', swVersion));
    });
    // تطبيق الموبايل (عميل + صنايعي) على نفس الخادم
    app.useStaticAssets(join(__dirname, '..', 'public', 'app'), { prefix: '/app', index: 'index.html' });
    const port = Number(process.env.PORT || 3000);
    await app.listen(port, '0.0.0.0');
    console.log('RABTO API listening on http://localhost:' + port + '/api/v1');
}

bootstrap();
