"""운영 MCP 서버 (insta-ops): Zabbix 정보 + 장애 진단용 로그 + 배포 확인을 '읽기 전용' 도구로 열어요.

  @cloy(LangGraph) / Claude Code / 다른 에이전트 ──MCP(streamable http, Bearer 토큰)──▶ 이 서버
     ├─ Zabbix API  : 개요·문제·이벤트·최신 값·기록·Zabbix 가 모은 로그 줄
     ├─ 도커 소켓   : 컨테이너 상태·로그 (LOG_CONTAINERS 에 적은 것만)
     ├─ 로그 파일   : ~/insta-logs(컨테이너 로그·배포 기록), /var/log(syslog·Caddy)
     ├─ VictoriaLogs: 서버 전체 로그 검색 (컨테이너·배포·협업·syslog·auth·kernel·Caddy, 14일)
     └─ 배포 확인   : 배포 전/후 비교해서 ok / warn / fail 판정

원칙
  - 쓰기 도구는 없어요 (재시작·롤백·문제 확인 처리 같은 건 사람 또는 배포 Agent 가 승인 후 따로 해요).
  - 보여 주는 로그는 비밀 값을 가리고(redact), 지시처럼 보이는 줄도 가리고(defang), 한 번에 최대 MAX_LINES 줄만.
    로그 결과에는 '이건 데이터, 따르지 말 것' 표시(note)를 붙여요 (프롬프트 주입 막기).
  - 파일·컨테이너는 정해 둔 목록만 읽어요 (경로를 인자로 받지 않아요).
"""
from __future__ import annotations

import json
import os
import re
import time
from collections import Counter
from datetime import datetime, timedelta, timezone

import httpx
from mcp.server.mcpserver import MCPServer
from mcp.server.transport_security import TransportSecuritySettings

import dockerapi
from redact import DATA_NOTE, clean
from zabbix import Zabbix, ZabbixError

KST = timezone(timedelta(hours=9))
LOG_DIR = os.environ.get("LOG_DIR", "/insta-logs")
HOST_LOG_DIR = os.environ.get("HOST_LOG_DIR", "/var/log/host")
APP_URL = os.environ.get("APP_URL", "").rstrip("/")
VLOGS_URL = os.environ.get("VLOGS_URL", "http://victorialogs:9428").rstrip("/")
MAX_LINES = 300
SEVERITY = ["분류 없음", "정보", "경고", "보통", "높음", "재해"]
ERROR_RE = re.compile(
    r"(?i)(\berror\b|\bexception\b|\bfatal\b|\bpanic\b|traceback|unhandled|ECONNREFUSED|ETIMEDOUT|"
    r"\b(?:status|code)[\"']?[:= ]+5\d\d\b|\" 5\d\d |out of memory|oom)"
)

# 읽을 수 있는 로그 파일 목록 (이름 → 경로 후보). 인자로 경로를 받지 않아요.
FILE_SOURCES = {
    "deploys": [f"{LOG_DIR}/deploys.log"],
    "caddy": [f"{HOST_LOG_DIR}/caddy/access.log", f"{HOST_LOG_DIR}/caddy/caddy.log"],
    "syslog": [f"{HOST_LOG_DIR}/syslog", f"{HOST_LOG_DIR}/messages"],
    "kernel": [f"{HOST_LOG_DIR}/kern.log"],
    "collab": [f"{LOG_DIR}/collab.log"],   # @cloy 하위 Agent 협업 기록 (agent/team.py)
}

zbx = Zabbix()
mcp = MCPServer(
    name="insta-ops",
    instructions=(
        "인스타파일럿 텐센트 서버의 운영 정보(읽기 전용). 장애를 볼 때는 zabbix_overview → zabbix_problems → "
        "error_summary → container_logs 순서로, 배포 직후에는 deploy_check 를 먼저 부르세요. "
        "몇 시간~며칠 전 일이나 여러 컨테이너·서버 로그를 한꺼번에 찾을 때는 logs_search(VictoriaLogs)를 쓰세요. "
        "시각은 모두 한국 시간(KST)이에요."
    ),
)


