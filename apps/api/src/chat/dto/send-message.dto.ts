import { IsString, MaxLength, MinLength } from 'class-validator';

export class SendMessageDto {
    @IsString() @MinLength(1, { message: 'الرسالة فاضية' }) @MaxLength(1000, { message: 'الرسالة طويلة أوي' })
    body!: string;
}
