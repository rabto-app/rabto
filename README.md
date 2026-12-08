# RABTO — المرحلة 7 (لوحة الإدارة)

مستودع المنصة الحقيقية. خلص فيه لحد دلوقتي: هيكل المشروع وسكلتون NestJS شغّال، مخطط قاعدة البيانات كامل مع أول migration، الحسابات والدخول بالأدوار (مرحلة 1)، التخصصات والمناطق وتسجيل الصنايعية واعتمادهم من الإدارة (مرحلة 2)، الطلبات وتوجيهها لصنايعي واحد وعرض السعر وقبول العميل (مرحلة 3)، الإشعارات وتقفيل العروض المنتهية تلقائيًا وحالات التنفيذ (مرحلة 4)، والشات جوه الطلب والتقييم بعد الخدمة (مرحلة 5)، ودليل المحلات: تسجيل محل، اعتماد الإدارة، منتجات بأسعار وصور، ودليل عام بالبحث (مرحلة 6)، ولوحة إدارة كاملة على نفس الخادم: اعتماد الصنايعية والمحلات، متابعة الطلبات والتوجيه، الشكاوى، إيقاف وتنشيط الحسابات، موظفين بصلاحيات، وتقارير (مرحلة 7). **مفيش أي خدمة مدفوعة، ولا حساب سحابي، ولا بيانات حقيقية.**

## المتطلبات

- Node.js 22 (أو أحدث)
- Docker + Docker Compose (اختياري — فيه طريقة تشغيل بدون Docker تحت)

## 1) تشغيل كامل بـ Docker

```bash
docker compose up --build
```

بعد ما يخلص، الخادم على `http://localhost:3000/api/v1/health` وقاعدة البيانات على المنفذ `5433`.
الـ API بيشغّل الـ migrations تلقائيًا قبل ما يبدأ.

## 2) تشغيل بدون Docker (الأسرع على اللابتوب)

في نافذتين:

```bash
cd apps/api
npm install
node scripts/dev-db.mjs          # قاعدة Postgres محلية (PGlite) على 127.0.0.1:5433
```

```bash
cd apps/api
export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5433/postgres?pgbouncer=true&connection_limit=1"
npx prisma migrate deploy
npm run build
node dist/main.js
```

اختبار:

```bash
curl http://localhost:3000/api/v1/health
# {"status":"ok","service":"rabto-api","version":"0.1.0","phase":"phase-7-admin-panel","db":"up",...}
```

> مهم: في مسار PGlite لازم `pgbouncer=true&connection_limit=1` في `DATABASE_URL`، لأن PGlite اتصال واحد وPrisma بيستخدم prepared statements. مسار Docker مش محتاج الإضافة دي.
>
> ملاحظة: الـ PGlite بيخدم اتصال واحد في المرة. لو حابب تشتغل بأدوات تانية على نفس القاعدة (psql أو Prisma Studio) في نفس الوقت، استخدم Docker أو Postgres مثبّت على الجهاز.

## 3) تشغيل على Postgres مثبّت عندك

عدّل `apps/api/.env`:

```
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/rabto?schema=public"
```

ثم نفس الخطوات: `npx prisma migrate deploy` ثم `npm run build` ثم `node dist/main.js`.

## الحسابات والدخول (المرحلة 1)

- تسجيل: `POST /api/v1/auth/register` (إيميل + كلمة سر + اسم، ونوع الحساب CUSTOMER أو PROVIDER)
- دخول: `POST /api/v1/auth/login` → access token (15 دقيقة) + refresh token (30 يوم)
- تجديد: `POST /api/v1/auth/refresh` (بيبدّل التوكن ويلغي القديم)
- خروج: `POST /api/v1/auth/logout`
- بياناتي: `GET /api/v1/auth/me`
- مسار محمي للمدير: `GET /api/v1/admin/ping` و`GET /api/v1/admin/users`

