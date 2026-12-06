#!/usr/bin/env bash
# المرحلة 6: دليل المحلات (RABTO Market) — تسجيل محل، اعتماد الإدارة، منتجات بأسعار وصور، ودليل عام بالبحث
set -u
BASE="${BASE:-http://localhost:3000/api/v1}"
HOST="${HOST:-http://localhost:3000}"
BODY=/tmp/rabto-smoke6-body.json
PASS=0; FAIL=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; PASS=$((PASS+1)); else echo "FAIL  $1 (expected [$2], got [$3])"; FAIL=$((FAIL+1)); fi; }
code() { curl -s -o "$BODY" -w '%{http_code}' "$@"; }
bf() { python3 -c "import json;d=json.load(open('$BODY'));print($1)" 2>/dev/null; }
login() { curl -s -X POST "$BASE/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" | python3 -c "import sys,json;print(json.load(sys.stdin).get('accessToken',''))" 2>/dev/null; }

echo "== 0) تجهيز: مدير، وصاحبين محلات"
ADM=$(login admin@rabto.local "$ADMIN_PASSWORD"); [ -n "$ADM" ] && echo "PASS  admin login" && PASS=$((PASS+1)) || { echo "FAIL  admin login"; FAIL=$((FAIL+1)); }
O1=$(login owner1@rabto.local 'Passw0rd!23'); O2=$(login owner2@rabto.local 'Passw0rd!23')
[ -n "$O1" ] && echo "PASS  owner1 login" && PASS=$((PASS+1)) || { echo "FAIL  owner1 login"; FAIL=$((FAIL+1)); }
[ -n "$O2" ] && echo "PASS  owner2 login" && PASS=$((PASS+1)) || { echo "FAIL  owner2 login"; FAIL=$((FAIL+1)); }

echo "== 1) صاحب محل يسجّل محله — يبدأ PENDING ومش ظاهر للعامة"
C=$(code -X POST "$BASE/market/shops" -H "Authorization: Bearer $O1" -H 'Content-Type: application/json' \
  -d '{"nameAr":"بقالة النور","category":"بقالة","descriptionAr":"بقالة في المعابدة فيها كل حاجة","phone":"01000000001","areaSlug":"maabda"}')
check "POST /market/shops" 201 "$C"
SHOP1=$(bf "d['id']"); SLUG1=$(bf "d['slug']")
check "حالة المحل" PENDING "$(bf "d['status']")"
check "رابط المحل بيبدأ بـ shop-" True "$(bf "d['slug'].startswith('shop-')")"
C=$(code "$BASE/shops"); check "الدليل العام" 200 "$C"
check "المحل المعلّق مش في الدليل" 0 "$(bf "d['count']")"
C=$(code "$BASE/shops/$SLUG1"); check "صفحة محل معلّق للعامة" 404 "$C"
C=$(code -X POST "$BASE/market/shops" -H 'Content-Type: application/json' -d '{"nameAr":"بدون توكن","category":"بقالة"}'); check "إنشاء محل بدون توكن" 401 "$C"

echo "== 2) اعتماد المحل من الإدارة"
C=$(code "$BASE/admin/shops/pending" -H "Authorization: Bearer $O1"); check "صاحب محل يشوف قائمة الاعتماد" 403 "$C"
C=$(code "$BASE/admin/shops/pending" -H "Authorization: Bearer $ADM"); check "المدير يشوف المعلّقين" 200 "$C"
check "عدد المعلّقين" 1 "$(bf "d['count']")"
check "بيانات صاحب المحل ظاهرة" "owner1@rabto.local" "$(bf "d['shops'][0]['owner']['email']")"
C=$(code -X POST "$BASE/admin/shops/$SHOP1/approve" -H "Authorization: Bearer $O1"); check "صاحب المحل يعتمد نفسه" 403 "$C"
C=$(code -X POST "$BASE/admin/shops/$SHOP1/approve" -H "Authorization: Bearer $ADM"); check "اعتماد المحل" 201 "$C"
check "حالة المحل بعد الاعتماد" VERIFIED "$(bf "d['status']")"
check "إشعار لصاحب المحل" shop.approved "$(curl -s "$BASE/notifications" -H "Authorization: Bearer $O1" | python3 -c "import sys,json;print([n['kind'] for n in json.load(sys.stdin)['notifications']][0])")"
C=$(code -X POST "$BASE/admin/shops/$SHOP1/approve" -H "Authorization: Bearer $ADM"); check "اعتماد تاني لنفس المحل" 400 "$C"

