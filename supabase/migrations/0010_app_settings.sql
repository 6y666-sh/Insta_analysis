-- 서비스 전체 설정 (예: 기능별 AI 모델 ai_models = {"revise":"claude-haiku-5-5", ...})
-- 값이 없으면 코드의 기본값을 써요. 서버(service_role)만 읽고 써요.
create table if not exists app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table app_settings enable row level security;
