"""@cloy 감시 루프: 1분마다 Zabbix 문제와 배포 기록을 보고, 새 일이 생기면 총괄 팀(team.py)에 맡겨요.

  새 Zabbix 문제(심각도 '경고' 이상)  → 흐름 1 장애 (Zabbix 카드 → 개발 가설 → 총괄 판정 → 주인 DM)
  새 배포 기록(status=ok)            → 흐름 2 배포 확인 (2분마다 최대 10분 → 판정 → 주인 DM)

폭주 막기: 처음 켤 때 이미 있던 문제·배포는 '본 것'으로만 표시, 같은 문제 이름은 30분에 한 번,
          장애 흐름은 한 시간에 최대 WATCH_MAX_PER_HOUR 번 (넘으면 주인에게 한 줄만).
상태는 /insta-logs/.cloy-state.json 에 남겨서 컨테이너가 다시 떠도 같은 일을 또 보고하지 않아요.
"""
from __future__ import annotations

import asyncio
import json
import os
import time

from common import OPS_MCP_URL, ops_call, tell_owner
import team

INTERVAL = int(os.environ.get("WATCH_INTERVAL_SEC", "60"))
MIN_SEVERITY = int(os.environ.get("WATCH_MIN_SEVERITY", "2"))   # 2 경고 3 보통 4 높음 5 재해
COOLDOWN = int(os.environ.get("WATCH_COOLDOWN_MIN", "30")) * 60
MAX_PER_HOUR = int(os.environ.get("WATCH_MAX_PER_HOUR", "6"))
STATE = os.environ.get("WATCH_STATE", os.path.join(os.path.dirname(team.COLLAB_LOG), ".cloy-state.json"))


def load() -> dict | None:
    try:
        with open(STATE, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return None


def save(st: dict) -> None:
    try:
        with open(STATE, "w", encoding="utf-8") as f:
            json.dump(st, f, ensure_ascii=False)
    except OSError as e:
        print(f"[watcher] 상태 저장 실패: {e}", flush=True)


def deploy_key(d: dict) -> str:
    return f"{d.get('time')}|{d.get('commit')}|{d.get('status')}"


async def snapshot() -> tuple[list[dict], list[dict]]:
    probs = await ops_call("zabbix_problems", {"min_severity": MIN_SEVERITY, "limit": 50})
    deps = await ops_call("recent_deploys", {"limit": 10})
    return probs.get("problems") or [], deps.get("deploys") or []


async def run_flow(name: str, coro) -> None:
    """흐름 하나를 따로 돌려요 (배포 확인은 10분 걸리니 감시를 막지 않게). 실패해도 감시는 계속."""
    try:
        await coro
    except Exception as e:  # noqa: BLE001
        print(f"[watcher] {name} 실패: {e}", flush=True)
        team.record("watch", "감시", "총괄", "오류", f"{name}: {e}")


async def tick(st: dict, tasks: set) -> None:
    probs, deps = await snapshot()
    now = time.time()
    st["hour"] = [t for t in st.get("hour", []) if now - t < 3600]

    for p in probs:
        eid, pname = str(p.get("eventid")), str(p.get("name"))
        if eid in st["events"]:
            continue
        st["events"].append(eid)
        if now - st["last_by_name"].get(pname, 0) < COOLDOWN:
            team.record("watch", "감시", "총괄", "건너뜀", f"30분 안에 본 문제: {pname}")
            continue
        if len(st["hour"]) >= MAX_PER_HOUR:
            if not st.get("muted_notice"):
                await tell_owner(f"⚠️ 한 시간에 장애가 {MAX_PER_HOUR}건을 넘어 자동 분석을 잠시 멈췄어요. Zabbix 를 직접 봐 주세요.")
                st["muted_notice"] = True
            continue
        st["muted_notice"] = False
        st["last_by_name"][pname] = now
        st["hour"].append(now)
        trigger = f"Zabbix 문제 [{p.get('severity')}] {pname} (호스트 {p.get('host')}, {p.get('since')}부터)"
        tasks.add(asyncio.create_task(run_flow("장애 흐름", team.incident_flow(trigger))))

    for d in deps:
        k = deploy_key(d)
        if k in st["deploys"]:
            continue
        st["deploys"].append(k)
        if d.get("status") == "ok":
            tasks.add(asyncio.create_task(run_flow("배포 흐름", team.deploy_flow(d))))
        elif d.get("status") == "fail":
            await tell_owner(f"⛔ 배포 {str(d.get('commit'))[:7]} 이 GitHub Actions 단계에서 실패했어요: {d.get('message', '')}")

    st["events"] = st["events"][-500:]
    st["deploys"] = st["deploys"][-100:]
    save(st)


async def main() -> None:
    if not OPS_MCP_URL:
        print("[watcher] OPS_MCP_URL 이 없어 감시를 쉬어요 (monitoring 이 먼저 배포돼야 해요).", flush=True)
        while True:
            await asyncio.sleep(3600)
    tasks: set = set()
    st = load()
    while st is None:  # 처음: 지금 있는 것은 본 것으로만 (켜자마자 옛 문제를 몰아 보고하지 않게)
        try:
            probs, deps = await snapshot()
            st = {"events": [str(p.get("eventid")) for p in probs], "deploys": [deploy_key(d) for d in deps],
                  "last_by_name": {}, "hour": []}
            save(st)
            print(f"[watcher] 시작: 열린 문제 {len(probs)}건, 배포 기록 {len(deps)}건은 이미 본 것으로 둬요", flush=True)
        except Exception as e:  # noqa: BLE001
            print(f"[watcher] 운영 MCP 대기 중: {e}", flush=True)
            await asyncio.sleep(INTERVAL)
    while True:
        try:
            await tick(st, tasks)
        except Exception as e:  # noqa: BLE001
            print(f"[watcher] 확인 실패: {e}", flush=True)
        tasks = {t for t in tasks if not t.done()}
        await asyncio.sleep(INTERVAL)


if __name__ == "__main__":
    asyncio.run(main())
