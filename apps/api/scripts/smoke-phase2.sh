#!/usr/bin/env bash
# المرحلة 2: تسجيل الصنايعية، الاعتماد من الإدارة، ومنع غير المعتمد من الظهور في البحث
set -u
BASE="${BASE:-http://localhost:3000/api/v1}"
BODY=/tmp/rabto-smoke-body.json
PASS=0; FAIL=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; PASS=$((PASS+1)); else echo "FAIL  $1 (expected [$2], got [$3])"; FAIL=$((FAIL+1)); fi; }
code() { curl -s -o "$BODY" -w '%{http_code}' "$@"; }
bf() { python3 -c "import json;d=json.load(open('$BODY'));print($1)" 2>/dev/null; }
login() { curl -s -X POST "$BASE/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" | python3 -c "import sys,json;print(json.load(sys.stdin).get('accessToken',''))" 2>/dev/null; }

echo "== 0) دخول المدير والعميل"
ATOK=$(login admin@rabto.local "$ADMIN_PASSWORD"); [ -n "$ATOK" ] && echo "PASS  admin login" && PASS=$((PASS+1)) || { echo "FAIL  admin login"; FAIL=$((FAIL+1)); }
CTOK=$(login customer1@rabto.local 'Passw0rd!23'); [ -n "$CTOK" ] && echo "PASS  customer login" && PASS=$((PASS+1)) || { echo "FAIL  customer login"; FAIL=$((FAIL+1)); }

echo "== 1) التخصصات والمناطق (مسارات عامة بدون تسجيل دخول)"
C=$(code "$BASE/trades"); check "GET /trades" 200 "$C"; check "trades count" 8 "$(bf "len(d)")"
C=$(code "$BASE/areas");  check "GET /areas" 200 "$C"; check "areas count" 248 "$(bf "len(d)")"

echo "== 2) صنايعي جديد يسجل — المفروض يتعمل له ملف PENDING"
C=$(code -X POST "$BASE/auth/register" -H 'Content-Type: application/json' \
  -d '{"email":"provider2@rabto.local","phone":"01000002001","password":"Passw0rd!23","name":"أسطى تجريبي","role":"PROVIDER","tradeSlugs":["plumbing"],"areaSlugs":["maabda"]}')
check "POST /auth/register (PROVIDER)" 201 "$C"
P2TOK=$(bf "d['accessToken']"); [ -n "$P2TOK" ] && echo "PASS  provider token issued" && PASS=$((PASS+1)) || { echo "FAIL  provider token issued"; FAIL=$((FAIL+1)); }
C=$(code "$BASE/providers/me" -H "Authorization: Bearer $P2TOK"); check "GET /providers/me" 200 "$C"
check "new profile status" PENDING "$(bf "d['status']")"

echo "== 3) قبل الاعتماد: مش ظاهر في البحث العام"
C=$(code "$BASE/providers?trade=plumbing&area=maabda"); check "GET /providers?trade=plumbing&area=maabda" 200 "$C"
check "search count before approval" 0 "$(bf "d['count']")"

echo "== 4) الصنايعي يكمّل ملفه: نبذة + تخصصات + مناطق"
C=$(code -X PUT "$BASE/providers/me" -H "Authorization: Bearer $P2TOK" -H 'Content-Type: application/json' \
  -d '{"bio":"سباك خبرة 8 سنين","workshopName":"ورشة التجربة","priceMode":"FIXED","tradeSlugs":["plumbing","electrical"],"areaSlugs":["maabda","abnub"]}')
check "PUT /providers/me" 200 "$C"
check "status still PENDING after profile edit" PENDING "$(bf "d['status']")"
check "trades saved" 2 "$(bf "len(d['trades'])")"
check "areas saved" 2 "$(bf "len(d['areas'])")"

echo "== 5) لسه مش ظاهر في البحث بعد ما كمّل ملفه"
C=$(code "$BASE/providers?trade=plumbing&area=maabda"); check "search still empty" 0 "$(bf "d['count']")"

echo "== 6) الصنايعي مش مسموح له يشوف قائمة الاعتماد"
C=$(code "$BASE/admin/providers/pending" -H "Authorization: Bearer $P2TOK"); check "provider -> pending list" 403 "$C"

