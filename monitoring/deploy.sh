#!/usr/bin/env bash
# 모니터링 묶음 배포: GitHub Actions(deploy.yml)가 앱 배포 뒤에 불러요. 서버에서 손으로 돌려도 돼요.
#   1) 처음이면 .env(비밀번호·토큰)를 무작위로 만들어요
#   2) docker compose 로 Zabbix·logtail·ops-mcp 를 띄워요 (+ victorialogs/ 의 VictoriaLogs·Fluent Bit)
#   3) setup/bootstrap.py 로 Zabbix 를 설정해요 (여러 번 돌려도 같아요)
set -euo pipefail
cd "$(dirname "$0")"

LOG_DIR="${INSTA_LOG_DIR:-$HOME/insta-logs}"
mkdir -p "$LOG_DIR"

if [ ! -f .env ]; then
  rnd() { openssl rand -hex 16; }
  umask 077
  cat > .env <<EOF
# deploy.sh 가 처음 한 번 만든 파일이에요. git 에 올리지 마세요.
ZBX_DB_PASSWORD=$(rnd)
ZBX_ADMIN_PASSWORD=$(rnd)
ZBX_MCP_USER=mcp-reader
ZBX_MCP_PASSWORD=$(rnd)
OPS_MCP_TOKEN=$(rnd)
INSTA_LOG_DIR=$LOG_DIR
EOF
  echo "monitoring/.env 를 새로 만들었어요 (Zabbix 웹 Admin 비밀번호는 이 파일의 ZBX_ADMIN_PASSWORD)"
fi

docker network create insta-ops >/dev/null 2>&1 || true

# Zabbix DB 스키마: 없으면 psql 로 흘려 넣어요.
# 원본 SQL 은 INSERT 하나에 값이 수천 줄이라 postgres 가 370MB 가까이 써서 메모리 상한(320MB)에 걸려 죽어요.
# split_inserts.py 로 500줄씩 나누면 최고 80MB 안팎이에요 (2GB 서버용).
docker compose up -d postgres
until docker compose exec -T postgres pg_isready -U zabbix -d zabbix >/dev/null 2>&1; do sleep 2; done
psql() { docker compose exec -T postgres psql -U zabbix -d zabbix -v ON_ERROR_STOP=1 -q "$@"; }
if [ "$(psql -tAc "select to_regclass('public.dbversion') is not null" 2>/dev/null)" != "t" ]; then
  echo "Zabbix DB 스키마를 만들어요 (1~2분)"
  docker compose stop zabbix-server zabbix-web >/dev/null 2>&1 || true
  psql -c "drop schema public cascade; create schema public authorization zabbix;"
  docker compose pull -q zabbix-server
  docker compose run --rm --no-deps -T --entrypoint cat zabbix-server \
    /usr/share/doc/zabbix-server-postgresql/postgresql/create.sql.gz | gunzip \
    | python3 setup/split_inserts.py 500 | psql
fi

docker compose up -d --build --remove-orphans

set -a; . ./.env; set +a

# @cloy 에이전트(agent/docker-compose.yml)가 읽는 운영 MCP 접속 정보 (토큰만 따로 담아요)
umask 077
printf 'OPS_MCP_URL=http://ops-mcp:8765/mcp\nOPS_MCP_TOKEN=%s\n' "$OPS_MCP_TOKEN" > ops-mcp.client.env
umask 022
docker compose run --rm --no-deps -v "$PWD/setup:/setup:ro" \
  -e ZBX_ADMIN_PASSWORD="$ZBX_ADMIN_PASSWORD" ops-mcp python -u /setup/bootstrap.py

docker compose ps

# 서버 전체 로그 → VictoriaLogs (Fluent Bit). 실패해도 Zabbix 쪽은 그대로 둬요.
docker compose -f victorialogs/docker-compose.yml up -d \
  || echo "VictoriaLogs 묶음을 띄우지 못했어요 (monitoring/victorialogs)"
docker compose -f victorialogs/docker-compose.yml ps
