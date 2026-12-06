#!/usr/bin/env bash
# المرحلة 3: إنشاء الطلب، توجيهه لصنايعي واحد بس، عرض السعر، وقبول العميل
set -u
BASE="${BASE:-http://localhost:3000/api/v1}"
BODY=/tmp/rabto-smoke3-body.json
PASS=0; FAIL=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; PASS=$((PASS+1)); else echo "FAIL  $1 (expected [$2], got [$3])"; FAIL=$((FAIL+1)); fi; }
code() { curl -s -o "$BODY" -w '%{http_code}' "$@"; }
bf() { python3 -c "import json;d=json.load(open('$BODY'));print($1)" 2>/dev/null; }
login() { curl -s -X POST "$BASE/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" | python3 -c "import sys,json;print(json.load(sys.stdin).get('accessToken',''))" 2>/dev/null; }

echo "== 0) تجهيز الحسابات: مدير، عميلين، 3 صنايعية سباكة في المعابدة، ونجار واحد"
ATOK=$(login admin@rabto.local "$ADMIN_PASSWORD")
[ -n "$ATOK" ] && echo "PASS  admin login" && PASS=$((PASS+1)) || { echo "FAIL  admin login"; FAIL=$((FAIL+1)); }
CTOK=$(login customer1@rabto.local 'Passw0rd!23')
CTOK2=$(login customer2@rabto.local 'Passw0rd!23')
[ -n "$CTOK" ] && echo "PASS  customer1 login" && PASS=$((PASS+1)) || { echo "FAIL  customer1 login"; FAIL=$((FAIL+1)); }
[ -n "$CTOK2" ] && echo "PASS  customer2 login" && PASS=$((PASS+1)) || { echo "FAIL  customer2 login"; FAIL=$((FAIL+1)); }

setup_provider() { # $1 email  $2 name  $3 body -> R_TOK R_PROF R_USER
  local c
  c=$(code -X POST "$BASE/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"Passw0rd!23\",\"name\":\"$2\",\"role\":\"PROVIDER\",\"phone\":\"010$(printf %08d $((RANDOM*RANDOM%100000000)))\",\"tradeSlugs\":[\"plumbing\"],\"areaSlugs\":[\"maabda\"]}")
  check "register $1" 201 "$c"
  R_TOK=$(bf "d['accessToken']"); R_USER=$(bf "d['user']['id']")
  c=$(code -X PUT "$BASE/providers/me" -H "Authorization: Bearer $R_TOK" -H 'Content-Type: application/json' -d "$3")
  check "profile $1" 200 "$c"
  R_PROF=$(bf "d['id']")
  c=$(code -X POST "$BASE/admin/providers/$R_PROF/approve" -H "Authorization: Bearer $ATOK")
  check "approve $1" 201 "$c"
}

setup_provider p1@rabto.local "أسطى سباكة ١" '{"bio":"سباك","tradeSlugs":["plumbing"],"areaSlugs":["maabda"]}'; P1TOK=$R_TOK; P1PROF=$R_PROF; P1USER=$R_USER
setup_provider p2@rabto.local "أسطى سباكة ٢" '{"bio":"سباك","tradeSlugs":["plumbing"],"areaSlugs":["maabda"]}'; P2TOK=$R_TOK; P2PROF=$R_PROF; P2USER=$R_USER
setup_provider p3@rabto.local "أسطى سباكة ٣" '{"bio":"سباك","tradeSlugs":["plumbing"],"areaSlugs":["maabda"]}'; P3TOK=$R_TOK; P3PROF=$R_PROF; P3USER=$R_USER
setup_provider p4@rabto.local "نجار المعابدة" '{"bio":"نجار","tradeSlugs":["carpentry"],"areaSlugs":["maabda"]}'; P4TOK=$R_TOK; P4PROF=$R_PROF; P4USER=$R_USER

echo "== 1) العميل بيعمل طلب سباكة في المعابدة"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' \
  -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"حنفية في الحمام بتنقط جامد"}')
check "POST /requests" 201 "$C"
R1=$(bf "d['id']")
check "request status" SEARCHING "$(bf "d['status']")"
check "request code" RB-000001 "$(bf "d['code']")"
check "routing matched" True "$(bf "d['routing']['matched']")"
check "candidates considered (3 سباكة، النجار مستبعد)" 3 "$(bf "d['routing']['candidatesConsidered']")"

echo "== 2) الطلب اتوجه لصنايعي واحد بس (مش بث لكل الصنايعية)"
check "assignments count" 1 "$(bf "len(d['assignments'])")"
ASSIGNED_PROF=$(bf "d['assignments'][0]['provider']['id']")
ASSIGNED_USER=$(bf "d['assignedProviderId']")
check "routing provider = assignment provider" "$ASSIGNED_PROF" "$(bf "d['routing']['providerId']")"
echo "    assigned provider profile: $ASSIGNED_PROF"

