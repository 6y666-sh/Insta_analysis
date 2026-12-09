-- 경쟁 가게 인스타 분석 MVP 초기 스키마
-- 모든 테이블은 RLS를 켜고 정책을 두지 않습니다.
-- → 브라우저(anon 키)에서는 접근 불가, 서버의 service_role 키로만 읽고 씁니다.

create extension if not exists pgcrypto;

create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  ig_user_id text not null unique,
  username text not null,
  name text,
  profile_picture_url text,
  fb_page_id text,
  fb_user_id text,                     -- 앱 범위 Facebook 사용자 ID (데이터 삭제 콜백용)
  access_token_enc text,               -- AES-256-GCM 암호화된 장기 토큰
  token_expires_at timestamptz,
  category text not null default 'cafe' check (category in ('cafe', 'nail', 'beauty')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists accounts_fb_user_id on accounts (fb_user_id);

create table if not exists competitors (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  ig_user_id text,
  username text not null,
  name text,
  profile_picture_url text,
  color_slot smallint not null default 1, -- 화면 색 고정용 (1~3)
  status text not null default 'active' check (status in ('active', 'unavailable')),
  status_message text,
  created_at timestamptz not null default now(),
  unique (account_id, username)
);

-- 팔로워 추이: API가 이력을 주지 않으므로 매일 1번 저장해서 쌓습니다
create table if not exists competitor_daily (
  competitor_id uuid not null references competitors(id) on delete cascade,
  date date not null,
  followers_count integer not null,
  media_count integer not null,
  primary key (competitor_id, date)
);

create table if not exists competitor_posts (
  competitor_id uuid not null references competitors(id) on delete cascade,
  media_id text not null,
  caption text,
  content_type text not null check (content_type in ('photo', 'reels', 'carousel')),
  like_count integer,
  comments_count integer,
  view_count integer,
  permalink text,
  posted_at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (competitor_id, media_id)
);
create index if not exists competitor_posts_posted_at on competitor_posts (competitor_id, posted_at desc);

create table if not exists my_daily (
  account_id uuid not null references accounts(id) on delete cascade,
  date date not null,
  followers_count integer not null,
  media_count integer not null,
  primary key (account_id, date)
);

create table if not exists my_posts (
  account_id uuid not null references accounts(id) on delete cascade,
  media_id text not null,
  caption text,
  content_type text not null check (content_type in ('photo', 'reels', 'carousel')),
  like_count integer,
  comments_count integer,
  view_count integer,
  reach integer,
  views integer,
  saved integer,
  shares integer,
  permalink text,
  posted_at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (account_id, media_id)
);
create index if not exists my_posts_posted_at on my_posts (account_id, posted_at desc);

-- 주간 리포트: 월요일마다 지난주 리포트를 저장하고 계속 보관합니다
create table if not exists weekly_reports (
  account_id uuid not null references accounts(id) on delete cascade,
  week_start date not null,
  generated_at timestamptz not null default now(),
  headline text not null,
  data jsonb not null,
  primary key (account_id, week_start)
);

alter table accounts enable row level security;
alter table competitors enable row level security;
alter table competitor_daily enable row level security;
alter table competitor_posts enable row level security;
alter table my_daily enable row level security;
alter table my_posts enable row level security;
alter table weekly_reports enable row level security;
