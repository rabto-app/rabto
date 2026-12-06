import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminController } from './admin.controller';
import { RequestsModule } from '../requests/requests.module';
import { MarketModule } from '../market/market.module';

@Module({
    imports: [AuthModule, RequestsModule, MarketModule],
    controllers: [AdminController],
})
export class AdminModule {}