echo "== 3) باقي الصنايعية مش شايفين الطلب أصلاً"
case "$ASSIGNED_PROF" in
  "$P1PROF") OTHER1=$P2TOK; OTHER2=$P3TOK; ASSIGNED_TOK=$P1TOK ;;
  "$P2PROF") OTHER1=$P1TOK; OTHER2=$P3TOK; ASSIGNED_TOK=$P2TOK ;;
  *)         OTHER1=$P1TOK; OTHER2=$P2TOK; ASSIGNED_TOK=$P3TOK ;;
esac
C=$(code "$BASE/requests/$R1" -H "Authorization: Bearer $OTHER1"); check "غير المخصص يشوف الطلب" 404 "$C"
C=$(code -X POST "$BASE/requests/$R1/offers" -H "Authorization: Bearer $OTHER1" -H 'Content-Type: application/json' -d '{"amount":20000}'); check "غير المخصص يعرض سعر" 404 "$C"
C=$(code "$BASE/requests/$R1" -H "Authorization: Bearer $P4TOK"); check "نجار (تخصص مختلف) يشوف الطلب" 404 "$C"
C=$(code "$BASE/requests/$R1"); check "بدون توكن" 401 "$C"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $ASSIGNED_TOK" -H 'Content-Type: application/json' -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"محاولة صنايعي يعمل طلب"}'); check "الصنايعي يعمل طلب" 403 "$C"

echo "== 4) الصنايعي المخصص يعرض سعر 250 جنيه"
C=$(code -X POST "$BASE/requests/$R1/offers" -H "Authorization: Bearer $ASSIGNED_TOK" -H 'Content-Type: application/json' -d '{"amount":25000,"note":"المشوار والقطع","etaMinutes":60}')
check "POST offer" 201 "$C"
OFF1=$(bf "d['id']"); check "offer status" PENDING "$(bf "d['status']")"
C=$(code -X POST "$BASE/requests/$R1/offers" -H "Authorization: Bearer $ASSIGNED_TOK" -H 'Content-Type: application/json' -d '{"amount":30000}')
check "عرض تاني من نفس الصنايعي" 409 "$C"

echo "== 5) العميل بيشوف العرض، وعميل تاني مش بيشوف الطلب"
C=$(code "$BASE/requests/$R1" -H "Authorization: Bearer $CTOK"); check "customer sees request" 200 "$C"
check "offers count" 1 "$(bf "len(d['offers'])")"
check "offer amount (بالسنت)" 25000 "$(bf "d['offers'][0]['amount']")"
C=$(code "$BASE/requests/$R1" -H "Authorization: Bearer $CTOK2"); check "عميل تاني يشوف الطلب" 404 "$C"
C=$(code -X POST "$BASE/requests/$R1/offers/$OFF1/accept" -H "Authorization: Bearer $CTOK2"); check "عميل تاني يقبل العرض" 404 "$C"
C=$(code -X POST "$BASE/requests/$R1/offers/$OFF1/accept" -H "Authorization: Bearer $ASSIGNED_TOK"); check "الصنايعي يقبل عرضه بنفسه" 403 "$C"

echo "== 6) العميل يقبل السعر"
C=$(code -X POST "$BASE/requests/$R1/offers/$OFF1/accept" -H "Authorization: Bearer $CTOK"); check "accept offer" 201 "$C"
check "request status after accept" ACCEPTED "$(bf "d['status']")"
check "agreed amount" 25000 "$(bf "d['agreedAmount']")"
check "offer status after accept" ACCEPTED "$(bf "d['offers'][0]['status']")"
check "assignment status after accept" ACCEPTED "$(bf "d['assignments'][0]['status']")"
C=$(code -X POST "$BASE/requests/$R1/offers/$OFF1/accept" -H "Authorization: Bearer $CTOK"); check "قبول تاني لنفس العرض" 409 "$C"
C=$(code -X POST "$BASE/requests/$R1/offers" -H "Authorization: Bearer $ASSIGNED_TOK" -H 'Content-Type: application/json' -d '{"amount":40000}'); check "عرض جديد بعد القبول" 409 "$C"

echo "== 7) صنايعي يرفض → الطلب بيتوجه لصنايعي تاني واحد بس"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' \
  -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"سيفون بايظ في الحمام"}')
check "second request" 201 "$C"
R2=$(bf "d['id']"); R2PROF=$(bf "d['assignments'][0]['provider']['id']")
case "$R2PROF" in "$P1PROF") R2TOK=$P1TOK;; "$P2PROF") R2TOK=$P2TOK;; *) R2TOK=$P3TOK;; esac
C=$(code -X POST "$BASE/requests/$R2/decline" -H "Authorization: Bearer $R2TOK" -H 'Content-Type: application/json' -d '{"reason":"مش فاضي النهاردة"}')
check "decline" 201 "$C"
check "reroutes" 1 "$(bf "d['reroutes']")"
check "re-routing matched" True "$(bf "d['routing']['matched']")"
NEWPROF=$(bf "d['routing']['providerId']")
[ "$NEWPROF" != "$R2PROF" ] && echo "PASS  الطلب اتحول لصنايعي مختلف" && PASS=$((PASS+1)) || { echo "FAIL  الطلب اتحول لصنايعي مختلف"; FAIL=$((FAIL+1)); }
check "assignments count after reroute" 2 "$(bf "len(d['assignments'])")"
check "open assignments after reroute" 1 "$(bf "len([a for a in d['assignments'] if a['status']=='OFFERED'])")"
check "declined assignment kept" DECLINED "$(bf "[a['status'] for a in d['assignments'] if a['provider']['id']=='$R2PROF'][0]")"

