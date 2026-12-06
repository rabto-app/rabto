import { Module } from '@nestjs/common';
import { ComplaintsController } from './complaints.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuthModule } from '../auth/auth.module';

@Module({
    imports: [AuthModule, NotificationsModule],
    controllers: [ComplaintsController],
})
export class ComplaintsModule {}
