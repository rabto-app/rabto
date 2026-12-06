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

## دليل المحلات (RABTO Market)

### عام (بدون تسجيل)

| الطريقة | المسار | الوظيفة |
| --- | --- | --- |
| GET | `/api/v1/shops` | الدليل: المحلات `VERIFIED` بس. فلاتر: `q` (اسم محل أو منتج)، `areaId`، `category`، `page`، `limit` |
| GET | `/api/v1/shops/categories` | أنواع المحلات الموجودة في الدليل |
| GET | `/api/v1/shops/:idOrSlug` | صفحة محل (بالمعرّف أو الرابط). محل غير معتمد أو مرفوض → 404 |
| GET | `/api/v1/market/products` | بحث المنتجات: `q`، `category`، `areaId`، `shopId`، `page`، `limit` |

كل نتيجة ترقيم فيها `count` (الإجمالي) و`page` و`limit`. البحث بيشتغل على الاسم العربي، ومسافة أو نوع غلط بترجع صفر نتيجة مش خطأ.

### صاحب المحل (محتاج تسجيل دخول)

| الطريقة | المسار | الوظيفة |
| --- | --- | --- |
| POST | `/api/v1/market/shops` | تسجيل محل جديد → `PENDING` |
| GET | `/api/v1/market/my-shops` | محلاتي وحالتها |
| PATCH | `/api/v1/market/shops/:id` | تعديل بيانات المحل أو `isOpen` (صاحبه بس) |
| GET | `/api/v1/market/shops/:id/products` | منتجات محلي (بما فيها غير النشط) |
| POST | `/api/v1/market/shops/:id/products` | إضافة منتج |
| PATCH | `/api/v1/market/shops/:id/products/:productId` | تعديل منتج (اسم، سعر، وصف، صورة، `active`) |
| DELETE | `/api/v1/market/shops/:id/products/:productId` | حذف ناعم للمنتج (`active=false`) |

`POST /market/shops`: `nameAr`, `category`, `areaId` مطلوبين، و`descriptionAr`, `phone`, `logoUrl` اختياريين.
`POST .../products`: `nameAr` و`priceEgp` (رقم صحيح موجب) مطلوبين، و`descriptionAr`, `category`, `imageUrl` اختياريين.

محل حد تاني أو منتج مش بتاعه → 404 (مش 403، عشان منأكدش وجوده).

### الإدارة (ADMIN)

| الطريقة | المسار | الوظيفة |
| --- | --- | --- |
| GET | `/api/v1/admin/shops/pending` | المحلات المستنية الاعتماد (مع بيانات صاحبها) |
| POST | `/api/v1/admin/shops/:id/approve` | `PENDING → VERIFIED` + إشعار `shop.approved` |
| POST | `/api/v1/admin/shops/:id/reject` | `PENDING → REJECTED` + سبب اختياري + إشعار `shop.rejected` |

- كل قرار بيتسجل في `audit_logs` بـ `action` = `shop.approve` / `shop.reject` و`meta.from` / `meta.to` / `meta.reason`.
- اعتماد محل مش `PENDING` → 400. صاحب المحل نفسه → 403.

### الصور (uploads)

| الطريقة | المسار | الوظيفة |
| --- | --- | --- |
| POST | `/api/v1/uploads/product-image` | رفع صورة (multipart، الحقل `file`). محتاج تسجيل دخول. png/jpg/webp، أقصى 2 ميجا |
| GET | `/api/v1/uploads/:key` | تنزيل الصورة بالنوع الصح |

الرد: `{ key, url, byteSize, mimeType }` و`url` جاهز يتحط في `imageUrl` للمنتج أو `logoUrl` للمحل. الملفات بتتحفظ في `apps/api/uploads/` (مستثناة من git). مفتاح غلط أو محاولة خروج عن المجلد → 404.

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

## لوحة الإدارة (المرحلة 7)

اللوحة نفسها بتتقدّم من نفس الخادم: `GET /admin/` ملفات ثابتة من `apps/api/public/admin` (HTML/CSS/JS من غير مكتبات خارجية)، و`GET /admin` بيعمل 301 لـ `/admin/`. كل نداءاتها على `/api/v1`.

### هوية اللوحة

| الطريقة | المسار | الوظيفة |
| --- | --- | --- |
| GET | `/api/v1/admin/me` | دور الحساب وصلاحياته (`ADMIN` → كل الصلاحيات، `STAFF` → الممنوح له) |
| GET | `/api/v1/admin/permissions` | كتالوج الصلاحيات وأسماؤها بالعربي |

### الصلاحيات (بتتفحص على الخادم)

| الصلاحية | بتفتح إيه |
| --- | --- |
| `providers.review` | `GET /admin/providers`, `GET /admin/providers/pending`, `POST /admin/providers/:id/approve` أو `/reject` |
| `shops.review` | `GET /admin/shops/pending`, `POST /admin/shops/:id/approve` أو `/reject` |
| `requests.view` | `GET /admin/requests`, `GET /admin/requests/:id`, `POST /admin/assignments/sweep` |
| `complaints.manage` | `GET /admin/complaints`, `POST /admin/complaints/:id/claim` أو `/close` |
| `users.manage` | `GET /admin/accounts`, `POST /admin/accounts/:id/suspend` أو `/reactivate` |
| `reports.view` | `GET /admin/stats`, `GET /admin/audit` |

