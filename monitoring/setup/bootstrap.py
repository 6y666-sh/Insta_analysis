"""Zabbix 처음 설정 (여러 번 돌려도 같은 결과): deploy.sh 가 배포 때마다 불러요.

하는 일
  1. Admin 기본 비밀번호(zabbix)를 .env 의 ZBX_ADMIN_PASSWORD 로 바꿔요.
  2. 호스트 'insta-server'(zabbix-agent2 컨테이너) 등록 + 템플릿 연결
       - Linux by Zabbix agent        : CPU·메모리·디스크·네트워크
       - Docker by Zabbix agent 2     : 컨테이너 실행 상태·재시작·자원
  3. 로그 수집 항목 + 트리거 (logtail 이 적은 ~/insta-logs/*.log, 서버 /var/log)
       - 앱·@cloy 오류 로그, Caddy 5xx, 커널 OOM
  4. 웹 시나리오: 서비스 주소가 200 으로 답하는지 1분마다
  5. MCP 서버용 읽기 전용 계정 mcp-reader: 역할 'MCP read-only' 가 조회 API 9개만 허용 (쓰기·화면 접근 없음)
  기본 'Zabbix server' 호스트는 컨테이너 구성에선 에이전트가 없어 경고만 내서 꺼 둬요.

실행: docker compose run --rm --no-deps ops-mcp python setup/bootstrap.py  (deploy.sh 참고)
"""
from __future__ import annotations

import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))  # 로컬 실행용
sys.path.insert(0, "/app")
from zabbix import Zabbix, ZabbixError  # noqa: E402

URL = os.environ.get("ZABBIX_URL", "http://zabbix-web:8080/api_jsonrpc.php")
ADMIN_PW = os.environ["ZBX_ADMIN_PASSWORD"]
MCP_USER = os.environ.get("ZABBIX_USER", "mcp-reader")
MCP_PW = os.environ["ZABBIX_PASSWORD"]
APP_URL = os.environ.get("APP_URL", "").rstrip("/")
HOST = "insta-server"
GROUP = "Insta servers"
TEMPLATES = ["Linux by Zabbix agent", "Docker by Zabbix agent 2"]
ROLE = "MCP read-only"
READ_METHODS = ["host.get", "hostgroup.get", "item.get", "history.get", "trend.get",
                "trigger.get", "problem.get", "event.get", "httptest.get"]

# 트리거 식에 nodata() 를 같이 쓰는 이유: Zabbix 는 새 값이 올 때만 식을 다시 계산해요. 로그가 멈추면 새 값이 없어서
# count() 만으로는 문제가 끝나도 계속 '열림' 으로 남아요. nodata() 가 들어가면 30초마다 다시 계산해서 저절로 닫혀요.
LOG_ITEMS = [
    # (이름, 키, 트리거 이름, 트리거 식(뒤에 붙음), 심각도 0~5)
    ("앱 오류 로그", r'logrt["/insta-logs/^app\.log(\.1)?$","(?i)(error|exception|fatal|unhandled|ECONNREFUSED)",,,skip]',
     "인스타 앱 오류 로그가 5분에 5줄 이상", "count({k},5m)>=5 and nodata({k},5m)=0", 3),
    ("@cloy 에이전트 오류 로그", r'logrt["/insta-logs/^agora-insta-agent\.log(\.1)?$","(?i)(error|exception|traceback)",,,skip]',
     "@cloy 에이전트 오류 로그가 5분에 5줄 이상", "count({k},5m)>=5 and nodata({k},5m)=0", 2),
    ("Caddy 5xx 응답", r'log[/var/log/host/caddy/access.log,"\"status\":5[0-9]{{2}}",,,skip]',
     "Caddy 가 5분에 5xx 를 3번 이상 응답", "count({k},5m)>=3 and nodata({k},5m)=0", 4),
    ("커널 메모리 부족(OOM)", r'log[/var/log/host/syslog,"(?i)(out of memory|oom-kill|killed process)",,,skip]',
     "서버 메모리 부족으로 프로세스가 죽음", "count({k},15m)>0 and nodata({k},15m)=0", 4),
]


