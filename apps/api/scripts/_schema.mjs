import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const en = await p.$queryRawUnsafe(`SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid WHERE t.typname='Role' ORDER BY e.enumsortorder`);
console.log('ROLE_ENUM', en.map(r => r.enumlabel).join(','));
const cols = await p.$queryRawUnsafe(`SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE column_name='workingHours' ORDER BY table_name`);
console.log('WORKING_HOURS_COLS', JSON.stringify(cols));
const mig = await p.$queryRawUnsafe(`SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY started_at DESC LIMIT 5`);
for (const m of mig) console.log(' MIG', m.migration_name, m.finished_at ? m.finished_at.toISOString() : 'UNFINISHED');
await p.$disconnect();
