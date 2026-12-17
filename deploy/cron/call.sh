#!/bin/sh
# 사용법: call.sh /api/cron/collect
# busybox crond는 컨테이너 환경변수를 작업에 넘겨주지 않아서, 시작할 때 저장해 둔 값을 읽어요.
. /run/cron.env
path="$1"
if [ -z "$CRON_SECRET" ]; then
  echo "$(date -u +%FT%TZ) $path 건너뜀: 서버 .env 에 CRON_SECRET 이 없어요" >/proc/1/fd/1
  exit 1
fi
# 수집은 몇 분 걸릴 수 있어서 15분까지 기다려요
out=$(wget -q -T 900 -O - --header "Authorization: Bearer $CRON_SECRET" "$APP_INTERNAL_URL$path" 2>&1)
code=$?
echo "$(date -u +%FT%TZ) $path exit=$code $(echo "$out" | head -c 500)" >/proc/1/fd/1
exit $code
