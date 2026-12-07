#!/usr/bin/env bash
# المرحلة 4 (جزء المهلة): العرض بيفوت لوحده، والطلب بيتوجه تلقائيًا لصنايعي تاني
# لازم الخادم يشتغل بـ ASSIGNMENT_TTL_MINUTES صغيرة (زي 0.05 = 3 ثواني) و SWEEP_INTERVAL_SECONDS صغيرة (زي 2)
set -u
BASE="${BASE:-http://localhost:3000/api/v1}"
BODY=/tmp/rabto-smoke4x-body.json
PASS=0; FAIL=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; PASS=$((PASS+1)); else echo "FAIL  $1 (expected [$2], got [$3])"; FAIL=$((FAIL+1)); fi; }
code() { curl -s -o "$BODY" -w '%{http_code}' "$@"; }
bf() { python3 -c "import json;d=json.load(open('$BODY'));print($1)" 2>/dev/null; }
login() { curl -s -X POST "$BASE/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" | python3 -c "import sys,json;print(json.load(sys.stdin).get('accessToken',''))" 2>/dev/null; }

echo "== 0) تجهيز: مدير، عميل، 3 صنايعية سباكة في المعابدة"
ATOK=$(login admin@rabto.local "$ADMIN_PASSWORD"); [ -n "$ATOK" ] && echo "PASS  admin login" && PASS=$((PASS+1)) || { echo "FAIL  admin login"; FAIL=$((FAIL+1)); }
CTOK=$(login customer1@rabto.local 'Passw0rd!23'); [ -n "$CTOK" ] && echo "PASS  customer login" && PASS=$((PASS+1)) || { echo "FAIL  customer login"; FAIL=$((FAIL+1)); }
setup_provider() {
  local c
  c=$(code -X POST "$BASE/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"Passw0rd!23\",\"name\":\"$2\",\"role\":\"PROVIDER\",\"phone\":\"010$(printf %08d $((RANDOM*RANDOM%100000000)))\",\"tradeSlugs\":[\"plumbing\"],\"areaSlugs\":[\"maabda\"]}")
  check "register $1" 201 "$c"
  R_TOK=$(bf "d['accessToken']")
  c=$(code -X PUT "$BASE/providers/me" -H "Authorization: Bearer $R_TOK" -H 'Content-Type: application/json' -d '{"bio":"سباك","tradeSlugs":["plumbing"],"areaSlugs":["maabda"]}')
  check "profile $1" 200 "$c"
  R_PROF=$(bf "d['id']")
  c=$(code -X POST "$BASE/admin/providers/$R_PROF/approve" -H "Authorization: Bearer $ATOK")
  check "approve $1" 201 "$c"
}
setup_provider p1@rabto.local "أسطى سباكة ١"; P1TOK=$R_TOK
setup_provider p2@rabto.local "أسطى سباكة ٢"; P2TOK=$R_TOK
setup_provider p3@rabto.local "أسطى سباكة ٣"; P3TOK=$R_TOK

echo "== 1) طلب جديد — العرض مفتوح 3 ثواني بس في التجربة دي"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' \
  -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"سلكة في المطبخ"}')
check "create request" 201 "$C"
R=$(bf "d['id']")
check "matched at first" True "$(bf "d['routing']['matched']")"
check "كل الصنايعية المطابقين عندهم عرض مفتوح" 3 "$(bf "len([a for a in d['assignments'] if a['status']=='OFFERED'])")"
echo "    request: $R"

