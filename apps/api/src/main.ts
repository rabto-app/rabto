import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
    const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.enableCors({ origin: true });
    const port = Number(process.env.PORT || 3000);
    await app.listen(port, '0.0.0.0');
    console.log('RABTO API listening on http://localhost:' + port + '/api/v1');
}

bootstrap();