def wait_api(z: Zabbix) -> None:
    for i in range(60):
        try:
            print("Zabbix API", z.call("apiinfo.version"))
            return
        except Exception as e:
            print(f"API 기다리는 중 ({i}): {e}")
            time.sleep(5)
    sys.exit("Zabbix API 가 5분 안에 뜨지 않았어요")


def admin_login() -> Zabbix:
    z = Zabbix(URL, "Admin", ADMIN_PW)
    wait_api(z)
    try:
        z.login()
        return z
    except ZabbixError:
        pass
    # 아직 기본 비밀번호면 바꿔요
    for i in range(30):  # 처음 뜰 때 DB 스키마 만드는 동안은 로그인이 실패해요
        try:
            z0 = Zabbix(URL, "Admin", "zabbix")
            z0.login()
            break
        except ZabbixError as e:
            print("기본 계정 로그인 기다리는 중:", e)
            time.sleep(5)
    else:
        sys.exit("Admin 로그인 실패: .env 의 ZBX_ADMIN_PASSWORD 를 확인하세요")
    z0.call("user.update", {"userid": "1", "current_passwd": "zabbix", "passwd": ADMIN_PW})
    print("Admin 비밀번호를 바꿨어요")
    z.login()
    return z


def one(z: Zabbix, method: str, params: dict):
    r = z.call(method, params)
    return r[0] if r else None


def ensure_group(z: Zabbix) -> str:
    g = one(z, "hostgroup.get", {"filter": {"name": [GROUP]}, "output": ["groupid"]})
    return g["groupid"] if g else z.call("hostgroup.create", {"name": GROUP})["groupids"][0]


def ensure_host(z: Zabbix, groupid: str) -> str:
    tpls = z.call("template.get", {"filter": {"host": TEMPLATES}, "output": ["templateid", "host"]})
    missing = set(TEMPLATES) - {t["host"] for t in tpls}
    if missing:
        print("템플릿이 없어요(건너뜀):", missing)
    tpl_ids = [{"templateid": t["templateid"]} for t in tpls]
    h = one(z, "host.get", {"filter": {"host": [HOST]}, "output": ["hostid"]})
    if h:
        z.call("host.update", {"hostid": h["hostid"], "templates": tpl_ids, "status": 0})
        return h["hostid"]
    r = z.call("host.create", {
        "host": HOST, "name": "인스타 서버 (텐센트)", "groups": [{"groupid": groupid}], "templates": tpl_ids,
        "interfaces": [{"type": 1, "main": 1, "useip": 0, "ip": "", "dns": "zabbix-agent2", "port": "10050"}],
        "tags": [{"tag": "service", "value": "instapilot"}],
    })
    print("호스트를 만들었어요:", HOST)
    return r["hostids"][0]


def ensure_log_items(z: Zabbix, hostid: str) -> None:
    for name, key, tname, expr, sev in LOG_ITEMS:
        key = key.replace("{{", "{").replace("}}", "}")
        it = one(z, "item.get", {"hostids": hostid, "filter": {"key_": key}, "output": ["itemid"]})
        if not it:
            z.call("item.create", {"hostid": hostid, "name": name, "key_": key, "type": 7, "value_type": 2,
                                   "delay": "30s", "history": "7d", "tags": [{"tag": "source", "value": "log"}]})
            print("로그 항목:", name)
        full = expr.format(k=f"/{HOST}/{key}")
        t = one(z, "trigger.get", {"hostids": hostid, "filter": {"description": [tname]},
                                    "output": ["triggerid", "expression"], "expandExpression": True})
        if t and t["expression"] != full:  # 이미 만든 트리거도 식이 바뀌면 고쳐요
            z.call("trigger.update", {"triggerid": t["triggerid"], "expression": full})
            print("트리거 식을 고쳤어요:", tname)
        elif not t:
            z.call("trigger.create", {"description": tname, "expression": full, "priority": sev,
                                      "manual_close": 1, "tags": [{"tag": "source", "value": "log"}]})
            print("트리거:", tname)


