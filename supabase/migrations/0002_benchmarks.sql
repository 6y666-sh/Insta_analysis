-- 업종별 추천(벤치마크) 계정
-- 공식 API로는 "업종별 인기 계정"을 검색할 수 없어서 운영자가 직접 골라 넣습니다.
-- 추가 예:
--   insert into benchmarks (category, username, note) values ('cafe', '실제_인스타_아이디', '릴스 비중이 높고 신메뉴 소개가 잘 됨');
-- 비즈니스·크리에이터 계정만 수집됩니다. 개인 계정은 넣지 마세요.

create table if not exists benchmarks (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('cafe', 'nail', 'beauty')),
  username text not null,
  name text,
  note text,
  active boolean not null default true,
  status text not null default 'active' check (status in ('active', 'unavailable')),
  status_message text,
  created_at timestamptz not null default now(),
  unique (category, username)
);

create table if not exists benchmark_daily (
  benchmark_id uuid not null references benchmarks(id) on delete cascade,
  date date not null,
  followers_count integer not null,
  media_count integer not null,
  primary key (benchmark_id, date)
);

create table if not exists benchmark_posts (
  benchmark_id uuid not null references benchmarks(id) on delete cascade,
  media_id text not null,
  caption text,
  content_type text not null check (content_type in ('photo', 'reels', 'carousel')),
  like_count integer,
  comments_count integer,
  view_count integer,
  permalink text,
  posted_at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (benchmark_id, media_id)
);
create index if not exists benchmark_posts_posted_at on benchmark_posts (benchmark_id, posted_at desc);

-- 사장님별 주간 전략 (AI 비용을 아끼려고 주 1회만 만들고 저장)
create table if not exists benchmark_strategies (
  account_id uuid not null references accounts(id) on delete cascade,
  week_start date not null,
  category text not null,
  generated_at timestamptz not null default now(),
  data jsonb not null,
  primary key (account_id, week_start, category)
);

alter table benchmarks enable row level security;
alter table benchmark_daily enable row level security;
alter table benchmark_posts enable row level security;
alter table benchmark_strategies enable row level security;
