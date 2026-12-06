import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminUsersController } from './admin-users.controller';
import { AdminService } from './admin.service';
import { MarketModule } from '../market/market.module';
import { RequestsModule } from '../requests/requests.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuthModule } from '../auth/auth.module';

@Module({
    imports: [AuthModule, MarketModule, RequestsModule, NotificationsModule],
    controllers: [AdminController, AdminUsersController],
    providers: [AdminService],
    exports: [AdminService],
})
export class AdminModule {}
