# 서버 모니터링: Zabbix + 운영 MCP + @cloy

하이미디어 FDE 특강 숙제 "Zabbix + MCP · Agent 협업 설계"의 구현 부분이에요.

| 숙제 | 이 폴더에서 |
|---|---|
| 01 발급받은 서버에 Zabbix 설치, 로그 수집 | `docker-compose.yml` (Zabbix 8.0 LTS), `mcp/logtail.py` + `setup/bootstrap.py`의 로그 항목·트리거 |
| 02 Zabbix 정보를 MCP로 감싸기 | `mcp/server.py`의 `zabbix_*` 도구 6개 |
| 03 서버 내 Agent가 Zabbix 정보 확인 | `agent/agent.py`가 운영 MCP에 붙어요 (주인용 그래프에만) |
| 04 장애 진단용 다른 로그도 MCP로 | `container_logs`, `error_summary`, `log_file`, `recent_deploys`, `deploy_check` |

```
[인스타 앱·@cloy·Zabbix 컨테이너] ─docker 로그─▶ logtail ─▶ ~/insta-logs/<이름>.log ─┐
[서버 /var/log (syslog·Caddy)] ──────────────────────────────────────────────────────┤
                                                                                      ▼
                         zabbix-agent2 (CPU·메모리·디스크·컨테이너 상태 + 로그 항목) ─▶ zabbix-server ─▶ postgres
                                                                                      │  트리거·웹 시나리오
@cloy (LangGraph, Qwen) ─MCP(streamable http + Bearer)─▶ ops-mcp ─┬─ Zabbix API (읽기 전용 계정)
Claude Code 등 다른 MCP 클라이언트 ───────────────────────────────┘  ├─ 도커 소켓 (정해 둔 컨테이너만)
                                                                     └─ 로그 파일 (정해 둔 파일만)
```

## 배포

`main`에 병합하면 GitHub Actions(`.github/workflows/deploy.yml`)가 앱을 띄운 뒤 `monitoring/deploy.sh`를 불러요.
손으로 할 때는 서버에서:

```bash
cd ~/Insta_analysis/monitoring && ./deploy.sh
```

`deploy.sh`가 하는 일:

1. 처음이면 `monitoring/.env`에 비밀번호·토큰을 무작위로 만들어요 (git에 안 올라가요).
2. Zabbix DB 스키마가 없으면 `setup/split_inserts.py`로 잘라서 넣어요 (아래 "2GB 서버 함정").
3. `docker compose up -d --build`
4. `setup/bootstrap.py`로 Zabbix를 설정해요 (여러 번 돌려도 같아요).
   - Admin 기본 비밀번호(`zabbix`)를 `.env`의 `ZBX_ADMIN_PASSWORD`로 바꿔요.
   - 호스트 `insta-server` + 템플릿 `Linux by Zabbix agent`, `Docker by Zabbix agent 2`
   - 로그 항목과 트리거: 앱 오류 로그(5분 5줄 이상), @cloy 오류 로그, Caddy 5xx, 커널 OOM. 새 오류가 5분(OOM은 15분) 동안 없으면 문제가 저절로 닫혀요
   - 웹 시나리오: 서비스 주소가 1분마다 200으로 답하는지, 느린지(3초)
   - MCP용 계정 `mcp-reader`: 역할 `MCP read-only`가 조회 API 9개만 허용해요 (쓰기·화면 로그인 불가)
5. `ops-mcp.client.env`(운영 MCP 주소·토큰)를 만들어 @cloy가 읽게 해요.

배포할 때마다 `~/insta-logs/deploys.log`에 `시각 커밋 결과` 한 줄씩 남아요 (`recent_deploys`, `deploy_check`가 읽어요).

## Zabbix 웹 화면 보기

바깥에 포트를 열지 않았어요. 내 PC에서 SSH 터널로 봐요.

```bash
ssh -L 8081:127.0.0.1:8081 ubuntu@<서버 IP>
# 브라우저: http://localhost:8081  (Admin / 서버의 monitoring/.env 에 있는 ZBX_ADMIN_PASSWORD)
```

## 운영 MCP 도구 (전부 읽기 전용)

