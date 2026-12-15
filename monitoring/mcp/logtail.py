"""도커 컨테이너 로그를 파일로 따라 적어요: <LOG_DIR>/<이름>.log

왜 필요하나요?
  Zabbix 의 로그 항목(log[], logrt[])은 '파일'만 읽어요. 도커 로그는 컨테이너가 다시 만들어질 때마다
  /var/lib/docker/containers/<새 id>/ 로 경로가 바뀌어서 Zabbix 가 바로 따라가기 어려워요.
  그래서 이 프로그램이 이름이 바뀌지 않는 파일(app.log 등)로 옮겨 적고, Zabbix 는 그 파일을 읽어요.

- 비밀 값(토큰·키)은 redact() 로 가린 뒤 적어요.
- 파일이 MAX_MB 를 넘으면 .1 로 돌리고 새 파일을 써요 (logrt 가 둘 다 읽어요).
- 마지막으로 적은 시각을 .pos 파일에 남겨서 다시 시작해도 겹치거나 빠지지 않게 해요.
"""
from __future__ import annotations

import os
import struct
import threading
import time
from datetime import datetime

import dockerapi
from redact import redact

LOG_DIR = os.environ.get("LOG_DIR", "/insta-logs")
MAX_BYTES = int(os.environ.get("MAX_MB", "20")) * 1024 * 1024


class Demux:
    """조각으로 들어오는 도커 로그 스트림에서 8바이트 머리말을 떼고 줄 단위로 돌려줘요."""

    def __init__(self) -> None:
        self.buf = b""
        self.text = b""
        self.mux: bool | None = None

    def feed(self, chunk: bytes) -> list[str]:
        self.buf += chunk
        if self.mux is None and self.buf:
            self.mux = self.buf[:1] in (b"\x00", b"\x01", b"\x02")
        if self.mux:
            while len(self.buf) >= 8:
                size = struct.unpack(">I", self.buf[4:8])[0]
                if len(self.buf) < 8 + size:
                    break
                self.text += self.buf[8:8 + size]
                self.buf = self.buf[8 + size:]
        else:
            self.text += self.buf
            self.buf = b""
        *done, self.text = self.text.split(b"\n")
        return [d.decode("utf-8", "replace") for d in done if d.strip()]


def _pos_path(name: str) -> str:
    return os.path.join(LOG_DIR, f".{name}.pos")


def _read_pos(name: str) -> int:
    try:
        return int(open(_pos_path(name)).read().strip())
    except Exception:
        return int(time.time()) - 60


def _write(name: str, lines: list[str]) -> None:
    path = os.path.join(LOG_DIR, f"{name}.log")
    if os.path.exists(path) and os.path.getsize(path) > MAX_BYTES:
        os.replace(path, path + ".1")
    with open(path, "a", encoding="utf-8") as f:
        for ln in lines:
            f.write(redact(ln) + "\n")
    with open(_pos_path(name), "w") as f:
        f.write(str(int(time.time())))


def follow_one(name: str) -> None:
    while True:
        try:
            ct = dockerapi.resolve(name)
            if not ct or ct["state"] != "running":
                time.sleep(10)
                continue
            d = Demux()
            for chunk in dockerapi.follow(ct["id"], since=_read_pos(name)):
                lines = d.feed(chunk)
                if lines:
                    _write(name, lines)
        except Exception as e:  # 컨테이너 재시작·소켓 끊김: 잠깐 쉬고 다시 찾아요
            print(f"[logtail] {name}: {e}", flush=True)
        time.sleep(3)


def main() -> None:
    os.makedirs(LOG_DIR, exist_ok=True)
    names = dockerapi.allowed_names()
    print(f"[logtail] {datetime.now().isoformat()} following {names} -> {LOG_DIR}", flush=True)
    for n in names:
        threading.Thread(target=follow_one, args=(n,), daemon=True).start()
    while True:
        time.sleep(3600)


if __name__ == "__main__":
    main()
