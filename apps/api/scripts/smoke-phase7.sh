#!/usr/bin/env bash
# المرحلة 7: لوحة الإدارة — الصلاحيات على الخادم، الاعتماد، الطلبات، الشكاوى، الحسابات، الموظفين، التقارير، والملفات الثابتة
set -u
BASE="${BASE:-http://localhost:3000/api/v1}"
HOST="${HOST:-http://localhost:3000}"
BODY=/tmp/rabto-smoke7-body.json
PASS=0; FAIL=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; PASS=$((PASS+1)); else echo "FAIL  $1 (expected [$2], got [$3])"; FAIL=$((FAIL+1)); fi; }
code() { curl -s -o "$BODY" -w '%{http_code}' "$@"; }
bf() { python3 -c "import json;d=json.load(open('$BODY'));print($1)" 2>/dev/null; }
login() { curl -s -o /tmp/rabto-login.json -w '%{http_code}' -X POST "$BASE/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}"; }
token() { python3 -c "import json;print(json.load(open('/tmp/rabto-login.json')).get('accessToken',''))" 2>/dev/null; }
PASSW='Demo#2026pass'

echo "== 0) دخول: مدير، موظفين، وعميل"
C=$(login admin@rabto.local "$ADMIN_PASSWORD"); check "دخول المدير" 200 "$C"; ADM=$(token)
C=$(login demo.staff.review@rabto.local "$PASSW"); check "دخول موظف المراجعة" 200 "$C"; SR=$(token)
C=$(login demo.staff.support@rabto.local "$PASSW"); check "دخول موظف خدمة العملاء" 200 "$C"; SS=$(token)
C=$(login demo.c3@rabto.local "$PASSW"); check "دخول عميل" 200 "$C"; CU=$(token)
C=$(login demo.c6@rabto.local "$PASSW"); check "دخول عميل تاني" 200 "$C"; C6=$(token)

echo "== 1) هوية اللوحة وصلاحياتها"
C=$(code "$BASE/admin/me" -H "Authorization: Bearer $ADM"); check "المدير: /admin/me" 200 "$C"
check "دور المدير" ADMIN "$(bf "d['role']")"
check "المدير عنده كل الصلاحيات" 6 "$(bf "len(d['permissions'])")"
C=$(code "$BASE/admin/me" -H "Authorization: Bearer $SR"); check "الموظف: /admin/me" 200 "$C"
check "دور الموظف" STAFF "$(bf "d['role']")"
check "صلاحيات موظف المراجعة" 3 "$(bf "len(d['permissions'])")"
C=$(code "$BASE/admin/me" -H "Authorization: Bearer $CU"); check "عميل على /admin/me" 403 "$C"
C=$(code "$BASE/admin/me"); check "/admin/me بدون توكن" 401 "$C"

