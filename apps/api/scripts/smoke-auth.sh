#!/usr/bin/env bash
# اختبار سريع للمصادقة والصلاحيات على الخادم
# الاستخدام: BASE=http://localhost:3000/api/v1 ./scripts/smoke-auth.sh
set -u
BASE="${BASE:-http://localhost:3000/api/v1}"
PASS=0; FAIL=0
jget() { python3 -c "import sys,json;d=json.load(sys.stdin);print(d.get('$1',''))" 2>/dev/null; }
check() { # name expected actual
  if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; PASS=$((PASS+1)); else echo "FAIL  $1 (expected $2, got $3)"; FAIL=$((FAIL+1)); fi
}
code() { curl -s -o /tmp/body.json -w '%{http_code}' "$@"; }

echo "== 1) تسجيل عميل جديد"
C=$(code -X POST "$BASE/auth/register" -H 'Content-Type: application/json' \
  -d '{"email":"customer1@rabto.local","phone":"01000001001","password":"Passw0rd!23","name":"عميل تجريبي"}')
check "register customer" 201 "$C"
CTOK=$(jget accessToken < /tmp/body.json); CREFRESH=$(jget refreshToken < /tmp/body.json)

echo "== 2) نفس الإيميل تاني"
C=$(code -X POST "$BASE/auth/register" -H 'Content-Type: application/json' \
  -d '{"email":"customer1@rabto.local","phone":"01000001002","password":"Passw0rd!23","name":"مكرر"}')
check "duplicate email" 409 "$C"

echo "== 3) تسجيل صنايعي جديد"
C=$(code -X POST "$BASE/auth/register" -H 'Content-Type: application/json' \
  -d '{"email":"provider1@rabto.local","phone":"01000001003","password":"Passw0rd!23","name":"صنايعي تجريبي","role":"PROVIDER","tradeSlugs":["plumbing"],"areaSlugs":["maabda"]}')
check "register provider" 201 "$C"
PTOK=$(jget accessToken < /tmp/body.json)

echo "== 4) بيانات الصنايعي (لازم PENDING)"
C=$(code "$BASE/auth/me" -H "Authorization: Bearer $PTOK")
ROLE=$(jget role < /tmp/body.json); PST=$(python3 -c "import sys,json;d=json.load(open('/tmp/body.json'));print((d.get('providerProfile') or {}).get('status',''))" 2>/dev/null)
check "provider me" 200 "$C"; check "provider role" PROVIDER "$ROLE"; check "provider profile status" PENDING "$PST"

echo "== 5) دخول بكلمة سر غلط"
C=$(code -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d '{"email":"customer1@rabto.local","password":"wrong-password"}')
check "login wrong password" 401 "$C"

echo "== 6) دخول صح"
C=$(code -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d '{"email":"customer1@rabto.local","password":"Passw0rd!23"}')
check "login ok" 200 "$C"
CTOK=$(jget accessToken < /tmp/body.json); CREFRESH=$(jget refreshToken < /tmp/body.json)

echo "== 7) /auth/me بالتوكن"
C=$(code "$BASE/auth/me" -H "Authorization: Bearer $CTOK"); check "me customer" 200 "$C"
C=$(code "$BASE/auth/me"); check "me without token" 401 "$C"
C=$(code "$BASE/auth/me" -H "Authorization: Bearer not-a-real-token"); check "me bad token" 401 "$C"

echo "== 8) الحماية على الخادم: عميل يحاول يدخل مسار الإدارة"
C=$(code "$BASE/admin/ping" -H "Authorization: Bearer $CTOK"); check "customer blocked from admin" 403 "$C"
C=$(code "$BASE/admin/ping"); check "anonymous blocked from admin" 401 "$C"

echo "== 9) دخول المدير"
C=$(code -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"admin@rabto.local\",\"password\":\"$ADMIN_PASSWORD\"}")
check "admin login" 200 "$C"
ATOK=$(jget accessToken < /tmp/body.json)
C=$(code "$BASE/admin/ping" -H "Authorization: Bearer $ATOK"); check "admin allowed" 200 "$C"
C=$(code "$BASE/admin/users" -H "Authorization: Bearer $ATOK"); check "admin users list" 200 "$C"

echo "== 10) تدوير الـ refresh"
C=$(code -X POST "$BASE/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$CREFRESH\"}")
check "refresh ok" 200 "$C"
NEWREFRESH=$(jget refreshToken < /tmp/body.json)
C=$(code -X POST "$BASE/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$CREFRESH\"}")
check "old refresh rejected" 401 "$C"

echo "== 11) خروج وإبطال الجلسة"
C=$(code -X POST "$BASE/auth/logout" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$NEWREFRESH\"}")
check "logout" 200 "$C"
C=$(code -X POST "$BASE/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$NEWREFRESH\"}")
check "refresh after logout rejected" 401 "$C"

echo "== 12) تحقق المدخلات"
C=$(code -X POST "$BASE/auth/register" -H 'Content-Type: application/json' -d '{"email":"not-an-email","phone":"123","password":"short","name":"x"}')
check "invalid input rejected" 400 "$C"

echo
echo "RESULT pass=$PASS fail=$FAIL"
[ "$FAIL" -eq 0 ]
