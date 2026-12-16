"""@cloy 감시 루프: 1분마다 Zabbix 문제와 배포 기록을 보고, 새 일이 생기면 총괄 팀(team.py)에 맡겨요.

  새 Zabbix 문제(심각도 '경고' 이상)  → 흐름 1 장애 (Zabbix 카드 → 개발 가설 → 총괄 판정 → 주인 DM)
  새 배포 기록(status=ok)            → 흐름 2 배포 확인 (2분마다 최대 10분 → 판정 → 주인 DM)

살아 있음 확인 (12-16 고도화 ①③):
  - 운영 MCP·Zabbix 확인이 WATCH_DOWN_AFTER 번 연속 실패하면 주인에게 "감시 끊김" 알림, 다시 되면 "복구" 알림.
  - HEARTBEAT_URL(선택, 예: healthchecks.io)에 확인이 성공할 때마다 신호를 보내요. 서버·컨테이너가 통째로 죽어
    신호가 끊기면 바깥 서비스가 알려 줘요 (서버 안의 감시는 서버와 같이 죽으니까요).
  - 켜질 때 "감시 시작" 알림 (한 시간에 한 번만), 매일 DAILY_REPORT_HOUR 시(KST)에 하루 요약 (LLM 안 씀).

폭주 막기: 처음 켤 때 이미 있던 문제·배포는 '본 것'으로만 표시, 같은 문제 이름은 30분에 한 번,
          장애 흐름은 한 시간에 최대 WATCH_MAX_PER_HOUR 번 (넘으면 주인에게 한 줄만).
상태는 /insta-logs/.cloy-state.json 에 남겨서 컨테이너가 다시 떠도 같은 일을 또 보고하지 않아요.
"""
from __future__ import annotations

import asyncio
import json
import os
import time
from datetime import datetime, timedelta, timezone

import httpx

from common import OPS_MCP_URL, ops_call, tell_owner
import team

KST = timezone(timedelta(hours=9))

INTERVAL = int(os.environ.get("WATCH_INTERVAL_SEC", "60"))
MIN_SEVERITY = int(os.environ.get("WATCH_MIN_SEVERITY", "2"))   # 2 경고 3 보통 4 높음 5 재해
COOLDOWN = int(os.environ.get("WATCH_COOLDOWN_MIN", "30")) * 60
MAX_PER_HOUR = int(os.environ.get("WATCH_MAX_PER_HOUR", "6"))
DOWN_AFTER = int(os.environ.get("WATCH_DOWN_AFTER", "5"))        # 연속 실패 몇 번이면 '감시 끊김' 알림
HEARTBEAT_URL = os.environ.get("HEARTBEAT_URL", "").strip()     # 선택: 바깥 생존 신호 주소
DAILY_HOUR = int(os.environ.get("DAILY_REPORT_HOUR", "9"))      # 하루 요약 보낼 시각(KST), -1 이면 끔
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


def new_day() -> dict:
    return {"since": datetime.now(KST).strftime("%m-%d %H:%M"), "ticks": 0, "fails": 0, "longest_down": 0,
            "incidents": 0, "skipped": 0, "muted": 0, "deploys": 0, "deploy_fail": 0}


def count(st: dict, key: str, n: int = 1) -> None:
    day = st.setdefault("day", new_day())
    day[key] = day.get(key, 0) + n


async def ping(url: str) -> None:
    """바깥 생존 신호. 실패해도 감시는 계속 (신호가 끊기면 바깥 서비스가 알아서 알려요)."""
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            await c.get(url)
    except httpx.HTTPError as e:
        print(f"[watcher] 생존 신호 실패: {type(e).__name__}", flush=True)


