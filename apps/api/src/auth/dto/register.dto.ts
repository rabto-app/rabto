import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
    @IsEmail({}, { message: 'اكتب إيميل صحيح' })
    email!: string;

    @IsString()
    @MinLength(8, { message: 'كلمة السر لازم 8 حروف على الأقل' })
    @MaxLength(72)
    password!: string;

    @IsString()
    @MinLength(2)
    @MaxLength(80)
    name!: string;

    @IsOptional()
    @Matches(/^\+?[0-9]{8,15}$/, { message: 'رقم الموبايل لازم يكون أرقام بس (8 لـ 15 رقم)' })
    phone?: string;

    @IsOptional()
    @IsIn(['CUSTOMER', 'PROVIDER'], { message: 'نوع الحساب لازم يكون CUSTOMER أو PROVIDER' })
    role?: 'CUSTOMER' | 'PROVIDER';
}
