-- مواعيد الشغل (نص حر) للصنايعي وللمحل
ALTER TABLE "provider_profiles" ADD COLUMN "workingHours" TEXT;
ALTER TABLE "shops" ADD COLUMN "workingHours" TEXT;
