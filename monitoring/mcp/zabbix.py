"""Zabbix JSON-RPC API 아주 작은 클라이언트 (Zabbix 7.2+ / 8.0 방식: Authorization: Bearer 머리말).

로그인은 user.login 으로 세션 키를 받아 두고, 만료되면 한 번 다시 로그인해요.
"""
from __future__ import annotations

import os
import threading

import httpx


class ZabbixError(RuntimeError):
    pass


class Zabbix:
    def __init__(self, url: str | None = None, user: str | None = None, password: str | None = None,
                 token: str | None = None) -> None:
        self.url = url or os.environ.get("ZABBIX_URL", "http://zabbix-web:8080/api_jsonrpc.php")
        self.user = user or os.environ.get("ZABBIX_USER", "")
        self.password = password or os.environ.get("ZABBIX_PASSWORD", "")
        self.token = token
        self._id = 0
        self._lock = threading.Lock()
        self.http = httpx.Client(timeout=20)

    def _raw(self, method: str, params, auth: bool = True):
        with self._lock:
            self._id += 1
            rid = self._id
        headers = {"Content-Type": "application/json-rpc"}
        if auth and self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        r = self.http.post(self.url, json={"jsonrpc": "2.0", "method": method, "params": params, "id": rid},
                           headers=headers)
        r.raise_for_status()
        j = r.json()
        if "error" in j:
            e = j["error"]
            raise ZabbixError(f"{method}: {e.get('message')} {e.get('data')}")
        return j["result"]

    def login(self) -> None:
        self.token = self._raw("user.login", {"username": self.user, "password": self.password}, auth=False)

    def call(self, method: str, params=None):
        params = {} if params is None else params
        if method == "apiinfo.version":
            return self._raw(method, params, auth=False)
        if not self.token:
            self.login()
        try:
            return self._raw(method, params)
        except ZabbixError as e:
            if "Session terminated" in str(e) or "Not authorized" in str(e) or "re-login" in str(e):
                self.login()
                return self._raw(method, params)
            raise