echo "== 3) المحل ظهر في الدليل"
C=$(code "$BASE/shops"); check "الدليل العام" 200 "$C"
check "عدد المحلات" 1 "$(bf "d['count']")"
check "اسم المحل" "بقالة النور" "$(bf "d['shops'][0]['nameAr']")"
check "المنطقة" "المعابدة" "$(bf "d['shops'][0]['area']['nameAr']")"
C=$(code "$BASE/shops/$SLUG1"); check "صفحة المحل بالرابط" 200 "$C"
check "منتجات المحل" 0 "$(bf "len(d['products'])")"

echo "== 4) إضافة منتجات بأسعار"
C=$(code -X POST "$BASE/market/shops/$SHOP1/products" -H "Authorization: Bearer $O1" -H 'Content-Type: application/json' \
  -d '{"nameAr":"لبن جهينة 1 لتر","priceEgp":35,"unit":"علبة","descriptionAr":"لبن طويل الأجل"}')
check "منتج 1" 201 "$C"; P1=$(bf "d['id']")
C=$(code -X POST "$BASE/market/shops/$SHOP1/products" -H "Authorization: Bearer $O1" -H 'Content-Type: application/json' \
  -d '{"nameAr":"عيش بلدي","priceEgp":5,"unit":"رغيف"}')
check "منتج 2" 201 "$C"
C=$(code -X POST "$BASE/market/shops/$SHOP1/products" -H "Authorization: Bearer $O1" -H 'Content-Type: application/json' \
  -d '{"nameAr":"جبنة رومي","priceEgp":180,"unit":"كيلو"}')
check "منتج 3" 201 "$C"; P3=$(bf "d['id']")
check "سعر المنتج بالجنيه" 35 "$(code "$BASE/shops/$SLUG1" >/dev/null; python3 -c "import json;d=json.load(open('$BODY'));print([p['priceEgp'] for p in d['products'] if p['nameAr']=='لبن جهينة 1 لتر'][0])")"
C=$(code -X POST "$BASE/market/shops/$SHOP1/products" -H "Authorization: Bearer $O2" -H 'Content-Type: application/json' -d '{"nameAr":"منتج من حد تاني","priceEgp":10}'); check "صاحب محل تاني يضيف منتج" 404 "$C"

echo "== 5) البحث في الدليل"
C=$(code -G "$BASE/market/products" --data-urlencode "q=لبن"); check "بحث بالاسم" 200 "$C"
check "نتيجة اللبن" 1 "$(bf "d['count']")"
check "المحل في نتيجة البحث" "بقالة النور" "$(bf "d['products'][0]['shop']['nameAr']")"
C=$(code -G "$BASE/market/products" --data-urlencode "category=بقالة"); check "بحث بالنوع" 3 "$(bf "d['count']")"
C=$(code "$BASE/market/products?area=maabda"); check "بحث بالمنطقة" 3 "$(bf "d['count']")"
C=$(code "$BASE/market/products?shop=$SLUG1"); check "منتجات محل واحد" 3 "$(bf "d['count']")"
C=$(code -G "$BASE/market/products" --data-urlencode "q=حاجة-مش-موجودة"); check "بحث بدون نتيجة" 0 "$(bf "d['count']")"
C=$(code -G "$BASE/shops" --data-urlencode "q=لبن"); check "بحث محلات باسم منتج" 1 "$(bf "d['count']")"
C=$(code "$BASE/shops/categories"); check "أنواع المحلات" "['بقالة']" "$(bf "d['categories']")"

