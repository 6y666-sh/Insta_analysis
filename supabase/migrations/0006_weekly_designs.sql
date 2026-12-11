-- 올린 사진으로 콘텐츠 만들기 MVP
-- 1) 매주 추천 (이번 주 뜨는 종류 + 추천 3개 + 초안)
create table if not exists weekly_plans (
  account_id uuid not null references accounts(id) on delete cascade,
  week_start date not null,
  created_at timestamptz not null default now(),
  data jsonb not null,
  primary key (account_id, week_start)
);

-- 2) 완성본: 그림 파일이 아니라 글·사진·위치 데이터라서 언제든 다시 고칠 수 있어요
create table if not exists content_designs (
  account_id uuid not null references accounts(id) on delete cascade,
  rec_id text not null,
  updated_at timestamptz not null default now(),
  data jsonb not null,
  primary key (account_id, rec_id)
);

-- 3) 사장님이 올린 사진 (파일은 비공개 버킷 content-photos/{account_id}/{id})
create table if not exists content_photos (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  path text,
  created_at timestamptz not null default now()
);
create index if not exists content_photos_account on content_photos (account_id, created_at desc);

alter table weekly_plans enable row level security;
alter table content_designs enable row level security;
alter table content_photos enable row level security;

-- 비공개 버킷 (서버가 service role로만 읽고 씀)
insert into storage.buckets (id, name, public)
values ('content-photos', 'content-photos', false)
on conflict (id) do nothing;
