import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
    // الإيميل اختياري. الموبايل هو الأساس.
    @IsOptional()
    @IsEmail({}, { message: 'اكتب إيميل صحيح أو سيبه فاضي' })
    email?: string;

    @IsString()
    @MinLength(8, { message: 'كلمة السر لازم 8 حروف على الأقل' })
    @MaxLength(72)
    password!: string;

    @IsString()
    @MinLength(2)
    @MaxLength(80)
    name!: string;

    @IsString({ message: 'رقم الموبايل مطلوب' })
    @MaxLength(30)
    phone!: string;

    @IsOptional()
    @IsIn(['CUSTOMER', 'PROVIDER', 'SHOP_OWNER'], { message: 'نوع الحساب غير صحيح' })
    role?: 'CUSTOMER' | 'PROVIDER' | 'SHOP_OWNER';

    // صنايعي
    @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) tradeSlugs?: string[];
    @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) areaSlugs?: string[];
    @IsOptional() @IsString() @MaxLength(120) workshopName?: string;

    // محل
    @IsOptional() @IsString() @MaxLength(120) shopName?: string;
    @IsOptional() @IsString() @MaxLength(60) shopCategory?: string;
    @IsOptional() @IsString() @MaxLength(40) shopAreaSlug?: string;

    // مواعيد الشغل (للصنايعي أو المحل)
    @IsOptional() @IsString() @MaxLength(200) workingHours?: string;
}
