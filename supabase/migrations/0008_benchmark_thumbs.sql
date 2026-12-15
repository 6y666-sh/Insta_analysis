-- 업종별 잘된 가게 게시물 썸네일 (0007의 competitor_posts.image_url과 같은 용도)
alter table benchmark_posts add column if not exists image_url text;
