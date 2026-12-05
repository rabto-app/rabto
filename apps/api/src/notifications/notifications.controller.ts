import { Controller, Get, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { isUuid } from '../common/utils/uuid';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
    constructor(private readonly notifications: NotificationsService) {}

    @Get()
    list(@CurrentUser() user: AuthUser, @Query('unread') unread?: string) {
        return this.notifications.list(user.id, unread === '1' || unread === 'true');
    }

    @Post('read-all')
    readAll(@CurrentUser() user: AuthUser) {
        return this.notifications.markAllRead(user.id);
    }

    @Post(':id/read')
    read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        if (!isUuid(id)) throw new NotFoundException('الإشعار مش موجود');
        return this.notifications.markRead(user.id, id);
    }
}
