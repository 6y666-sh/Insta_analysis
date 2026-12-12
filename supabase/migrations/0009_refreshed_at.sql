-- 화면을 열 때 1시간 지난 가게만 새로 가져오기 위한 "마지막 갱신 시각"
alter table competitors add column if not exists refreshed_at timestamptz;
alter table benchmarks add column if not exists refreshed_at timestamptz;
