import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminController } from './admin.controller';
import { RequestsModule } from '../requests/requests.module';

@Module({
    imports: [AuthModule, RequestsModule],
    controllers: [AdminController],
})
export class AdminModule {}