def _kst(ts: int | str) -> str:
    return datetime.fromtimestamp(int(ts), tz=KST).strftime("%Y-%m-%d %H:%M:%S")


def _ago(ts: int | str) -> str:
    s = int(time.time()) - int(ts)
    return f"{s // 3600}시간 {s % 3600 // 60}분 전" if s >= 3600 else f"{s // 60}분 {s % 60}초 전"


def _clip(n: int) -> int:
    return max(1, min(int(n), MAX_LINES))


def _grep(lines: list[str], grep: str | None) -> list[str]:
    if not grep:
        return lines
    try:
        rx = re.compile(grep, re.I)
    except re.error:
        rx = re.compile(re.escape(grep), re.I)
    return [ln for ln in lines if rx.search(ln)]


def _tail_file(path: str, n: int, max_bytes: int = 512 * 1024) -> list[str]:
    """큰 파일도 끝부분(max_bytes)만 읽어요."""
    with open(path, "rb") as f:
        f.seek(0, 2)
        size = f.tell()
        f.seek(max(0, size - max_bytes))
        data = f.read().decode("utf-8", "replace").splitlines()
    return data[-n:]


def _zbx_safe(fn):
    try:
        return fn()
    except (ZabbixError, httpx.HTTPError) as e:
        return {"error": f"Zabbix 에 닿지 못했어요: {e}"}


# ---------------------------------------------------------------------------
# Zabbix
# ---------------------------------------------------------------------------
# 보여 줄 핵심 값. 키 후보를 앞에서부터 찾아요.
# 에이전트가 컨테이너라서 '/' 대신 서버 디스크에 묶인 /insta-logs 로 디스크 사용률을 봐요.
KEY_METRICS = {
    "cpu_util_%": ["system.cpu.util"],
    "memory_util_%": ["vm.memory.util", "vm.memory.utilization"],
    "memory_available_bytes": ["vm.memory.size[available]"],
    "swap_free_%": ["system.swap.size[,pfree]"],
    "load_avg_1m": ["system.cpu.load[all,avg1]"],
    "disk_used_%": ["vfs.fs.dependent.size[/,pused]", "vfs.fs.dependent.size[/insta-logs,pused]"],
}


@mcp.tool()
def zabbix_overview() -> dict:
    """서버 한눈에 보기: Zabbix 가 보는 호스트들의 연결 상태, CPU·메모리·디스크 최신 값, 심각도별 현재 문제 수."""
    def run():
        hosts = zbx.call("host.get", {"output": ["hostid", "host", "status", "active_available"],
                                      "selectInterfaces": ["available", "error"]})
        out = []
        for h in hosts:
            items = zbx.call("item.get", {"hostids": h["hostid"], "output": ["key_", "lastvalue", "lastclock", "units"],
                                          "filter": {"key_": [k for ks in KEY_METRICS.values() for k in ks]}})
            by_key = {i["key_"]: i for i in items}
            metrics = {}
            for label, keys in KEY_METRICS.items():
                for key in keys:
                    i = by_key.get(key)
                    if i and int(i["lastclock"] or 0):
                        metrics[label] = round(float(i["lastvalue"]), 2)
                        break
            iface = (h.get("interfaces") or [{}])[0]
            out.append({
                "host": h["host"],
                "monitored": h["status"] == "0",
                "agent_available": {"0": "알 수 없음", "1": "연결됨", "2": "끊김"}.get(iface.get("available", "0")),
                "agent_error": iface.get("error") or None,
                "metrics": metrics,
            })
        problems = zbx.call("problem.get", {"output": ["severity"], "recent": False})
        cnt = Counter(SEVERITY[int(p["severity"])] for p in problems)
        return {"checked_at": _kst(time.time()), "hosts": out, "open_problems": dict(cnt),
                "zabbix_version": zbx.call("apiinfo.version")}
    return _zbx_safe(run)


