import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ChatService } from './chat.service';
import { SendMessageDto } from './dto/send-message.dto';

@Controller('requests/:id/messages')
@UseGuards(JwtAuthGuard)
export class ChatController {
    constructor(private readonly chat: ChatService) {}

    @Get()
    list(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query('since') since?: string) {
        return this.chat.list(user, id, since);
    }

    @Post()
    send(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SendMessageDto) {
        return this.chat.send(user, id, dto.body);
    }

    @Post('read')
    read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        return this.chat.markRead(user, id);
    }
}