echo "== 2) الصلاحيات بتتفحص على الخادم مش في المتصفح"
C=$(code "$BASE/admin/providers?status=PENDING" -H "Authorization: Bearer $SR"); check "موظف عنده providers.review" 200 "$C"
check "عدد المستنيين" 3 "$(bf "d['count']")"
PROV1=$(bf "d['providers'][0]['id']")
C=$(code "$BASE/admin/providers?status=PENDING" -H "Authorization: Bearer $SS"); check "موظف بدون providers.review" 403 "$C"
C=$(code -X POST "$BASE/admin/providers/$PROV1/approve" -H "Authorization: Bearer $SS"); check "اعتماد بدون صلاحية" 403 "$C"
C=$(code -X POST "$BASE/admin/providers/$PROV1/approve" -H "Authorization: Bearer $SR"); check "اعتماد بصلاحية" 201 "$C"
check "حالة الصنايعي بعد الاعتماد" VERIFIED "$(bf "d['status']")"
C=$(code "$BASE/admin/shops/pending" -H "Authorization: Bearer $SR"); check "قائمة المحلات للموظف" 200 "$C"
check "محلات مستنية" 2 "$(bf "d['count']")"
SHOP1=$(bf "d['shops'][0]['id']")
C=$(code "$BASE/admin/shops/pending" -H "Authorization: Bearer $SS"); check "المحلات لموظف بدون صلاحية" 403 "$C"
C=$(code -X POST "$BASE/admin/shops/$SHOP1/approve" -H "Authorization: Bearer $SR"); check "اعتماد محل من اللوحة" 201 "$C"
C=$(code "$BASE/admin/complaints" -H "Authorization: Bearer $SR"); check "الشكاوى لموظف المراجعة" 403 "$C"
C=$(code "$BASE/admin/complaints" -H "Authorization: Bearer $SS"); check "الشكاوى لخدمة العملاء" 200 "$C"
C=$(code "$BASE/admin/stats" -H "Authorization: Bearer $SR"); check "التقارير لموظف المراجعة" 403 "$C"
C=$(code "$BASE/admin/requests" -H "Authorization: Bearer $SR"); check "الطلبات لموظف المراجعة" 200 "$C"
C=$(code "$BASE/admin/requests" -H "Authorization: Bearer $SS"); check "الطلبات لخدمة العملاء" 403 "$C"
C=$(code "$BASE/admin/staff" -H "Authorization: Bearer $SS"); check "الموظفين مقفولين على المدير" 403 "$C"
C=$(code "$BASE/admin/accounts" -H "Authorization: Bearer $SR"); check "الحسابات بدون users.manage" 403 "$C"

echo "== 3) إدارة الموظفين والصلاحيات"
C=$(code "$BASE/admin/staff" -H "Authorization: Bearer $ADM"); check "قائمة الموظفين" 200 "$C"
check "عدد الموظفين" 2 "$(bf "d['count']")"
C=$(code -X POST "$BASE/admin/staff" -H "Authorization: Bearer $ADM" -H 'Content-Type: application/json' \
  -d '{"email":"panel.staff1@rabto.local","name":"موظف جديد","password":"Staff#2026pass","permissions":["requests.view"]}')
check "إنشاء موظف" 201 "$C"
NEW=$(bf "d['id']")
C=$(login panel.staff1@rabto.local 'Staff#2026pass'); check "دخول الموظف الجديد" 200 "$C"; NS=$(token)
C=$(code "$BASE/admin/requests" -H "Authorization: Bearer $NS"); check "الموظف الجديد يشوف الطلبات" 200 "$C"
C=$(code "$BASE/admin/providers" -H "Authorization: Bearer $NS"); check "الموظف الجديد مش بيشوف الصنايعية" 403 "$C"
C=$(code -X PATCH "$BASE/admin/staff/$NEW/permissions" -H "Authorization: Bearer $ADM" -H 'Content-Type: application/json' \
  -d '{"permissions":["requests.view","providers.review"]}'); check "تزويد صلاحية" 200 "$C"
C=$(code "$BASE/admin/providers" -H "Authorization: Bearer $NS"); check "الصلاحية سريت فورًا (نفس التوكن)" 200 "$C"
C=$(code -X PATCH "$BASE/admin/staff/$NEW/permissions" -H "Authorization: Bearer $ADM" -H 'Content-Type: application/json' \
  -d '{"permissions":[]}'); check "سحب كل الصلاحيات" 200 "$C"
C=$(code "$BASE/admin/providers" -H "Authorization: Bearer $NS"); check "الموظف اتقفل بعد السحب" 403 "$C"
C=$(code -X POST "$BASE/admin/staff" -H "Authorization: Bearer $ADM" -H 'Content-Type: application/json' \
  -d '{"email":"panel.staff2@rabto.local","name":"موظف تاني","password":"Staff#2026pass","permissions":["root.everything"]}')
check "صلاحية غير معروفة" 400 "$C"
C=$(code -X POST "$BASE/admin/staff" -H "Authorization: Bearer $ADM" -H 'Content-Type: application/json' \
  -d '{"email":"panel.staff1@rabto.local","name":"مكرر","password":"Staff#2026pass","permissions":[]}')
