import { BadRequestException, Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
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

    // عام: أقرب منطقة لإحداثيات الموبايل (هافرساين)
    @Get('areas/nearest')
    async nearest(@Query('lat') latRaw?: string, @Query('lon') lonRaw?: string) {
        const lat = Number(latRaw);
        const lon = Number(lonRaw);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
            throw new BadRequestException('إحداثيات غير صحيحة');
        }
        const areas = await this.prisma.area.findMany({
            where: { active: true, deletedAt: null, lat: { not: null }, lon: { not: null } },
            select: { id: true, slug: true, nameAr: true, centerAr: true, governorateAr: true, lat: true, lon: true },
        });
        if (!areas.length) return { area: null, distanceKm: null, considered: 0 };
        const toRad = (d: number) => (d * Math.PI) / 180;
        const dist = (aLat: number, aLon: number) => {
            const R = 6371;
            const dLat = toRad(aLat - lat);
            const dLon = toRad(aLon - lon);
            const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat)) * Math.cos(toRad(aLat)) * Math.sin(dLon / 2) ** 2;
            return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
        };
        const ranked = areas
            .map((a) => ({ area: a, distanceKm: Math.round(dist(a.lat as number, a.lon as number) * 10) / 10 }))
            .sort((x, y) => x.distanceKm - y.distanceKm);
        const best = ranked[0];
        return { area: best.area, distanceKm: best.distanceKm, considered: ranked.length, alternatives: ranked.slice(1, 3) };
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
