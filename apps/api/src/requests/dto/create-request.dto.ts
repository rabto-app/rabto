import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateRequestDto {
    @IsString() @MinLength(2) @MaxLength(40) tradeSlug!: string;
    @IsString() @MinLength(2) @MaxLength(40) areaSlug!: string;

    // لو المكان مش في القائمة (نجع أو عزبة) بيتكتب هنا
    @IsOptional() @IsString() @MaxLength(120) areaText?: string;

    // وصف المشكلة اللي العميل كتبها
    @IsString() @MinLength(5) @MaxLength(1000) note!: string;

    // مكان الخدمة: البيت، الورشة، أو مكان تاني
    @IsOptional() @IsIn(['home', 'workshop', 'other']) place?: 'home' | 'workshop' | 'other';

    // الوقت: دلوقتي أو ميعاد محدد
    @IsOptional() @IsIn(['now', 'scheduled']) timing?: 'now' | 'scheduled';
    @IsOptional() @IsString() scheduledAt?: string;
}