كلمة السر بتتخزن bcrypt، والتوكنات بتتحقق على الخادم مع فحص حالة الحساب في كل طلب. مفيش أي صلاحية بتتحدد من الواجهة.

لإنشاء حساب مدير محلي:

```bash
cd apps/api
ADMIN_SEED_PASSWORD='كلمة-سر-قوية' node scripts/seed-admin.mjs
```

لاختبار كل ده بأمر واحد (21 فحص):

```bash
cd apps/api
ADMIN_PASSWORD='كلمة-سر-قوية' BASE=http://localhost:3000/api/v1 ./scripts/smoke-auth.sh
```

## الصنايعية والاعتماد (المرحلة 2)

### التخصصات والمناطق

```bash
curl http://localhost:3000/api/v1/trades   # 8 تخصصات
curl http://localhost:3000/api/v1/areas    # 5 مناطق: أبنوب، المعابدة، أسيوط، ديروط، القوصية
```

المدير فقط يقدر يضيف تخصص أو منطقة: `POST /api/v1/admin/trades` و`POST /api/v1/admin/areas`.

### تسجيل صنايعي

1. الصنايعي يسجّل بـ `POST /api/v1/auth/register` مع `"role":"PROVIDER"` → بيتعمل له ملف بحالة `PENDING` تلقائيًا.
2. يكمّل ملفه: `PUT /api/v1/providers/me` (نبذة، اسم الورشة، طريقة السعر، التخصصات، المناطق).
3. المدير يشوف المستنيين: `GET /api/v1/admin/providers/pending`.
4. المدير يعتمد: `POST /api/v1/admin/providers/:id/approve` → `VERIFIED`، أو يرفض: `POST /api/v1/admin/providers/:id/reject`.
5. كل اعتماد أو رفض بيتكتب في `audit_logs` (مين عملها، امتى، ومن حالة لإيه، وسبب الرفض).

### الظهور في البحث

- `GET /api/v1/providers?trade=plumbing&area=maabda` — بيرجّع الصنايعية **المعتمدين بس** والحسابات النشطة بس.
- `GET /api/v1/providers/:id` — ملف عام؛ الصنايعي غير المعتمد أو المرفوض بيرجّع 404.
- الصنايعي المعلّق (`PENDING`) أو المرفوض (`REJECTED`) مش بيظهر في البحث ولا في الملف العام، حتى لو كمّل بياناته.

```bash
cd apps/api
ADMIN_PASSWORD='كلمة-سر-المدير' BASE=http://localhost:3000/api/v1 ./scripts/smoke-phase2.sh
```

## الطلبات والتوجيه (المرحلة 3)

### دورة الطلب

```
العميل يعمل طلب  →  الخادم يختار صنايعي واحد  →  الصنايعي يعرض سعر  →  العميل يقبل
                        ↓ لو رفض أو ساب المهلة
                  يتوجه لصنايعي تاني واحد بس  →  ولو مفيش حد: الطلب يفضل مستني
```

```bash
# 1) العميل يعمل طلب (محتاج توكن عميل)
curl -X POST http://localhost:3000/api/v1/requests \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"حنفية بتنقط جامد"}'

# 2) الصنايعي المخصص يعرض سعر (السعر بالسنت: 25000 = 250 جنيه)
curl -X POST http://localhost:3000/api/v1/requests/$ID/offers \
  -H "Authorization: Bearer $PROVIDER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"amount":25000,"note":"المشوار والقطع","etaMinutes":60}'

# 3) العميل يقبل السعر
curl -X POST http://localhost:3000/api/v1/requests/$ID/offers/$OFFER_ID/accept \
  -H "Authorization: Bearer $CUSTOMER_TOKEN"
```

### إزاي الخادم بيختار الصنايعي

