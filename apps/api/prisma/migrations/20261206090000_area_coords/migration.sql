-- إحداثيات مركز كل منطقة (لاختيار أقرب منطقة من موقع الموبايل)
ALTER TABLE "areas" ADD COLUMN "lat" DOUBLE PRECISION;
ALTER TABLE "areas" ADD COLUMN "lon" DOUBLE PRECISION;
