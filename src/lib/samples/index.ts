import type { Category } from "../types";
import { KINDS, type KindId } from "../kinds";

/**
 * 예시 사진 (Unsplash 라이선스: 무료·상업적 사용 가능, 출처 표기는 의무 아님 — 그래도 남겨 둠).
 * 사장님 사진이 아직 없을 때 미리보기·"예시 사진으로 먼저 만들어 보기"에 씁니다. 실제 가게 메뉴가 아니므로 화면에 "예시 사진"이라고 표시합니다.
 */
export interface SamplePhoto {
  id: string;
  /** public/samples/ 안 파일 */
  file: string;
  alt: string;
  category: Category;
  /** 메뉴·종류 이름과 맞춰 볼 낱말 */
  words: string[];
  credit: string;
  source: string;
}

const P = (name: string, alt: string, category: Category, words: string[], credit: string, source = "https://unsplash.com"): SamplePhoto => ({
  id: `sample-${name}`,
  file: `/samples/${name}.jpg`,
  alt,
  category,
  words,
  credit,
  source,
});

export const SAMPLE_PHOTOS: SamplePhoto[] = [
  P("saltbread", "소금 뿌린 빵", "cafe", ["소금빵", "빵", "베이커리", "갓 구운"], "rawkkim", "https://unsplash.com/photos/vOVTLbSd3-I"),
  P("croissant", "크루아상", "cafe", ["크루아상", "빵", "베이커리", "디저트"], "Diliara Garifullina"),
  P("xmascake", "크리스마스 장식 케이크", "cafe", ["크리스마스", "케이크", "행사", "예약", "연말"], "Kash Tandon", "https://unsplash.com/photos/0F6k90msJIw"),
  P("cake", "조각 케이크", "cafe", ["케이크", "디저트", "조각"], "PoloX Hernandez"),
  P("strawlatte", "딸기 음료", "cafe", ["딸기", "라떼", "음료", "신메뉴", "시즌"], "EESOFUFFZICH", "https://unsplash.com/photos/J_1c4uu0h_Y"),
  P("strawdrink", "딸기 음료 두 잔", "cafe", ["딸기", "에이드", "음료", "시즌"], "Giancarlo Duarte"),
  P("mulled", "뱅쇼 한 잔", "cafe", ["뱅쇼", "와인", "겨울", "계절", "한정"], "Gaby Dyson", "https://unsplash.com/photos/RJTbTzJ1lrM"),
  P("mulled2", "뱅쇼와 귤", "cafe", ["뱅쇼", "겨울", "계절", "한정"], "Gaby Dyson", "https://unsplash.com/photos/7MrqcIB8zVU"),
  P("einspanner", "크림 올린 커피", "cafe", ["아인슈페너", "크림", "커피", "시그니처"], "Anna Kumpan", "https://unsplash.com/photos/c6-Jaf8nETI"),
  P("einspanner2", "크림과 시나몬 커피", "cafe", ["아인슈페너", "크림", "커피", "겨울"], "Tai's Captures", "https://unsplash.com/photos/-DRC1OsqoiU"),
  P("latteart", "라떼 아트", "cafe", ["라떼", "커피", "카페라떼", "아트"], "Kamilla Isalieva", "https://unsplash.com/photos/UVvHl7HuUdo"),
  P("pour", "라떼 붓는 모습", "cafe", ["라떼", "커피", "과정", "바리스타"], "Kaylee Stoll"),
  P("dough", "반죽하는 손", "cafe", ["만드는", "과정", "반죽", "준비"], "Merrilee Schultz", "https://unsplash.com/photos/zZq_Iopl5_Q"),
  P("oven", "오븐에서 꺼낸 빵", "cafe", ["굽는", "과정", "오븐", "갓 구운"], "Ikshit Chaudhari"),
  P("barista", "카운터의 바리스타", "cafe", ["오픈", "마감", "준비", "사장님", "브이로그", "하루", "일상"], "Annie Hatuanh", "https://unsplash.com/photos/hcKnx0HNuJ4"),
  P("guests", "커피잔을 든 손님들", "cafe", ["손님", "후기", "단골", "리뷰"], "CURVD", "https://unsplash.com/photos/4HI77_VE1Nk"),
  P("guests2", "음료를 든 세 사람", "cafe", ["손님", "후기", "친구", "모임"], "Nathan Dumlao", "https://unsplash.com/photos/6VhPY27jdps"),
  P("storefront", "카페 입구", "cafe", ["외관", "간판", "가게", "위치", "찾아오는"], "Trista Le", "https://unsplash.com/photos/PyHrr8nZXvs"),
  P("table", "창가 자리", "cafe", ["자리", "공간", "인테리어", "창가", "분위기"], "Long Chung"),
  P("nailart", "네일 아트", "nail", ["네일", "디자인", "아트", "신상"], "Ari Kurniawan"),
  P("nailpink", "핑크 네일", "nail", ["네일", "핑크", "디자인", "시즌"], "Chelson Tamares"),
  // 업종별 기본 예시 사진 (cafe-1 같은 번호로 이미 저장된 완성본도 계속 보이게 같은 이름 유지)
  P("cafe-1", "받침 위 흰 커피잔", "cafe", ["커피", "아메리카노", "시그니처", "일상"], "tabitha turner", "https://unsplash.com/photos/white-ceramic-cup-with-saucer-on-brown-wooden-table-3n3mPoGko8g"),
  P("cafe-2", "과일 디저트 접시", "cafe", ["과일", "디저트", "브런치", "신메뉴"], "Kittiphas T.", "https://unsplash.com/photos/a-bowl-of-fruit-on-a-plate-on-a-table-6fvXJwZX2lE"),
  P("cafe-3", "썰어 둔 빵", "cafe", ["빵", "베이커리", "식빵", "갓 구운"], "Victoria Shes", "https://unsplash.com/photos/sliced-of-baked-bread-beside-stainless-steel-bread-knife-IUk1S6n2s0o"),
  P("cafe-4", "테이블과 의자", "cafe", ["자리", "공간", "인테리어", "분위기"], "Chesley McCarty", "https://unsplash.com/photos/white-and-brown-dining-table-and-chairs-ZimlF1xeZ8k"),
  P("cafe-5", "금속 잔에 담긴 커피", "cafe", ["커피", "라떼", "음료"], "Kevin Canlas", "https://unsplash.com/photos/white-and-brown-liquid-in-stainless-steel-cup-WbdkFHDFbTg"),
  P("cafe-6", "창가 의자 줄", "cafe", ["창가", "자리", "공간", "외관", "분위기"], "Sehajpal Singh", "https://unsplash.com/photos/a-row-of-chairs-sitting-in-front-of-a-window-RM3aE8O5RFE"),
  P("nail-1", "분홍 배경 위 손", "nail", ["네일", "핑크", "디자인", "손"], "KARTIK GADA", "https://unsplash.com/photos/persons-hand-on-pink-surface--4iMX-4MIZ8"),
  P("nail-2", "네일 용품 통", "nail", ["재료", "준비", "과정", "젤"], "Maria Lupan", "https://unsplash.com/photos/a-group-of-plastic-containers-Rlakka_pZMU"),
  P("nail-3", "반지 낀 손", "nail", ["네일", "손", "후기", "디자인"], "morefun_boy", "https://unsplash.com/photos/a-womans-hand-with-a-ring-on-it-xZaNfiZeDTk"),
  P("nail-4", "작업대 위 소품", "nail", ["공간", "작업대", "준비", "샵"], "Daria Trofimova", "https://unsplash.com/photos/a-table-with-a-few-objects-on-it-LBXfkQDF0x4"),
  P("nail-5", "하트 무늬 네일", "nail", ["네일", "하트", "핑크", "아트", "시즌"], "Ari Kurniawan", "https://unsplash.com/photos/womans-hands-with-white-and-pink-heart-designed-nails-qVZNmigGmFE"),
  P("nail-6", "바구니를 든 손", "nail", ["손", "일상", "후기"], "allison christine", "https://unsplash.com/photos/person-holding-brown-woven-basket-RY9w18Eq-OM"),
  P("beauty-1", "메이크업 브러시 세트", "beauty", ["메이크업", "브러시", "도구", "준비"], "Edz Norton", "https://unsplash.com/photos/black-and-brown-makeup-brush-set-PEttXYw9hi8"),
  P("beauty-2", "보라색 화장품 병", "beauty", ["제품", "화장품", "신상", "케어"], "pmv chamara", "https://unsplash.com/photos/a-group-of-purple-bottles-sitting-on-top-of-a-table-OXYOFT9gTOE"),
  P("beauty-3", "미용실 내부", "beauty", ["공간", "인테리어", "샵", "헤어", "분위기"], "Barney Goodman", "https://unsplash.com/photos/a-modern-hair-salon-interior-with-stylish-chairs-and-mirrors-_Fy7Kq0w6OI"),
  P("beauty-4", "의자와 화분", "beauty", ["자리", "공간", "대기"], "Kelly Sikkema", "https://unsplash.com/photos/brown-and-black-rolling-chair-beside-green-plant-Pvse_0mSm6Y"),
  P("beauty-5", "호박색 유리병", "beauty", ["제품", "오일", "케어", "시즌"], "Kadarius Seegars", "https://unsplash.com/photos/amber-glass-bottle-on-wooden-pedestal-Mxy5gokl8mE"),
  P("beauty-6", "브러시와 코랄 파우더", "beauty", ["메이크업", "색조", "코랄", "신상"], "Denisa Rama", "https://unsplash.com/photos/a-makeup-brush-with-scattered-coral-powder-BuPHrr4rbR0"),
];

