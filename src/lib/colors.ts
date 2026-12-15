/**
 * 계정별 고정 색. 내 가게는 항상 인스타 자주색(0번), 분석할 계정은 등록 때 받은 슬롯(1~10) 색을 계속 씁니다.
 * 1~3번은 기존과 같고, 계정이 10곳까지 늘어 7색을 더했습니다.
 */
export const SERIES_COLORS = [
  "#c13584",
  "#f47230",
  "#00b894",
  "#f2a600",
  "#8e5bd9",
  "#e0457b",
  "#5d6b7a",
  "#2bb5d6",
  "#9c6b30",
  "#7fb800",
  "#c23b22",
];

/** 분석할 계정 등록 때 쓸 색 슬롯: 1부터 비어 있는 가장 작은 번호 */
export function nextColorSlot(used: number[]): number {
  let slot = 1;
  while (used.includes(slot)) slot++;
  return slot;
}

export function colorFor(index: number): string {
  return SERIES_COLORS[index % SERIES_COLORS.length];
}

/** 업종 인기 가게(경쟁 비교 화면에 함께 보여 주는 계정) 색 — 내 가게·경쟁 가게 색과 겹치지 않게 */
export const POPULAR_COLORS = ["#5b6fd6", "#2f9fd1", "#6b7a8f"];
