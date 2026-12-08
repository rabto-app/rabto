import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class UpdateProviderProfileDto {
    @IsOptional() @IsString() @MaxLength(600) bio?: string;
    @IsOptional() @IsString() @MaxLength(120) workshopName?: string;
    @IsOptional() @IsString() @MaxLength(200) workingHours?: string;
    @IsOptional() @IsString() @MaxLength(120) areaText?: string;
    @IsOptional() @IsIn(['FIXED', 'INSPECTION']) priceMode?: 'FIXED' | 'INSPECTION';
    // سعر الكشف بالقرش (5000 = 50 جنيه)
    @IsOptional() @IsInt() @Min(0) @Max(1000000) visitPrice?: number;
    // متاح للشغل؟ لو false الطلبات الجديدة مش بتوصله
    @IsOptional() @IsBoolean() available?: boolean;
    @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @IsString({ each: true }) tradeSlugs?: string[];
    @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsString({ each: true }) areaSlugs?: string[];
}
