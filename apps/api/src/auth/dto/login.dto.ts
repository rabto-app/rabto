import { IsEmail, IsString } from 'class-validator';

export class LoginDto {
    @IsEmail({}, { message: 'اكتب إيميل صحيح' })
    email!: string;

    @IsString()
    password!: string;
}
