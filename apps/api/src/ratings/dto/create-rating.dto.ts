import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateRatingDto {
    @IsInt() @Min(1, { message: 'التقييم من 1 لـ 5' }) @Max(5, { message: 'التقييم من 1 لـ 5' })
    stars!: number;

    @IsOptional() @IsString() @MaxLength(500) comment?: string;
}
