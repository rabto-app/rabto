#!/usr/bin/env bash
# المرحلة 4: الإشعارات، وحالات التنفيذ (في الطريق / شغال / خلص)
set -u
BASE="${BASE:-http://localhost:3000/api/v1}"
BODY=/tmp/rabto-smoke4-body.json
PASS=0; FAIL=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; PASS=$((PASS+1)); else echo "FAIL  $1 (expected [$2], got [$3])"; FAIL=$((FAIL+1)); fi; }
code() { curl -s -o "$BODY" -w '%{http_code}' "$@"; }
bf() { python3 -c "import json;d=json.load(open('$BODY'));print($1)" 2>/dev/null; }
login() { curl -s -X POST "$BASE/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" | python3 -c "import sys,json;print(json.load(sys.stdin).get('accessToken',''))" 2>/dev/null; }
notif() { # $1 token  $2 python expression on list d
  curl -s "$BASE/notifications" -H "Authorization: Bearer $1" -o "$BODY"
  python3 -c "import json;d=json.load(open('$BODY'))['notifications'];print($2)" 2>/dev/null
}

echo "== 0) تجهيز: مدير، عميل، صنايعيين سباكة في المعابدة"
ADM=$(login admin@rabto.local "$ADMIN_PASSWORD"); [ -n "$ADM" ] && echo "PASS  admin login" && PASS=$((PASS+1)) || { echo "FAIL  admin login"; FAIL=$((FAIL+1)); }
CTOK=$(login customer1@rabto.local 'Passw0rd!23'); [ -n "$CTOK" ] && echo "PASS  customer login" && PASS=$((PASS+1)) || { echo "FAIL  customer login"; FAIL=$((FAIL+1)); }

setup_provider() {
  local c
  c=$(code -X POST "$BASE/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"Passw0rd!23\",\"name\":\"$2\",\"role\":\"PROVIDER\",\"phone\":\"010$(printf %08d $((RANDOM*RANDOM%100000000)))\",\"tradeSlugs\":[\"plumbing\"],\"areaSlugs\":[\"maabda\"]}")
  check "register $1" 201 "$c"
  R_TOK=$(bf "d['accessToken']"); R_USER=$(bf "d['user']['id']")
  c=$(code -X PUT "$BASE/providers/me" -H "Authorization: Bearer $R_TOK" -H 'Content-Type: application/json' -d '{"bio":"سباك","tradeSlugs":["plumbing"],"areaSlugs":["maabda"]}')
  check "profile $1" 200 "$c"
  R_PROF=$(bf "d['id']")
  c=$(code -X POST "$BASE/admin/providers/$R_PROF/approve" -H "Authorization: Bearer $ADM")
  check "approve $1" 201 "$c"
}
setup_provider p1@rabto.local "أسطى سباكة ١"; P1TOK=$R_TOK; P1PROF=$R_PROF
setup_provider p2@rabto.local "أسطى سباكة ٢"; P2TOK=$R_TOK; P2PROF=$R_PROF

echo "== 1) إشعار الصنايعي لما الطلب يوصله"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' \
  -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"سخان مش بيولع"}')
check "create request" 201 "$C"
R1=$(bf "d['id']"); APROF=$(bf "d['assignments'][0]['provider']['id']")
case "$APROF" in "$P1PROF") PTOK=$P1TOK; ANAME="أسطى سباكة ١"; OTOK=$P2TOK; ONAME="أسطى سباكة ٢";; *) PTOK=$P2TOK; ANAME="أسطى سباكة ٢"; OTOK=$P1TOK; ONAME="أسطى سباكة ١";; esac
echo "    الطلب اتوجه لـ: $ANAME"
check "assigned provider notification kind" request.assigned "$(notif "$PTOK" "[n['kind'] for n in d][0]")"
check "assigned provider notification title" "طلب جديد في منطقتك" "$(notif "$PTOK" "d[0]['title']")"
check "notification payload has request id" "$R1" "$(notif "$PTOK" "d[0]['payload']['requestId']")"
check "other matched provider also notified" True "$(notif "$OTOK" "len([n for n in d if n['kind']=='request.assigned'])>=1")"
check "unread count for assigned provider (اعتماد + طلب)" 2 "$(notif "$PTOK" "len([n for n in d if n['readAt'] is None])")"
C=$(code "$BASE/notifications" -H "Authorization: Bearer $PTOK"); check "unreadCount field" 2 "$(bf "d['unreadCount']")"

echo "== 2) إشعار العميل لما يوصله عرض سعر"
C=$(code -X POST "$BASE/requests/$R1/offers" -H "Authorization: Bearer $PTOK" -H 'Content-Type: application/json' -d '{"amount":18000,"note":"تصليح السخان","etaMinutes":45}')
check "provider sends offer" 201 "$C"
OFF1=$(bf "d['id']")
check "customer notification kind" offer.received "$(notif "$CTOK" "d[0]['kind']")"
check "customer notification body mentions amount" True "$(notif "$CTOK" "'180' in d[0]['body']")"
check "customer has unread offer notification" True "$(notif "$CTOK" "[n for n in d if n['readAt'] is None][0] is not None")"

