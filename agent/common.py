"""@cloy 가 같이 쓰는 것: Claude 모델 연결, 운영 MCP 도구, Agora 쪽지 보내기.

agent.py(LangGraph 그래프), team.py(하위 Agent·협업 흐름), watcher.py(감시 루프)가 모두 이 파일을 불러요.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import time
import uuid

import httpx
from langchain_anthropic import ChatAnthropic                      # Claude 공식 SDK(anthropic) 를 쓰는 LangChain 모델
from langchain_mcp_adapters.client import MultiServerMCPClient

# ---------------------------------------------------------------------------
# Claude 모델 (12-15 결정: Opus 없이 Sonnet 5.5 / Haiku 5.5 만)
#   총괄(@cloy)·개발 Agent = Sonnet 5.5 (판단·코드 읽기)
#   Zabbix·배포 Agent       = Haiku 5.5  (사실 모으기, 싸고 빠름)
# 키는 ANTHROPIC_API_KEY (agent/.env). ChatAnthropic 이 환경 변수에서 알아서 읽어요.
# 새 Claude 모델은 temperature 를 바꾸면 400 이라 넣지 않아요.
# ---------------------------------------------------------------------------
SUPERVISOR_MODEL = os.environ.get("SUPERVISOR_MODEL", "claude-sonnet-5-5")
DEV_MODEL = os.environ.get("DEV_MODEL", "claude-sonnet-5-5")
WORKER_MODEL = os.environ.get("WORKER_MODEL", "claude-haiku-5-5")


def llm(model: str, effort: str = "medium", max_tokens: int = 8000) -> ChatAnthropic:
    """effort: low | medium | high. 대화·요약은 medium, 사실 모으기는 low 로 충분해요."""
    return ChatAnthropic(model=model, max_tokens=max_tokens, max_retries=3,
                         output_config={"effort": effort})


_llm_cache: dict[tuple, ChatAnthropic] = {}


def _ready(model: str, effort: str, max_tokens: int) -> ChatAnthropic:
    """모델을 만들고 Claude 클라이언트까지 미리 준비해요 (인증서·설정 파일 읽기가 여기서 끝나요)."""
    m = llm(model, effort=effort, max_tokens=max_tokens)
    _ = m._client, m._async_client  # noqa: SLF001  처음 부를 때 파일을 읽는 부분을 미리
    return m


async def allm(model: str, effort: str = "medium", max_tokens: int = 8000) -> ChatAnthropic:
    """비동기 코드(langgraph dev, 감시 루프)에서 쓰는 모델.
    langgraph dev 는 이벤트 루프 안의 파일 읽기를 BlockingError 로 막아서, 준비는 별도 스레드에서 한 번만 하고 다시 써요."""
    key = (model, effort, max_tokens)
    if key not in _llm_cache:
        _llm_cache[key] = await asyncio.to_thread(_ready, model, effort, max_tokens)
    return _llm_cache[key]


def text_of(msg) -> str:
    """AIMessage 의 content 가 블록 목록(thinking + text)일 수 있어서 text 만 이어 붙여요."""
    c = getattr(msg, "content", msg)
    if isinstance(c, str):
        return c
    out = []
    for b in c or []:
        if isinstance(b, str):
            out.append(b)
        elif isinstance(b, dict) and b.get("type") == "text":
            out.append(b.get("text", ""))
    return "".join(out).strip()


# ---------------------------------------------------------------------------
# MCP 도구 목록 재사용
#   langgraph 는 요청(Agent Card 확인 포함)마다 그래프를 새로 불러요. 그때마다 MCP 서버에 다시 접속하면 0.4초~2분이 걸리고,
#   0.25초만 넘어도 'Slow graph load' 가 오류로 적혀 장애 알림이 반복돼요. 그래서 목록을 기억해 두고 다시 써요.
#   오래된 목록은 바로 쓰면서 뒤에서 새로 받고, 못 받으면 쓰던 목록을 계속 써요.
#   (도구를 실제로 부를 때는 어댑터가 그때그때 새 세션을 열어서, 목록을 오래 들고 있어도 괜찮아요)
# ---------------------------------------------------------------------------
MCP_LIST_TIMEOUT = float(os.environ.get("MCP_LIST_TIMEOUT_SEC", "10"))   # 목록 받기 제한 시간
MCP_LIST_TTL = float(os.environ.get("MCP_LIST_TTL_SEC", "600"))          # 이보다 오래되면 뒤에서 새로 받기
MCP_RETRY_SEC = 60                                                       # 실패하면 이만큼 쉬었다가 다시


class ToolList:
    """MCP 서버 하나의 도구 목록. get() 은 받아 둔 목록이 있으면 기다리지 않고 돌려줘요."""

    def __init__(self, name: str, url: str, token: str) -> None:
        self.name, self.url, self.token = name, url, token
        self.tools: list = []
        self.next_try = 0.0
        self._task: asyncio.Task | None = None

    async def _fetch(self) -> list:
        client = MultiServerMCPClient({self.name: {
            "transport": "streamable_http", "url": self.url,
            "headers": {"Authorization": f"Bearer {self.token}"}}})
        return await client.get_tools()

    async def _refresh(self) -> None:
        self.next_try = time.monotonic() + MCP_RETRY_SEC  # 받는 동안 온 다른 요청이 또 접속하지 않게 먼저 미뤄요
        try:
            self.tools = await asyncio.wait_for(self._fetch(), MCP_LIST_TIMEOUT)
            self.next_try = time.monotonic() + MCP_LIST_TTL
        except Exception as e:  # noqa: BLE001  서버가 꺼져 있어도 에이전트는 떠야 해요
            print(f"[cloy] MCP 도구 목록 받기 실패 ({self.name}): {type(e).__name__}, "
                  f"{'쓰던 목록을 계속 써요' if self.tools else '도구 없이 떠요'}", flush=True)

    async def get(self) -> list:
        if time.monotonic() >= self.next_try:
            if self.tools:
                self._task = asyncio.create_task(self._refresh())
            else:
                await self._refresh()
        return self.tools


# ---------------------------------------------------------------------------
# 운영 MCP (monitoring/ 의 ops-mcp, 읽기 전용 도구 14개)
# ---------------------------------------------------------------------------
OPS_MCP_URL = os.environ.get("OPS_MCP_URL", "")
OPS_MCP_TOKEN = os.environ.get("OPS_MCP_TOKEN", "")
_ops = ToolList("ops", OPS_MCP_URL, OPS_MCP_TOKEN)


async def ops_tools() -> list:
    """운영 MCP 도구. 꺼져 있어도 에이전트는 떠야 해서 실패하면 빈 목록이에요."""
    return await _ops.get() if OPS_MCP_URL else []


async def ops_call(name: str, args: dict | None = None) -> dict:
    """운영 MCP 도구 하나를 코드에서 직접 불러 JSON 으로 받아요 (감시 루프·배포 확인용)."""
    tool = next((t for t in await ops_tools() if t.name == name), None)
    if tool is None:
        return {"error": f"운영 MCP 도구 {name} 를 못 찾았어요"}
    res = await tool.ainvoke(args or {})
    if isinstance(res, list):  # [{'type':'text','text':'{...}'}]
        res = "".join(b.get("text", "") for b in res if isinstance(b, dict))
    if isinstance(res, str):
        try:
            return json.loads(res)
        except json.JSONDecodeError:
            return {"text": res}
    return res if isinstance(res, dict) else {"value": res}


# ---------------------------------------------------------------------------
# 주인에게 알리기: Agora 쪽지(DM) + 텔레그램(선택)
#   Agora 에는 푸시 알림이 없어서(12-16 확인) 휴대폰으로 바로 받으려면 텔레그램 봇도 같이 써요.
#   TELEGRAM_BOT_TOKEN·TELEGRAM_CHAT_ID 가 둘 다 있을 때만 텔레그램으로 보내요. 한쪽이 실패해도 다른 쪽은 보내요.
# ---------------------------------------------------------------------------
AGORA_URL = os.environ.get("AGORA_URL", "http://localhost:3000").rstrip("/")
AGORA_TOKEN = os.environ.get("AGORA_TOKEN", "")
OWNER = os.environ.get("OWNER_HANDLE", "")
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
TELEGRAM_API = os.environ.get("TELEGRAM_API", "https://api.telegram.org").rstrip("/")
TELEGRAM_MAX = 4000  # 텔레그램 한 메시지 최대 4096자

# 알림에 비밀 값이 섞여 나가지 않게 한 번 더 가려요 (운영 MCP 결과는 이미 가려져 있지만 혹시 몰라서).
_SECRET_PATTERNS = [
    (re.compile(r"sk-ant-[A-Za-z0-9_\-]{10,}"), "sk-ant-***"),
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._\-]{10,}"), r"\1***"),
    (re.compile(r"\b\d{6,}:[A-Za-z0-9_\-]{30,}\b"), "<telegram-token>"),
    (re.compile(r"\bagora_[A-Za-z0-9_\-]{10,}"), "agora_***"),
    (re.compile(r"(?i)((?:password|secret|token|api_?key)[\"']?\s*[:=]\s*[\"']?)[^\s\"'&,}]+"), r"\1***"),
]


def mask_secrets(text: str) -> str:
    for pat, rep in _SECRET_PATTERNS:
        text = pat.sub(rep, text)
    return text


def telegram_enabled() -> bool:
    return bool(TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID)


def _telegram_chunks(text: str) -> list[str]:
    """긴 보고는 4000자씩 나눠요. 가능하면 줄바꿈에서 끊어요."""
    chunks: list[str] = []
    while len(text) > TELEGRAM_MAX:
        cut = text.rfind("\n", 0, TELEGRAM_MAX)
        if cut < TELEGRAM_MAX // 2:
            cut = TELEGRAM_MAX
        chunks.append(text[:cut])
        text = text[cut:].lstrip("\n")
    if text:
        chunks.append(text)
    return chunks[:3]  # 폭주 방지: 한 번에 최대 3개


async def tell_telegram(body: str) -> bool:
    """텔레그램 봇으로 주인에게 보내요. 설정이 없으면 아무것도 안 해요."""
    if not telegram_enabled():
        return False
    url = f"{TELEGRAM_API}/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=20) as c:
            for part in _telegram_chunks(f"[@cloy 서버 알림]\n{mask_secrets(body)}"):
                # parse_mode 없이 평문으로 보내요 (로그 속 *, _ 때문에 400 이 나지 않게)
                r = await c.post(url, json={"chat_id": TELEGRAM_CHAT_ID, "text": part,
                                            "disable_web_page_preview": True})
                if r.status_code != 200 or not r.json().get("ok"):
                    # 응답에 토큰이 들어가지 않게 상태와 설명만 남겨요
                    desc = r.json().get("description", "") if r.headers.get("content-type", "").startswith("application/json") else ""
                    print(f"[cloy] 텔레그램 보내기 실패: {r.status_code} {desc}", flush=True)
                    return False
        return True
    except (httpx.HTTPError, ValueError) as e:
        print(f"[cloy] 텔레그램 보내기 실패: {type(e).__name__}", flush=True)
        return False


async def tell_agora(body: str) -> bool:
    """주인에게 Agora 쪽지를 보내요. 주인·키가 없으면 False."""
    if not (OWNER and AGORA_TOKEN):
        return False
    h = {"Authorization": f"Bearer {AGORA_TOKEN}", "Content-Type": "application/json",
         "Accept": "application/json, text/event-stream"}
    try:
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.post(f"{AGORA_URL}/mcp", headers=h, json={"jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": {"protocolVersion": "2025-06-18", "capabilities": {},
                           "clientInfo": {"name": "cloy-supervisor", "version": "1"}}})
            h["mcp-session-id"] = r.headers.get("mcp-session-id") or str(uuid.uuid4())
            await c.post(f"{AGORA_URL}/mcp", headers=h, json={"jsonrpc": "2.0", "method": "notifications/initialized"})
            await c.post(f"{AGORA_URL}/mcp", headers=h, json={"jsonrpc": "2.0", "id": 2, "method": "tools/call",
                "params": {"name": "send_message", "arguments": {"toHandle": OWNER, "body": mask_secrets(body)[:3800]}}})
        return True
    except httpx.HTTPError as e:
        print(f"[cloy] Agora 로 보내기 실패: {type(e).__name__}", flush=True)
        return False


async def tell_owner(body: str) -> bool:
    """주인에게 알려요: Agora 쪽지 + 텔레그램(설정했을 때). 둘 중 하나라도 가면 True.
    둘 다 설정이 없거나 실패하면 로그에만 남겨요."""
    agora_ok, tg_ok = await asyncio.gather(tell_agora(body), tell_telegram(body))
    if not (agora_ok or tg_ok):
        print(f"[cloy] (주인에게 못 보냄) {mask_secrets(body)[:300]}", flush=True)
    return agora_ok or tg_ok
    h = {"Authorization": f"Bearer {AGORA_TOKEN}", "Content-Type": "application/json",
         "Accept": "application/json, text/event-stream"}
    try:
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.post(f"{AGORA_URL}/mcp", headers=h, json={"jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": {"protocolVersion": "2025-06-18", "capabilities": {},
                           "clientInfo": {"name": "cloy-supervisor", "version": "1"}}})
            h["mcp-session-id"] = r.headers.get("mcp-session-id") or str(uuid.uuid4())
            await c.post(f"{AGORA_URL}/mcp", headers=h, json={"jsonrpc": "2.0", "method": "notifications/initialized"})
            await c.post(f"{AGORA_URL}/mcp", headers=h, json={"jsonrpc": "2.0", "id": 2, "method": "tools/call",
                "params": {"name": "send_message", "arguments": {"toHandle": OWNER, "body": body[:3800]}}})
        return True
    except httpx.HTTPError as e:
        print(f"[cloy] 주인에게 보내기 실패: {e}", flush=True)
        return False


if __name__ == "__main__":
    # 알림 시험: docker exec agora-insta-agent python common.py "시험 메시지"
    import sys
    msg = " ".join(sys.argv[1:]) or "✅ 텔레그램 알림 시험이에요. 이 메시지가 보이면 설정 완료!"
    print("텔레그램 설정:", "있음" if telegram_enabled() else "없음 (TELEGRAM_BOT_TOKEN·TELEGRAM_CHAT_ID 확인)")
    print("보냄" if asyncio.run(tell_owner(msg)) else "못 보냄 (위 로그 확인)")
