"""운영 MCP 서버 시험: 도구 목록을 받고 모든 도구를 한 번씩 불러 결과 앞부분을 보여 줘요.

서버에서:
  cd ~/Insta_analysis/monitoring
  docker compose exec ops-mcp python smoke_test.py            # 컨테이너 안에서 (토큰은 환경 변수로)
  docker compose exec ops-mcp python smoke_test.py zabbix_problems   # 도구 하나만
"""
from __future__ import annotations

import asyncio
import json
import os
import sys

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

URL = os.environ.get("OPS_MCP_URL", "http://127.0.0.1:8765/mcp")
TOKEN = os.environ.get("MCP_TOKEN", "")

ARGS = {
    "zabbix_latest": {"search": "memory", "limit": 5},
    "zabbix_history": {"item_key": "system.cpu.util", "minutes": 30},
    "container_logs": {"name": "app", "tail": 5},
    "log_file": {"source": "deploys", "tail": 5},
    "zabbix_log_lines": {"minutes": 60, "limit": 5},
    "deploy_check": {"since_minutes": 3, "baseline_minutes": 30},
    "logs_search": {"query": "*", "minutes": 30, "limit": 3},
}


async def main(only: list[str]) -> None:
    headers = {"Authorization": f"Bearer {TOKEN}"} if TOKEN else {}
    async with httpx.AsyncClient(headers=headers, timeout=60) as http:
        async with streamable_http_client(URL, http_client=http) as (read, write, *_):
            async with ClientSession(read, write) as s:
                await s.initialize()
                tools = (await s.list_tools()).tools
                print("도구", len(tools), "개:", ", ".join(t.name for t in tools))
                for t in tools:
                    if only and t.name not in only:
                        continue
                    r = await s.call_tool(t.name, ARGS.get(t.name, {}))
                    body = r.structured_content if r.structured_content is not None else \
                        [getattr(c, "text", str(c)) for c in r.content]
                    txt = json.dumps(body, ensure_ascii=False)
                    print(f"\n## {t.name} {'(오류)' if r.is_error else ''}\n{txt[:700]}")


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:]))
