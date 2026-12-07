import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CancelDto } from './dto/cancel.dto';
import { CreateOfferDto } from './dto/create-offer.dto';
import { CreateRequestDto } from './dto/create-request.dto';
import { DeclineDto } from './dto/decline.dto';
import { RequestsService } from './requests.service';

@Controller('requests')
@UseGuards(JwtAuthGuard, RolesGuard)
export class RequestsController {
    constructor(private readonly requests: RequestsService) {}

    // العميل يطلب خدمة — الخادم بيوجهها لصنايعي واحد بس
    @Roles(Role.CUSTOMER)
    @Post()
    create(@CurrentUser() user: AuthUser, @Body() dto: CreateRequestDto) {
        return this.requests.create(user, dto);
    }

    // طلباتي: العميل بيشوف طلباته، والصنايعي بيشوف اللي اتوجهت له
    @Roles(Role.CUSTOMER, Role.PROVIDER)
    @Get('me')
    mine(@CurrentUser() user: AuthUser) {
        return this.requests.listMine(user);
    }

    @Roles(Role.CUSTOMER, Role.PROVIDER, Role.ADMIN)
    @Get(':id')
    one(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        return this.requests.detail(id, user);
    }

    @Roles(Role.CUSTOMER, Role.PROVIDER)
    @Get(':id/offers')
    offers(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        return this.requests.listOffers(user, id);
    }

    // الصنايعي المخصص بس هو اللي يقدر يعرض سعر
    @Roles(Role.PROVIDER)
    @Post(':id/offers')
    offer(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateOfferDto) {
        return this.requests.createOffer(user, id, dto);
    }

    // الاستلام المباشر: أول صنايعي يستلم الطلب بياخده بسعر الكشف
    @Roles(Role.PROVIDER)
    @Post(':id/claim')
    claim(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        return this.requests.claim(user, id);
    }

    @Roles(Role.PROVIDER)
    @Post(':id/decline')
    decline(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: DeclineDto) {
        return this.requests.decline(user, id, dto);
    }

    @Roles(Role.CUSTOMER)
    @Post(':id/offers/:offerId/accept')
    accept(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('offerId') offerId: string) {
        return this.requests.acceptOffer(user, id, offerId);
    }

    // حالات التنفيذ: الصنايعي المخصص بس هو اللي بيحركها
    @Roles(Role.PROVIDER)
    @Post(':id/on-way')
    onWay(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        return this.requests.onWay(user, id);
    }

    @Roles(Role.PROVIDER)
    @Post(':id/working')
    working(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        return this.requests.working(user, id);
    }

    @Roles(Role.PROVIDER)
    @Post(':id/done')
    done(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        return this.requests.done(user, id);
    }

    @Roles(Role.CUSTOMER)
    @Post(':id/cancel')
    cancel(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CancelDto) {
        return this.requests.cancel(user, id, dto);
    }
}
