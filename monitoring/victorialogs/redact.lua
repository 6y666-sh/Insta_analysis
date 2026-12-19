-- 로그에 섞인 비밀 값을 VictoriaLogs 로 보내기 전에 가려요. 규칙은 monitoring/mcp/redact.py 와 같아요.
-- (Lua 패턴에는 {10,} 같은 길이 조건이 없어서, 찾은 뒤 길이를 보고 바꿔요.)

local function ci(s)  -- "token" → "[Tt][Oo][Kk][Ee][Nn]" (대소문자 무시)
  return (s:gsub("%a", function(c) return "[" .. c:upper() .. c:lower() .. "]" end))
end

local function longer(n, rep)
  return function(m) if #m >= n then return rep end end
end

local KEYS = { "password", "passwd", "secret", "token", "api_key", "apikey" }
local KEY_PATTERNS = {}
for _, k in ipairs(KEYS) do
  KEY_PATTERNS[#KEY_PATTERNS + 1] = "(" .. ci(k) .. "[\"']?%s*[:=]%s*[\"']?)([^%s\"'&,}]+)"
end
local BEARER = "(" .. ci("bearer") .. "%s+)([%w%._%-]+)"

local function clean(s)
  s = s:gsub("sk%-ant%-[%w_%-]+", longer(17, "sk-ant-***"))
  s = s:gsub("sk%-%w+", longer(23, "sk-***"))
  s = s:gsub(BEARER, function(p, t) if #t >= 10 then return p .. "***" end end)
  s = s:gsub("eyJ[%w_%-]+%.[%w_%-]+%.[%w_%-]+", function(m)
    local a, b, c = m:match("^eyJ([%w_%-]+)%.([%w_%-]+)%.([%w_%-]+)$")
    if a and #a >= 10 and #b >= 10 and #c >= 5 then return "<jwt>" end
  end)
  s = s:gsub("%f[%w]EAA%w+", longer(23, "<meta-token>"))   -- Facebook/Instagram 토큰
  s = s:gsub("%f[%w]IG%w+", longer(32, "<ig-token>"))
  for _, p in ipairs(KEY_PATTERNS) do
    s = s:gsub(p, "%1***")
  end
  return s
end

-- 글자로 된 칸을 모두 가려요 (log, msg, stack ...). 바뀐 게 없으면 그대로 둬요.
function redact(tag, ts, r)
  local changed = false
  for k, v in pairs(r) do
    if type(v) == "string" then
      local c = clean(v)
      if c ~= v then r[k] = c; changed = true end
    end
  end
  if changed then return 2, ts, r end
  return 0, ts, r
end
