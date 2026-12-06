import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { AppModule } from './app.module';

async function bootstrap() {
    const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn', 'log'] });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.enableCors({ origin: true });
    // لوحة الإدارة: ملفات ثابتة من apps/api/public/admin (الواجهة بتحادث نفس الـ API)
    app.useStaticAssets(join(__dirname, '..', 'public', 'admin'), { prefix: '/admin', index: 'index.html' });
    // تطبيق الموبايل (عميل + صنايعي) على نفس الخادم
    app.useStaticAssets(join(__dirname, '..', 'public', 'app'), { prefix: '/app', index: 'index.html' });
    const port = Number(process.env.PORT || 3000);
    await app.listen(port, '0.0.0.0');
    console.log('RABTO API listening on http://localhost:' + port + '/api/v1');
}

bootstrap();