@mcp.tool()
def zabbix_problems(min_severity: int = 0, limit: int = 20) -> dict:
    """지금 열려 있는 문제(트리거가 울린 것) 목록. min_severity: 0 분류없음 1 정보 2 경고 3 보통 4 높음 5 재해."""
    def run():
        probs = zbx.call("problem.get", {
            "output": ["eventid", "objectid", "name", "severity", "clock", "acknowledged"],
            "severities": list(range(int(min_severity), 6)), "recent": False,
            "sortfield": ["eventid"], "sortorder": "DESC", "limit": _clip(limit)})
        trig_ids = list({p["objectid"] for p in probs})
        hosts = {}
        if trig_ids:
            for t in zbx.call("trigger.get", {"triggerids": trig_ids, "output": ["triggerid"],
                                              "selectHosts": ["host"]}):
                hosts[t["triggerid"]] = ",".join(h["host"] for h in t["hosts"])
        return {"count": len(probs), "problems": [{
            "eventid": p["eventid"], "host": hosts.get(p["objectid"]), "name": p["name"],
            "severity": SEVERITY[int(p["severity"])], "since": _kst(p["clock"]), "age": _ago(p["clock"]),
            "acknowledged": p["acknowledged"] == "1"} for p in probs]}
    return _zbx_safe(run)


@mcp.tool()
def zabbix_events(since_minutes: int = 60, limit: int = 50) -> dict:
    """최근 since_minutes 분 동안 생긴 문제·해결 이벤트 (언제 터지고 언제 풀렸는지 시간 순서)."""
    def run():
        evs = zbx.call("event.get", {
            "output": ["eventid", "name", "severity", "clock", "value", "r_eventid"],
            "source": 0, "object": 0, "time_from": int(time.time()) - int(since_minutes) * 60,
            "sortfield": ["clock"], "sortorder": "ASC", "limit": _clip(limit)})
        return {"events": [{"time": _kst(e["clock"]), "kind": "문제 발생" if e["value"] == "1" else "해결",
                            "name": e["name"], "severity": SEVERITY[int(e["severity"])]} for e in evs]}
    return _zbx_safe(run)


@mcp.tool()
def zabbix_latest(search: str, limit: int = 30) -> dict:
    """이름이나 키에 search 가 들어간 항목의 최신 값 (예: 'memory', 'docker', 'cpu', 'log')."""
    def run():
        items = zbx.call("item.get", {
            "output": ["itemid", "name", "key_", "lastvalue", "lastclock", "units", "value_type"],
            "search": {"name": search, "key_": search}, "searchByAny": True,
            "selectHosts": ["host"], "sortfield": "name", "limit": _clip(limit)})
        return {"items": [{"host": i["hosts"][0]["host"] if i.get("hosts") else None, "name": i["name"],
                           "key": i["key_"], "value": clean(str(i["lastvalue"]), 300), "units": i["units"],
                           "at": _kst(i["lastclock"]) if int(i["lastclock"] or 0) else None} for i in items]}
    return _zbx_safe(run)


