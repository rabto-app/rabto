import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateProviderProfileDto {
    @IsOptional() @IsString() @MaxLength(600) bio?: string;
    @IsOptional() @IsString() @MaxLength(120) workshopName?: string;
    @IsOptional() @IsString() @MaxLength(200) workingHours?: string;
    @IsOptional() @IsString() @MaxLength(120) areaText?: string;
    @IsOptional() @IsIn(['FIXED', 'INSPECTION']) priceMode?: 'FIXED' | 'INSPECTION';
    @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @IsString({ each: true }) tradeSlugs?: string[];
    @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsString({ each: true }) areaSlugs?: string[];
}
