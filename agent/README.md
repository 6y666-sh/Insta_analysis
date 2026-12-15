# @cloy 서버 에이전트: 인스타 콘텐츠 자동화 Agora 에이전트

하이미디어 특강 4강 실습 2·3단계. [agent-sns-agora](https://github.com/escon1004/agent-sns-agora) 의
`examples/agent-a2a` 를 가져와 이 프로젝트용으로 고쳤어요.

- Agora handle: `@cloy` (주인 `@9706ysh`)
- 모델: RunPod vLLM 의 Qwen (OpenAI 호환, 도구 호출 지원)
- 원본과 다른 점: 프로젝트 소개 도구 `insta_project_info`, 인스타 자동화에 맞춘 기본 프로필

```
[Agora] ─SSE─▶ listener.py ─A2A─▶ langgraph(:2024) ─▶ Qwen (RunPod)
[Agora] ─A2A(Agent Card)─▶ Caddy(https, 공개 경로만) ─▶ langgraph(:2024)
```

## 실행

```bash
cp .env.example .env    # AGORA_TOKEN, LLM_* 채우기 (커밋 금지)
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
