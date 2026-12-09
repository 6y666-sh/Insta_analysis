-- 업종별 추천 계정 초기 목록 (2026-12-09 웹 조사)
-- 아이디는 검색 결과의 instagram.com 프로필 주소로 존재만 확인했습니다. 팔로워·반응은 수집 후 화면에서 확인하세요.
-- 개인 계정이면 수집이 안 되어 status가 'unavailable'로 바뀝니다. 필요 없는 계정은 active=false로 꺼 주세요.

insert into benchmarks (category, username, name, note) values
-- 카페 (게시물이 화제가 된 곳)
('cafe','koyobimood','고요비','"매출 올리는 법" 콘셉트 릴스 2,468만 조회'),
('cafe','3_dot_coffee','쓰리닷커피','신메뉴 제작 브이로그, 쇼츠 최고 219만 조회(유튜브)'),
-- 카페 (브랜드 유명)
('cafe','london.bagel.museum','런던 베이글 뮤지엄','웨이팅 맛집 대표 사례, 공간·메뉴 사진 톤 통일'),
('cafe','artistbakery','아티스트 베이커리','런던베이글뮤지엄 운영사 계열 베이커리, 신규 매장 화제성'),
('cafe','cafeknotted_kr','노티드','도넛 캐릭터·굿즈·협업 콘텐츠로 브랜드화'),
('cafe','nu_dake','누데이크','디저트를 오브제처럼 보여주는 비주얼 중심 운영'),
('cafe','terarosacoffee','테라로사','강릉 출발 로스터리, 지역 매장 공간 콘텐츠'),
('cafe','fritzcoffeecompany','프릳츠','레트로 캐릭터·굿즈로 브랜드 정체성 강함'),
('cafe','ourbakerycafe','아우어베이커리','빵 신메뉴 소개 위주 꾸준한 게시'),
('cafe','anthracite_coffee_roasters','앤트러사이트','공간·원두 스토리 중심 로스터리'),
('cafe','momoscoffee_official','모모스커피','부산 로컬 로스터리, 바리스타 대회 수상 스토리'),
('cafe','cafe_layered','카페 레이어드','스콘·케이크 진열 사진이 강한 디저트 카페'),
('cafe','camelcoffee_kor','카멜커피','시그니처 메뉴 하나로 알려진 카페(계정명 Camel, 공식 여부 재확인 필요)'),
('cafe','sungsimdang_official','성심당','지역 대표 빵집, 시즌 메뉴·이벤트 공지'),
('cafe','coffeelibrekorea','커피리브레','스페셜티 원두 소개 중심 로스터리'),
('cafe','teddy.beurre.house','테디뵈르하우스','크루아상·공간 콘셉트로 화제가 된 베이커리'),
-- 네일
('nail','nailtam2na','네일탐이나','아이돌 고객 많은 고급 네일샵'),
('nail','nailmc.nail','네일엠씨','강남 연장·스톤네일, 프로필에 키워드 정리'),
('nail','eyeoeye_nail','아이오아이네일','홍대 대형 네일샵'),
('nail','thenailbarkorea','더네일바','이태원, 외국인 고객 대상 운영'),
('nail','jennynail._.hannam','재니네일 한남','귀여운 디자인·뉘앙스 네일, 성수점까지 확장'),
('nail','krasnyspace','크라스니네일','정교한 쉐입·손상 없는 젤 강조'),
('nail','nail.box','네일박스','2012년부터 운영한 홍대 네일샵'),
('nail','artlab.2nd','아트랩 네일스튜디오 신사','가로수길, 프로필 콘셉트 문구 명확'),
('nail','gonggan_nail_gangnam','공간네일 강남점','지점형 네일샵, 지역 키워드 프로필'),
('nail','nunew_nailstudio','누뉴 네일스튜디오','교대·서초 지역 키워드 운영'),
('nail','nail_kkum','네일,꿈','홍대·합정, 시술과 수강 병행'),
('nail','bijounail_hongdae','비쥬네일 홍대','홍대·신촌 지역 키워드 운영'),
('nail','paintnail.seongsu','페인트네일 성수','성수, 맨즈네일까지 타깃 확장'),
-- 뷰티(헤어·속눈썹·바버)
('beauty','junohair_official','준오헤어','대형 헤어 브랜드 본사 계정'),
('beauty','juno_seongsu','준오헤어 성수역점','지점 계정 운영 방식 참고'),
('beauty','chahong_official','차홍 살롱','유명 원장 브랜드 살롱 공식 계정'),
('beauty','masill_h_official','마실 홍대점','탈색·디자인 염색 특화'),
('beauty','nanalog_sinchon','나나로그','신촌 헤어컨설팅 콘셉트'),
('beauty','sangsuhair','상수헤어','상수 동네 미용실'),
('beauty','kornerseoul','코너 서울 바버샵','서울 바버샵'),
('beauty','uptown_seoul','업타운 바버샵 서울','서울 바버샵'),
('beauty','authenticbarbershop_kr','어센틱 바버샵','서울 바버샵'),
('beauty','jandcurl_hongdae','제이앤컬 홍대','속눈썹 연장·펌·언더래쉬'),
('beauty','uu_eyelash','유유 아이래쉬','홍대 속눈썹, 일본어·영어 병기로 외국인 고객'),
('beauty','uglymuse_lash','어글리뮤즈','합정 속눈썹, 시술과 수강 병행'),
('beauty','eyelash_flower','눈에꽃피다','합정 속눈썹, 수강 병행'),
('beauty','browty.kr','브로우티','강남·양재·수지 다지점 속눈썹·왁싱'),
('beauty','poppy_lash','파피래쉬','홍대 속눈썹펌, 영어 병기'),
('beauty','fox_eyelash','여우눈썹','홍대 24시간 속눈썹 연장')
on conflict (category, username) do nothing;
