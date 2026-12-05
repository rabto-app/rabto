import { IsOptional, IsString, MaxLength } from 'class-validator';

export class DeclineDto {
    @IsOptional() @IsString() @MaxLength(300) reason?: string;
}
