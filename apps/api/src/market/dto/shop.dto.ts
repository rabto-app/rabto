import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CreateShopDto {
    @IsString() @MinLength(2, { message: 'اسم المحل قصير أوي' }) @MaxLength(120) nameAr!: string;

    @IsString() @MinLength(2, { message: 'اكتب نوع المحل' }) @MaxLength(60) category!: string;

    @IsOptional() @IsString() @MaxLength(600) descriptionAr?: string;
    @IsOptional() @IsString() @MaxLength(30) phone?: string;
    @IsOptional() @IsString() @MaxLength(40) areaSlug?: string;
    @IsOptional() @IsString() @MaxLength(200) workingHours?: string;
    @IsOptional() @IsString() @MaxLength(120) areaText?: string;
    @IsOptional() @IsString() @MaxLength(300) logoUrl?: string;
}

export class UpdateShopDto {
    @IsOptional() @IsString() @MinLength(2) @MaxLength(120) nameAr?: string;
    @IsOptional() @IsString() @MinLength(2) @MaxLength(60) category?: string;
    @IsOptional() @IsString() @MaxLength(600) descriptionAr?: string;
    @IsOptional() @IsString() @MaxLength(30) phone?: string;
    @IsOptional() @IsString() @MaxLength(40) areaSlug?: string;
    @IsOptional() @IsString() @MaxLength(200) workingHours?: string;
    @IsOptional() @IsString() @MaxLength(120) areaText?: string;
    @IsOptional() @IsString() @MaxLength(300) logoUrl?: string;
    @IsOptional() @IsBoolean() isOpen?: boolean;
}

export class CreateProductDto {
    @IsString() @MinLength(2, { message: 'اسم المنتج قصير أوي' }) @MaxLength(120) nameAr!: string;

    // السعر بالجنيه الكاملة (مش قروش) — 250 يعني 250 جنيه
    @IsInt({ message: 'السعر لازم يكون رقم صحيح بالجنيه' })
    @Min(1, { message: 'السعر لازم يكون أكبر من صفر' })
    @Max(1000000, { message: 'السعر كبير أوي' })
    priceEgp!: number;

    @IsOptional() @IsString() @MaxLength(40) unit?: string;
    @IsOptional() @IsString() @MaxLength(600) descriptionAr?: string;
    @IsOptional() @IsString() @MaxLength(300) imageUrl?: string;
}

export class UpdateProductDto {
    @IsOptional() @IsString() @MinLength(2) @MaxLength(120) nameAr?: string;
    @IsOptional() @IsInt() @Min(1) @Max(1000000) priceEgp?: number;
    @IsOptional() @IsString() @MaxLength(40) unit?: string;
    @IsOptional() @IsString() @MaxLength(600) descriptionAr?: string;
    @IsOptional() @IsString() @MaxLength(300) imageUrl?: string;
    @IsOptional() @IsBoolean() active?: boolean;
}
