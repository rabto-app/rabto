// فحص سريع لصيغة الـ UUID قبل ما نوصل لقاعدة البيانات،
// عشان أي معرّف غلط يرجع 404 مفهوم بدل خطأ 500 من قاعدة البيانات
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: string): boolean {
    return UUID_RE.test(value);
}
