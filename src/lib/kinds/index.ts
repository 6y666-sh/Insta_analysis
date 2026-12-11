import type { Category, ContentType } from "../types";
import type { TopicId } from "../formulas/topics";
import type { TemplateId } from "../design/templates";

/**
 * 콘텐츠 종류 23가지 (형식별).
 * 매주 추천은 이 목록에서 형식과 종류가 겹치지 않게 고릅니다.
 */
export type KindId =
  | "r_process" | "r_beforeafter" | "r_vlog" | "r_asmr" | "r_firstbite" | "r_menu3s" | "r_owner" | "r_openclose" | "r_qna"
  | "c_menuboard" | "c_tips" | "c_newmenus" | "c_reviews" | "c_designs" | "c_space" | "c_faq" | "c_event"
  | "p_newclose" | "p_today" | "p_notice" | "p_season" | "p_customer" | "p_exterior";

export interface Needs {
  video?: boolean;
  kitchen?: boolean;
  customers?: boolean;
  ownerFace?: boolean;
}

export interface KindDef {
  id: KindId;
  format: ContentType;
  label: string;
  /** 한 줄 예시 */
  example: string;
  /** 캡션 규칙·공식에 쓰는 주제 */
  topic: TopicId;
  goal: string;
  needs: Needs;
  /** 이 업종에서만 (없으면 모든 업종) */
  only?: Category[];
  /** 기본 장 구성 (템플릿 순서) */
  slides: TemplateId[];
  /** 장마다 올릴 사진 수의 합 (0이면 사진 없이 만듦) */
  photos: number;
  /** 잘된 게시물 캡션에서 이 종류를 알아보는 말 */
  match?: RegExp;
}

const K = (d: KindDef) => d;

export const KINDS: Record<KindId, KindDef> = {
  r_process: K({ id: "r_process", format: "reels", label: "만드는 과정", example: "반죽부터 완성까지 15초", topic: "process", goal: "새 손님 끌기", needs: { video: true, kitchen: true }, slides: ["D1"], photos: 1, match: /과정|만드는|만들기|굽는|구워|로스팅|시술 과정/ }),
  r_beforeafter: K({ id: "r_beforeafter", format: "reels", label: "비포·애프터", example: "시술 전과 후를 한 화면에", topic: "showcase", goal: "예약 늘리기", needs: { video: true, customers: true }, only: ["nail", "beauty"], slides: ["D1"], photos: 1, match: /비포|애프터|before|after|전후|변신/i }),
  r_vlog: K({ id: "r_vlog", format: "reels", label: "하루 브이로그", example: "사장님의 하루를 짧게", topic: "mood", goal: "단골 만들기", needs: { video: true }, slides: ["D1"], photos: 1, match: /브이로그|vlog|하루|일상/i }),
  r_asmr: K({ id: "r_asmr", format: "reels", label: "ASMR", example: "굽는 소리, 따르는 소리", topic: "process", goal: "새 손님 끌기", needs: { video: true, kitchen: true }, slides: ["D1"], photos: 1, match: /asmr|소리/i }),
  r_firstbite: K({ id: "r_firstbite", format: "reels", label: "첫 한 입·첫 반응", example: "처음 맛본(받아 본) 손님의 표정", topic: "people", goal: "새 손님 끌기", needs: { video: true, customers: true }, slides: ["D1"], photos: 1, match: /첫\s?입|반응|리액션|표정/ }),
  r_menu3s: K({ id: "r_menu3s", format: "reels", label: "메뉴 3초 소개", example: "메뉴 하나를 3초 안에", topic: "showcase", goal: "방문 늘리기", needs: { video: true }, slides: ["D1"], photos: 1, match: /\d초|한눈에|소개/ }),
  r_owner: K({ id: "r_owner", format: "reels", label: "사장님 한마디", example: "오늘의 이야기를 카메라 보고 한마디", topic: "people", goal: "단골 만들기", needs: { video: true, ownerFace: true }, slides: ["D1"], photos: 1, match: /사장|대표|원장|직접 말/ }),
  r_openclose: K({ id: "r_openclose", format: "reels", label: "오픈·마감 준비", example: "문 열기 전 30분", topic: "mood", goal: "단골 만들기", needs: { video: true }, slides: ["D1"], photos: 1, match: /오픈|마감|준비|문 열/ }),
  r_qna: K({ id: "r_qna", format: "reels", label: "손님 질문에 답하기", example: "자주 받는 질문 하나에 답하기", topic: "info", goal: "저장 늘리기", needs: { video: true }, slides: ["D1"], photos: 1, match: /질문|답변|물어보|궁금/ }),

  c_menuboard: K({ id: "c_menuboard", format: "carousel", label: "메뉴판·가격 정리", example: "메뉴와 가격을 한눈에", topic: "info", goal: "방문 늘리기", needs: {}, slides: ["A2", "C2", "A6"], photos: 1, match: /메뉴판|가격표|메뉴 정리|price/i }),
  c_tips: K({ id: "c_tips", format: "carousel", label: "꿀팁", example: "맛있게 먹는 법·관리법", topic: "info", goal: "저장 늘리기", needs: {}, slides: ["A2", "A5", "A5", "A5", "A6"], photos: 1, match: /팁|방법|하는 법|관리법|꿀팁|주의/ }),
  c_newmenus: K({ id: "c_newmenus", format: "carousel", label: "이번 달 신메뉴 모음", example: "새로 나온 메뉴를 한 장씩", topic: "new", goal: "새 손님 끌기", needs: {}, slides: ["A1", "A3", "A3", "A6"], photos: 3, match: /신메뉴|신상|출시|새로 나온/ }),
  c_reviews: K({ id: "c_reviews", format: "carousel", label: "후기 모음", example: "받은 후기를 한 장씩", topic: "people", goal: "예약 늘리기", needs: {}, slides: ["A2", "A5", "A5", "A5", "A6"], photos: 1, match: /후기|리뷰|칭찬/ }),
  c_designs: K({ id: "c_designs", format: "carousel", label: "디자인·스타일 모음", example: "이번 달 인기 디자인 모음", topic: "showcase", goal: "예약 늘리기", needs: {}, only: ["nail", "beauty"], slides: ["A1", "A3", "A3", "A3", "A6"], photos: 4, match: /디자인|스타일|컬러|모음/ }),
  c_space: K({ id: "c_space", format: "carousel", label: "자리·공간 소개", example: "창가 자리, 조용한 자리", topic: "mood", goal: "방문 늘리기", needs: {}, slides: ["A1", "A3", "A3", "A6"], photos: 3, match: /자리|공간|인테리어|창가|테라스|분위기/ }),
  c_faq: K({ id: "c_faq", format: "carousel", label: "자주 묻는 질문", example: "주차·예약·포장 정리", topic: "info", goal: "저장 늘리기", needs: {}, slides: ["A2", "A5", "A5", "A5", "A6"], photos: 1, match: /자주 묻는|FAQ|Q&A|주차|포장/i }),
  c_event: K({ id: "c_event", format: "carousel", label: "행사 안내", example: "기간·방법·마감을 한눈에", topic: "event", goal: "예약 늘리기", needs: {}, slides: ["A1", "C3", "A6"], photos: 1, match: /이벤트|할인|증정|쿠폰|예약|선착순|\d+\s*%/ }),

  p_newclose: K({ id: "p_newclose", format: "photo", label: "신메뉴 클로즈업", example: "새 메뉴를 가까이 한 장", topic: "new", goal: "새 손님 끌기", needs: {}, slides: ["B2"], photos: 1, match: /신메뉴|신상|출시|NEW/i }),
  p_today: K({ id: "p_today", format: "photo", label: "오늘의 메뉴", example: "오늘 준비한 메뉴 한 장", topic: "showcase", goal: "방문 늘리기", needs: {}, slides: ["B3"], photos: 1, match: /오늘의|오늘|today/i }),
  p_notice: K({ id: "p_notice", format: "photo", label: "공지", example: "휴무·영업시간 변경 안내", topic: "info", goal: "방문 늘리기", needs: {}, slides: ["C1"], photos: 0, match: /공지|휴무|쉬어|영업시간|안내/ }),
  p_season: K({ id: "p_season", format: "photo", label: "계절 한정", example: "이 계절에만 나오는 메뉴", topic: "new", goal: "새 손님 끌기", needs: {}, slides: ["B2"], photos: 1, match: /한정|시즌|겨울|여름|봄|가을|크리스마스|연말/ }),
  p_customer: K({ id: "p_customer", format: "photo", label: "손님 사진", example: "허락받은 손님 사진 한 장", topic: "people", goal: "단골 만들기", needs: { customers: true }, slides: ["B3"], photos: 1, match: /손님|단골|고객/ }),
  p_exterior: K({ id: "p_exterior", format: "photo", label: "가게 외관·간판", example: "찾아오기 쉽게 가게 앞모습", topic: "mood", goal: "방문 늘리기", needs: {}, slides: ["B1"], photos: 1, match: /외관|간판|입구|가는 길|위치/ }),
};

