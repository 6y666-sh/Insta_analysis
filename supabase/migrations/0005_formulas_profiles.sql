-- v2: 업종 잘된 게시물 → 공식 → 사장님 가게 게시물
-- 1) 업종 해시태그 인기 게시물 (Hashtag Search API, Meta 앱 심사 후 HASHTAG_COLLECT_ENABLED=true로 켭니다)
create table if not exists hashtag_sources (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('cafe', 'nail', 'beauty')),
  tag text not null check (tag !~ '^#'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (category, tag)
);

-- 해시태그 게시물은 올린 계정을 알 수 없어(API가 주지 않음) 계정 정보 없이 게시물 구성만 저장합니다
create table if not exists hashtag_posts (
  source_id uuid not null references hashtag_sources(id) on delete cascade,
  media_id text not null,
  caption text,
  content_type text not null check (content_type in ('photo', 'reels', 'carousel')),
  like_count integer,
  comments_count integer not null default 0,
  permalink text,
  posted_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  primary key (source_id, media_id)
);
create index if not exists hashtag_posts_posted_at on hashtag_posts (posted_at desc);

-- IG 계정 1개당 7일 동안 서로 다른 해시태그 30개 한도 기록
create table if not exists hashtag_usage (
  ig_user_id text not null,
  tag text not null,
  first_used_at timestamptz not null default now(),
  primary key (ig_user_id, tag, first_used_at)
);

-- 2) 업종별 이번 주 공식 (모든 가게가 같이 씀)
create table if not exists content_formulas (
  category text not null check (category in ('cafe', 'nail', 'beauty')),
  week_start date not null,
  generated_at timestamptz not null default now(),
  data jsonb not null,
  primary key (category, week_start)
);

-- 3) 사장님이 직접 넣는 가게 정보와 이번 달 정보
create table if not exists store_profiles (
  account_id uuid primary key references accounts(id) on delete cascade,
  updated_at timestamptz not null default now(),
  data jsonb not null
);

create table if not exists monthly_inputs (
  account_id uuid not null references accounts(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  updated_at timestamptz not null default now(),
  data jsonb not null,
  primary key (account_id, month)
);

alter table hashtag_sources enable row level security;
alter table hashtag_posts enable row level security;
alter table hashtag_usage enable row level security;
alter table content_formulas enable row level security;
alter table store_profiles enable row level security;
alter table monthly_inputs enable row level security;

-- 업종별 기본 해시태그 (업종마다 10개, 합쳐서 7일 한도 30개 안). 운영자가 바꿀 수 있어요.
insert into hashtag_sources (category, tag) values
  ('cafe', '카페신메뉴'), ('cafe', '겨울신메뉴'), ('cafe', '카페추천'), ('cafe', '디저트카페'), ('cafe', '베이커리카페'),
  ('cafe', '동네카페'), ('cafe', '라떼아트'), ('cafe', '빵스타그램'), ('cafe', '시즌메뉴'), ('cafe', '카페투어'),
  ('nail', '네일아트'), ('nail', '젤네일'), ('nail', '네일디자인'), ('nail', '겨울네일'), ('nail', '시즌네일'),
  ('nail', '자석젤'), ('nail', '숏네일'), ('nail', '오피스네일'), ('nail', '네일추천'), ('nail', '연말네일'),
  ('beauty', '속눈썹펌'), ('beauty', '속눈썹연장'), ('beauty', '피부관리'), ('beauty', '헤어스타그램'), ('beauty', '레이어드컷'),
  ('beauty', '두피관리'), ('beauty', '왁싱'), ('beauty', '눈썹문신'), ('beauty', '뷰티스타그램'), ('beauty', '비포애프터')
on conflict (category, tag) do nothing;