def ensure_web_check(z: Zabbix, hostid: str) -> None:
    if not APP_URL:
        return
    name = "인스타파일럿 응답"
    w = one(z, "httptest.get", {"hostids": hostid, "filter": {"name": [name]}, "output": ["httptestid"]})
    if not w:
        z.call("httptest.create", {"name": name, "hostid": hostid, "delay": "1m", "retries": 2,
                                   "steps": [{"name": "홈", "no": 1, "url": APP_URL + "/", "status_codes": "200",
                                              "timeout": "15s", "follow_redirects": 1}]})
        print("웹 시나리오:", APP_URL)
    tname = "인스타파일럿이 응답하지 않음 (2번 연속)"
    if not one(z, "trigger.get", {"hostids": hostid, "filter": {"description": [tname]}, "output": ["triggerid"]}):
        z.call("trigger.create", {"description": tname, "priority": 5,
                                  "expression": f"count(/{HOST}/web.test.fail[{name}],#2,\"ne\",\"0\")=2"})
        tname2 = "인스타파일럿 응답이 3초보다 느림 (5분 평균)"
        z.call("trigger.create", {"description": tname2, "priority": 2,
                                  "expression": f"avg(/{HOST}/web.test.time[{name},홈,resp],5m)>3"})
        print("웹 트리거를 만들었어요")


def disable_default_host(z: Zabbix) -> None:
    h = one(z, "host.get", {"filter": {"host": ["Zabbix server"]}, "output": ["hostid", "status"]})
    if h and h["status"] == "0":
        z.call("host.update", {"hostid": h["hostid"], "status": 1})
        print("기본 'Zabbix server' 호스트를 껐어요")


def ensure_reader(z: Zabbix, groupid: str) -> None:
    ug_name = "MCP readers"
    ug = one(z, "usergroup.get", {"filter": {"name": [ug_name]}, "output": ["usrgrpid"]})
    rights = [{"id": groupid, "permission": 2}]  # 2 = 읽기만
    if ug:
        z.call("usergroup.update", {"usrgrpid": ug["usrgrpid"], "hostgroup_rights": rights})
        ugid = ug["usrgrpid"]
    else:
        ugid = z.call("usergroup.create", {"name": ug_name, "hostgroup_rights": rights})["usrgrpids"][0]
    # 역할: API 는 아래 '조회' 메서드만 허용 (허용 목록 방식). 화면 로그인·쓰기 메서드는 못 써요.
    rules = {"api.access": 1, "api.mode": 1, "api": READ_METHODS,
             "ui.default_access": 0, "actions.default_access": 0, "modules.default_access": 0}
    role = one(z, "role.get", {"filter": {"name": [ROLE]}, "output": ["roleid"]})
    if role:
        z.call("role.update", {"roleid": role["roleid"], "rules": rules})
    else:
        role = {"roleid": z.call("role.create", {"name": ROLE, "type": 1, "rules": rules})["roleids"][0]}
    u = one(z, "user.get", {"filter": {"username": [MCP_USER]}, "output": ["userid"]})
    if u:
        z.call("user.update", {"userid": u["userid"], "passwd": MCP_PW, "roleid": role["roleid"],
                               "usrgrps": [{"usrgrpid": ugid}]})
    else:
        z.call("user.create", {"username": MCP_USER, "passwd": MCP_PW, "roleid": role["roleid"],
                               "usrgrps": [{"usrgrpid": ugid}], "name": "MCP 읽기 전용"})
        print("읽기 전용 계정:", MCP_USER)


def main() -> None:
    z = admin_login()
    gid = ensure_group(z)
    hid = ensure_host(z, gid)
    ensure_log_items(z, hid)
    ensure_web_check(z, hid)
    disable_default_host(z)
    ensure_reader(z, gid)
    print("Zabbix 설정 끝")


if __name__ == "__main__":
    main()