- المرشحين: صنايعي **معتمد** (`VERIFIED`)، متاح، حسابه نشط، وله نفس التخصص ونفس المنطقة.
- الترتيب: أقل عدد عروض مفتوحة (شغل)، وبعدها أعلى تقييم، وبعدها الأكثر إنجازًا.
- **بعت واحد بس**: بيتعمل صف واحد في `request_assignments`، ومحدش تاني من المرشحين بيوصله حاجة.
- لو رفض أو ماردش: `reroutes` بيزيد، والطلب بيتوجه لصنايعي واحد تاني (مش اللي رفض قبل كده).
- لو مفيش مرشح: الطلب بيتسجل بحالة `SEARCHING` و`matched: false` وبيستنى.

### ملاحظات

- مفيش أي مبلغ بيتحصّل داخل النظام في المرحلة دي: `agreedAmount` رقم متفق عليه بس، والدفع كاش.
- مهلة العرض `ASSIGNMENT_TTL_MINUTES` (10 دقايق افتراضيًا) بتتسجل في `expiresAt`، لكن **مفيش مهمة خلفية بتقفل العرض المنتهي تلقائيًا لسه** — دي في المرحلة 4 مع الإشعارات.

## الإشعارات وحالات التنفيذ (المرحلة 4)

### الإشعارات

كل حدث مهم بيتكتب في جدول `notifications` لصاحب العلاقة، والتطبيق بيقراها من:

```bash
curl http://localhost:3000/api/v1/notifications -H "Authorization: Bearer $TOKEN"
curl "http://localhost:3000/api/v1/notifications?unread=1" -H "Authorization: Bearer $TOKEN"
curl -X POST http://localhost:3000/api/v1/notifications/$ID/read -H "Authorization: Bearer $TOKEN"
curl -X POST http://localhost:3000/api/v1/notifications/read-all -H "Authorization: Bearer $TOKEN"
```

| نوع الإشعار | مين بيوصله | إمتى |
| --- | --- | --- |
| `request.assigned` | الصنايعي | لما طلب يتوجه له (أول مرة أو بعد إعادة توجيه) |
| `offer.received` | العميل | لما الصنايعي يعرض سعر |
| `offer.accepted` | الصنايعي | لما العميل يقبل السعر |
| `request.on_way` / `request.working` / `request.done` | العميل | مع كل خطوة في التنفيذ |
| `request.cancelled` | الصنايعي | لما العميل يلغي |
| `assignment.expired` | الصنايعي | لما مهلته تخلص ويتحول الطلب لغيره |

> **مهم:** الإشعارات دي **داخل النظام** (في قاعدة البيانات + لوج الخادم). مفيش دفع إشعارات للموبايل (Push/FCM) لسه، لأنه محتاج حساب خدمة على جوجل وده مش اتعمل. التطبيق بيقرا الإشعارات لما يفتح، وممكن نضيف Push بعد ما الحساب يتعمل بموافقتك.

### تقفيل العرض المنتهي تلقائيًا

- كل عرض ليه `expiresAt` (افتراضيًا بعد 10 دقايق — `ASSIGNMENT_TTL_MINUTES`).
- مهمة دورية جوّه الخادم بتشتغل كل `SWEEP_INTERVAL_SECONDS` (افتراضيًا 30 ثانية): أي عرض فات مهلته بيتقفل `EXPIRED`، والطلب بيتوجه تلقائيًا لصنايعي واحد تاني، واللي فاتت مهلته بيوصله إشعار.
- لو مفيش صنايعي تاني، الطلب بيفضل `SEARCHING` مستني.
- تقدر تشغّل التقفيل فورًا من حساب المدير: `POST /api/v1/admin/assignments/sweep`.

### حالات التنفيذ

الصنايعي المخصص هو اللي بيحرك الطلب:

```bash
POST /api/v1/requests/$ID/on-way    # ACCEPTED  → ON_WAY
POST /api/v1/requests/$ID/working   # ON_WAY    → WORKING
POST /api/v1/requests/$ID/done      # WORKING   → DONE (closedAt + jobsCount++)
```