echo "== 2) نستنى المهلة تعدي — من غير أي أمر يدوي"
sleep 6
C=$(code "$BASE/requests/$R" -H "Authorization: Bearer $CTOK"); check "GET request" 200 "$C"
EXPIRED_AUTO=$(bf "len([a for a in d['assignments'] if a['status']=='EXPIRED'])")
REROUTES=$(bf "d['reroutes']")
[ "$EXPIRED_AUTO" -ge 1 ] && echo "PASS  التقفيل التلقائي قفل $EXPIRED_AUTO عرض من غير أي تدخل" && PASS=$((PASS+1)) || { echo "FAIL  التقفيل التلقائي (EXPIRED=$EXPIRED_AUTO)"; FAIL=$((FAIL+1)); }
[ "$REROUTES" -ge 1 ] && echo "PASS  اتعاد توجيه الطلب تلقائيًا (reroutes=$REROUTES)" && PASS=$((PASS+1)) || { echo "FAIL  إعادة التوجيه التلقائية (reroutes=$REROUTES)"; FAIL=$((FAIL+1)); }
check "مفيش عرض مفتوح بعد ما المهلة تخلص" 0 "$(bf "min(0, len([a for a in d['assignments'] if a['status']=='OFFERED']))")"

echo "== 3) لحد ما كل المرشحين يخلصوا"
i=0
while [ "$i" -lt 10 ]; do
  curl -s -X POST "$BASE/admin/assignments/sweep" -H "Authorization: Bearer $ATOK" -o /dev/null
  C=$(code "$BASE/requests/$R" -H "Authorization: Bearer $CTOK")
  OPEN=$(bf "len([a for a in d['assignments'] if a['status']=='OFFERED'])")
  RR=$(bf "d['reroutes']")
  if [ "$OPEN" = "0" ] && [ "$RR" -ge 3 ]; then break; fi
  sleep 3
  i=$((i+1))
done
check "reroutes = عدد الصنايعية" 3 "$(bf "d['reroutes']")"
check "assignments = 3" 3 "$(bf "len(d['assignments'])")"
check "كلهم EXPIRED" 3 "$(bf "len([a for a in d['assignments'] if a['status']=='EXPIRED'])")"
check "مفيش عرض مفتوح" 0 "$(bf "len([a for a in d['assignments'] if a['status']=='OFFERED'])")"
check "الطلب لسه مستني" SEARCHING "$(bf "d['status']")"
check "مفيش صنايعي مخصص" None "$(bf "d['assignedProviderId']")"

echo "== 4) الإشعارات: كل صنايعي وصله الطلب ثم عرف إن المهلة خلصت"
for pair in "p1:$P1TOK" "p2:$P2TOK" "p3:$P3TOK"; do
  name=${pair%%:*}; tok=${pair#*:}
  curl -s "$BASE/notifications" -H "Authorization: Bearer $tok" -o "$BODY"
  ASSIGNED=$(python3 -c "import json;d=json.load(open('$BODY'))['notifications'];print(len([n for n in d if n['kind']=='request.assigned']))")
  EXPIREDN=$(python3 -c "import json;d=json.load(open('$BODY'))['notifications'];print(len([n for n in d if n['kind']=='assignment.expired']))")
  [ "$ASSIGNED" -ge 1 ] && echo "PASS  $name وصله إشعار طلب" && PASS=$((PASS+1)) || { echo "FAIL  $name إشعار الطلب ($ASSIGNED)"; FAIL=$((FAIL+1)); }
  [ "$EXPIREDN" -ge 1 ] && echo "PASS  $name وصله إشعار انتهاء المهلة" && PASS=$((PASS+1)) || { echo "FAIL  $name إشعار المهلة ($EXPIREDN)"; FAIL=$((FAIL+1)); }
done

echo "== 5) مسار التقفيل اليدوي للإدارة"
C=$(code -X POST "$BASE/admin/assignments/sweep" -H "Authorization: Bearer $ATOK"); check "admin sweep" 201 "$C"
check "مفيش حاجة منتهية دلوقتي" 0 "$(bf "d['expired']")"
C=$(code -X POST "$BASE/admin/assignments/sweep" -H "Authorization: Bearer $CTOK"); check "عميل يشغّل التقفيل" 403 "$C"

echo
echo "RESULT pass=$PASS fail=$FAIL"
[ "$FAIL" -eq 0 ]
