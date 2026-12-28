-- 로그 파일 경로의 컨테이너 ID 로 이름을 찾아 붙여요. config.v2.json 에서는 Name 만 읽어요 (환경 변수는 안 보냄).
local names = {}
function add_name(tag, ts, r)
  local id = string.match(r["filepath"] or "", "containers/(%x+)/")
  r["filepath"] = nil
  r["source"] = "docker"
  if id then
    if not names[id] then
      local f = io.open("/var/lib/docker/containers/" .. id .. "/config.v2.json", "r")
      if f then
        names[id] = string.match(f:read("*a"), '"Name":"/([^"]+)"')
        f:close()
      end
    end
    r["container"] = names[id] or string.sub(id, 1, 12)
  end
  return 2, ts, r
end

-- 서버 파일 로그(tag = host.<이름>)에 source 칸을 붙여요: host.syslog → source="syslog"
function add_source(tag, ts, r)
  r["source"] = string.match(tag, "^host%.(.+)$") or tag
  return 2, ts, r
end