echo "== 6) تعديل سعر وحذف منتج"
C=$(code -X PATCH "$BASE/market/shops/$SHOP1/products/$P1" -H "Authorization: Bearer $O1" -H 'Content-Type: application/json' -d '{"priceEgp":40}'); check "تعديل السعر" 200 "$C"
check "السعر الجديد" 40 "$(bf "d['priceEgp']")"
C=$(code -G "$BASE/market/products" --data-urlencode "q=لبن"); check "البحث بعد التعديل" 40 "$(bf "d['products'][0]['priceEgp']")"
C=$(code -X DELETE "$BASE/market/shops/$SHOP1/products/$P3" -H "Authorization: Bearer $O1"); check "حذف منتج" 200 "$C"
C=$(code -G "$BASE/market/products" --data-urlencode "category=بقالة"); check "العدد بعد الحذف" 2 "$(bf "d['count']")"
C=$(code -X DELETE "$BASE/market/shops/$SHOP1/products/$P3" -H "Authorization: Bearer $O1"); check "حذف منتج محذوف" 404 "$C"

echo "== 7) بيانات غلط"
C=$(code -X POST "$BASE/market/shops/$SHOP1/products" -H "Authorization: Bearer $O1" -H 'Content-Type: application/json' -d '{"nameAr":"سعر صفر","priceEgp":0}'); check "سعر 0" 400 "$C"
C=$(code -X POST "$BASE/market/shops/$SHOP1/products" -H "Authorization: Bearer $O1" -H 'Content-Type: application/json' -d '{"nameAr":"سعر كسر","priceEgp":12.5}'); check "سعر بكسر" 400 "$C"
C=$(code -X POST "$BASE/market/shops/$SHOP1/products" -H "Authorization: Bearer $O1" -H 'Content-Type: application/json' -d '{"nameAr":"","priceEgp":10}'); check "اسم فاضي" 400 "$C"
C=$(code -X POST "$BASE/market/shops" -H "Authorization: Bearer $O1" -H 'Content-Type: application/json' -d '{"nameAr":"محل بمنطقة غلط","category":"بقالة","areaSlug":"not-an-area"}'); check "منطقة غلط" 400 "$C"
C=$(code -X PATCH "$BASE/market/shops/$SHOP1" -H "Authorization: Bearer $O2" -H 'Content-Type: application/json' -d '{"nameAr":"محاولة تعديل"}'); check "تعديل محل حد تاني" 404 "$C"

echo "== 8) صور المنتجات: رفع صورة حقيقية وربطها بالمنتج"
python3 - <<'PY'
import base64
png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')
open('/tmp/rabto-test.png','wb').write(png)
open('/tmp/rabto-test.txt','w').write('not an image')
open('/tmp/rabto-big.png','wb').write(b'\x89PNG\r\n\x1a\n' + b'0'*(3*1024*1024))
PY
C=$(code -X POST "$BASE/uploads/product-image" -H "Authorization: Bearer $O1" -F "file=@/tmp/rabto-test.png;type=image/png"); check "رفع صورة PNG" 201 "$C"
IMGKEY=$(bf "d['key']"); IMGURL=$(bf "d['url']")
check "الصورة اتحفظت بمفتاح" True "$(bf "d['key'].endswith('.png')")"
check "حجم الصورة المسجل" "$(stat -c%s /tmp/rabto-test.png)" "$(bf "d['byteSize']")"
C=$(curl -s -o /tmp/rabto-downloaded.png -w '%{http_code}' "$HOST$IMGURL"); check "تحميل الصورة" 200 "$C"
check "نفس البايتات" True "$(cmp -s /tmp/rabto-test.png /tmp/rabto-downloaded.png && echo True || echo False)"
check "نوع المحتوى" image/png "$(curl -s -o /dev/null -w '%{content_type}' "$HOST$IMGURL")"
C=$(code -X POST "$BASE/uploads/product-image" -H "Authorization: Bearer $O1" -F "file=@/tmp/rabto-test.txt;type=text/plain"); check "رفع ملف مش صورة" 400 "$C"
C=$(code -X POST "$BASE/uploads/product-image" -H "Authorization: Bearer $O1" -F "file=@/tmp/rabto-big.png;type=image/png"); check "صورة أكبر من 2 ميجا" 413 "$C"
C=$(code -X POST "$BASE/uploads/product-image" -F "file=@/tmp/rabto-test.png;type=image/png" -H "Authorization: Bearer wrong"); check "رفع بتوكن غلط" 401 "$C"
C=$(code -X PATCH "$BASE/market/shops/$SHOP1/products/$P1" -H "Authorization: Bearer $O1" -H 'Content-Type: application/json' -d "{\"imageUrl\":\"$IMGURL\"}"); check "ربط الصورة بالمنتج" 200 "$C"
check "الصورة في المنتج" "$IMGURL" "$(bf "d['imageUrl']")"
C=$(code -G "$BASE/market/products" --data-urlencode "q=لبن"); check "الصورة في البحث العام" "$IMGURL" "$(bf "d['products'][0]['imageUrl']")"
C=$(code "$BASE/uploads/../etc/passwd"); check "محاولة قراءة ملف تاني" 404 "$C"