كل خطوة بتروح للعميل كإشعار، والترتيب إجباري: لو حاول يقفز خطوة بيرجع 409، ولو حد تاني حاول يحرك الحالة بيرجع 403/404.

## الشات والتقييم (المرحلة 5)

### الشات جوه الطلب

```bash
# الطرفين بس: العميل صاحب الطلب، والصنايعي اللي الطلب اتوجه له (والمدير للاطلاع فقط)
curl -X POST http://localhost:3000/api/v1/requests/$ID/messages \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"body":"السلام عليكم، الخلاط مكسور"}'

curl "http://localhost:3000/api/v1/requests/$ID/messages" -H "Authorization: Bearer $TOKEN"
curl "http://localhost:3000/api/v1/requests/$ID/messages?since=2026-12-05T20:00:00Z" -H "Authorization: Bearer $TOKEN"
curl -X POST "http://localhost:3000/api/v1/requests/$ID/messages/read" -H "Authorization: Bearer $TOKEN"
```

- أي حد تاني (صنايعي مش مخصص، عميل تاني) بياخد 404 — مش بنقول له الطلب موجود أصلًا.
- المدير يقرا الشات للاطلاع بس، ومش بيبعت (403).
- الرسالة من 1 لـ 1000 حرف، والطرف التاني بيوصله إشعار `message.received`.
- لما الطلب يتلغي، الشات بيتقفل للكتابة (409) والقراءة بتفضل شغالة.

### التقييم

```bash
# بعد ما الطلب يوصل DONE، والعميل صاحب الطلب بس
curl -X POST http://localhost:3000/api/v1/requests/$ID/rating \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"stars":5,"comment":"شغل نضيف وجاي في الوقت"}'

# تقييمات الصنايعي — عام
curl http://localhost:3000/api/v1/providers/$PROVIDER_ID/ratings
```

- تقييم واحد لكل طلب، من 1 لـ 5 نجوم، وبعد `DONE` بس (409 قبل كده).
- بعد التقييم الطلب بيبقى `RATED`، ومتوسط الصنايعي (`ratingAvg`) بيتحسب من كل تقييماته ويتخزن في ملفه.
- المتوسط ده هو اللي التوجيه بيرتب بيه: أقل شغل مفتوح الأول، وبعدها **أعلى تقييم**. يعني الصنايعي اللي بيشتغل نضيف بياخد شغل أكتر.
- الصنايعي بيوصله إشعار `rating.received` بتقييمه ومتوسطه الجديد.

## دليل المحلات — RABTO Market (المرحلة 6)

دليل محلات في أسيوط وأبنوب والمعابدة: صاحب المحل بيسجّل، الإدارة بتعتمد، وبعدها بيضيف منتجات بأسعار وصور، والناس بتدوّر في الدليل. **مفيش أوردرات ولا دفع في المرحلة دي** — الدليل بس.

### 1) صاحب محل يسجّل محله

```bash
curl -X POST http://localhost:3000/api/v1/market/shops \
  -H "Authorization: Bearer $OWNER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"nameAr":"بقالة النور","category":"بقالة","descriptionAr":"بقالة الحي","phone":"01000000001","areaId":"'"$AREA_ID"'"}'
```

- المحل الجديد بيبدأ `PENDING`: مش ظاهر في الدليل، وصفحته العامة بترجع 404.
- رابط المحل (`slug`) بيتولد من الاسم الإنجليزي أو رقم، وبيبقى فريد (`shop-xxxx`).
- صاحب المحل بيشوف محلاته في `GET /api/v1/market/my-shops` بحالتها.

### 2) الإدارة تعتمد

```bash
curl "http://localhost:3000/api/v1/admin/shops/pending" -H "Authorization: Bearer $ADMIN_TOKEN"
curl -X POST "http://localhost:3000/api/v1/admin/shops/$SHOP_ID/approve" -H "Authorization: Bearer $ADMIN_TOKEN"
curl -X POST "http://localhost:3000/api/v1/admin/shops/$SHOP_ID/reject"  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H 'Content-Type: application/json' -d '{"reason":"معلومات ناقصة"}'
```

