import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { MarketService } from './market.service';
import { CreateProductDto, CreateShopDto, UpdateProductDto, UpdateShopDto } from './dto/shop.dto';

// المسارات العامة: دليل المحلات والبحث — من غير تسجيل دخول
@Controller()
export class MarketPublicController {
    constructor(private readonly market: MarketService) {}

    @Get('shops')
    list(
        @Query('q') q?: string,
        @Query('category') category?: string,
        @Query('area') area?: string,
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        return this.market.listShops({ q, category, area, page: Number(page) || 1, limit: Number(limit) || 20 });
    }

    // لازم يكون قبل shops/:idOrSlug
    @Get('shops/categories')
    categories() {
        return this.market.categories();
    }

    @Get('shops/:idOrSlug')
    one(@Param('idOrSlug') idOrSlug: string, @CurrentUser() user?: AuthUser) {
        return this.market.shopPage(idOrSlug, user);
    }

    // بحث في منتجات كل المحلات المعتمدة
    @Get('market/products')
    products(
        @Query('q') q?: string,
        @Query('category') category?: string,
        @Query('area') area?: string,
        @Query('shop') shop?: string,
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        return this.market.listProducts({ q, category, area, shop, page: Number(page) || 1, limit: Number(limit) || 20 });
    }
}

// إدارة صاحب المحل
@Controller('market')
@UseGuards(JwtAuthGuard)
export class MarketOwnerController {
    constructor(private readonly market: MarketService) {}

    @Post('shops')
    create(@CurrentUser() user: AuthUser, @Body() dto: CreateShopDto) {
        return this.market.createShop(user, dto);
    }

    @Get('my-shops')
    mine(@CurrentUser() user: AuthUser) {
        return this.market.myShops(user);
    }

    @Patch('shops/:id')
    update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateShopDto) {
        return this.market.updateShop(user, id, dto);
    }

    @Get('shops/:id/products')
    products(@CurrentUser() user: AuthUser, @Param('id') id: string) {
        return this.market.shopProducts(user, id);
    }

    @Post('shops/:id/products')
    addProduct(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateProductDto) {
        return this.market.createProduct(user, id, dto);
    }

    @Patch('shops/:id/products/:productId')
    editProduct(
        @CurrentUser() user: AuthUser,
        @Param('id') id: string,
        @Param('productId') productId: string,
        @Body() dto: UpdateProductDto,
    ) {
        return this.market.updateProduct(user, id, productId, dto);
    }

    @Delete('shops/:id/products/:productId')
    removeProduct(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('productId') productId: string) {
        return this.market.deleteProduct(user, id, productId);
    }
}
