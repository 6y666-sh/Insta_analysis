import type { Category } from "../types";

/** 사장님이 직접 입력하는 가게 정보 (가입할 때 한 번, 바뀌면 고침) */
export interface MenuItem {
  name: string;
  /** 자유 입력 (예: "6,500원"). 비워 두면 캡션에 [가격]으로 남깁니다 */
  price: string;
}

export interface StoreProfile {
  storeName: string;
  /** 동네 이름 (예: 망원동). 동네 해시태그에 씁니다 */
  area: string;
  menus: MenuItem[];
  /** 캡션 말투 (TONES 중 하나) */
  tone: ToneId;
  /** mine: "내 말투 따라 하기" (평소 글을 따라 씀, tone은 끝맺음이 가장 가까운 기본 말투) */
  toneMode?: "preset" | "mine";
  /** 사장님이 붙여 넣은 평소 글 ("내 말투 따라 하기"일 때 이 말투를 따라 써요) */
  toneSample?: string;
  emoji: "many" | "few";
  canShoot: {
    kitchen: boolean;
    customers: boolean;
    ownerFace: boolean;
    video: boolean;
  };
  /** 한 달에 촬영할 수 있는 횟수 */
  shootsPerMonth: number;
  /** 매주 추천 받을 게시물 수 (2·3·5, 기본 3) */
  postsPerWeek?: number;
  /** 완성본 기본 색 */
  theme?: "cream" | "mono" | "pastel";
  /** 완성본 기본 색 (색 팔레트에서 고른 #RRGGBB). 있으면 theme보다 먼저 */
  color?: string;
  /** 캡션에 쓰면 안 되는 말 */
  bannedWords: string[];
  updatedAt: string;
}

/** 매달 1일에 받는 이번 달 정보. 없으면 "없음" */
export interface MonthlyInput {
  month: string; // YYYY-MM
  newMenus: string[];
  events: string[];
  /** 쉬는 날 (그 달의 날짜 숫자) */
  closedDays: number[];
  updatedAt: string;
}

export type ToneId = "polite" | "warm" | "playful" | "emotional" | "info" | "casual";

/** 문장 끝 형태: 합니다체 / 해요체 / 반말 */
export type Register = "formal" | "yo" | "banmal";

export interface Tone {
  label: string;
  /** 가입 화면에 보여 줄 업종별 예시 첫 줄 */
  samples: Record<Category, string>;
  register: Register;
  /** AI에게 전하는 말투 설명 */
  guide: string;
}

