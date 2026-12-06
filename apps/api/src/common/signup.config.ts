// ===== مفتاح واحد لتسجيل العملاء =====
// خليه false في المرحلة الأولى لحد ما الصنايعية والمحلات يتجمعوا، وارجعه true في سطر واحد
// لما تحب العملاء يسجلوا تاني. مفيش أي حاجة تانية محتاجة تتغير.
export const CUSTOMER_SIGNUP_ENABLED = false;

// الأدوار المتاحة في شاشة التسجيل — بتتبني من المفتاح اللي فوق
export const SIGNUP_ROLES = CUSTOMER_SIGNUP_ENABLED
    ? (['CUSTOMER', 'PROVIDER', 'SHOP_OWNER'] as const)
    : (['PROVIDER', 'SHOP_OWNER'] as const);