echo "== 3) الإشعارات مقفولة على صاحبها"
C=$(code "$BASE/notifications"); check "بدون توكن" 401 "$C"
NID=$(notif "$PTOK" "d[0]['id']")
C=$(code -X POST "$BASE/notifications/$NID/read" -H "Authorization: Bearer $CTOK"); check "عميل يعلّم إشعار صنايعي مقروء" 201 "$C"
check "مفيش تحديث لحساب تاني" 0 "$(bf "d['updated']")"
C=$(code -X POST "$BASE/notifications/not-a-uuid/read" -H "Authorization: Bearer $PTOK"); check "معرّف إشعار غلط" 404 "$C"

echo "== 4) تعليم الإشعارات كمقروءة"
C=$(code -X POST "$BASE/notifications/$NID/read" -H "Authorization: Bearer $PTOK"); check "mark one read" 201 "$C"
check "updated rows" 1 "$(bf "d['updated']")"
C=$(code "$BASE/notifications" -H "Authorization: Bearer $PTOK"); check "unread after read" 1 "$(bf "d['unreadCount']")"
C=$(code -X POST "$BASE/notifications/read-all" -H "Authorization: Bearer $CTOK"); check "read all" 201 "$C"
C=$(code "$BASE/notifications?unread=1" -H "Authorization: Bearer $CTOK"); check "فلتر غير المقروء" 0 "$(bf "d['count']")"

echo "== 5) العميل يقبل العرض → إشعار للصنايعي"
C=$(code -X POST "$BASE/requests/$R1/offers/$OFF1/accept" -H "Authorization: Bearer $CTOK"); check "accept offer" 201 "$C"
check "request accepted" ACCEPTED "$(bf "d['status']")"
check "provider notified of acceptance" offer.accepted "$(notif "$PTOK" "d[0]['kind']")"

echo "== 6) حالات التنفيذ: في الطريق → شغال → خلص"
C=$(code -X POST "$BASE/requests/$R1/working" -H "Authorization: Bearer $PTOK"); check "working قبل on-way" 409 "$C"
C=$(code -X POST "$BASE/requests/$R1/on-way" -H "Authorization: Bearer $CTOK"); check "العميل يحرك الحالة" 403 "$C"
C=$(code -X POST "$BASE/requests/$R1/on-way" -H "Authorization: Bearer $OTOK"); check "صنايعي مطابق بس مش مستلم يحرك الحالة" 403 "$C"
C=$(code -X POST "$BASE/requests/$R1/on-way" -H "Authorization: Bearer $PTOK"); check "on-way" 201 "$C"
check "status ON_WAY" ON_WAY "$(bf "d['status']")"
check "customer notified on_way" request.on_way "$(notif "$CTOK" "d[0]['kind']")"
C=$(code -X POST "$BASE/requests/$R1/on-way" -H "Authorization: Bearer $PTOK"); check "on-way مرتين" 409 "$C"
C=$(code -X POST "$BASE/requests/$R1/working" -H "Authorization: Bearer $PTOK"); check "working" 201 "$C"
check "status WORKING" WORKING "$(bf "d['status']")"
check "customer notified working" request.working "$(notif "$CTOK" "d[0]['kind']")"
C=$(code -X POST "$BASE/requests/$R1/done" -H "Authorization: Bearer $PTOK"); check "done" 201 "$C"
check "status DONE" DONE "$(bf "d['status']")"
check "customer notified done" request.done "$(notif "$CTOK" "d[0]['kind']")"
C=$(code "$BASE/requests/$R1" -H "Authorization: Bearer $CTOK"); check "closedAt مسجل" True "$(bf "d['closedAt'] is not None")"
C=$(code "$BASE/providers/$APROF"); check "jobsCount زاد" 1 "$(bf "d['jobsCount']")"
C=$(code -X POST "$BASE/requests/$R1/cancel" -H "Authorization: Bearer $CTOK"); check "إلغاء بعد ما خلص" 409 "$C"

echo "== 7) الإلغاء بيوصل إشعار للصنايعي"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' \
  -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"ماسورة مكسورة في المطبخ"}')
check "second request" 201 "$C"
R2=$(bf "d['id']"); APROF2=$(bf "d['assignments'][0]['provider']['id']")
case "$APROF2" in "$P1PROF") PTOK2=$P1TOK;; *) PTOK2=$P2TOK;; esac
curl -s -X POST "$BASE/notifications/read-all" -H "Authorization: Bearer $PTOK2" -o /dev/null
C=$(code -X POST "$BASE/requests/$R2/cancel" -H "Authorization: Bearer $CTOK" -H 'Content-Type: application/json' -d '{"reason":"اتصرفت"}')
check "cancel" 201 "$C"
check "provider notified of cancel" request.cancelled "$(notif "$PTOK2" "d[0]['kind']")"

echo "== 8) تقفيل العروض المنتهية: مسار الإدارة"
C=$(code -X POST "$BASE/admin/assignments/sweep" -H "Authorization: Bearer $ADM"); check "admin sweep" 201 "$C"
check "sweep returns counters" True "$(bf "'expired' in d and 'rerouted' in d")"
check "مفيش عروض منتهية دلوقتي" 0 "$(bf "d['expired']")"
C=$(code -X POST "$BASE/admin/assignments/sweep" -H "Authorization: Bearer $ADM"); check "sweep تاني" 201 "$C"
C=$(code -X POST "$BASE/admin/assignments/sweep" -H "Authorization: Bearer $CTOK"); check "عميل يشغل التقفيل" 403 "$C"

echo
echo "RESULT pass=$PASS fail=$FAIL"
[ "$FAIL" -eq 0 ]
