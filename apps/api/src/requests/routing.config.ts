// ===== مفتاح واحد لقاعدة توزيع الطلبات =====
// في الحالتين الطلب بيتبعت لكل الصنايعية المطابقين مرة واحدة (نفس التخصص، نفس المنطقة).
// FIRST_TAKER: أول صنايعي يستلم الطلب بياخده بسعر الكشف اللي حاططه في ملفه.
// OFFERS: كل صنايعي يبعت سعره، والعميل هو اللي يختار.
// التغيير من غير أي كود: متغير بيئة واحد على السيرفر REQUEST_ROUTING_MODE=OFFERS
export type RoutingMode = 'FIRST_TAKER' | 'OFFERS';

export const ROUTING_MODE: RoutingMode =
    String(process.env.REQUEST_ROUTING_MODE ?? '').trim().toUpperCase() === 'OFFERS' ? 'OFFERS' : 'FIRST_TAKER';

export const isFirstTaker = () => ROUTING_MODE === 'FIRST_TAKER';
