-- 월간 리포트: 우리 가게 분석 + 경쟁 가게 분석 + 다음 달 제안 콘텐츠 목록 + 만들어 둔 게시물 초안
-- 초안은 data.drafts에 함께 저장합니다 (제안 목록 id → 초안).
create table if not exists monthly_reports (
  account_id uuid not null references accounts(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  generated_at timestamptz not null default now(),
  headline text not null,
  data jsonb not null,
  primary key (account_id, month)
);

alter table monthly_reports enable row level security;
