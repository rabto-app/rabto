# RABTO — المرحلة 0 (الأساس)

مستودع المنصة الحقيقية. المرحلة دي فيها: هيكل المشروع، سكلتون NestJS شغّال، مخطط قاعدة البيانات كامل مع أول migration، وبيئة تشغيل محلية بأمر واحد. **مفيش أي خدمة مدفوعة، ولا حساب اتعمل، ولا بيانات حقيقية.**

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
export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5433/postgres"
npx prisma migrate deploy
npm run build
node dist/main.js
```

اختبار:

```bash
curl http://localhost:3000/api/v1/health
# {"status":"ok","service":"rabto-api","version":"0.1.0","phase":"phase-0-foundation","db":"up",...}
```

> ملاحظة: الـ PGlite بيخدم اتصال واحد في المرة. لو حابب تشتغل بأدوات تانية على نفس القاعدة (psql أو Prisma Studio) في نفس الوقت، استخدم Docker أو Postgres مثبّت على الجهاز.

## 3) تشغيل على Postgres مثبّت عندك

عدّل `apps/api/.env`:

```
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/rabto?schema=public"
```

ثم نفس الخطوات: `npx prisma migrate deploy` ثم `npm run build` ثم `node dist/main.js`.

## الأوامر

| الأمر | الوظيفة |
| --- | --- |
| `npm run build` | تحويل TypeScript لـ dist |
| `npm run start` | تشغيل الخادم |
| `npm run prisma:migrate` | إنشاء migration جديد بعد تعديل المخطط |
| `npm run prisma:deploy` | تطبيق الـ migrations على قاعدة البيانات |
| `node scripts/verify-db.mjs` | فحص المخطط: إنشاء كل الجداول على محرك Postgres والتحقق من العدد |
| `node scripts/dev-db.mjs` | قاعدة بيانات محلية بدون Docker |

## المخطط

`apps/api/prisma/schema.prisma` — 21 جدول: users, sessions, devices, trades, areas, provider_profiles, provider_trades, provider_areas, requests, request_assignments, offers, messages, ratings, complaints, notifications, admin_permissions, audit_logs, uploads, shops, products, shop_orders.
و9 enums. وكل الحذف ناعم بـ `deletedAt`.

## إيه اللي اتعمل وإيه اللي لسه

- [x] مستودع منظم + `.gitignore` + `.env.example` (مفيش أسرار في الكود)
- [x] سكلتون NestJS شغّال + `GET /api/v1/health` بيرجّع حالة قاعدة البيانات
- [x] مخطط Prisma كامل + migration أولى مطبقة
- [x] docker-compose (Postgres 16 + Redis + API) وطريقة تشغيل بدون Docker
- [ ] حسابات ودخول (المرحلة 1)
- [ ] الطلبات والتوزيع وعرض السعر (المرحلة 3)
- [ ] الشات والإشعارات (المرحلة 4)
- [ ] لوحة الإدارة (المرحلة 5)

## الأمان

- مفيش أي مفتاح أو كلمة سر حقيقية في الكود. كل القيم من `.env`.
- `.env` مستثنى في `.gitignore`.
- مفيش بيانات حقيقية: أي بيانات للاختبار وهمية.
