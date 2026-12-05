// إنشاء حساب مدير للاختبار المحلي فقط. كلمة السر من ADMIN_SEED_PASSWORD أو تتولد عشوائيًا وتُطبع مرة واحدة.
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';

const prisma = new PrismaClient();
const email = (process.env.ADMIN_SEED_EMAIL || 'admin@rabto.local').toLowerCase();
const password = process.env.ADMIN_SEED_PASSWORD || randomBytes(9).toString('base64url');

const existing = await prisma.user.findUnique({ where: { email } });
if (existing) {
    console.log('admin exists: ' + email);
} else {
    await prisma.user.create({
        data: { email, name: 'مدير النظام', role: 'ADMIN', passwordHash: await bcrypt.hash(password, 10) },
    });
    console.log('admin created: ' + email);
    console.log('password (shown once): ' + password);
}
await prisma.$disconnect();
