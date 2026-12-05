import { Body, Controller, Get, NotFoundException, Param, Put, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { isUuid } from '../common/utils/uuid';
import { UpdateProviderProfileDto } from './dto/update-profile.dto';
import { ProvidersService } from './providers.service';

@Controller('providers')
export class ProvidersController {
    constructor(private readonly providers: ProvidersService) {}

    @Get()
    search(@Query('trade') trade?: string, @Query('area') area?: string) {
        return this.providers.search({ tradeSlug: trade, areaSlug: area });
    }

    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(Role.PROVIDER)
    @Get('me')
    me(@CurrentUser() user: AuthUser) {
        return this.providers.me(user.id);
    }

    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(Role.PROVIDER)
    @Put('me')
    update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProviderProfileDto) {
        return this.providers.updateMine(user.id, dto);
    }

    @Get(':id')
    one(@Param('id') id: string) {
        if (!isUuid(id)) throw new NotFoundException('الصنايعي مش موجود أو لسه مش معتمد');
        return this.providers.publicProfile(id);
    }
}