- الاعتماد `PENDING → VERIFIED`، والرفض `PENDING → REJECTED` (مع سبب اختياري).
- كل اعتماد/رفض بيتسجل في `audit_logs` (`shop.approve` / `shop.reject`) وبيوصل لصاحب المحل إشعار `shop.approved` أو `shop.rejected`.
- صاحب المحل مش بيقدر يعتمد نفسه (403)، ومش بيقدر يشوف قائمة الاعتماد (403).
- اعتماد محل معتمد بالفعل بيرجع 400.

### 3) المنتجات بأسعار وصور

```bash
# رفع صورة (صاحب المحل بس): png/jpg/webp، أقصى 2 ميجا
curl -X POST http://localhost:3000/api/v1/uploads/product-image \
  -H "Authorization: Bearer $OWNER_TOKEN" -F "file=@/path/to/photo.png"
# {"key":"....png","url":"/api/v1/uploads/....png","byteSize":12345,"mimeType":"image/png"}

# إضافة منتج
curl -X POST "http://localhost:3000/api/v1/market/shops/$SHOP_ID/products" \
  -H "Authorization: Bearer $OWNER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"nameAr":"لبن جهينة 1 لتر","priceEgp":35,"category":"بقالة","imageUrl":"/api/v1/uploads/....png"}'
```

- السعر بالجنيه ورقم صحيح موجب (`priceEgp`) — صفر أو كسر بيرجع 400.
- المنتج ليه `descriptionAr` و`imageUrl` اختياريين، و`active` (الحذف ناعم: `DELETE` بيخلي `active=false`).
- صاحب محل تاني بيحاول يعدّل منتج مش بتاعه → 404.
- الصور بتتحفظ على القرص في `apps/api/uploads/` (مش في git) وبتتقدّم من `GET /api/v1/uploads/:key` بالنوع الصح.

### 4) الدليل العام والبحث

```bash
curl "http://localhost:3000/api/v1/shops"
curl "http://localhost:3000/api/v1/shops?areaId=$AREA_ID&category=%D8%A8%D9%82%D8%A7%D9%84%D8%A9"
curl "http://localhost:3000/api/v1/shops/$SLUG"
curl "http://localhost:3000/api/v1/market/products?q=%D9%84%D8%A8%D9%86"
```

- الدليل بيوري المحلات `VERIFIED` بس، والمقفول مؤقتًا (`isOpen=false`) بيظهر بعلامة مقفول.
- البحث بالاسم العربي للمنتج أو المحل، وبالنوع، وبالمنطقة — مع ترقيم صفحات (`page`, `limit`, والنتيجة فيها `count`).
- البحث عن محل مرفوض بيرجع صفر نتيجة، وصفحته 404.
- كل اللي فوق متغطي بـ 82 فحص في `apps/api/scripts/smoke-phase6.sh` — النتيجة في `docs/evidence-phase6.txt`.

## لوحة الإدارة (المرحلة 7)

لوحة ويب عربية RTL بتتقدّم من نفس الخادم، على المسار `http://localhost:3000/admin/` — مفيش build تاني ولا سيرفر تاني. الواجهة كلها HTML/CSS/JS عادي من غير أي مكتبة خارجية، فبتشتغل على لابتوبك بدون إنترنت.

### الدخول

```bash
# شغّل الخادم زي المعتاد، وبعدين افتح:
# http://localhost:3000/admin/
# مدير: admin@rabto.local
```

كل البيانات بتيجي من نفس الـ API (`/api/v1/...`)، والصلاحيات بتتفحص **على الخادم** في كل طلب. لو الواجهة خبّت زرار، الخادم كمان بيرفض العملية (403) لو حد نادى الـ API مباشرة.

### الشاشات