check "إيميل موظف مكرر" 400 "$C"
C=$(code -X POST "$BASE/admin/staff" -H "Authorization: Bearer $SS" -H 'Content-Type: application/json' \
  -d '{"email":"panel.staff3@rabto.local","name":"محاولة","password":"Staff#2026pass","permissions":["users.manage"]}')
check "موظف بيحاول يعمل موظف" 403 "$C"

echo "== 4) سجل الإدارة بيسجل كل قرار"
C=$(code "$BASE/admin/audit" -H "Authorization: Bearer $ADM"); check "سجل الإدارة" 200 "$C"
check "فيه اعتماد صنايعي" True "$(bf "any(e['action']=='provider.approve' for e in d['entries'])")"
check "فيه اعتماد محل" True "$(bf "any(e['action']=='shop.approve' for e in d['entries'])")"
check "فيه إنشاء موظف" True "$(bf "any(e['action']=='staff.create' for e in d['entries'])")"
check "مين عمل الحركة مسجل" True "$(bf "any((e['actor'] or {}).get('role')=='ADMIN' for e in d['entries'])")"

echo "== 5) متابعة الطلبات والتوجيه"
C=$(code "$BASE/admin/requests" -H "Authorization: Bearer $ADM"); check "كل الطلبات" 200 "$C"
check "عدد الطلبات" 12 "$(bf "d['count']")"
C=$(code "$BASE/admin/requests?status=RATED" -H "Authorization: Bearer $ADM"); check "فلتر الحالة" 200 "$C"
check "طلبات متقيّمة" 3 "$(bf "d['count']")"
C=$(code -G "$BASE/admin/requests" --data-urlencode "q=RB-000004" -H "Authorization: Bearer $ADM"); check "بحث برقم الطلب" 200 "$C"
check "نتيجة واحدة" 1 "$(bf "d['count']")"
REQ4=$(bf "d['requests'][0]['id']")
C=$(code "$BASE/admin/requests/$REQ4" -H "Authorization: Bearer $ADM"); check "تفاصيل الطلب" 200 "$C"
check "توجيه واحد" 1 "$(bf "len(d['assignments'])")"
check "عرض واحد" 1 "$(bf "len(d['offers'])")"
check "رسايل الشات" 2 "$(bf "d['messages']")"
check "اسم الصنايعي في التوجيه" True "$(bf "len(d['assignments'][0]['providerName'])>0")"
C=$(code "$BASE/admin/requests/00000000-0000-0000-0000-000000000000" -H "Authorization: Bearer $ADM"); check "طلب مش موجود" 404 "$C"
C=$(code -X POST "$BASE/admin/assignments/sweep" -H "Authorization: Bearer $ADM"); check "تقفيل العروض المنتهية من اللوحة" 201 "$C"

echo "== 6) الشكاوى من العميل للوحة"
C=$(code -X POST "$BASE/requests/$REQ4/complaints" -H "Authorization: Bearer $CU" -H 'Content-Type: application/json' \
  -d '{"subject":"المبلغ مختلف عن الاتفاق","body":"الصنايعي طلب زيادة"}'); check "شكوى عميل مش صاحب الطلب" 404 "$C"
REQ3=$(curl -s -G "$BASE/admin/requests" --data-urlencode "q=RB-000003" -H "Authorization: Bearer $ADM" | python3 -c "import sys,json;print(json.load(sys.stdin)['requests'][0]['id'])")
C=$(code -X POST "$BASE/requests/$REQ3/complaints" -H "Authorization: Bearer $CU" -H 'Content-Type: application/json' \
  -d '{"subject":"الشغل محتاج مراجعة","body":"الباب لسه بيزيق"}'); check "إنشاء شكوى على طلبه" 201 "$C"