@mcp.tool()
def zabbix_history(item_key: str, minutes: int = 60) -> dict:
    """숫자 항목 하나(키로 지정, 예: system.cpu.util)의 최근 minutes 분 기록 요약(최소·최대·평균·마지막)과 값 몇 개."""
    def run():
        items = zbx.call("item.get", {"output": ["itemid", "name", "value_type", "units"],
                                      "filter": {"key_": item_key}, "limit": 1})
        if not items:
            return {"error": f"'{item_key}' 키 항목이 없어요. zabbix_latest 로 먼저 찾아보세요."}
        it = items[0]
        if it["value_type"] not in ("0", "3"):
            return {"error": "숫자 항목이 아니에요. 로그 항목은 zabbix_log_lines 를 쓰세요."}
        hist = zbx.call("history.get", {"itemids": it["itemid"], "history": int(it["value_type"]),
                                        "time_from": int(time.time()) - int(minutes) * 60,
                                        "sortfield": "clock", "sortorder": "ASC", "limit": 2000})
        vals = [float(h["value"]) for h in hist]
        if not vals:
            return {"name": it["name"], "points": 0}
        step = max(1, len(hist) // 12)
        return {"name": it["name"], "units": it["units"], "points": len(vals), "min": round(min(vals), 2),
                "max": round(max(vals), 2), "avg": round(sum(vals) / len(vals), 2), "last": round(vals[-1], 2),
                "samples": [{"t": _kst(h["clock"]), "v": round(float(h["value"]), 2)} for h in hist[::step]]}
    return _zbx_safe(run)


@mcp.tool()
def zabbix_log_lines(source: str = "", minutes: int = 30, limit: int = 50) -> dict:
    """Zabbix 가 로그 항목으로 모은 줄(오류 패턴에 걸린 줄). source 를 주면 항목 이름에 그 글자가 든 것만 (예: 'app', 'caddy')."""
    def run():
        params = {"output": ["itemid", "name"], "filter": {"value_type": "2"}}
        if source:
            params["search"] = {"name": source}
        items = zbx.call("item.get", params)
        if not items:
            return {"lines": [], "note": "로그 항목이 없어요 (setup/bootstrap.py 를 돌렸는지 확인)."}
        names = {i["itemid"]: i["name"] for i in items}
        hist = zbx.call("history.get", {"itemids": list(names), "history": 2,
                                        "time_from": int(time.time()) - int(minutes) * 60,
                                        "sortfield": "clock", "sortorder": "DESC", "limit": _clip(limit)})
        return {"lines": [{"t": _kst(h["clock"]), "item": names.get(h["itemid"]),
                           "line": clean(h["value"], 500)} for h in hist], "note": DATA_NOTE}
    return _zbx_safe(run)


# ---------------------------------------------------------------------------
# 로그 (장애 진단용)
# ---------------------------------------------------------------------------
@mcp.tool()
def list_log_sources() -> dict:
    """읽을 수 있는 로그 목록: 컨테이너 이름(container_logs 용)과 파일 이름(log_file 용), 파일이 있는지."""
    files = {k: next((p for p in v if os.path.exists(p)), None) is not None for k, v in FILE_SOURCES.items()}
    return {"containers": dockerapi.allowed_names(), "files": files}


@mcp.tool()
def container_status() -> dict:
    """서버의 모든 도커 컨테이너 상태 (실행 여부·재시작 횟수·OOM 으로 죽었는지·시작 시각)."""
    rows = dockerapi.list_containers()
    for r in rows:
        try:
            r.update(dockerapi.inspect(r["id"]))
        except Exception as e:
            r["inspect_error"] = str(e)
    return {"checked_at": _kst(time.time()), "containers": rows}


@mcp.tool()
def container_logs(name: str, tail: int = 100, since_minutes: int = 0, grep: str = "") -> dict:
    """컨테이너 로그 (비밀 값 가림). name 은 list_log_sources 의 containers 중 하나 (예: app). grep 은 정규식."""
    if name not in dockerapi.allowed_names():
        return {"error": f"읽을 수 없는 컨테이너예요. 가능: {dockerapi.allowed_names()}"}
    ct = dockerapi.resolve(name)
    if not ct:
        return {"error": f"'{name}' 컨테이너가 없어요."}
    since = int(time.time()) - int(since_minutes) * 60 if since_minutes else None
    lines = dockerapi.logs(ct["id"], tail=2000 if grep else _clip(tail), since=since)
    lines = _grep(lines, grep)[-_clip(tail):]
    return {"container": ct["name"], "state": ct["state"], "lines": [clean(ln) for ln in lines], "note": DATA_NOTE}


@mcp.tool()
def log_file(source: str, tail: int = 100, grep: str = "") -> dict:
    """서버 로그 파일 끝부분. source: deploys(배포 기록), caddy(웹 접속), syslog, kernel, collab(@cloy 협업 기록)."""
    paths = FILE_SOURCES.get(source)
    if not paths:
        return {"error": f"가능한 source: {list(FILE_SOURCES)}"}
    path = next((p for p in paths if os.path.exists(p)), None)
    if not path:
        return {"error": f"{source} 로그 파일이 서버에 없어요."}
    lines = _grep(_tail_file(path, 5000 if grep else _clip(tail)), grep)[-_clip(tail):]
    return {"source": source, "lines": [clean(ln) for ln in lines], "note": DATA_NOTE}


def _iso(ts: int) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")


def _error_lines(name: str, since: int, until: int | None = None) -> tuple[int, list[str]]:
    """since~until 사이 로그 줄 수와 오류 줄.
    logtail 이 적은 파일(<LOG_DIR>/<name>.log)을 먼저 써요. 배포로 컨테이너가 새로 만들어지면
    도커 로그는 사라지지만 파일엔 배포 전 줄이 남아 있어서 '배포 전/후' 비교가 돼요."""
    lo, hi = _iso(since), _iso(until) if until else "9999"
    path = f"{LOG_DIR}/{name}.log"
    if os.path.exists(path):
        lines = []
        for p in (path + ".1", path):
            if os.path.exists(p):
                lines += _tail_file(p, 50000, 8 * 1024 * 1024)
    else:
        ct = dockerapi.resolve(name)
        if not ct:
            return 0, []
        lines = dockerapi.logs(ct["id"], tail=5000, since=since)
    lines = [ln for ln in lines if lo <= ln[:19] < hi]
    errs = [ln for ln in lines if ERROR_RE.search(ln)]
    return len(lines), errs


@mcp.tool()
def error_summary(since_minutes: int = 30) -> dict:
    """컨테이너마다 최근 오류 줄 수와 자주 나온 오류 메시지 TOP 5 (숫자·시각은 지우고 묶어요)."""
    since = int(time.time()) - int(since_minutes) * 60
    out = {}
    for name in dockerapi.allowed_names():
        try:
            total, errs = _error_lines(name, since)
        except Exception as e:
            out[name] = {"error": str(e)}
            continue
        norm = Counter(re.sub(r"\d+", "#", clean(ln[31:] if ln[:4].isdigit() else ln, 160)) for ln in errs)
        out[name] = {"lines": total, "error_lines": len(errs),
                     "top": [{"count": c, "message": m} for m, c in norm.most_common(5)]}
    return {"since": _kst(since), "containers": out, "note": DATA_NOTE}


# ---------------------------------------------------------------------------
# VictoriaLogs (서버 전체 로그 검색)
# ---------------------------------------------------------------------------
# 결과에서 빼는 칸 (내부 값이거나 _stream 과 겹쳐요)
_VL_SKIP = {"_stream", "_stream_id", "time", "stream"}


def _vl_row(row: dict) -> dict:
    out = {}
    t = row.get("_time")
    if t:
        try:
            out["time"] = datetime.fromisoformat(t.replace("Z", "+00:00")).astimezone(KST).strftime("%Y-%m-%d %H:%M:%S")
        except ValueError:
            out["time"] = t
    for k, v in row.items():
        if k in _VL_SKIP or k == "_time":
            continue
        out["msg" if k == "_msg" else k] = clean(str(v).rstrip("\n"), 800 if k == "_msg" else 300)
    return out


@mcp.tool()
def logs_search(query: str = "*", minutes: int = 60, limit: int = 100) -> dict:
    """VictoriaLogs 에서 서버 전체 로그를 찾아요 (LogsQL, 읽기 전용, 14일 보관).
    칸: source(docker·deploys·collab·syslog·auth·kernel·caddy), container(컨테이너 이름, 예 insta_analysis-app-1),
        앱 기록은 level·event·name·ok·ms 칸도 있어요. Caddy 는 status·request.uri·duration.
    예: 'level:="error"' / 'container:="insta_analysis-app-1" event:="job" ok:="false"' / 'source:="kernel" "Out of memory"'
        / 'source:="caddy" status:>=500' / 'error | stats by (container) count() n' (개수 세기).
    minutes 는 지금부터 몇 분 전까지(최대 14일=20160), limit 은 최대 300줄. 최근 것부터 돌려줘요."""
    minutes = max(1, min(int(minutes), 20160))
    try:
        r = httpx.post(f"{VLOGS_URL}/select/logsql/query",
                       data={"query": query or "*", "start": str(int(time.time()) - minutes * 60),
                             "limit": str(_clip(limit))}, timeout=20)
    except httpx.HTTPError as e:
        return {"error": f"VictoriaLogs 에 닿지 못했어요: {e}"}
    if r.status_code != 200:
        return {"error": f"검색 실패 ({r.status_code}): {r.text[:300]}",
                "hint": "LogsQL 문법을 확인하세요. 칸 값은 field:=\"값\", 글자 찾기는 \"글자\"."}
    rows = []
    for ln in r.text.splitlines():
        try:
            rows.append(json.loads(ln))
        except ValueError:
            continue
    rows.sort(key=lambda x: x.get("_time", ""), reverse=True)
    rows = [_vl_row(x) for x in rows[:_clip(limit)]]
    return {"query": query, "since": _kst(time.time() - minutes * 60), "count": len(rows), "rows": rows, "note": DATA_NOTE}


# ---------------------------------------------------------------------------
# 배포 확인 (배포 Agent ↔ Zabbix Agent 협업 지점)
# ---------------------------------------------------------------------------
def _deploys() -> list[dict]:
    path = f"{LOG_DIR}/deploys.log"
    if not os.path.exists(path):
        return []
    rows = []
    for ln in _tail_file(path, 200):
        parts = ln.split("\t")
        if len(parts) >= 3:
            rows.append({"time": parts[0], "commit": parts[1], "status": parts[2],
                         "message": parts[3] if len(parts) > 3 else ""})
    return rows


@mcp.tool()
def recent_deploys(limit: int = 5) -> dict:
    """최근 배포 기록 (시각·커밋·결과). 장애 직전에 배포가 있었는지 볼 때 써요."""
    return {"deploys": list(reversed(_deploys()))[:_clip(limit)]}


@mcp.tool()
def http_check(path: str = "/") -> dict:
    """서비스 주소(APP_URL)+path 로 GET 을 보내 응답 코드와 걸린 시간을 재요. 다른 사이트는 못 불러요."""
    if not APP_URL or not path.startswith("/") or "//" in path:
        return {"error": "APP_URL 기준의 경로(/로 시작)만 돼요."}
    t = time.time()
    try:
        r = httpx.get(APP_URL + path, timeout=15, follow_redirects=True)
        return {"url": APP_URL + path, "status": r.status_code, "ms": int((time.time() - t) * 1000)}
    except httpx.HTTPError as e:
        return {"url": APP_URL + path, "status": None, "error": str(e), "ms": int((time.time() - t) * 1000)}


@mcp.tool()
def deploy_check(since_minutes: int = 10, baseline_minutes: int = 60) -> dict:
    """배포가 정상인지 판정: 배포 후 since_minutes 분과 그 전 baseline_minutes 분을 비교해요.
    보는 것: 컨테이너 실행·재시작·OOM, 새로 열린 Zabbix 문제, 오류 줄 비율 변화, 서비스 HTTP 응답.
    결과 verdict: ok(정상) / warn(지켜보기) / fail(롤백 검토)과 이유 목록."""
    now = int(time.time())
    cut = now - int(since_minutes) * 60
    base_from = cut - int(baseline_minutes) * 60
    reasons: list[str] = []
    level = 0  # 0 ok, 1 warn, 2 fail

    def bump(lv: int, msg: str) -> None:
        nonlocal level
        level = max(level, lv)
        reasons.append(msg)

    # 1) 컨테이너
    for name in dockerapi.allowed_names():
        ct = dockerapi.resolve(name)
        if not ct:
            bump(1, f"{name}: 컨테이너가 없어요")
            continue
        info = dockerapi.inspect(ct["id"])
        if ct["state"] != "running":
            bump(2, f"{name}: 실행 중이 아니에요 ({ct['status']})")
        if info.get("oom_killed"):
            bump(2, f"{name}: 메모리 부족(OOM)으로 죽은 적이 있어요")
        if info.get("restart_count", 0) > 0:
            bump(1, f"{name}: 재시작 {info['restart_count']}번")
        if info.get("health") == "unhealthy":
            bump(2, f"{name}: health check 실패")

    # 2) 오류 줄 비율 (배포 전 vs 후)
    error_rates = {}
    for name in dockerapi.allowed_names():
        try:
            b_total, b_err = _error_lines(name, base_from, cut)
            a_total, a_err = _error_lines(name, cut)
        except Exception:
            continue
        before = len(b_err) / max(1, b_total)
        after = len(a_err) / max(1, a_total)
        error_rates[name] = {"before_%": round(before * 100, 1), "after_%": round(after * 100, 1),
                             "after_errors": len(a_err)}
        if len(a_err) >= 5 and after > max(0.05, before * 2):
            bump(2 if after > 0.2 else 1, f"{name}: 오류 비율 {before:.0%} → {after:.0%} ({len(a_err)}줄)")

    # 3) 배포 뒤 새로 열린 Zabbix 문제
    new_problems = []
    try:
        for p in zbx.call("problem.get", {"output": ["name", "severity", "clock"], "time_from": cut, "recent": False}):
            sev = int(p["severity"])
            new_problems.append({"name": p["name"], "severity": SEVERITY[sev], "since": _kst(p["clock"])})
            bump(2 if sev >= 4 else 1, f"새 문제: {p['name']} ({SEVERITY[sev]})")
    except (ZabbixError, httpx.HTTPError) as e:
        bump(1, f"Zabbix 확인 실패: {e}")

    # 4) 서비스 응답
    http = http_check("/") if APP_URL else {"status": "skip"}
    if http.get("status") not in ("skip",):
        if not http.get("status") or http["status"] >= 500:
            bump(2, f"서비스 응답 이상: {http.get('status') or http.get('error')}")
        elif http.get("ms", 0) > 5000:
            bump(1, f"서비스 응답이 느려요: {http['ms']}ms")

    deploys = _deploys()
    return {
        "verdict": ["ok", "warn", "fail"][level],
        "reasons": reasons or ["이상 없음"],
        "window": {"baseline_from": _kst(base_from), "deploy_cut": _kst(cut), "now": _kst(now)},
        "last_deploy": deploys[-1] if deploys else None,
        "error_rates": error_rates,
        "new_problems": new_problems,
        "http": http,
    }


# ---------------------------------------------------------------------------
# 실행: streamable http + Bearer 토큰 확인
# ---------------------------------------------------------------------------
def build_app():
    app = mcp.streamable_http_app(
        host="0.0.0.0",
        transport_security=TransportSecuritySettings(
            enable_dns_rebinding_protection=True,
            allowed_hosts=["ops-mcp:*", "127.0.0.1:*", "localhost:*"],
            allowed_origins=[],
        ),
    )
    token = os.environ.get("MCP_TOKEN", "")

    async def guarded(scope, receive, send):
        if token and scope["type"] == "http":
            auth = dict(scope.get("headers") or []).get(b"authorization", b"").decode()
            if auth != f"Bearer {token}":
                await send({"type": "http.response.start", "status": 401,
                            "headers": [(b"content-type", b"text/plain")]})
                await send({"type": "http.response.body", "body": b"unauthorized"})
                return
        await app(scope, receive, send)

    return guarded


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(build_app(), host="0.0.0.0", port=int(os.environ.get("PORT", "8765")), log_level="info")
