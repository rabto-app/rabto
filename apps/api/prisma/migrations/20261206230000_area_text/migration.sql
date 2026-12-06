-- منطقة مكتوبة باليد (للنجوع والعزب اللي مش في القائمة)
ALTER TABLE "requests" ADD COLUMN "areaText" TEXT;
ALTER TABLE "provider_profiles" ADD COLUMN "areaText" TEXT;
ALTER TABLE "shops" ADD COLUMN "areaText" TEXT;