| الشاشة | الوظيفة | الصلاحية |
| --- | --- | --- |
| لوحة المعلومات | أرقام الطلبات والصنايعية والمحلات والشكاوى، رسم آخر 14 يوم، أعلى المناطق وأكتر صنايعية شغل، آخر حركات الإدارة | `reports.view` |
| الصنايعية | المستنيين الاعتماد + الكل، اعتماد أو رفض بسبب | `providers.review` |
| المحلات | محلات RABTO Market المستنية الاعتماد، اعتماد أو رفض | `shops.review` |
| الطلبات | كل الطلبات بفلتر الحالة ورقم الطلب، وتفاصيل الطلب (التوجيه، العروض، الشات، التقييم، الشكاوى)، وزرار «تقفيل العروض المنتهية الآن» | `requests.view` |
| الشكاوى | استلام الشكوى وردّ عليها وتقفيلها بردّ بيوصل للعميل | `complaints.manage` |
| الحسابات | بحث وفلتر بالدور والحالة، إيقاف بسبب وتنشيط | `users.manage` |
| الموظفين | إنشاء موظف، تعديل صلاحياته، إيقافه | المدير الأساسي بس |
| التقارير | جداول إحصائية + سجل الإدارة الكامل بالترقيم | `reports.view` |

### الموظفين والصلاحيات

- المدير الأساسي (`ADMIN`) عنده كل الصلاحيات دايمًا.
- الموظف (`STAFF`) بياخد صلاحيات محددة من جدول `admin_permissions`، والفحص بيحصل في `PermissionsGuard` على الخادم.
- الصلاحيات المتاحة: `providers.review`، `shops.review`، `requests.view`، `complaints.manage`، `users.manage`، `reports.view`.
- تغيير صلاحيات موظف بيسري **فورًا** على نفس التوكن، من غير ما يعمل خروج ودخول.
- إنشاء الموظفين وتعديل صلاحياتهم للمدير الأساسي بس، عشان محدش يقدر يزوّد صلاحيات نفسه.

### إيقاف الحساب

- الإيقاف بيحط الحالة `SUSPENDED` ويسجل السبب، **وبيلغي كل جلسات الحساب**.
- التوكن القديم بيترفض فورًا (403)، والدخول الجديد بيترفض كمان.
- المستخدم بيوصله إشعار بالسبب، وعند التنشيط بيوصله إشعار تاني.
- حساب المدير الأساسي مش بيتوقف من اللوحة، ومحدش يقدر يوقف حسابه بنفسه.

### الشكاوى

```bash
# العميل بيعمل شكوى على طلب بتاعه بعد ما الشغل يبدأ
curl -X POST http://localhost:3000/api/v1/requests/$ID/complaints \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"subject":"المبلغ مختلف عن الاتفاق","body":"الصنايعي طلب زيادة"}'
```

الشكوى بتظهر في اللوحة، الموظف بيستلمها (`IN_PROGRESS`) وبعدين بيقفلها بردّ (`CLOSED`)، والردّ بيوصل للعميل كإشعار `complaint.closed`.

### التجربة والصور

```bash
node scripts/seed-demo.mjs                      # بيانات تجريبية وهمية للوحة
./scripts/smoke-phase7.sh                       # 113 فحص على الـ API
node scripts/screenshots-phase7.mjs             # صور حقيقية للشاشات (محتاج chrome + puppeteer-core)
```

- بيانات التجربة كلها وهمية (`demo.*@rabto.local`) وكلمة سرها `Demo#2026pass`.
- الصور في `docs/screenshots/` ونتيجة الفحوصات في `docs/evidence-phase7.txt`.

## الأوامر

