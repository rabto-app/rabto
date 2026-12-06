import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { MarketOwnerController, MarketPublicController } from './market.controller';
import { MarketService } from './market.service';

@Module({
    imports: [AuthModule, NotificationsModule],
    controllers: [MarketPublicController, MarketOwnerController],
    providers: [MarketService],
    exports: [MarketService],
})
export class MarketModule {}
