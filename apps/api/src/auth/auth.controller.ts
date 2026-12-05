import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';

function meta(req: any) {
    return { ip: req.ip, userAgent: req.headers?.['user-agent'] };
}

@Controller('auth')
export class AuthController {
    constructor(private readonly auth: AuthService, private readonly prisma: PrismaService) {}

    @Post('register')
    register(@Body() dto: RegisterDto, @Req() req: any) {
        return this.auth.register(dto, meta(req));
    }

    @Post('login')
    @HttpCode(HttpStatus.OK)
    login(@Body() dto: LoginDto, @Req() req: any) {
        return this.auth.login(dto, meta(req));
    }

    @Post('refresh')
    @HttpCode(HttpStatus.OK)
    refresh(@Body() dto: RefreshDto, @Req() req: any) {
        return this.auth.refresh(dto.refreshToken, meta(req));
    }

    @Post('logout')
    @HttpCode(HttpStatus.OK)
    logout(@Body() dto: RefreshDto) {
        return this.auth.logout(dto.refreshToken);
    }

    @UseGuards(JwtAuthGuard)
    @Get('me')
    async me(@CurrentUser() user: AuthUser) {
        const db = await this.prisma.user.findUnique({
            where: { id: user.id },
            select: {
                id: true, email: true, name: true, role: true, status: true, createdAt: true,
                providerProfile: { select: { status: true, available: true, priceMode: true } },
            },
        });
        return db;
    }
}
