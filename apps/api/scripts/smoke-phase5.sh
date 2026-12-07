#!/usr/bin/env bash
# المرحلة 5: الشات جوه الطلب، والتقييم بعد الخدمة وأثره على التوجيه
# ترتيب الاختبار متحكم فيه: الصنايعي التاني يتسجل الأول (يبقى PENDING ومش مرشح للتوجيه)،
# والأول يتعتمد فورًا، وبعد ما يخلص ويتقيّم بنعتمد التاني — كده التوجيه مش عشوائي.
set -u
BASE="${BASE:-http://localhost:3000/api/v1}"
BODY=/tmp/rabto-smoke5-body.json
PASS=0; FAIL=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; PASS=$((PASS+1)); else echo "FAIL  $1 (expected [$2], got [$3])"; FAIL=$((FAIL+1)); fi; }
code() { curl -s -o "$BODY" -w '%{http_code}' "$@"; }
bf() { python3 -c "import json;d=json.load(open('$BODY'));print($1)" 2>/dev/null; }
login() { curl -s -X POST "$BASE/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" | python3 -c "import sys,json;print(json.load(sys.stdin).get('accessToken',''))" 2>/dev/null; }
notifkind() { curl -s "$BASE/notifications" -H "Authorization: Bearer $1" | python3 -c "import sys,json;print([n['kind'] for n in json.load(sys.stdin)['notifications']][0])" 2>/dev/null; }
notifhas() { curl -s "$BASE/notifications" -H "Authorization: Bearer $1" | python3 -c "import sys,json;print('$2' in [n['kind'] for n in json.load(sys.stdin)['notifications']])" 2>/dev/null; }

register_provider() { # $1 email $2 name $3 areas json -> R_TOK R_PROF
  local c
  c=$(code -X POST "$BASE/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"Passw0rd!23\",\"name\":\"$2\",\"role\":\"PROVIDER\",\"phone\":\"010$(printf %08d $((RANDOM*RANDOM%100000000)))\",\"tradeSlugs\":[\"plumbing\"],\"areaSlugs\":[\"maabda\"]}")
  check "register $1" 201 "$c"
  R_TOK=$(bf "d['accessToken']")
  c=$(code -X PUT "$BASE/providers/me" -H "Authorization: Bearer $R_TOK" -H 'Content-Type: application/json' \
    -d "{\"bio\":\"سباك\",\"tradeSlugs\":[\"plumbing\"],\"areaSlugs\":$3}")
  check "profile $1" 200 "$c"
  R_PROF=$(bf "d['id']")
}
approve() { # $1 profile id $2 label
  local c
  c=$(code -X POST "$BASE/admin/providers/$1/approve" -H "Authorization: Bearer $ADM")
  check "approve $2" 201 "$c"
}
complete_job() { # $1 request $2 provider token $3 amount
  local c
  c=$(code -X POST "$BASE/requests/$1/offers" -H "Authorization: Bearer $2" -H 'Content-Type: application/json' -d "{\"amount\":$3,\"etaMinutes\":30}")
  check "offer on $1" 201 "$c"
  local off=$(bf "d['id']")
  c=$(code -X POST "$BASE/requests/$1/offers/$off/accept" -H "Authorization: Bearer $C1"); check "accept on $1" 201 "$c"
  c=$(code -X POST "$BASE/requests/$1/on-way" -H "Authorization: Bearer $2"); check "on-way $1" 201 "$c"
  c=$(code -X POST "$BASE/requests/$1/working" -H "Authorization: Bearer $2"); check "working $1" 201 "$c"
  c=$(code -X POST "$BASE/requests/$1/done" -H "Authorization: Bearer $2"); check "done $1" 201 "$c"
}

echo "== 0) تجهيز الحسابات"
ADM=$(login admin@rabto.local "$ADMIN_PASSWORD"); [ -n "$ADM" ] && echo "PASS  admin login" && PASS=$((PASS+1)) || { echo "FAIL  admin login"; FAIL=$((FAIL+1)); }
C1=$(login customer1@rabto.local 'Passw0rd!23'); C2=$(login customer2@rabto.local 'Passw0rd!23')
[ -n "$C1" ] && echo "PASS  customer1 login" && PASS=$((PASS+1)) || { echo "FAIL  customer1 login"; FAIL=$((FAIL+1)); }
[ -n "$C2" ] && echo "PASS  customer2 login" && PASS=$((PASS+1)) || { echo "FAIL  customer2 login"; FAIL=$((FAIL+1)); }

