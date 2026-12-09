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
  /** 캡션 말투 */
  tone: "polite" | "friendly";
  emoji: "many" | "few";
  canShoot: {
    kitchen: boolean;
    customers: boolean;
    ownerFace: boolean;
    video: boolean;
  };
  /** 한 달에 촬영할 수 있는 횟수 */
  shootsPerMonth: number;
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

export const TONE_SAMPLES: Record<StoreProfile["tone"], string> = {
  polite: "오늘 갓 구운 소금빵이 나왔습니다. 따뜻할 때 들러 주세요.",
  friendly: "소금빵 방금 나왔어요! 따끈할 때 놀러 오세요 🥐",
};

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
