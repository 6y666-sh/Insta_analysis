#!/bin/sh
# 크론 컨테이너 시작: 비밀 값을 작업이 읽을 파일로 옮기고, 크론표를 등록한 뒤 crond를 앞에서 돌려요.
set -e
umask 077
{
  printf "CRON_SECRET='%s'\n" "$(printf %s "${CRON_SECRET:-}" | sed "s/'/'\\\\''/g")"
  printf "APP_INTERNAL_URL='%s'\n" "${APP_INTERNAL_URL:-http://app:3000}"
} > /run/cron.env
mkdir -p /etc/crontabs
cp /cron/crontab /etc/crontabs/root
if [ -n "${CRON_SECRET:-}" ]; then s=있음; else s=없음; fi
echo "크론 시작 (지금 UTC $(date -u +%H:%M), CRON_SECRET $s)"
exec crond -f -l 8 -c /etc/crontabs
