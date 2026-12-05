import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(PrismaService.name);

    async onModuleInit() {
        try {
            await this.$connect();
            this.logger.log('Connected to PostgreSQL');
        } catch {
            this.logger.warn('PostgreSQL is not reachable yet; the API stays up and /health reports db: down');
        }
    }

    async onModuleDestroy() {
        await this.$disconnect();
    }

    async ping(): Promise<boolean> {
        try {
            await this.$queryRaw`SELECT 1`;
            return true;
        } catch {
            return false;
        }
    }
}