async def health(st: dict, ok: bool, err: str = "") -> None:
    """① 감시 자체가 살아 있는지: 연속 실패면 끊김 알림, 돌아오면 복구 알림, 성공마다 바깥 신호."""
    count(st, "ticks")
    if ok:
        if st.get("down_since"):
            mins = max(1, int((time.time() - st["down_since"]) / 60))
            await tell_owner(f"✅ 감시 복구: Zabbix·운영 MCP 가 다시 답해요. 약 {mins}분 동안 끊겨 있었어요.")
            team.record("watch", "감시", "주인", "복구", f"{mins}분 끊김")
            st["down_since"] = None
        st["fail_streak"] = 0
        if HEARTBEAT_URL:
            await ping(HEARTBEAT_URL)
        return
    count(st, "fails")
    st["fail_streak"] = st.get("fail_streak", 0) + 1
    down_min = st["fail_streak"] * INTERVAL // 60
    day = st["day"]
    day["longest_down"] = max(day.get("longest_down", 0), down_min)
    if st["fail_streak"] == DOWN_AFTER:
        st["down_since"] = time.time() - DOWN_AFTER * INTERVAL
        await tell_owner(
            f"🔴 감시 끊김: Zabbix·운영 MCP 확인이 {DOWN_AFTER}번 연속 실패했어요 (약 {down_min}분). "
            f"이 동안은 장애·배포를 못 보고 있어요.\n마지막 오류: {err[:200]}\n"
            "서버에서 확인: cd ~/Insta_analysis/monitoring && docker compose ps")
        team.record("watch", "감시", "주인", "끊김", err[:300])


async def current_status() -> str:
    """하루 요약의 '지금 상태' 줄. 확인 못 하면 못 했다고 적어요."""
    out = []
    try:
        rows = (await ops_call("container_status")).get("containers") or []
        running = [r for r in rows if r.get("state") == "running"]
        restarted = [f"{r.get('name')}({r.get('restart_count')})" for r in rows if (r.get("restart_count") or 0) > 0]
        down = [str(r.get("name")) for r in rows if r.get("state") != "running"]
        line = f"컨테이너 {len(running)}/{len(rows)} 실행 중"
        if down:
            line += f", 멈춤: {', '.join(down)}"
        if restarted:
            line += f", 재시작 기록: {', '.join(restarted)}"
        out.append(line)
    except Exception as e:  # noqa: BLE001
        out.append(f"컨테이너 확인 못 함 ({type(e).__name__})")
    try:
        p = await ops_call("zabbix_problems", {"min_severity": MIN_SEVERITY, "limit": 5})
        if p.get("error"):
            raise RuntimeError(p["error"])
        names = ", ".join(str(x.get("name")) for x in (p.get("problems") or [])[:3])
        out.append(f"열린 Zabbix 문제 {p.get('count', 0)}건" + (f": {names}" if names else ""))
    except Exception as e:  # noqa: BLE001
        out.append(f"Zabbix 확인 못 함 ({str(e)[:80]})")
    return "\n".join(f"- {x}" for x in out)


def daily_text(day: dict, status: str) -> str:
    ticks, fails = day.get("ticks", 0), day.get("fails", 0)
    pct = (ticks - fails) * 100 // max(1, ticks)
    return (
        f"📋 @cloy 하루 요약 ({day.get('since')} ~ 지금)\n"
        f"- 감시: {ticks}번 중 {ticks - fails}번 성공 ({pct}%), 가장 길게 끊긴 시간 {day.get('longest_down', 0)}분\n"
        f"- 장애: 분석 {day.get('incidents', 0)}건, 30분 안 중복이라 건너뜀 {day.get('skipped', 0)}건, "
        f"한도 초과로 멈춤 {day.get('muted', 0)}건\n"
        f"- 배포: 확인 {day.get('deploys', 0)}건, Actions 단계 실패 {day.get('deploy_fail', 0)}건\n"
        f"지금 상태\n{status}")


async def daily(st: dict) -> None:
    """③ 하루 한 번 요약 (LLM 없이 숫자만). 실제로 돌고 있다는 기록이 매일 남아요."""
    if DAILY_HOUR < 0:
        return
    now_kst = datetime.now(KST)
    today = now_kst.strftime("%Y-%m-%d")
    if now_kst.hour < DAILY_HOUR or st.get("daily_sent") == today:
        return
    st["daily_sent"] = today
    msg = daily_text(st.get("day") or new_day(), await current_status())
    team.record("watch", "감시", "주인", "하루 요약", msg)
    await tell_owner(msg)
    st["day"] = new_day()


