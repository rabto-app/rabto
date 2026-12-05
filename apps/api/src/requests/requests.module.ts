import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RequestsController } from './requests.controller';
import { AssignmentSweeperService } from './assignment-sweeper.service';
import { RequestsService } from './requests.service';

@Module({
    imports: [AuthModule, NotificationsModule],
    controllers: [RequestsController],
    providers: [RequestsService, AssignmentSweeperService],
    exports: [RequestsService, AssignmentSweeperService],
})
export class RequestsModule {}