echo "== 8) كل الصنايعية يرفضوا → الطلب بيفضل مستني ومفيش توجيه"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' \
  -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"كهرباء الحمام بتبطل"}')
check "third request" 201 "$C"
R3=$(bf "d['id']")
n=0
while [ "$n" -lt 4 ]; do
  P=$(bf "d['routing']['providerId']")
  if [ -z "$P" ] || [ "$P" = "None" ]; then break; fi
  case "$P" in "$P1PROF") T=$P1TOK;; "$P2PROF") T=$P2TOK;; "$P3PROF") T=$P3TOK;; *) break;; esac
  C=$(code -X POST "$BASE/requests/$R3/decline" -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d '{"reason":"مش متاح"}')
  n=$((n+1))
done
check "declines until exhausted" 3 "$n"
check "routing matched after exhaust" False "$(bf "d['routing']['matched']")"
check "candidates after exhaust" 0 "$(bf "d['routing']['candidatesConsidered']")"
check "request still SEARCHING" SEARCHING "$(bf "d['status']")"
check "assigned provider cleared" None "$(bf "d['assignedProviderId']")"
check "reroutes total" 3 "$(bf "d['reroutes']")"
check "assignments total" 3 "$(bf "len(d['assignments'])")"

echo "== 9) طلب في منطقة/تخصص مفيهمش صنايعي"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' \
  -d '{"tradeSlug":"carpentry","areaSlug":"abnub","note":"باب عايز يتصلح"}')
check "request with no providers" 201 "$C"
R4=$(bf "d['id']")
check "no match" False "$(bf "d['routing']['matched']")"
check "candidates 0" 0 "$(bf "d['routing']['candidatesConsidered']")"

echo "== 10) العميل يلغي الطلب"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' \
  -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"تسريب مياه تحت الحوض"}')
check "fourth request" 201 "$C"
R5=$(bf "d['id']"); R5PROF=$(bf "d['assignments'][0]['provider']['id']")
case "$R5PROF" in "$P1PROF") R5TOK=$P1TOK;; "$P2PROF") R5TOK=$P2TOK;; *) R5TOK=$P3TOK;; esac
C=$(code -X POST "$BASE/requests/$R5/cancel" -H "Authorization: Bearer $CTOK2" -H 'Content-Type: application/json' -d '{}'); check "عميل تاني يلغي" 404 "$C"
C=$(code -X POST "$BASE/requests/$R5/offers" -H "Authorization: Bearer $R5TOK" -H 'Content-Type: application/json' -d '{"amount":15000}')
C=$(code -X POST "$BASE/requests/$R5/cancel" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' -d '{"reason":"صلحتها لوحدي"}')
check "cancel" 201 "$C"
check "status after cancel" CANCELLED "$(bf "d['status']")"
check "cancel reason" "صلحتها لوحدي" "$(bf "d['cancelReason']")"
check "offers rejected on cancel" REJECTED "$(bf "d['offers'][0]['status']")"
check "assignment closed on cancel" DECLINED "$(bf "d['assignments'][0]['status']")"

echo "== 11) بيانات غلط"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' -d '{"tradeSlug":"not-a-trade","areaSlug":"maabda","note":"تجربة"}'); check "تخصص غلط" 400 "$C"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' -d '{"tradeSlug":"plumbing","areaSlug":"not-an-area","note":"تجربة"}'); check "منطقة غلطة" 400 "$C"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"تجربة","timing":"scheduled"}'); check "ميعاد ناقص" 400 "$C"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"ا"}'); check "وصف قصير" 400 "$C"
C=$(code "$BASE/requests/not-a-uuid" -H "Authorization: Bearer $CTOK"); check "معرّف غلط" 404 "$C"

echo "== 12) قوائم الطلبات"
C=$(code "$BASE/requests/me" -H "Authorization: Bearer $CTOK"); check "GET /requests/me (عميل)" 200 "$C"
check "customer requests count" 5 "$(bf "d['count']")"
C=$(code "$BASE/requests/me" -H "Authorization: Bearer $ASSIGNED_TOK"); check "GET /requests/me (صنايعي)" 200 "$C"
check "provider sees own assignments only" True "$(bf "all(r['assignmentStatus'] is not None for r in d['requests'])")"
C=$(code "$BASE/requests/me" -H "Authorization: Bearer $ATOK"); check "GET /requests/me (مدير)" 403 "$C"

echo
echo "RESULT pass=$PASS fail=$FAIL"
[ "$FAIL" -eq 0 ]
