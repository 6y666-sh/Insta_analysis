-- 분석할 계정: 10곳까지 등록 + 게시물 썸네일
-- 색 슬롯은 1~10을 씁니다 (내 가게 0). 기존 1~3 데이터는 그대로 둡니다.
comment on column competitors.color_slot is '화면 색 고정용 (1~10)';

-- Business Discovery의 media_url(사진·카드뉴스) / thumbnail_url(영상). 인스타 CDN 주소라 며칠 뒤 만료될 수 있어
-- 매일 수집 때 최근 게시물 주소를 새로 덮어씁니다.
alter table competitor_posts add column if not exists image_url text;
