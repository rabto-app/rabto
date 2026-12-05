# واجهات API

الأساس: `/api/v1`

## عام

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| GET | `/health` | حالة الخادم وقاعدة البيانات |

## التخصصات والمناطق (عام)

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| GET | `/trades` | التخصصات النشطة (slug, nameAr) |
| GET | `/areas` | المناطق النشطة (slug, nameAr, centerAr, governorateAr) |

## الحسابات

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| POST | `/auth/register` | إنشاء حساب (email, password, name, role اختياري: CUSTOMER أو PROVIDER) |
| POST | `/auth/login` | دخول → accessToken + refreshToken |
| POST | `/auth/refresh` | تجديد التوكنات (تدوير: القديم يبطل) |
| POST | `/auth/logout` | إبطال جلسة الـ refresh |
| GET | `/auth/me` | بيانات الحساب الحالي (محتاج Bearer) |

## الصنايعية

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| GET | `/providers?trade=&area=` | بحث عام: المعتمدين بس، والحسابات النشطة بس. بدون توكن |
| GET | `/providers/:id` | ملف عام لصنايعي معتمد. غير المعتمد/المرفوض → 404 |
| GET | `/providers/me` | ملفي كصنايعي (PROVIDER، محتاج Bearer) — بيرجّع الحالة |
| PUT | `/providers/me` | تعديل نبذة/اسم ورشة/طريقة السعر/التخصصات/المناطق (PROVIDER) |

مثال جسم `PUT /providers/me`:

```json
{
  "bio": "سباك خبرة 8 سنين",
  "workshopName": "ورشة النور",
  "priceMode": "FIXED",
  "tradeSlugs": ["plumbing", "electrical"],
  "areaSlugs": ["maabda", "abnub"]
}
```

`priceMode`: `FIXED` (سعر ثابت) أو `INSPECTION` (معاينة الأول).
أي slug غير معروف بيرجّع 400، والتعديل مش بيغيّر حالة الاعتماد.

## الطلبات (CUSTOMER / PROVIDER)

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| POST | `/requests` | العميل يعمل طلب؛ الخادم يوجهه لصنايعي واحد (CUSTOMER) |
| GET | `/requests/me` | العميل: طلباته. الصنايعي: الطلبات اللي اتوجهت له مع حالة العرض |
| GET | `/requests/:id` | تفاصيل الطلب — للعميل صاحبه أو الصنايعي المخصص أو المدير، غيرهم 404 |
| GET | `/requests/:id/offers` | العروض على الطلب |
| POST | `/requests/:id/offers` | الصنايعي المخصص يعرض سعر (PROVIDER) |
| POST | `/requests/:id/decline` | الصنايعي المخصص يرفض؛ الطلب يتوجه لواحد تاني |
| POST | `/requests/:id/offers/:offerId/accept` | العميل يقبل السعر (CUSTOMER) |
| POST | `/requests/:id/cancel` | العميل يلغي الطلب (CUSTOMER) |

### إنشاء طلب

```json
{
  "tradeSlug": "plumbing",
  "areaSlug": "maabda",
  "note": "حنفية في الحمام بتنقط جامد",
  "place": "home",
  "timing": "now",
  "scheduledAt": "2026-12-06T10:00:00Z"
}
```

`place`: `home` / `workshop` / `other`. `timing`: `now` / `scheduled` (لو `scheduled` لازم `scheduledAt`).
الرد فيه `code` (زي `RB-000001`)، و`status`، و`routing` فيه: `matched`، `candidatesConsidered`،
`providerId`، `providerName`، `expiresAt`، وكمان `assignments` (صف واحد بس عند التوجيه).

### عرض السعر

```json
{ "amount": 25000, "note": "المشوار والقطع", "etaMinutes": 60 }
```

**كل المبالغ بالسنت (الجنيه = 100): 25000 = 250 جنيه.** عرض واحد مفتوح لكل صنايعي على الطلب.

### قواعد التوجيه

- المرشح: `VERIFIED` + `available` + حساب نشط + نفس التخصص ونفس المنطقة، ومش اتوجه له الطلب قبل كده.
- الاختيار: أقل عروض مفتوحة، ثم أعلى تقييم، ثم الأكثر إنجازًا، ثم المعرّف.
- صف واحد في `request_assignments` لكل توجيه، و`reroutes` بيزيد مع كل إعادة توجيه.
- لو مفيش مرشح: `routing.matched = false` والطلب بيفضل `SEARCHING`.

### حالات الطلب

| الحالة | المعنى |
| --- | --- |
| `SEARCHING` | بيتدور على صنايعي أو مستني عرض/قبول |
| `ACCEPTED` | العميل قبل سعر، و`agreedAmount` بيتسجل |
| `ON_WAY` / `WORKING` / `DONE` | مراحل التنفيذ (المرحلة 4) |
| `CANCELLED` | العميل لغى، والعروض المفتوحة بتتقفل `REJECTED` |

### حالات التوجيه

`OFFERED` (مستني رد) → `ACCEPTED` (العميل قبل) أو `DECLINED` (رفض/إلغاء) أو `EXPIRED` (مهلة).

