import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PushService } from './push.service';

@Controller('push')
export class PushController {
    constructor(private readonly push: PushService) {}

    // عام: المفتاح اللي التطبيق بيستخدمه في الاشتراك
    @Get('public-key')
    key() {
        return { publicKey: this.push.publicKey, enabled: !!this.push.publicKey };
    }

    @UseGuards(JwtAuthGuard)
    @Post('subscribe')
    subscribe(@CurrentUser() user: AuthUser, @Body() body: any, @Req() req: any) {
        return this.push.subscribe(user.id, body, req.headers?.['user-agent']);
    }

    @UseGuards(JwtAuthGuard)
    @Post('unsubscribe')
    unsubscribe(@Body() body: any) {
        return this.push.unsubscribe(body?.endpoint);
    }
}
