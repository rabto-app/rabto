import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';

class CreateTradeDto {
    @IsString() @MinLength(2) slug!: string;
    @IsString() @MinLength(2) nameAr!: string;
    @IsOptional() @IsString() shortAr?: string;
}

class CreateAreaDto {
    @IsString() @MinLength(2) slug!: string;
    @IsString() @MinLength(2) nameAr!: string;
    @IsOptional() @IsString() centerAr?: string;
    @IsOptional() @IsString() governorateAr?: string;
}

@Controller()
export class CatalogController {
    constructor(private readonly prisma: PrismaService) {}

    // عام: التخصصات المتاحة
    @Get('trades')
    trades() {
        return this.prisma.trade.findMany({
            where: { active: true, deletedAt: null },
            select: { id: true, slug: true, nameAr: true, shortAr: true },
            orderBy: { createdAt: 'asc' },
        });
    }

    // عام: المناطق المتاحة
    @Get('areas')
    areas() {
        return this.prisma.area.findMany({
            where: { active: true, deletedAt: null },
            select: { id: true, slug: true, nameAr: true, centerAr: true, governorateAr: true },
            orderBy: { createdAt: 'asc' },
        });
    }

    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(Role.ADMIN)
    @Post('admin/trades')
    createTrade(@Body() dto: CreateTradeDto) {
        return this.prisma.trade.create({ data: { slug: dto.slug, nameAr: dto.nameAr, shortAr: dto.shortAr } });
    }

    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(Role.ADMIN)
    @Post('admin/areas')
    createArea(@Body() dto: CreateAreaDto) {
        return this.prisma.area.create({
            data: { slug: dto.slug, nameAr: dto.nameAr, centerAr: dto.centerAr, governorateAr: dto.governorateAr },
        });
    }
}