async def snapshot() -> tuple[list[dict], list[dict]]:
    probs = await ops_call("zabbix_problems", {"min_severity": MIN_SEVERITY, "limit": 50})
    if probs.get("error"):  # Zabbix 가 죽으면 빈 목록처럼 보이지 않게 '실패'로 셉니다
        raise RuntimeError(str(probs["error"])[:300])
    deps = await ops_call("recent_deploys", {"limit": 10})
    if deps.get("error"):
        raise RuntimeError(str(deps["error"])[:300])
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
            count(st, "skipped")
            continue
        if len(st["hour"]) >= MAX_PER_HOUR:
            if not st.get("muted_notice"):
                await tell_owner(f"⚠️ 한 시간에 장애가 {MAX_PER_HOUR}건을 넘어 자동 분석을 잠시 멈췄어요. Zabbix 를 직접 봐 주세요.")
                st["muted_notice"] = True
            count(st, "muted")
            continue
        st["muted_notice"] = False
        st["last_by_name"][pname] = now
        st["hour"].append(now)
        count(st, "incidents")
        trigger = f"Zabbix 문제 [{p.get('severity')}] {pname} (호스트 {p.get('host')}, {p.get('since')}부터)"
        tasks.add(asyncio.create_task(run_flow("장애 흐름", team.incident_flow(trigger))))

    for d in deps:
        k = deploy_key(d)
        if k in st["deploys"]:
            continue
        st["deploys"].append(k)
        if d.get("status") == "ok":
            count(st, "deploys")
            tasks.add(asyncio.create_task(run_flow("배포 흐름", team.deploy_flow(d))))
        elif d.get("status") == "fail":
            count(st, "deploy_fail")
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
    waited = 0
    while st is None:  # 처음: 지금 있는 것은 본 것으로만 (켜자마자 옛 문제를 몰아 보고하지 않게)
        try:
            probs, deps = await snapshot()
            st = {"events": [str(p.get("eventid")) for p in probs], "deploys": [deploy_key(d) for d in deps],
                  "last_by_name": {}, "hour": []}
            save(st)
            print(f"[watcher] 시작: 열린 문제 {len(probs)}건, 배포 기록 {len(deps)}건은 이미 본 것으로 둬요", flush=True)
        except Exception as e:  # noqa: BLE001
            print(f"[watcher] 운영 MCP 대기 중: {e}", flush=True)
            waited += 1
            if waited == DOWN_AFTER:  # 켜질 때부터 못 닿아도 조용히 기다리지만 않게
                await tell_owner(f"🔴 @cloy 감시를 시작하지 못하고 있어요: 운영 MCP·Zabbix 에 {DOWN_AFTER}번 못 닿았어요.\n"
                                 f"마지막 오류: {str(e)[:200]}\n서버에서 확인: cd ~/Insta_analysis/monitoring && docker compose ps")
            await asyncio.sleep(INTERVAL)
    st.setdefault("day", new_day())
    if "daily_sent" not in st:  # 처음 켠 날은 반나절 숫자로 요약하지 않게 다음 날부터
        now_kst = datetime.now(KST)
        if DAILY_HOUR >= 0 and now_kst.hour >= DAILY_HOUR:
            st["daily_sent"] = now_kst.strftime("%Y-%m-%d")
    if time.time() - st.get("started_notice", 0) > 3600:  # 재시작이 반복돼도 한 시간에 한 번만
        st["started_notice"] = time.time()
        when = f"매일 {DAILY_HOUR}시에 하루 요약을 보내요." if DAILY_HOUR >= 0 else ""
        await tell_owner(f"🟢 @cloy 감시를 시작했어요. {INTERVAL}초마다 Zabbix·배포를 확인해요. {when}".strip())
    save(st)
    while True:
        ok, err = True, ""
        try:
            await tick(st, tasks)
        except Exception as e:  # noqa: BLE001
            ok, err = False, str(e)
            print(f"[watcher] 확인 실패: {e}", flush=True)
        try:
            await health(st, ok, err)
            await daily(st)
        except Exception as e:  # noqa: BLE001
            print(f"[watcher] 상태 알림 실패: {e}", flush=True)
        save(st)
        tasks = {t for t in tasks if not t.done()}
        await asyncio.sleep(INTERVAL)


if __name__ == "__main__":
    asyncio.run(main())
