import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ArrayUnique, IsArray, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Perm, PermissionsGuard } from '../common/permissions';
import { AdminService } from './admin.service';

class SuspendDto {
    @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

class PermissionsDto {
    @IsArray() @ArrayUnique() @IsString({ each: true }) permissions!: string[];
}

class CreateStaffDto {
    @IsEmail() email!: string;
    @IsString() @MinLength(2) @MaxLength(80) name!: string;
    @IsString() @MinLength(8) @MaxLength(72) password!: string;
    @IsOptional() @IsArray() @ArrayUnique() @IsString({ each: true }) permissions?: string[];
}

/** إدارة الحسابات والموظفين — الحسابات لأي حساب عنده users.manage، والموظفين للمدير الأساسي بس */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Roles(Role.ADMIN, Role.STAFF)
export class AdminUsersController {
    constructor(private readonly admin: AdminService) {}

    @Perm('users.manage')
    @Get('accounts')
    accounts(
        @Query('role') role?: string,
        @Query('status') status?: string,
        @Query('q') q?: string,
        @Query('page') page?: string,
    ) {
        return this.admin.accounts({ role, status, q, page: Number(page) || 1 });
    }

    @Perm('users.manage')
    @Post('accounts/:id/suspend')
    suspend(@Param('id') id: string, @Body() dto: SuspendDto, @CurrentUser() user: AuthUser, @Req() req: any) {
        return this.admin.suspendUser(user, id, dto.reason, req);
    }

    @Perm('users.manage')
    @Post('accounts/:id/reactivate')
    reactivate(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: any) {
        return this.admin.reactivateUser(user, id, req);
    }

    // ===== الموظفين: المدير الأساسي بس (عشان محدش يقدر يزوّد صلاحيات نفسه) =====
    @Roles(Role.ADMIN)
    @Get('staff')
    staff() {
        return this.admin.staff();
    }

    @Roles(Role.ADMIN)
    @Post('staff')
    createStaff(@Body() dto: CreateStaffDto, @CurrentUser() user: AuthUser, @Req() req: any) {
        return this.admin.createStaff(user, dto, req);
    }

    @Roles(Role.ADMIN)
    @Patch('staff/:id/permissions')
    updatePermissions(@Param('id') id: string, @Body() dto: PermissionsDto, @CurrentUser() user: AuthUser, @Req() req: any) {
        return this.admin.updateStaffPermissions(user, id, dto.permissions, req);
    }

    @Roles(Role.ADMIN)
    @Delete('staff/:id')
    deactivate(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: any) {
        return this.admin.deactivateStaff(user, id, req);
    }
}
