-- 월 구독 결제 (토스페이먼츠 자동결제·빌링키)
-- 모든 표는 RLS를 켜고 정책을 두지 않아요 → 서버(service_role)만 읽고 써요.

-- 계정(가게)마다 구독 1개
create table if not exists subscriptions (
  account_id uuid primary key references accounts(id) on delete cascade,
  plan text not null check (plan in ('basic', 'pro', 'agency')),
  -- active: 정상 / past_due: 결제 실패해서 다시 시도 중 / canceled: 해지(기간 끝) / expired: 결제 실패로 끝남
  status text not null check (status in ('active', 'past_due', 'canceled', 'expired')),
  customer_key text not null,
  billing_key_enc text,                 -- AES-256-GCM 암호화된 빌링키
  card_label text,                      -- 화면 표시용 (예: 신한 1234)
  current_period_start timestamptz not null,
  current_period_end timestamptz not null,
  next_charge_at timestamptz not null,
  cancel_at_period_end boolean not null default false,
  pending_plan text check (pending_plan in ('basic', 'pro', 'agency')),  -- 다음 결제일부터 바뀔 요금제 (내리기)
  fail_count int not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists subscriptions_due on subscriptions (next_charge_at) where status in ('active', 'past_due');
alter table subscriptions enable row level security;

-- 결제 기록 (성공·실패 모두)
create table if not exists payments (
  order_id text primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  plan text not null,
  kind text not null check (kind in ('first', 'renewal', 'upgrade')),
  amount int not null,
  status text not null check (status in ('pending', 'done', 'failed')),
  payment_key text,
  fail_reason text,
  created_at timestamptz not null default now(),
  approved_at timestamptz
);
create index if not exists payments_account on payments (account_id, created_at desc);
alter table payments enable row level security;

-- 월 사용량 (예: content = 이번 달 만든 콘텐츠 수). month = 'YYYY-MM' (KST)
create table if not exists usage_counters (
  account_id uuid not null references accounts(id) on delete cascade,
  month text not null,
  kind text not null,
  count int not null default 0,
  primary key (account_id, month, kind)
);
alter table usage_counters enable row level security;

-- 사용량 1 올리기 (동시에 눌러도 정확하게). 올린 뒤 값을 돌려줘요
create or replace function increment_usage(p_account uuid, p_month text, p_kind text, p_by int)
returns int language sql as $$
  insert into usage_counters (account_id, month, kind, count) values (p_account, p_month, p_kind, p_by)
  on conflict (account_id, month, kind) do update set count = usage_counters.count + excluded.count
  returning count;
$$;
