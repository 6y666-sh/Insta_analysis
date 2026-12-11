/** 콘텐츠 템플릿 13종 (시안 v2와 같은 구성) */
export type TemplateId = "A1" | "A2" | "A3" | "A4" | "A5" | "A6" | "B1" | "B2" | "B3" | "C1" | "C2" | "C3" | "D1";

export type ThemeId = "cream" | "mono" | "pastel";

export interface TemplateField {
  key: string;
  label: string;
  /** 글자 수 안내 (넘으면 글자가 작아짐) */
  max: number;
  /** 여러 줄 입력 (메뉴판 "이름|가격" 같은 줄 목록) */
  lines?: boolean;
}

export interface TemplateDef {
  id: TemplateId;
  label: string;
  width: number;
  height: number;
  /** 들어가는 사진 수 */
  photoSlots: number;
  fields: TemplateField[];
  /** 같은 자리에서 바꿔 쓸 수 있는 템플릿 */
  swapWith: TemplateId[];
}

const F = (key: string, label: string, max: number, lines = false): TemplateField => ({ key, label, max, lines });
const POST = { width: 1080, height: 1350 };

export const TEMPLATES: Record<TemplateId, TemplateDef> = {
  A1: { id: "A1", label: "표지 · 사진 꽉 채움", ...POST, photoSlots: 1, fields: [F("badge", "작은 꼬리표", 10), F("title", "큰 제목", 22)], swapWith: ["A2"] },
  A2: { id: "A2", label: "표지 · 위 색 띠 제목", ...POST, photoSlots: 1, fields: [F("kicker", "작은 글", 16), F("title", "큰 제목", 22)], swapWith: ["A1"] },
  A3: { id: "A3", label: "내용 · 사진 + 설명 띠", ...POST, photoSlots: 1, fields: [F("title", "제목", 16), F("body", "설명", 40)], swapWith: ["A5"] },
  A4: { id: "A4", label: "비교 · 사진 2장", ...POST, photoSlots: 2, fields: [F("left", "왼쪽 꼬리표", 8), F("right", "오른쪽 꼬리표", 8), F("title", "제목", 22)], swapWith: [] },
  A5: { id: "A5", label: "정보 장 · 사진 없음", ...POST, photoSlots: 0, fields: [F("title", "제목", 16), F("body", "설명", 90), F("tip", "한 줄 팁", 24)], swapWith: ["A3"] },
  A6: { id: "A6", label: "마무리 장", ...POST, photoSlots: 0, fields: [F("cta", "마무리 문구", 30), F("store", "가게 이름", 16), F("info", "동네·영업시간", 40, true)], swapWith: [] },
  B1: { id: "B1", label: "사진 1장 · 보정만", ...POST, photoSlots: 1, fields: [], swapWith: ["B2", "B3"] },
  B2: { id: "B2", label: "사진 1장 · 배지형", ...POST, photoSlots: 1, fields: [F("badge", "배지 글", 6), F("price", "가격", 10)], swapWith: ["B1", "B3"] },
  B3: { id: "B3", label: "사진 1장 · 하단 정보 띠", ...POST, photoSlots: 1, fields: [F("kicker", "작은 글", 10), F("name", "메뉴 이름", 12), F("price", "가격", 10)], swapWith: ["B1", "B2"] },
  C1: { id: "C1", label: "공지", ...POST, photoSlots: 0, fields: [F("badge", "꼬리표", 6), F("title", "큰 제목", 24, true), F("body", "설명", 60), F("store", "가게 이름", 16)], swapWith: [] },
  C2: { id: "C2", label: "메뉴판", ...POST, photoSlots: 0, fields: [F("title", "제목", 12), F("items", "메뉴 (한 줄에 이름|가격)", 200, true), F("note", "아래 작은 글", 30)], swapWith: [] },
  C3: { id: "C3", label: "행사 안내", ...POST, photoSlots: 0, fields: [F("kicker", "작은 글", 10), F("title", "큰 제목", 24, true), F("rows", "표 (한 줄에 항목|내용)", 120, true), F("note", "아래 한 줄", 24)], swapWith: [] },
  D1: { id: "D1", label: "스토리·릴스 표지", width: 1080, height: 1920, photoSlots: 1, fields: [F("kicker", "작은 글", 10), F("title", "큰 제목", 22, true), F("question", "투표 질문", 16), F("opt1", "선택 1", 8), F("opt2", "선택 2", 8)], swapWith: [] },
};

export const THEMES: Record<ThemeId, { label: string }> = {
  cream: { label: "크림 (따뜻한)" },
  mono: { label: "모노 (깔끔한)" },
  pastel: { label: "파스텔 (산뜻한)" },
};
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

/** "이름|가격" 줄 목록 → 짝 */
export function parsePairs(raw: string): [string, string][] {
  return raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [a, ...b] = l.split("|");
      return [a.trim(), b.join("|").trim()] as [string, string];
    });
}
