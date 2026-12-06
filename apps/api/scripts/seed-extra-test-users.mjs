import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
const prisma = new PrismaClient();
const hash = await bcrypt.hash('Passw0rd!23', 10);
const mk = async (email, name, role, phone) => {
  const ex = await prisma.user.findUnique({ where: { email } });
  if (ex) return;
  await prisma.user.create({ data: { email, name, role, phone, passwordHash: hash } });
};
await mk('customer1@rabto.local', 'عميل تجريبي', 'CUSTOMER', '01000000020');
await mk('customer2@rabto.local', 'عميل تاني', 'CUSTOMER', '01000000021');
await mk('owner1@rabto.local', 'صاحب محل ١', 'SHOP_OWNER', '01000000031');
await mk('owner2@rabto.local', 'صاحب محل ٢', 'SHOP_OWNER', '01000000032');
console.log('extra users ready');
await prisma.$disconnect();