export const KIND_IDS = Object.keys(KINDS) as KindId[];

export function kindsOf(format: ContentType): KindDef[] {
  return KIND_IDS.map((id) => KINDS[id]).filter((k) => k.format === format);
}

/** 업종·찍을 수 있는 것에 맞는지 */
export function kindAllowed(k: KindDef, category: Category, canShoot?: { kitchen: boolean; customers: boolean; ownerFace: boolean; video: boolean } | null): boolean {
  if (k.only && !k.only.includes(category)) return false;
  if (!canShoot) return true;
  const n = k.needs;
  return !(n.video && !canShoot.video) && !(n.kitchen && !canShoot.kitchen) && !(n.customers && !canShoot.customers) && !(n.ownerFace && !canShoot.ownerFace);
}

/** 잘된 게시물 캡션 + 형식 → 콘텐츠 종류 (그 업종에서 쓸 수 있는 것 중 처음 맞는 것) */
export function classifyKind(caption: string, format: ContentType, category: Category): KindId {
  const text = caption.replace(/#[^\s#]+/g, " ");
  const list = kindsOf(format).filter((k) => !k.only || k.only.includes(category));
  for (const k of list) if (k.match?.test(text)) return k.id;
  // 못 알아보면 형식별 기본 종류
  return format === "reels" ? "r_menu3s" : format === "carousel" ? "c_newmenus" : "p_today";
}

/** 스토리 아이디어 (매주 1개) */
export const STORY_IDEAS = [
  { title: "오늘의 메뉴 + 투표", how: "D1 템플릿에 사진을 넣고, 인스타에서 투표 스티커로 \"내일도 할까요?\"를 붙여요." },
  { title: "질문 스티커로 다음 메뉴 묻기", how: "\"다음에 나왔으면 하는 메뉴는?\" 질문 스티커를 붙여요. 답은 다음 주 추천에 참고하세요." },
  { title: "마감 임박 알림", how: "남은 수량이나 마감 시간을 크게 적어 오후에 올려요." },
  { title: "만드는 과정 15초", how: "릴스로 올리기 부담될 때 스토리로 짧게 찍어 올려요." },
] as const;
