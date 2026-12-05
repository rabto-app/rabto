// قاعدة بيانات Postgres محلية بدون Docker: PGlite (Postgres مبني على WASM) + مأخذ شبكة
// للتشغيل السريع على أي جهاز. المسار الأساسي هو docker compose (postgres:16).
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const port = Number(process.env.PGLITE_PORT || 5433);
const dir = process.env.PGLITE_DIR || './pgdata';

const db = await PGlite.create({ dataDir: dir });
const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1' });
await server.start();
console.log(`local postgres (pglite) listening on 127.0.0.1:${port}, data in ${dir}`);

const stop = async () => {
    await server.stop();
    await db.close();
    process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