echo "== 9) محل تاني في منطقة تانية"
C=$(code -X POST "$BASE/market/shops" -H "Authorization: Bearer $O2" -H 'Content-Type: application/json' \
  -d '{"nameAr":"مواد بناء أبنوب","category":"مواد بناء","areaSlug":"abnub","phone":"01000000002"}')
check "محل تاني" 201 "$C"; SHOP2=$(bf "d['id']"); SLUG2=$(bf "d['slug']")
C=$(code -X POST "$BASE/admin/shops/$SHOP2/approve" -H "Authorization: Bearer $ADM"); check "اعتماد المحل التاني" 201 "$C"
C=$(code -X POST "$BASE/market/shops/$SHOP2/products" -H "Authorization: Bearer $O2" -H 'Content-Type: application/json' -d '{"nameAr":"أسمنت 50 كيلو","priceEgp":95,"unit":"شيكارة"}')
check "منتج في المحل التاني" 201 "$C"
C=$(code "$BASE/shops"); check "عدد المحلات" 2 "$(bf "d['count']")"
C=$(code "$BASE/shops?area=abnub"); check "فلتر المحلات بالمنطقة" 1 "$(bf "d['count']")"
C=$(code -G "$BASE/market/products" --data-urlencode "q=أسمنت"); check "بحث عن الأسمنت" 1 "$(bf "d['count']")"
C=$(code "$BASE/shops/categories"); check "الأنواع" "['بقالة', 'مواد بناء']" "$(bf "d['categories']")"
C=$(code "$BASE/shops?limit=1"); check "صفحة واحدة" 1 "$(bf "d['count']")"
check "الإجمالي الكلي" 2 "$(bf "d['total']")"

echo "== 10) محل مرفوض ومحل مقفول"
C=$(code -X POST "$BASE/market/shops" -H "Authorization: Bearer $O2" -H 'Content-Type: application/json' -d '{"nameAr":"محل مرفوض","category":"بقالة","areaSlug":"maabda"}')
check "محل تالت" 201 "$C"; SHOP3=$(bf "d['id']"); SLUG3=$(bf "d['slug']")
C=$(code -X POST "$BASE/admin/shops/$SHOP3/reject" -H "Authorization: Bearer $ADM" -H 'Content-Type: application/json' -d '{"reason":"معلومات ناقصة"}'); check "رفض المحل" 201 "$C"
check "حالة المحل" REJECTED "$(bf "d['status']")"
check "إشعار الرفض" shop.rejected "$(curl -s "$BASE/notifications" -H "Authorization: Bearer $O2" | python3 -c "import sys,json;print([n['kind'] for n in json.load(sys.stdin)['notifications']][0])")"
C=$(code "$BASE/shops/$SLUG3"); check "المحل المرفوض للعامة" 404 "$C"
C=$(code "$BASE/market/my-shops" -H "Authorization: Bearer $O2"); check "صاحب المحل يشوف محله" 200 "$C"
check "الحالة في حساب صاحبه" "['REJECTED', 'VERIFIED']" "$(bf "sorted(s['status'] for s in d['shops'])")"
C=$(code -G "$BASE/shops" --data-urlencode "q=مرفوض"); check "المرفوض مش في البحث" 0 "$(bf "d['count']")"
C=$(code -X PATCH "$BASE/market/shops/$SHOP1" -H "Authorization: Bearer $O1" -H 'Content-Type: application/json' -d '{"isOpen":false}'); check "قفل المحل مؤقتًا" 200 "$C"
C=$(code "$BASE/shops/$SLUG1"); check "المحل المقفول لسه ظاهر" False "$(bf "d['isOpen']")"

echo
echo "RESULT pass=$PASS fail=$FAIL"
[ "$FAIL" -eq 0 ]