COMP=$(bf "d['id']"); check "حالة الشكوى" OPEN "$(bf "d['status']")"
C=$(code -X POST "$BASE/requests/$REQ3/complaints" -H "Authorization: Bearer $CU" -H 'Content-Type: application/json' -d '{"subject":"x"}')
check "موضوع قصير جدًا" 400 "$C"
C=$(code "$BASE/complaints/my" -H "Authorization: Bearer $CU"); check "شكاوى العميل" 200 "$C"
check "الشكوى ظاهرة للعميل" True "$(bf "any(c['id']=='$COMP' for c in d['complaints'])")"
C=$(code "$BASE/admin/complaints" -H "Authorization: Bearer $SS"); check "الشكاوى في اللوحة" 200 "$C"
check "عدد الشكاوى" 4 "$(bf "d['count']")"
C=$(code -X POST "$BASE/admin/complaints/$COMP/claim" -H "Authorization: Bearer $SS"); check "استلام الشكوى" 201 "$C"
check "حالتها بعد الاستلام" IN_PROGRESS "$(bf "d['status']")"
C=$(code -X POST "$BASE/admin/complaints/$COMP/close" -H "Authorization: Bearer $SS" -H 'Content-Type: application/json' -d '{"note":"اتواصلنا مع الصنايعي واتفقنا على إعادة الشغل"}')
check "قفل الشكوى" 201 "$C"
check "حالة الشكوى بعد القفل" CLOSED "$(bf "d['status']")"
C=$(code -X POST "$BASE/admin/complaints/$COMP/close" -H "Authorization: Bearer $SS" -H 'Content-Type: application/json' -d '{"note":"تاني"}')
check "قفل شكوى مقفولة" 400 "$C"
check "وصل للعميل إشعار القفل" True "$(curl -s "$BASE/notifications" -H "Authorization: Bearer $CU" | python3 -c "import sys,json;print(any(n['kind']=='complaint.closed' for n in json.load(sys.stdin)['notifications']))")"
check "وصل للعميل إشعار الاستلام" True "$(curl -s "$BASE/notifications" -H "Authorization: Bearer $CU" | python3 -c "import sys,json;print(any(n['kind']=='complaint.received' for n in json.load(sys.stdin)['notifications']))")"

