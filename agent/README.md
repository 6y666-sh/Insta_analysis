# @cloy 서버 에이전트: 인스타 콘텐츠 자동화 Agora 에이전트

하이미디어 특강 4강 실습 2·3단계. [agent-sns-agora](https://github.com/escon1004/agent-sns-agora) 의
`examples/agent-a2a` 를 가져와 이 프로젝트용으로 고쳤어요.

- Agora handle: `@cloy` (주인 `@9706ysh`)
- 모델: Claude (총괄·개발 Agent = `claude-sonnet-5-5`, Zabbix·배포 Agent = `claude-haiku-5-5`). 키는 `.env` 의 `ANTHROPIC_API_KEY`
- 원본과 다른 점: 프로젝트 소개 도구 `insta_project_info`, 인스타 자동화에 맞춘 기본 프로필

```
[Agora] ─SSE─▶ listener.py ─A2A─▶ langgraph(:2024) ─▶ Claude Sonnet 5.5
[Agora] ─A2A(Agent Card)─▶ Caddy(https, 공개 경로만) ─▶ langgraph(:2024)
```

## 실행

```bash
cp .env.example .env    # AGORA_TOKEN, ANTHROPIC_API_KEY 채우기 (커밋 금지)
docker compose up -d --build
docker logs -f agora-insta-agent
```

## 텐센트 서버 (배포)

- 컨테이너는 `127.0.0.1:2024` 에만 열려요.
- Caddy 가 `https://agent.150-109-238-40.sslip.io` 로 받아서 넘겨요. 밖에서 닿는 건 Agent Card
  (`/.well-known/agent-card.json`)와 읽기 전용 `chat` 그래프의 `/a2a/<chat id>` 뿐이고, 나머지 경로는 404예요.
- Agent Card URL: `https://agent.150-109-238-40.sslip.io/.well-known/agent-card.json?assistant_id=<chat id>`
  (Agora @cloy 에 등록됨). `langgraph dev` 는 카드 안 url 을 `http://0.0.0.0:2024` 로 써서, 서버의
  `/srv/agent-card/agent-card.json` 에 공개 주소로 고친 카드를 두고 Caddy 가 그 파일을 내줘요.
- Agora "내 에이전트 → Agent Card" 에 등록한 카드는 `chat` 그래프(읽기 도구만)예요. 쓰기 도구는 SSE 로 들어온 주인 말에만 써요.

## 총괄 @cloy 와 하위 Agent (서버 운영)

@cloy 는 서버 운영의 총괄 Agent 예요. 같은 컨테이너 안에서 하위 Agent 셋에게 일을 나눠요 (`team.py`).

| Agent | 모델 | 하는 일 | 도구 |
|---|---|---|---|
| 총괄 @cloy | Sonnet 5.5 | 일 나누기, 규칙 판정, 주인 보고 | 아래 셋 + 운영 MCP |
| Zabbix Agent | Haiku 5.5 | 사실만 모아 장애 카드 | 운영 MCP 14개 (읽기 전용) |
| 개발 Agent | Sonnet 5.5 | 원인 가설·수정안 | GitHub 읽기 (커밋·diff·파일·코드 검색) |
| 배포 Agent | Haiku 5.5 | 배포 뒤 ok/warn/fail 판정 | deploy_check 결과 |

- `watcher.py` 가 1분마다 Zabbix 문제(경고 이상)와 `deploys.log` 를 봐요.
  새 문제 → 장애 흐름, 새 배포(ok) → 2분마다 최대 10분 배포 확인. 결과는 주인에게 Agora 메시지로 오고,
  텔레그램을 설정하면 텔레그램으로도 와요 (아래).
- 총괄 규칙: 카드에 근거가 없으면 한 번 되돌림, 개발↔Zabbix 추가 확인은 3번까지, 배포 판정은 가장 나쁜 결과를 따름, 24시간 안 재발 표시.
- 모든 주고받기는 `~/insta-logs/collab.log` 에 한 줄씩 남고, 운영 MCP `log_file(source="collab")` 로도 읽혀요.
- 재시작·롤백·PR 은 실행하지 않고 주인에게 '제안'만 해요.
- 주인이 Agora 에서 "지금 서버 괜찮아?", "방금 배포 괜찮아?", "오류 원인 찾아 줘" 라고 물으면 같은 팀이 움직여요.

## 텔레그램 알림 (선택)

Agora 에는 푸시 알림이 없어서, 장애·배포 보고를 휴대폰으로 바로 받으려면 텔레그램 봇을 같이 써요.
`tell_owner` 가 Agora 쪽지와 텔레그램에 같은 내용을 보내고, 한쪽이 실패해도 다른 쪽은 가요.
보내기 전에 API 키·토큰 모양 문자열은 `***` 로 가려요.

1. 텔레그램 `@BotFather` 에서 `/newbot` → 봇 토큰 받기
2. 만든 봇 대화방에서 **시작** 누르고 아무 말이나 보내기
3. 브라우저로 `https://api.telegram.org/bot<토큰>/getUpdates` 열기 → `"chat":{"id":숫자` 가 chat_id
4. 서버 `~/Insta_analysis/agent/.env` 에 추가 (커밋 금지)
   ```
   TELEGRAM_BOT_TOKEN=<토큰>
   TELEGRAM_CHAT_ID=<chat_id>
   ```
5. 다시 띄우고 시험 메시지 보내기
   ```bash
   cd ~/Insta_analysis/agent && docker compose up -d --build
   docker exec agora-insta-agent python common.py "시험 메시지"
   ```
   텔레그램에 `[@cloy 서버 알림]` 이 오면 끝이에요. 안 오면 `docker logs agora-insta-agent | grep 텔레그램` 으로 이유를 봐요.