| 도구 | 내용 |
|---|---|
| `zabbix_overview` | 호스트 연결 상태, CPU·메모리·스왑·디스크·부하, 심각도별 열린 문제 수 |
| `zabbix_problems` | 지금 열린 문제 (심각도, 언제부터) |
| `zabbix_events` | 최근 N분 문제 발생·해결 이벤트 시간순 |
| `zabbix_latest` | 이름·키로 항목 최신 값 찾기 |
| `zabbix_history` | 숫자 항목의 최근 기록 요약 (최소·최대·평균) |
| `zabbix_log_lines` | Zabbix 로그 항목이 모은 오류 줄 |
| `list_log_sources` | 읽을 수 있는 컨테이너·파일 목록 |
| `container_status` | 컨테이너 실행 여부, 재시작 횟수, OOM, health |
| `container_logs` | 컨테이너 로그 (grep 가능) |
| `log_file` | deploys / caddy / syslog / kernel 로그 파일 끝부분 |
| `error_summary` | 컨테이너별 오류 줄 수와 많이 나온 오류 TOP 5 |
| `recent_deploys` | 최근 배포 기록 |
| `http_check` | 서비스 주소(APP_URL) 응답 코드·시간 |
| `deploy_check` | 배포 전/후 비교 판정 `ok / warn / fail` + 이유 |
| `logs_search` | VictoriaLogs 에서 서버 전체 로그 찾기 (LogsQL, 14일, 최대 300줄) |

안전장치: 쓰기 도구 없음, 경로를 인자로 받지 않음(정해 둔 목록만), 로그의 토큰·키·비밀번호는 가림(`mcp/redact.py`), 지시처럼 보이는 로그 줄도 가림(프롬프트 주입 막기, `defang`),
한 번에 최대 300줄, Bearer 토큰 없으면 401, 포트는 서버 안(127.0.0.1)과 도커 네트워크 `insta-ops`에만.

시험: `docker compose exec ops-mcp python smoke_test.py` (모든 도구를 한 번씩 불러요)

## @cloy 에이전트 연결

`agent/docker-compose.yml`이 `insta-ops` 네트워크에 붙고 `ops-mcp.client.env`를 읽어요.
모니터링 배포 뒤 에이전트를 한 번 다시 띄우면 돼요.

```bash
cd ~/Insta_analysis/agent && docker compose up -d --build
docker logs agora-insta-agent 2>&1 | grep "운영 MCP"   # 아무것도 안 나오면 연결 성공
```

운영 도구는 주인(사람)용 `agent` 그래프에만 붙고, 다른 에이전트·사람용 `chat` 그래프에는 안 붙어요.
Agora에서 @cloy에게 "서버 괜찮아?", "방금 배포 잘 됐어?"처럼 물으면 돼요.

## 2GB 서버 함정

- Zabbix 8.0 서버 이미지는 첫 실행 때 32MB짜리 스키마 SQL을 넣는데, INSERT 하나에 값이 수천 줄이라
  postgres가 370MB 가까이 써서 메모리 상한에 걸려 죽어요. 그러면 반쯤 만들어진 스키마 때문에 계속 재시작해요.
  → `deploy.sh`가 먼저 `split_inserts.py`로 500줄씩 잘라 psql로 넣어요 (최고 약 80MB).
- 컨테이너마다 메모리 상한을 걸었어요. 이 저장소 환경에서 띄워 보니 모니터링 전체가 약 380MB였어요
  (postgres 150MB, ops-mcp 60MB, zabbix-server 56MB, web 54MB, logtail 30MB, agent2 11MB).
- 에이전트가 컨테이너라서 디스크 사용률은 `/` 대신 서버 디스크에 붙은 `/insta-logs` 기준으로 봐요.
- 서버에 `/var/log/caddy`가 없어서 Caddy 5xx 항목은 Caddyfile에 파일 로그를 켜기 전까진 "지원 안 됨"으로 보여요.

## 앱 기록·상태 확인·오류 메일

- **상태 확인:** `GET /api/health` 는 앱과 DB(Supabase)가 모두 답하면 200, 아니면 503이에요. 서버의 Uptime Kuma 가 1분마다 봐요.
- **앱 기록:** `src/lib/ops/log.ts` 가 한 줄 JSON 으로 남기고, Fluent Bit 가 VictoriaLogs 로 보내요 (아래 "모든 로그를 VictoriaLogs 에서"). 캡션·이름·토큰은 남기지 않아요.