| الأمر | الوظيفة |
| --- | --- |
| `npm run build` | تحويل TypeScript لـ dist |
| `npm run start` | تشغيل الخادم |
| `npm run prisma:migrate` | إنشاء migration جديد بعد تعديل المخطط |
| `npm run prisma:deploy` | تطبيق الـ migrations على قاعدة البيانات |
| `node scripts/verify-db.mjs` | فحص المخطط: إنشاء كل الجداول على محرك Postgres والتحقق من العدد |
| `node scripts/dev-db.mjs` | قاعدة بيانات محلية بدون Docker |
| `node scripts/seed-admin.mjs` | إنشاء حساب مدير للتطوير |
| `node scripts/seed-catalog.mjs` | إدخال التخصصات (8) والمناطق (5) |
| `node scripts/counts.mjs` | عدّ المستخدمين والجلسات وحالات الصنايعية وسجل الإدارة |
| `./scripts/smoke-auth.sh` | اختبار المصادقة والصلاحيات (21 فحص) |
| `./scripts/smoke-phase2.sh` | اختبار التسجيل والاعتماد والظهور في البحث (44 فحص) |
| `./scripts/smoke-phase3.sh` | اختبار الطلب والتوجيه وعرض السعر والقبول (79 فحص) |
| `./scripts/smoke-phase4.sh` | اختبار الإشعارات وحالات التنفيذ (55 فحص) |
| `./scripts/smoke-phase4-expiry.sh` | اختبار تقفيل العرض المنتهي وإعادة التوجيه (33 فحص) |
| `./scripts/smoke-phase5.sh` | اختبار الشات والتقييم وأثره على التوجيه (77 فحص) |
| `./scripts/smoke-phase6.sh` | اختبار دليل المحلات: تسجيل، اعتماد، منتجات وصور، وبحث (82 فحص) |
| `./scripts/smoke-phase7.sh` | اختبار لوحة الإدارة: الصلاحيات على الخادم، الاعتماد، الطلبات، الشكاوى، الحسابات، الموظفين، التقارير (113 فحص) |
| `node scripts/seed-demo.mjs` | بيانات تجريبية وهمية للوحة (عملاء، صنايعية، محلات، طلبات، شكاوى، موظفين) |
| `node scripts/screenshots-phase7.mjs` | صور حقيقية لشاشات اللوحة (محتاج Chrome و`puppeteer-core`) |

## المخطط

`apps/api/prisma/schema.prisma` — 21 جدول: users, sessions, devices, trades, areas, provider_profiles, provider_trades, provider_areas, requests, request_assignments, offers, messages, ratings, complaints, notifications, admin_permissions, audit_logs, uploads, shops, products, shop_orders.
و9 enums (منها `Role` بقى فيه `STAFF`). وكل الحذف ناعم بـ `deletedAt`.

## إيه اللي اتعمل وإيه اللي لسه

- [x] مستودع منظم + `.gitignore` + `.env.example` (مفيش أسرار في الكود)
- [x] سكلتون NestJS شغّال + `GET /api/v1/health` بيرجّع حالة قاعدة البيانات
- [x] مخطط Prisma كامل + migration أولى مطبقة
- [x] docker-compose (Postgres 16 + Redis + API) وطريقة تشغيل بدون Docker
- [x] حسابات ودخول: إيميل وكلمة سر، JWT + refresh مع تدوير، أدوار، ورفض على الخادم (المرحلة 1)
- [x] تخصصات ومناطق + تسجيل صنايعي + اعتماد/رفض من الإدارة + غير المعتمد مش بيظهر في البحث (المرحلة 2)
- [x] طلبات + توجيه لصنايعي واحد بس + عرض سعر + قبول العميل + إعادة توجيه عند الرفض (المرحلة 3)
- [x] إشعارات داخل التطبيق + تقفيل العروض المنتهية وإعادة التوجيه تلقائيًا + في الطريق/شغال/خلص (المرحلة 4)
- [x] شات جوه الطلب + تقييم بعد الخدمة بيغيّر ترتيب التوجيه (المرحلة 5)
- [x] دليل المحلات: تسجيل محل، اعتماد الإدارة، منتجات بأسعار وصور، ودليل عام بالبحث (المرحلة 6)
- [x] لوحة إدارة كاملة في الويب على نفس الخادم: اعتماد، طلبات، شكاوى، حسابات، موظفين بصلاحيات، تقارير (المرحلة 7)
- [x] واجهة الموبايل (PWA) للعميل والصنايعي على نفس السيرفر، مع تسجيل بالموبايل وأصحاب المحلات (المرحلة 8)
- [x] مناطق بالمركز والقرية (11 مركز و248 منطقة من ملف واحد) (المرحلة 9)
- [x] تسجيل العملاء خلف مفتاح واحد، مقفول في المرحلة الأولى (المرحلة 10)
- [x] الواجهة بتحدّث نفسها من غير رقم كاش يدوي + اعتماد/رفض قابل للرجوع في اللوحة (المرحلة 11)
- [x] إشعارات موبايل (Web Push بمفاتيح متولدة على السيرفر) + قائمة إشعارات جوه التطبيق (المرحلة 12)
- [x] طلب مفتوح: البث لكل الصنايعية المطابقين، وأول واحد يستلم بياخده بسعر كشف معلن (المرحلة 13)
- [x] الصنايعي يحدد متاح/مش متاح، والطلب ما بيموتش بعد المهلة (المرحلة 14)
- [ ] بناء ملف APK للأندرويد على لابتوب المالك (`apps/android/README.md`)
- [ ] الأوردرات والدفع للمحلات (مرحلة تانية من السوق، بعد الدليل)

