import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateOfferDto {
    // السعر بالسنت (جنيه × 100) — 25000 = 250 جنيه
    @IsInt() @Min(1) @Max(10000000) amount!: number;

    @IsOptional() @IsString() @MaxLength(300) note?: string;

    @IsOptional() @IsInt() @Min(1) @Max(4320) etaMinutes?: number;
}
