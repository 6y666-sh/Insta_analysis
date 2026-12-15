"""로그에 섞인 비밀 값을 가려요. 로그 파일에 적을 때와 MCP 로 내보낼 때 둘 다 거쳐요."""
from __future__ import annotations

import re

_PATTERNS = [
    (re.compile(r"sk-ant-[A-Za-z0-9_\-]{10,}"), "sk-ant-***"),
    (re.compile(r"sk-[A-Za-z0-9]{20,}"), "sk-***"),
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._\-]{10,}"), r"\1***"),
    (re.compile(r"eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{5,}"), "<jwt>"),
    (re.compile(r"\bEAA[A-Za-z0-9]{20,}"), "<meta-token>"),           # Facebook/Instagram 토큰
    (re.compile(r"\bIG[A-Za-z0-9]{30,}"), "<ig-token>"),
    (re.compile(r"(?i)((?:password|passwd|secret|token|api_?key|access_token|client_secret)[\"']?\s*[:=]\s*[\"']?)[^\s\"'&,}]+"), r"\1***"),
]


def redact(text: str) -> str:
    for pat, rep in _PATTERNS:
        text = pat.sub(rep, text)
    return text
