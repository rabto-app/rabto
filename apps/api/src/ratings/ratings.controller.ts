import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateRatingDto } from './dto/create-rating.dto';
import { RatingsService } from './ratings.service';

@Controller()
export class RatingsController {
    constructor(private readonly ratings: RatingsService) {}

    // العميل يقيّم بعد ما الشغل يخلص
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(Role.CUSTOMER)
    @Post('requests/:id/rating')
    create(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateRatingDto) {
        return this.ratings.create(user, id, dto);
    }

    // تقييمات الصنايعي — عام
    @Get('providers/:id/ratings')
    forProvider(@Param('id') id: string) {
        return this.ratings.forProvider(id);
    }
}
