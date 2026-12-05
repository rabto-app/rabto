// تحقق من مخطط قاعدة البيانات على محرك PostgreSQL حقيقي (PGlite/WASM) بدون أي خادم خارجي
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../prisma/migrations/20261205200000_init/migration.sql', import.meta.url), 'utf8');
const db = new PGlite();
await db.exec(sql);

const tables = await db.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name"
);
const enums = await db.query(
    "SELECT typname FROM pg_type WHERE typtype='e' ORDER BY typname"
);

await db.exec(`
  INSERT INTO trades (id, slug, "nameAr", "shortAr", active, "createdAt")
  VALUES (gen_random_uuid(),'plumbing','سباكة','سب',true,now()),
         (gen_random_uuid(),'electrical','كهرباء','كه',true,now());
  INSERT INTO areas (id, slug, "nameAr", "centerAr", "governorateAr", active, "createdAt")
  VALUES (gen_random_uuid(),'maabda','المعابدة','مركز أبنوب','أسيوط',true,now()),
         (gen_random_uuid(),'abnub','أبنوب','مركز أبنوب','أسيوط',true,now());
`);

const counts = await db.query(`
  SELECT (SELECT count(*) FROM trades) AS trades,
         (SELECT count(*) FROM areas) AS areas,
         (SELECT count(*) FROM users) AS users
`);

console.log('TABLES ' + tables.rows.length);
console.log(tables.rows.map((r) => r.table_name).join(', '));
console.log('ENUMS ' + enums.rows.length + ': ' + enums.rows.map((r) => r.typname).join(', '));
console.log('COUNTS ' + JSON.stringify(counts.rows[0]));
await db.close();