const BY_ID = new Map(SAMPLE_PHOTOS.map((p) => [p.id, p]));
export const isSamplePhoto = (id: string) => BY_ID.has(id);
export const samplePhoto = (id: string) => BY_ID.get(id) ?? null;

/** 메뉴·종류에 맞는 예시 사진 n장 (겹치지 않게, 같은 입력이면 늘 같은 결과). 그 업종 사진이 없으면 빈 목록 */
export function pickSamplePhotos(category: Category, kindId: KindId, menu: string | undefined, n: number): string[] {
  const pool = SAMPLE_PHOTOS.filter((p) => p.category === category);
  if (!pool.length || n <= 0) return [];
  const k = KINDS[kindId];
  const text = `${menu ?? ""} ${k.label} ${k.example}`;
  const menuText = menu ?? "";
  const seed = [...`${kindId}${menuText}`].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 7);
  const scored = pool
    .map((p, i) => ({
      p,
      // 메뉴 이름과 맞으면 가장 먼저(앞 낱말일수록 더), 다음은 종류 이름·설명
      score: p.words.reduce((s, w) => s + (menuText.startsWith(w) ? 2 : 0) + (menuText.includes(w) ? 3 : 0) + (text.includes(w) ? 1 : 0), 0),
      tie: (i * 7 + seed) % pool.length,
    }))
    .sort((a, b) => b.score - a.score || a.tie - b.tie);
  return scored.slice(0, Math.min(n, pool.length)).map((x) => x.p.id);
}
