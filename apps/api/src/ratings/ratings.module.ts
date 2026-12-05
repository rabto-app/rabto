import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RatingsController } from './ratings.controller';
import { RatingsService } from './ratings.service';

@Module({
    imports: [AuthModule, NotificationsModule],
    controllers: [RatingsController],
    providers: [RatingsService],
})
export class RatingsModule {}