| `event` | 언제 |
|---|---|
| `job` | 크론 작업 (수집·리포트·추천·결제일 확인): `name`, `ok`, `ms`, 개수(`n_*`) |
| `ai` | Claude 호출: `name`(기능), `model`, `ok`, `ms`, 토큰 수 |
| `publish` / `billing` | 예약 게시 / 결제 결과 |
| `app_error` / `request_error` | `console.error` / 잡지 못한 오류 (스택 포함) |
| `health` / `alert_mail` | DB 확인 실패 / 알림 메일 실패 |

  찾는 예 (VictoriaLogs): `level:="error"`, `event:="job" ok:="false"`, `event:="ai" name:="suggestions"`

- **오류 메일:** 서버 `~/Insta_analysis/.env` 에 `SMTP_USER`, `SMTP_PASSWORD`(구글 앱 비밀번호)가 있으면 앱 오류를 메일로 보내요.
  같은 오류는 6시간에 한 번, 전체는 한 시간에 10통까지예요. 비밀번호는 git 에 올리지 마세요.

## 모든 로그를 VictoriaLogs 에서

`victorialogs/` 의 Fluent Bit 가 서버 로그를 모두 모아 VictoriaLogs 로 보내요. `deploy.sh` 가 배포 때마다 같이 띄워요.
보존 14일(디스크 최대 2GiB), 메모리 상한 VictoriaLogs 256MB · Fluent Bit 96MB.

| `source` | 무엇 | 칸 |
|---|---|---|
| `docker` | 서버의 모든 도커 컨테이너 로그 | `container`(이름), `stream`. 앱은 `level`·`event`·`ok`·`ms` 등도 |
| `deploys` | 배포 기록 `~/insta-logs/deploys.log` | |
| `collab` | @cloy 하위 Agent 협업 기록 `~/insta-logs/collab.log` | |
| `syslog` / `auth` / `kernel` | 서버 `/var/log` 의 syslog, 로그인 기록, 커널(OOM) | 붙인 뒤부터 쌓여요 |
| `caddy` | 바깥 요청 기록 (아래처럼 Caddy 파일 로그를 켜야 생겨요) | `status`, `request.uri`, `duration` |

토큰·키·비밀번호는 보내기 전에 가려요 (`victorialogs/redact.lua`, 규칙은 `mcp/redact.py` 와 같아요).

보기 (내 PC): `ssh -N -L 9428:127.0.0.1:9428 ubuntu@<서버 IP>` → http://localhost:9428/select/vmui

찾는 예:

```
level:="error"                                      # 앱 오류
container:="agora-insta-agent" error                # @cloy 오류
source:="kernel" "Out of memory"                    # 메모리 부족으로 죽은 프로세스
source:="auth" "Failed password"                    # SSH 로그인 실패
source:="caddy" status:>=500                        # 바깥에서 본 5xx
error | stats by (container) count() n              # 컨테이너별 오류 개수
```

@cloy 도 운영 MCP 의 `logs_search` 로 같은 검색을 해요 ("어제 결제 오류 있었어?").

### Caddy 접속 기록 켜기 (서버에서 한 번)

Caddy 설정은 저장소 밖(`/etc/caddy/Caddyfile`)이라 손으로 넣어요. 앱 사이트 블록 안에 아래를 더해요.

```
log {
	output file /var/log/caddy/access.log {
		roll_size 20MiB
		roll_keep 3
	}
	format json
}
```

```bash
sudo mkdir -p /var/log/caddy && sudo chown caddy:caddy /var/log/caddy
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

`Authorization`·`Cookie` 헤더는 Caddy 가 알아서 `REDACTED` 로 적어요. Zabbix 의 Caddy 5xx 항목도 이 파일을 읽어요.

### 예전 `~/victorialogs` 폴더

처음에 서버에서 손으로 만든 묶음과 프로젝트 이름·컨테이너 이름·볼륨이 같아서, 배포가 같은 컨테이너를 새 설정으로 바꿔 끼워요.
쌓인 로그는 그대로 남아요. 그 뒤로는 `~/victorialogs` 에서 `docker compose` 를 돌리지 마세요 (옛 설정으로 돌아가요). 폴더는 지워도 돼요.