## قاعدة توزيع الطلبات (المرحلة 13)

الطلب بيتبعت لكل صنايعي معتمد ومتاح في نفس التخصص ونفس القرية، في نفس اللحظة.
في الوضع الافتراضي (`FIRST_TAKER`) أول واحد يدوس «استلم الطلب» بياخده بسعر الكشف اللي حاططه في ملفه،
والباقي بيتقفل عندهم. لو حبيت ترجع لنظام العروض: متغير بيئة واحد `REQUEST_ROUTING_MODE=OFFERS`
من غير أي تغيير في الكود، وساعتها كل صنايعي بيبعت سعره والعميل بيختار.

- المهلة الافتراضية للطلب المفتوح ساعة (`ASSIGNMENT_TTL_MINUTES`)، وبعدها الطلب بيرجع لنفس الصنايعية
  في جولة تانية لحد 3 جولات (`BROADCAST_MAX_ROUNDS`)، عشان الطلب ما يموتش في صمت والعميل مستني.
- الصنايعي مش بيستلم طلب من غير سعر كشف، ومش بيستلم وهو «مش متاح».
- رقم العميل بيظهر للصنايعي اللي استلم الطلب بس.
- الاختبار: `node scripts/ui-phase13.mjs` في الوضعين (فيه صور حقيقية للشاشات).

## الأمان

- مفيش أي مفتاح أو كلمة سر حقيقية في الكود. كل القيم من `.env`.
- `.env` مستثنى في `.gitignore`.
- مفيش بيانات حقيقية: أي بيانات للاختبار وهمية.

## تطبيق الموبايل (أندرويد) — المرحلة 8

واجهة التطبيق للعميل والصنايعي شغالة على نفس السيرفر: `http://localhost:3000/app/`
(نفس الـ API ونفس الحسابات، مفيش بيانات ثابتة في الواجهة).

```bash
# بعد تشغيل الـ API
open http://localhost:3000/app/     # أو افتحه من متصفح الموبايل على نفس الشبكة
```

غلاف الأندرويد (Capacitor) وخطوات بناء الـ APK على لابتوبك: `apps/android/README.md`
وصف الشاشات واللي لسه محتاج موافقة: `docs/android.md`

اختبار التطبيق بمتصفح حقيقي بمقاس موبايل:

```bash
cd apps/api
OUT=/tmp/shots-app node scripts/mobile-e2e.mjs     # 9 فحوصات: طلب → عرض → قبول → تنفيذ → تقييم + محلات
node scripts/panel-session-test.mjs                # 11 فحص لتجديد جلسة لوحة الإدارة
```