## الإشعارات (أي حساب مسجّل)

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| GET | `/notifications` | آخر 50 إشعار + `unreadCount` (و`?unread=1` لغير المقروء بس) |
| POST | `/notifications/:id/read` | تعليم إشعار كمقروء |
| POST | `/notifications/read-all` | تعليم الكل كمقروء |

أنواع الإشعارات: `request.assigned`، `offer.received`، `offer.accepted`،
`request.on_way`، `request.working`، `request.done`، `request.cancelled`، `assignment.expired`،
`message.received`، `rating.received`.
كل إشعار فيه `payload` فيه `requestId` وباقي الأرقام المهمة.

> الإشعارات داخل النظام (قاعدة البيانات + لوج الخادم). مفيش Push للموبايل لسه.

## حالات التنفيذ (PROVIDER المخصص)

| الطريقة | المسار | الانتقال |
| --- | --- | --- |
| POST | `/requests/:id/on-way` | `ACCEPTED` → `ON_WAY` |
| POST | `/requests/:id/working` | `ON_WAY` → `WORKING` |
| POST | `/requests/:id/done` | `WORKING` → `DONE` (يسجل `closedAt` ويزود `jobsCount`) |

الترتيب إجباري (409 لو اتقفزت خطوة)، والعميل بيوصله إشعار مع كل خطوة.

## تقفيل العروض المنتهية (ADMIN)

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| POST | `/admin/assignments/sweep` | يشغّل التقفيل فورًا ويرجّع `{expired, rerouted}` |

المهمة الدورية بتشغّل نفس الكود كل `SWEEP_INTERVAL_SECONDS` (افتراضيًا 30 ثانية)،
ومهلة العرض `ASSIGNMENT_TTL_MINUTES` (افتراضيًا 10 دقايق).

## الشات جوه الطلب

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| GET | `/requests/:id/messages` | رسايل الطلب (الأقدم الأول)، و`?since=ISO` للجديد بس |
| POST | `/requests/:id/messages` | إرسال رسالة (`body` من 1 لـ 1000 حرف) |
| POST | `/requests/:id/messages/read` | تعليم رسايل الطرف التاني كمقروءة |

مين يقدر: العميل صاحب الطلب، والصنايعي اللي له توجيه على الطلب. المدير يقرا بس (POST → 403).
أي حد تاني → 404. بعد إلغاء الطلب: الكتابة 409 والقراءة شغالة.

## التقييم

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| POST | `/requests/:id/rating` | العميل يقيّم بعد `DONE` (`stars` 1-5، `comment` اختياري) |
| GET | `/providers/:id/ratings` | تقييمات الصنايعي للعرض العام (آخر 20) |

الرد بيرجّع `providerRatingAvg` (المتوسط الجديد) و`ratingsCount` و`previousRatingAvg`.
تقييم واحد لكل طلب (409 للتاني)، والطلب بيبقى `RATED`، والمتوسط بيدخل في ترتيب التوجيه.

## الإدارة (ADMIN فقط)

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| GET | `/admin/ping` | تأكيد إن الحماية على الخادم |
| GET | `/admin/users` | أول 50 مستخدم |
| POST | `/admin/trades` | إضافة تخصص (slug, nameAr, shortAr) |
| POST | `/admin/areas` | إضافة منطقة (slug, nameAr, centerAr, governorateAr) |
| GET | `/admin/providers/pending` | الصنايعية المستنيين الاعتماد مع بياناتهم وتخصصاتهم |
| POST | `/admin/providers/:id/approve` | اعتماد → `VERIFIED` + تسجيل في `audit_logs` |
| POST | `/admin/providers/:id/reject` | رفض → `REJECTED` + سبب اختياري في `audit_logs` |

### حالات ملف الصنايعي

| الحالة | الظهور في البحث |
| --- | --- |
| `PENDING` | لا |
| `VERIFIED` | أيوه (لو الحساب نشط و`available=true`) |
| `REJECTED` | لا |
| `SUSPENDED` | لا |

## سجل الإدارة (audit_logs)

كل اعتماد أو رفض بيتسجل: `actorId` (المدير)، `action` (`provider.approve` / `provider.reject`)،
`entity` + `entityId`، `ip`، `userAgent`، و`meta` فيه الحالة القديمة والجديدة وسبب الرفض.

## الأخطاء

| الكود | المعنى |
| --- | --- |
| 400 | مدخلات غير صحيحة (ValidationPipe) |
| 401 | مفيش توكن أو التوكن منتهي/غير صالح |
| 403 | الحساب موقوف أو مالكش صلاحية الدور |
| 404 | العنصر مش موجود (أو مش معتمد، في حالة ملف الصنايعي العام) |
| 409 | الإيميل مستخدم بالفعل، أو حالة الطلب مش بتسمح بالعملية (قبول تاني، عرض مكرر…) |

## ملاحظات أمان

- access token عمره 15 دقيقة، والـ refresh 30 يوم ومخزّن مشفّر (SHA-256) في جدول sessions.
- كل طلب محمي بيعيد قراءة حالة الحساب من قاعدة البيانات، فإيقاف حساب بيسري فورًا.
- مفيش أي مفتاح في الكود: `JWT_SECRET` من البيئة.