register_provider p2@rabto.local "أسطى سباكة ٢" '["maabda","abnub"]'; P2TOK=$R_TOK; P2PROF=$R_PROF
register_provider p1@rabto.local "أسطى سباكة ١" '["maabda"]'; P1TOK=$R_TOK; P1PROF=$R_PROF
approve "$P1PROF" "p1"
check "p2 لسه PENDING" PENDING "$(curl -s "$BASE/providers/me" -H "Authorization: Bearer $P2TOK" | python3 -c "import sys,json;print(json.load(sys.stdin)['status'])")"

echo "== 1) طلب سباكة في المعابدة (المرشح الوحيد هو الصنايعي المعتمد)"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' \
  -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"خلاط الحمام مكسور"}')
check "create request" 201 "$C"
R1=$(bf "d['id']")
check "مرشح واحد" 1 "$(bf "d['routing']['candidatesConsidered']")"
check "التوجيه للصنايعي المعتمد" "$P1PROF" "$(bf "d['assignments'][0]['provider']['id']")"

echo "== 2) الشات جوه الطلب"
C=$(code -X POST "$BASE/requests/$R1/messages" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' -d '{"body":"السلام عليكم، الخلاط مكسور وعايز حد النهاردة"}')
check "العميل يبعت رسالة" 201 "$C"
C=$(code "$BASE/requests/$R1/messages" -H "Authorization: Bearer $P1TOK"); check "الصنايعي يقرا الشات" 200 "$C"
check "عدد الرسايل" 1 "$(bf "d['count']")"
check "المرسل عميل" CUSTOMER "$(bf "d['messages'][0]['sender']['role']")"
check "نص الرسالة" "السلام عليكم، الخلاط مكسور وعايز حد النهاردة" "$(bf "d['messages'][0]['body']")"
C=$(code -X POST "$BASE/requests/$R1/messages" -H "Authorization: Bearer $P1TOK" -H 'Content-Type: application/json' -d '{"body":"وعليكم السلام، أنا قريب وهعدي بعد ساعة"}')
check "الصنايعي يرد" 201 "$C"
C=$(code "$BASE/requests/$R1/messages" -H "Authorization: Bearer $C1"); check "العميل يقرا الرد" 200 "$C"
check "عدد الرسايل 2" 2 "$(bf "d['count']")"
check "ترتيب الرسايل" "['CUSTOMER', 'PROVIDER']" "$(bf "[m['sender']['role'] for m in d['messages']]")"
check "إشعار للصنايعي بالرسالة" True "$(notifhas "$P1TOK" message.received)"
check "إشعار للعميل بالرد" message.received "$(notifkind "$C1")"

echo "== 3) الشات مقفول على طرفي الطلب"
C=$(code "$BASE/requests/$R1/messages" -H "Authorization: Bearer $P2TOK"); check "صنايعي تاني يقرا الشات" 404 "$C"
C=$(code -X POST "$BASE/requests/$R1/messages" -H "Authorization: Bearer $P2TOK" -H 'Content-Type: application/json' -d '{"body":"أنا عايز الشغلانة"}'); check "صنايعي تاني يبعت" 404 "$C"
C=$(code "$BASE/requests/$R1/messages" -H "Authorization: Bearer $C2"); check "عميل تاني يقرا الشات" 404 "$C"
C=$(code "$BASE/requests/$R1/messages"); check "بدون توكن" 401 "$C"
C=$(code "$BASE/requests/$R1/messages" -H "Authorization: Bearer $ADM"); check "المدير يقرا للاطلاع" 200 "$C"
C=$(code -X POST "$BASE/requests/$R1/messages" -H "Authorization: Bearer $ADM" -H 'Content-Type: application/json' -d '{"body":"رسالة إدارة"}'); check "المدير يبعت" 403 "$C"
C=$(code -X POST "$BASE/requests/$R1/messages" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' -d '{"body":""}'); check "رسالة فاضية" 400 "$C"
LONG=$(python3 -c "print('ا'*1001)")
C=$(code -X POST "$BASE/requests/$R1/messages" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' -d "{\"body\":\"$LONG\"}"); check "رسالة طويلة" 400 "$C"
C=$(code -X POST "$BASE/requests/$R1/messages/read" -H "Authorization: Bearer $P1TOK"); check "تعليم الرسايل مقروءة" 201 "$C"
check "رسالة العميل اتقرأت" 1 "$(bf "d['updated']")"
C=$(code "$BASE/requests/$R1/messages?since=2020-01-01T00:00:00Z" -H "Authorization: Bearer $C1"); check "فلتر since" 200 "$C"
check "فلتر since رجّع الرسايل" 2 "$(bf "d['count']")"

echo "== 4) التقييم قبل ما الشغل يخلص مرفوض"
C=$(code -X POST "$BASE/requests/$R1/rating" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' -d '{"stars":5}'); check "تقييم قبل DONE" 409 "$C"

echo "== 5) الشغل يكمل لحد DONE، والعميل يقيّم 5 نجوم"
complete_job "$R1" "$P1TOK" 25000
C=$(code -X POST "$BASE/requests/$R1/rating" -H "Authorization: Bearer $P1TOK" -H 'Content-Type: application/json' -d '{"stars":5}'); check "الصنايعي يقيّم نفسه" 403 "$C"
C=$(code -X POST "$BASE/requests/$R1/rating" -H "Authorization: Bearer $C2" -H 'Content-Type: application/json' -d '{"stars":1}'); check "عميل تاني يقيّم" 404 "$C"
C=$(code -X POST "$BASE/requests/$R1/rating" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' -d '{"stars":0}'); check "تقييم 0" 400 "$C"
C=$(code -X POST "$BASE/requests/$R1/rating" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' -d '{"stars":6}'); check "تقييم 6" 400 "$C"
C=$(code -X POST "$BASE/requests/$R1/rating" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' -d '{"stars":5,"comment":"شغل نضيف وجاي في الوقت"}')
check "تقييم 5 نجوم" 201 "$C"
check "متوسط الصنايعي" 5 "$(bf "d['providerRatingAvg']")"
check "عدد التقييمات" 1 "$(bf "d['ratingsCount']")"
check "المتوسط القديم كان 0" 0 "$(bf "d['previousRatingAvg']")"
C=$(code -X POST "$BASE/requests/$R1/rating" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' -d '{"stars":4}'); check "تقييم تاني لنفس الطلب" 409 "$C"
C=$(code "$BASE/requests/$R1" -H "Authorization: Bearer $C1"); check "حالة الطلب RATED" RATED "$(bf "d['status']")"
check "إشعار للصنايعي بالتقييم" rating.received "$(notifkind "$P1TOK")"
C=$(code "$BASE/providers/$P1PROF/ratings"); check "تقييمات الصنايعي عامة" 200 "$C"
check "عدد التقييمات المعروضة" 1 "$(bf "d['count']")"
check "نجوم التقييم" 5 "$(bf "d['ratings'][0]['stars']")"
check "تعليق التقييم" "شغل نضيف وجاي في الوقت" "$(bf "d['ratings'][0]['comment']")"
C=$(code "$BASE/providers/$P1PROF"); check "متوسط التقييم في الملف العام" 5 "$(bf "d['ratingAvg']")"

echo "== 6) اعتماد الصنايعي التاني، وشغل في أبنوب يتقيّم 2 نجوم"
approve "$P2PROF" "p2"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' \
  -d '{"tradeSlug":"plumbing","areaSlug":"abnub","note":"تسريب في الحمام"}')
check "طلب في أبنوب" 201 "$C"
R2=$(bf "d['id']")
check "أبنوب عند الصنايعي التاني بس" "$P2PROF" "$(bf "d['assignments'][0]['provider']['id']")"
complete_job "$R2" "$P2TOK" 20000
C=$(code -X POST "$BASE/requests/$R2/rating" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' -d '{"stars":2,"comment":"اتأخر"}')
check "تقييم 2 نجوم" 201 "$C"
check "متوسط الصنايعي التاني" 2 "$(bf "d['providerRatingAvg']")"

echo "== 7) التقييم بيأثر على التوجيه"
C=$(code -X POST "$BASE/requests" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' \
  -d '{"tradeSlug":"plumbing","areaSlug":"maabda","note":"عايز سباك شاطر"}')
check "طلب جديد في المعابدة" 201 "$C"
R3=$(bf "d['id']")
check "مرشحين اتنين" 2 "$(bf "d['routing']['candidatesConsidered']")"
check "الطلب اتوزع على الاتنين (بث)" 2 "$(bf "len([a for a in d['assignments'] if a['status']=='OFFERED'])")"
C=$(code "$BASE/providers?trade=plumbing&area=maabda"); check "البحث العام" 200 "$C"
check "الأعلى تقييم أول واحد" "$P1PROF" "$(bf "d['providers'][0]['id']")"
check "ترتيب البحث بالتقييم" "[5, 2]" "$(bf "[p['ratingAvg'] for p in d['providers']]")"

echo "== 8) الشات بيتقفل لما الطلب يتلغي"
C=$(code -X POST "$BASE/requests/$R3/cancel" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' -d '{"reason":"مش محتاج"}')
check "إلغاء الطلب" 201 "$C"
C=$(code -X POST "$BASE/requests/$R3/messages" -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' -d '{"body":"بعد الإلغاء"}'); check "رسالة بعد الإلغاء" 409 "$C"
C=$(code "$BASE/requests/$R3/messages" -H "Authorization: Bearer $C1"); check "القراءة بعد الإلغاء" 200 "$C"

echo
echo "RESULT pass=$PASS fail=$FAIL"
[ "$FAIL" -eq 0 ]
