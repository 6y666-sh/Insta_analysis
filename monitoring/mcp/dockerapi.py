"""도커 소켓(/var/run/docker.sock)으로 컨테이너 상태와 로그를 읽는 작은 도우미.

docker CLI 를 이미지에 넣지 않고 Docker Engine HTTP API 를 바로 불러요. 읽기(GET)만 써요.
컨테이너 이름은 '실제 이름' 또는 docker compose 서비스 이름(app 등)으로 찾을 수 있어요.
"""
from __future__ import annotations

import os
import struct
from datetime import datetime, timezone

import httpx

SOCK = os.environ.get("DOCKER_SOCK", "/var/run/docker.sock")
BASE = "http://docker"  # 유닉스 소켓이라 호스트 이름은 아무거나


def client(timeout: float | None = 15.0) -> httpx.Client:
    return httpx.Client(transport=httpx.HTTPTransport(uds=SOCK), base_url=BASE, timeout=timeout)


def allowed_names() -> list[str]:
    return [n.strip() for n in os.environ.get("LOG_CONTAINERS", "").split(",") if n.strip()]


def list_containers() -> list[dict]:
    """모든 컨테이너(멈춘 것 포함)의 요약."""
    with client() as c:
        rows = c.get("/containers/json", params={"all": "true"}).json()
    out = []
    for r in rows:
        labels = r.get("Labels") or {}
        out.append({
            "id": r["Id"][:12],
            "name": (r.get("Names") or ["?"])[0].lstrip("/"),
            "service": labels.get("com.docker.compose.service"),
            "project": labels.get("com.docker.compose.project"),
            "image": r.get("Image"),
            "state": r.get("State"),
            "status": r.get("Status"),
            "created": datetime.fromtimestamp(r.get("Created", 0), tz=timezone.utc).isoformat(),
        })
    return out


def resolve(name: str) -> dict | None:
    """'app' 같은 서비스 이름이나 컨테이너 이름으로 컨테이너 하나를 찾아요 (실행 중인 것 우선)."""
    rows = [r for r in list_containers() if name in (r["name"], r["service"])]
    rows.sort(key=lambda r: r["state"] != "running")
    return rows[0] if rows else None


def inspect(cid: str) -> dict:
    with client() as c:
        j = c.get(f"/containers/{cid}/json").json()
    st = j.get("State", {})
    return {
        "restart_count": j.get("RestartCount", 0),
        "started_at": st.get("StartedAt"),
        "finished_at": st.get("FinishedAt"),
        "exit_code": st.get("ExitCode"),
        "oom_killed": st.get("OOMKilled"),
        "health": (st.get("Health") or {}).get("Status"),
        "error": st.get("Error") or None,
    }


def _demux(raw: bytes) -> list[str]:
    """TTY 없는 컨테이너 로그는 8바이트 머리말([종류,0,0,0,길이4])이 붙은 조각으로 와요."""
    lines: list[str] = []
    buf = b""
    i = 0
    if raw[:1] in (b"\x00", b"\x01", b"\x02") and len(raw) >= 8:
        while i + 8 <= len(raw):
            size = struct.unpack(">I", raw[i + 4:i + 8])[0]
            buf += raw[i + 8:i + 8 + size]
            i += 8 + size
    else:
        buf = raw
    for ln in buf.decode("utf-8", "replace").splitlines():
        if ln.strip():
            lines.append(ln)
    return lines


def logs(cid: str, tail: int = 200, since: int | None = None) -> list[str]:
    """컨테이너 로그 마지막 tail 줄 (앞에 타임스탬프). since 는 유닉스 초."""
    params = {"stdout": "1", "stderr": "1", "timestamps": "1", "tail": str(tail)}
    if since:
        params["since"] = str(since)
    with client(timeout=30) as c:
        raw = c.get(f"/containers/{cid}/logs", params=params).content
    return _demux(raw)


def follow(cid: str, since: int):
    """로그를 계속 따라가며 조각(bytes)을 내줘요. logtail.py 가 써요."""
    params = {"stdout": "1", "stderr": "1", "timestamps": "1", "follow": "1", "since": str(since)}
    with client(timeout=None) as c:
        with c.stream("GET", f"/containers/{cid}/logs", params=params) as r:
            yield from r.iter_bytes()
