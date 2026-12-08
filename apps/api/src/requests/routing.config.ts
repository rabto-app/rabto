// ===== مفتاح واحد لقاعدة توزيع الطلبات =====
// في الحالتين الطلب بيتبعت لكل الصنايعية المطابقين مرة واحدة (نفس التخصص، نفس المنطقة).
// FIRST_TAKER: أول صنايعي يستلم الطلب بياخده بسعر الكشف اللي حاططه في ملفه.
// OFFERS: كل صنايعي يبعت سعره، والعميل هو اللي يختار.
// التغيير من غير أي كود: متغير بيئة واحد على السيرفر REQUEST_ROUTING_MODE=OFFERS
export type RoutingMode = 'FIRST_TAKER' | 'OFFERS';

export const ROUTING_MODE: RoutingMode =
    String(process.env.REQUEST_ROUTING_MODE ?? '').trim().toUpperCase() === 'OFFERS' ? 'OFFERS' : 'FIRST_TAKER';

export const isFirstTaker = () => ROUTING_MODE === 'FIRST_TAKER';

// المهلة اللي الطلب بيفضل مفتوح فيها عند كل صنايعي.
// في الاستلام المباشر مفيش داعي لمهلة قصيرة زي الأول، لأن الطلب مش بيتحول لواحد واحد.
export const OPEN_WINDOW_MINUTES = Number(
    process.env.ASSIGNMENT_TTL_MINUTES ?? (isFirstTaker() ? 60 : 10),
);

// لو المهلة خلصت ومحدش استلم، بنبعت الطلب تاني لنفس الصنايعية (مش اللي رفضوه)
// بعدد مرات محدود، عشان الطلب ما يموتش في صمت والعميل قاعد مستني.
export const MAX_BROADCAST_ROUNDS = Number(process.env.BROADCAST_MAX_ROUNDS ?? 3);