`ADMIN` بيعدّي كل الفحوصات. `STAFF` لازم يكون عنده الصلاحية في `admin_permissions`، وإلا بياخد **403**. إدارة الموظفين (`/admin/staff`) للمدير الأساسي بس.

### الطلبات ومتابعة التوجيه

| الطريقة | المسار | الوظيفة |
| --- | --- | --- |
| GET | `/api/v1/admin/requests?status=&q=&page=` | كل الطلبات: العميل، الصنايعي، الخدمة، المنطقة، الحالة، عدد العروض والرسايل وإعادة التوجيه، حالة التوجيه |
| GET | `/api/v1/admin/requests/:id` | تفاصيل طلب: التوجيه بكل محاولاته، العروض بأسعارها، عدد الرسايل، التقييم، الشكاوى |
| POST | `/api/v1/admin/assignments/sweep` | تشغيل تقفيل العروض المنتهية فورًا بدل ما تستنى الدورة التلقائية |

المدير بيشوف ومش بيتدخل في الطلب نفسه: مفيش تعديل لحالة طلب من اللوحة، عشان الحالات تفضل ماشية بقواعد الطلب مش بضغطة إدارية.

### الشكاوى

| الطريقة | المسار | الوظيفة |
| --- | --- | --- |
| POST | `/api/v1/requests/:id/complaints` | العميل صاحب الطلب بس، بعد ما الشغل يبدأ (مش في `SEARCHING`/`ACCEPTED`) |
| GET | `/api/v1/complaints/my` | شكاوى العميل بحالتها والرد عليها |
| GET | `/api/v1/admin/complaints?status=&page=` | كل الشكاوى للإدارة |
| POST | `/api/v1/admin/complaints/:id/claim` | `OPEN → IN_PROGRESS` وبيتسجل مين استلمها |
| POST | `/api/v1/admin/complaints/:id/close` | `CLOSED` + ردّ بيوصل للعميل كإشعار `complaint.closed` |

### الحسابات

| الطريقة | المسار | الوظيفة |
| --- | --- | --- |
| GET | `/api/v1/admin/accounts?role=&status=&q=&page=` | بحث وفلتر في كل الحسابات |
| POST | `/api/v1/admin/accounts/:id/suspend` | `SUSPENDED` + سبب، وبيلغي كل جلسات الحساب |
| POST | `/api/v1/admin/accounts/:id/reactivate` | `ACTIVE` وتنضيف السبب |

قواعد: حساب `ADMIN` مش بيتوقف من اللوحة، ومحدش يوقف حسابه بنفسه، والحساب الموقوف توكنه بيترفض فورًا (403) والدخول بيترفض كمان.

### الموظفين

| الطريقة | المسار | الوظيفة |
| --- | --- | --- |
| GET | `/api/v1/admin/staff` | الموظفين وصلاحياتهم |
| POST | `/api/v1/admin/staff` | إنشاء موظف `{email,name,password,permissions[]}` |
| PATCH | `/api/v1/admin/staff/:id/permissions` | استبدال صلاحيات الموظف (بيسري فورًا) |
| DELETE | `/api/v1/admin/staff/:id` | إيقاف الموظف وإلغاء جلساته |

صلاحية غير معروفة → 400، وإيميل مكرر → 400.

### التقارير والسجل

| الطريقة | المسار | الوظيفة |
| --- | --- | --- |
| GET | `/api/v1/admin/stats` | حسابات حسب الدور والحالة، صنايعية ومحلات وطلبات وعروض وشكاوى حسب الحالة، آخر 14 يوم، أعلى المناطق، أكتر صنايعية شغل، متوسط التقييم |
| GET | `/api/v1/admin/audit?page=` | سجل الإدارة: الحركة، الموظف ودوره، الكيان، والتفاصيل قبل/بعد |

كل قرار في اللوحة بيتسجل في `audit_logs`: `provider.approve`، `provider.reject`، `shop.approve`، `shop.reject`، `staff.create`، `staff.permissions`، `staff.deactivate`، `complaint.claim`، `complaint.close`، `user.suspend`، `user.reactivate`.

## الأخطاء

| الكود | المعنى |
| --- | --- |
| 400 | مدخلات غير صحيحة (ValidationPipe) |
| 401 | مفيش توكن أو التوكن منتهي/غير صالح |
| 403 | الحساب موقوف أو مالكش صلاحية الدور |
| 404 | العنصر مش موجود (أو مش معتمد، في حالة ملف الصنايعي العام) |
| 409 | الإيميل مستخدم بالفعل، أو حالة الطلب مش بتسمح بالعملية (قبول تاني، عرض مكرر…) |
| 413 | الملف المرفوع أكبر من 2 ميجا |

## ملاحظات أمان

- access token عمره 15 دقيقة، والـ refresh 30 يوم ومخزّن مشفّر (SHA-256) في جدول sessions.
- كل طلب محمي بيعيد قراءة حالة الحساب من قاعدة البيانات، فإيقاف حساب بيسري فورًا.
- مفيش أي مفتاح في الكود: `JWT_SECRET` من البيئة.
