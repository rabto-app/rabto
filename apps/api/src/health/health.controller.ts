import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Controller('health')
export class HealthController {
    constructor(private readonly prisma: PrismaService) {}

    @Get()
    async check() {
        const db = (await this.prisma.ping()) ? 'up' : 'down';
        return {
            status: 'ok',
            service: 'rabto-api',
            version: '0.1.0',
            phase: 'phase-4-notifications',
            db,
            uptimeSeconds: Math.round(process.uptime()),
            time: new Date().toISOString(),
        };
    }
}
