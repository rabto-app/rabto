# دليل التشغيل والنسخ الاحتياطي

## نسخة احتياطية (Docker)

```bash
docker compose exec db pg_dump -U rabto rabto > backup-$(date +%F).sql
```

## استرجاع

```bash
cat backup-2026-12-05.sql | docker compose exec -T db psql -U rabto -d rabto
```

## إعادة ضبط قاعدة البيانات في التطوير

```bash
cd apps/api && npx prisma migrate reset --force
```

## تغيير المخطط

1. عدّل `apps/api/prisma/schema.prisma`
2. `npm run prisma:migrate -- --name وصف_التغيير`
3. راجع ملف الـ SQL اللي اتولد في `prisma/migrations/` قبل أي تطبيق على قاعدة حقيقية

## ملاحظات

- قاعدة البيانات المحلية (`./pgdata`) للتطوير بس، ومش جزء من المستودع.
- أي نسخة احتياطية لازم تتحفظ بره جهاز التطوير.