echo "== 7) العميل مش مسموح له يعدّل ملف صنايعي ولا يعتمد حد"
C=$(code -X PUT "$BASE/providers/me" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' -d '{"bio":"محاولة"}')
check "customer -> PUT /providers/me" 403 "$C"

echo "== 8) الإدارة تشوف المعلّقين"
C=$(code "$BASE/admin/providers/pending" -H "Authorization: Bearer $ATOK"); check "admin -> pending list" 200 "$C"
check "pending count" 1 "$(bf "d['count']")"
PID=$(bf "d['pending'][0]['id']")
echo "    pending provider id: $PID"
[ -n "$PID" ] && echo "PASS  pending id present" && PASS=$((PASS+1)) || { echo "FAIL  pending id present"; FAIL=$((FAIL+1)); }

echo "== 9) العميل يحاول يعتمد الصنايعي"
C=$(code -X POST "$BASE/admin/providers/$PID/approve" -H "Authorization: Bearer $CTOK"); check "customer -> approve" 403 "$C"

echo "== 10) المدير يعتمد الصنايعي"
C=$(code -X POST "$BASE/admin/providers/$PID/approve" -H "Authorization: Bearer $ATOK"); check "admin -> approve" 201 "$C"
check "status after approve" VERIFIED "$(bf "d['status']")"

echo "== 11) بعد الاعتماد: ظهر في البحث وفي الملف العام"
C=$(code "$BASE/providers?trade=plumbing&area=maabda"); check "search after approval" 200 "$C"
check "search count after approval" 1 "$(bf "d['count']")"
check "provider name" "أسطى تجريبي" "$(bf "d['providers'][0]['name']")"
check "provider trades in result" 2 "$(bf "len(d['providers'][0]['trades'])")"
C=$(code "$BASE/providers/$PID"); check "GET /providers/:id (approved)" 200 "$C"

echo "== 12) فلتر تخصص تاني لنفس الصنايعي"
C=$(code "$BASE/providers?trade=electrical&area=abnub"); check "search electrical/abnub" 1 "$(bf "d['count']")"
C=$(code "$BASE/providers?trade=carpentry&area=maabda"); check "search other trade" 0 "$(bf "d['count']")"

echo "== 13) صنايعي تاني يترفض — يفضل بره البحث"
C=$(code -X POST "$BASE/auth/register" -H 'Content-Type: application/json' \
  -d '{"email":"provider3@rabto.local","phone":"01000002002","password":"Passw0rd!23","name":"أسطى مرفوض","role":"PROVIDER","tradeSlugs":["plumbing"],"areaSlugs":["maabda"]}')
check "register provider3" 201 "$C"
P3TOK=$(bf "d['accessToken']")
C=$(code -X PUT "$BASE/providers/me" -H "Authorization: Bearer $P3TOK" -H 'Content-Type: application/json' \
  -d '{"bio":"تجربة الرفض","tradeSlugs":["plumbing"],"areaSlugs":["maabda"]}')
check "provider3 profile" 200 "$C"
P3ID=$(bf "d['id']")
C=$(code -X POST "$BASE/admin/providers/$P3ID/reject" -H "Authorization: Bearer $ATOK" -H 'Content-Type: application/json' -d '{"reason":"بيانات ناقصة"}')
check "admin -> reject" 201 "$C"
check "status after reject" REJECTED "$(bf "d['status']")"

echo "== 14) المرفوض مش في البحث ومش بيتفتح"
C=$(code "$BASE/providers?trade=plumbing&area=maabda"); check "search count after reject" 1 "$(bf "d['count']")"
C=$(code "$BASE/providers/$P3ID"); check "GET /providers/:id (rejected)" 404 "$C"

echo "== 15) الصنايعي مش مسموح له يعتمد نفسه"
C=$(code -X POST "$BASE/admin/providers/$P3ID/approve" -H "Authorization: Bearer $P3TOK"); check "provider -> approve" 403 "$C"

echo "== 16) بيانات غلط تترفض"
C=$(code -X PUT "$BASE/providers/me" -H "Authorization: Bearer $P2TOK" -H 'Content-Type: application/json' -d '{"tradeSlugs":["not-a-trade"]}')
check "unknown trade slug" 400 "$C"
C=$(code -X PUT "$BASE/providers/me" -H "Authorization: Bearer $P2TOK" -H 'Content-Type: application/json' -d '{"areaSlugs":["not-an-area"]}')
check "unknown area slug" 400 "$C"
C=$(code "$BASE/providers" -H "Authorization: Bearer $P2TOK"); check "public search works without token" 200 "$C"
C=$(code -X POST "$BASE/admin/providers/does-not-exist/approve" -H "Authorization: Bearer $ATOK"); check "approve unknown id" 404 "$C"
C=$(code "$BASE/providers/not-a-uuid"); check "GET /providers/:id with bad id" 404 "$C"

echo
echo "RESULT pass=$PASS fail=$FAIL"
[ "$FAIL" -eq 0 ]
