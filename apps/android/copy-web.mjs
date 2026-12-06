// بينسخ واجهة التطبيق (نفس ملفات الويب) جوه www عشان Capacitor يضمّها في الـ APK
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'api', 'public', 'app');
const out = join(here, 'www');

if (!existsSync(src)) {
    console.error('مش لاقي واجهة التطبيق في ' + src);
    process.exit(1);
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(src, out, { recursive: true });

// عنوان الـ API: في المتصفح بنستخدم نفس الأصل، في الموبايل لازم عنوان السيرفر
const cfgPath = join(here, 'rabto-config.js');
if (!existsSync(cfgPath)) {
    console.error('لازم ملف apps/android/rabto-config.js فيه عنوان السيرفر (شوف README)');
    process.exit(1);
}
cpSync(cfgPath, join(out, 'rabto-config.js'));
console.log('copied web -> ' + out);
