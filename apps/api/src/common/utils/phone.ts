// توحيد رقم الموبايل المصري: أرقام عربية/مسافات/+20 كلها تتحول لـ 01xxxxxxxxx
export function normalizePhone(raw: string | undefined | null): string | null {
    if (!raw) return null;
    let s = String(raw)
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
        .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
        .replace(/[\s\-()]/g, '');
    if (s.startsWith('+')) s = s.slice(1);
    if (s.startsWith('0020')) s = s.slice(4);
    if (s.startsWith('20') && s.length === 12) s = '0' + s.slice(2);
    if (/^1[0125][0-9]{8}$/.test(s)) s = '0' + s;
    return s || null;
}

export function isEgyptianMobile(p: string | null): boolean {
    return !!p && /^01[0125][0-9]{8}$/.test(p);
}
