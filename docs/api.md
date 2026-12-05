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
| 409 | الإيميل مستخدم بالفعل |

## ملاحظات أمان

- access token عمره 15 دقيقة، والـ refresh 30 يوم ومخزّن مشفّر (SHA-256) في جدول sessions.
- كل طلب محمي بيعيد قراءة حالة الحساب من قاعدة البيانات، فإيقاف حساب بيسري فورًا.
- مفيش أي مفتاح في الكود: `JWT_SECRET` من البيئة.