export const TONES: Record<ToneId, Tone> = {
  polite: {
    label: "정중한",
    samples: {
      cafe: "오늘 아침 갓 구운 소금빵이 준비되었습니다.",
      nail: "이번 달 새 디자인, 자개 네일을 소개합니다.",
      beauty: "겨울철 건조한 피부를 위한 수분 관리를 안내드립니다.",
    },
    register: "formal",
    guide: "차분하고 정중한 합니다체. 과장 없이 단정하게.",
  },
  warm: {
    label: "다정한",
    samples: {
      cafe: "오늘도 따끈한 소금빵 구워 두었어요, 천천히 들러 주세요 :)",
      nail: "이번 달 자개 네일 준비했어요, 손끝까지 예뻐지셨으면 해요 :)",
      beauty: "요즘 피부 많이 당기시죠? 수분 관리로 촉촉하게 챙겨 드릴게요 :)",
    },
    register: "yo",
    guide: "다정하고 따뜻한 해요체. 손님을 챙기는 말을 한마디 넣기.",
  },
  playful: {
    label: "유쾌한",
    samples: {
      cafe: "소금빵 나왔습니다~ 버터 향 때문에 저희도 일을 못 하는 중 😂",
      nail: "자개 네일 나왔습니다~ 시술하다 제 손톱에도 하고 싶어졌어요 😂",
      beauty: "수분 관리 받고 나가시면 거울을 자꾸 보게 됩니다~ 😂",
    },
    register: "yo",
    guide: "가볍고 재치 있는 해요체. 작은 농담이나 과장을 한 번 섞기. 물결(~)을 써도 좋음.",
  },
  emotional: {
    label: "감성적인",
    samples: {
      cafe: "버터가 스미는 아침, 소금빵 한 조각의 여유.",
      nail: "빛에 따라 달라지는 손끝, 자개 네일.",
      beauty: "건조한 계절, 피부에 쉼을 주는 시간.",
    },
    register: "yo",
    guide: "감성적인 짧은 문장. 계절·빛·냄새 같은 감각을 묘사하고, 첫 줄은 명사로 끝내도 좋음. 본문은 부드러운 해요체.",
  },
  info: {
    label: "깔끔한 정보형",
    samples: {
      cafe: "소금빵 3,800원 · 매일 오전 9시 출시 · 하루 40개 한정",
      nail: "자개 네일 55,000원 · 소요 90분 · 예약은 DM",
      beauty: "수분 관리 60분 · 79,000원 · 평일 예약 가능",
    },
    register: "formal",
    guide: "꾸밈말을 줄인 정보 위주. 가격·시간·수량을 가운뎃점(·)으로 나열하고 짧게.",
  },
  casual: {
    label: "반말 친구톤",
    samples: {
      cafe: "소금빵 막 나왔어! 따뜻할 때 먹으러 와 🥐",
      nail: "자개 네일 새로 나왔어! 손끝 반짝이러 와 💅",
      beauty: "피부 당기지? 수분 관리 받으러 와 💧",
    },
    register: "banmal",
    guide: "친구에게 말하듯 편한 반말. 무례하거나 비꼬는 말은 쓰지 않기.",
  },
};

export const TONE_IDS = Object.keys(TONES) as ToneId[];

/** 저장된 값·폼 값을 말투로 바꾸기. 예전 값 friendly는 다정한으로 옮깁니다 */
export function normalizeTone(raw: unknown): ToneId {
  if (raw === "friendly") return "warm";
  return TONE_IDS.includes(raw as ToneId) ? (raw as ToneId) : "warm";
}

/** 예전에 저장된 가게 정보도 지금 형태로 읽기 */
export function normalizeProfile(p: StoreProfile): StoreProfile {
  return { ...p, tone: normalizeTone(p.tone) };
}

/** 말투·이모지·금지어처럼 캡션 글투를 바꾸는 값이 달라졌는지 */
export function styleChanged(a: StoreProfile | null, b: StoreProfile): boolean {
  if (!a) return false;
  const key = (p: StoreProfile) => JSON.stringify([normalizeTone(p.tone), p.toneMode ?? "preset", p.toneSample ?? "", p.emoji, p.bannedWords]);
  return key(a) !== key(b);
}

/** 입력 문자열 정리: 줄바꿈·쉼표로 나누고 빈칸 제거 */
export function splitList(raw: string, max = 10): string[] {
  return [
    ...new Set(
      raw
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ].slice(0, max);
}

/** "25, 31" 또는 "12/25" 같은 쉬는 날 입력 → 날짜 숫자 */
export function parseClosedDays(raw: string): number[] {
  const days = splitList(raw, 31)
    .map((s) => Number((s.match(/(\d{1,2})\s*일?$/) ?? [])[1]))
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 31);
  return [...new Set(days)].sort((a, b) => a - b);
}

/** "내 말투 따라 하기"를 골랐고 붙여 넣은 글이 있으면 그 글 */
export function mimicSampleOf(p: StoreProfile | null | undefined): string | null {
  return isMineTone(p) && p?.toneSample?.trim() ? p.toneSample : null;
}

/** 예전 가게 정보(말투 방식 없음)에 평소 글이 있으면, 그 글을 먼저 따랐으니 "내 말투 따라 하기"로 봐요 */
export function isMineTone(p: StoreProfile | null | undefined): boolean {
  return p?.toneMode === "mine" || (p?.toneMode === undefined && !!p?.toneSample?.trim());
}