echo "== 7) إيقاف وتنشيط الحسابات"
C=$(code -G "$BASE/admin/accounts" --data-urlencode "q=demo.c6@rabto.local" -H "Authorization: Bearer $ADM"); check "بحث عن حساب" 200 "$C"
ACC6=$(bf "d['accounts'][0]['id']"); check "نتيجة واحدة" 1 "$(bf "d['count']")"
C=$(code -X POST "$BASE/admin/accounts/$ACC6/suspend" -H "Authorization: Bearer $SR" -H 'Content-Type: application/json' -d '{"reason":"اختبار"}')
check "إيقاف بدون users.manage" 403 "$C"
C=$(code -X POST "$BASE/admin/accounts/$ACC6/suspend" -H "Authorization: Bearer $ADM" -H 'Content-Type: application/json' -d '{"reason":"إساءة استخدام في الشات"}')
check "إيقاف الحساب" 201 "$C"
check "حالة الحساب" SUSPENDED "$(bf "d['status']")"
check "السبب متسجل" "إساءة استخدام في الشات" "$(bf "d['suspendedReason']")"
C=$(code "$BASE/complaints/my" -H "Authorization: Bearer $C6"); check "التوكن القديم اترفض فورًا" 403 "$C"
C=$(login demo.c6@rabto.local "$PASSW"); check "دخول حساب موقوف" 403 "$C"
C=$(code -X POST "$BASE/admin/accounts/$ACC6/reactivate" -H "Authorization: Bearer $ADM"); check "تنشيط الحساب" 201 "$C"
check "حالة الحساب بعد التنشيط" ACTIVE "$(bf "d['status']")"
C=$(login demo.c6@rabto.local "$PASSW"); check "دخول بعد التنشيط" 200 "$C"; C6=$(token)
C=$(code "$BASE/complaints/my" -H "Authorization: Bearer $C6"); check "العميل رجع يستخدم حسابه" 200 "$C"
ADMID=$(curl -s "$BASE/admin/me" -H "Authorization: Bearer $ADM" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
C=$(code -X POST "$BASE/admin/accounts/$ADMID/suspend" -H "Authorization: Bearer $ADM" -H 'Content-Type: application/json' -d '{"reason":"x"}')
check "إيقاف حساب المدير نفسه" 400 "$C"
C=$(code -X POST "$BASE/admin/accounts/$ACC6/reactivate" -H "Authorization: Bearer $ADM"); check "إعادة تنشيط حساب نشط" 400 "$C"
SSID=$(curl -s "$BASE/admin/me" -H "Authorization: Bearer $SS" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
C=$(code -X POST "$BASE/admin/accounts/$SSID/suspend" -H "Authorization: Bearer $ADM" -H 'Content-Type: application/json' -d '{"reason":"إيقاف موظف"}')
check "إيقاف موظف" 201 "$C"
C=$(code "$BASE/admin/complaints" -H "Authorization: Bearer $SS"); check "توكن الموظف الموقوف" 403 "$C"
C=$(code -X POST "$BASE/admin/accounts/$SSID/reactivate" -H "Authorization: Bearer $ADM"); check "تنشيط الموظف" 201 "$C"
C=$(code "$BASE/admin/complaints" -H "Authorization: Bearer $SS"); check "الموظف رجع (نفس التوكن)" 200 "$C"

echo "== 8) التقارير والإحصائيات"
C=$(code "$BASE/admin/stats" -H "Authorization: Bearer $ADM"); check "الإحصائيات" 200 "$C"
check "إجمالي الطلبات" 12 "$(bf "d['requests']['total']")"
check "عدد التقييمات" 3 "$(bf "d['ratings']['count']")"
check "متوسط التقييم" 4.67 "$(bf "d['ratings']['avg']")"
check "صنايعية معتمدين" 5 "$(bf "[r['count'] for r in d['providers']['byStatus'] if r['key']=='VERIFIED'][0]")"
check "محلات معتمدة" 3 "$(bf "[r['count'] for r in d['shops']['byStatus'] if r['key']=='VERIFIED'][0]")"
check "منتجات نشطة" 5 "$(bf "d['products']['active']")"
check "آخر 14 يوم" 14 "$(bf "len(d['requests']['last14'])")"
check "أعلى المناطق" True "$(bf "len(d['topAreas'])>0")"
check "أعلى صنايعية" True "$(bf "len(d['topProviders'])>0")"
check "شكاوى مقفولة" 2 "$(bf "[r['count'] for r in d['complaints']['byStatus'] if r['key']=='CLOSED'][0]")"

echo "== 9) اللوحة نفسها بتتقدّم من نفس الخادم"
C=$(code "$HOST/admin/"); check "صفحة اللوحة" 200 "$C"
check "عنوان اللوحة" True "$(grep -q 'لوحة إدارة RABTO' "$BODY" && echo True || echo False)"
C=$(code "$HOST/admin/app.js"); check "ملف الواجهة" 200 "$C"
check "الواجهة بتكلم /api/v1" True "$(grep -q "/api/v1" "$BODY" && echo True || echo False)"
C=$(code "$HOST/admin/styles.css"); check "ملف التنسيق" 200 "$C"
check "هوية RABTO في التنسيق" True "$(grep -qi '#08A6A6' "$BODY" && echo True || echo False)"
C=$(curl -s -o /dev/null -w '%{http_code}' "$HOST/admin"); check "تحويل /admin لـ /admin/" 301 "$C"
C=$(code "$HOST/admin/../package.json"); check "محاولة قراءة ملف برة مجلد اللوحة" 404 "$C"

echo
echo "RESULT pass=$PASS fail=$FAIL"
[ "$FAIL" = "0" ] || exit 1
