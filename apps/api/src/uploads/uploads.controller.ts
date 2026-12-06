import {
    BadRequestException,
    Controller,
    Get,
    NotFoundException,
    Param,
    Post,
    Res,
    UploadedFile,
    UseGuards,
    UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

const MAX_BYTES = 2 * 1024 * 1024; // 2 ميجا
const ALLOWED: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
};

/**
 * رفع صور المنتجات. الصور بتتخزن على قرص الخادم في مجلد uploads
 * وبيتسجل صف في جدول uploads (مالك الصورة + المفتاح + الحجم).
 * مفيش أي خدمة تخزين سحابي مدفوعة — المجلد بيتحفظ مع نسخة الاحتياطي بتاعة الخادم.
 */
@Controller('uploads')
export class UploadsController {
    private readonly dir = process.env.UPLOAD_DIR || join(process.cwd(), 'uploads');

    constructor(private readonly prisma: PrismaService) {}

    @UseGuards(JwtAuthGuard)
    @Post('product-image')
    @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTES } }))
    async uploadProductImage(@CurrentUser() user: AuthUser, @UploadedFile() file: any) {
        if (!file || !file.buffer) throw new BadRequestException('مفيش صورة في الطلب (اسم الحقل: file)');

        const ext = ALLOWED[file.mimetype];
        if (!ext) throw new BadRequestException('الصورة لازم تكون PNG أو JPG أو WEBP');
        if (file.size > MAX_BYTES) throw new BadRequestException('الصورة أكبر من 2 ميجا');

        mkdirSync(this.dir, { recursive: true });
        const key = `${randomUUID()}.${ext}`;
        writeFileSync(join(this.dir, key), file.buffer);

        await this.prisma.upload.create({
            data: {
                ownerId: user.id,
                key,
                mimeType: file.mimetype,
                byteSize: file.size,
                purpose: 'PRODUCT_IMAGE',
            },
        });

        return {
            key,
            url: `/api/v1/uploads/${key}`,
            mimeType: file.mimetype,
            byteSize: file.size,
        };
    }

    // عرض الصورة — عام، ومحمي من محاولات الخروج من المجلد
    @Get(':key')
    serve(@Param('key') key: string, @Res() res: any) {
        if (!/^[0-9a-f-]{36}\.(png|jpg|webp)$/i.test(key)) throw new NotFoundException('الصورة مش موجودة');
        const path = join(this.dir, key);
        if (!existsSync(path)) throw new NotFoundException('الصورة مش موجودة');

        const ext = key.split('.').pop()!.toLowerCase();
        const type = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
        res.setHeader('Content-Type', type);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        createReadStream(path).pipe(res);
    }
}
