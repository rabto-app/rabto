import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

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
    @IsIn(['CUSTOMER', 'PROVIDER'], { message: 'نوع الحساب لازم يكون CUSTOMER أو PROVIDER' })
    role?: 'CUSTOMER' | 'PROVIDER';
}
