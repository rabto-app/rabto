import { IsOptional, IsString } from 'class-validator';

export class LoginDto {
    // موبايل أو إيميل
    @IsOptional() @IsString() identifier?: string;
    // قديم: لسه مقبول عشان أي عميل قديم
    @IsOptional() @IsString() email?: string;

    @IsString()
    password!: string;
}
