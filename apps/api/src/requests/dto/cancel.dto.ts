import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CancelDto {
    @IsOptional() @IsString() @MaxLength(300) reason?: string;
}
