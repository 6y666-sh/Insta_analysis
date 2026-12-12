/**
 * 계정별 고정 색 (검증된 기본 범주 팔레트의 1~4번 슬롯).
 * 내 가게는 항상 인스타 자주색, 경쟁 가게는 등록 순서대로 주황·청록·노랑 — 순위가 바뀌어도 색은 그대로입니다.
 */
export const SERIES_COLORS = ["#c13584", "#f47230", "#00b894", "#f2a600"];

/** 경쟁 가게 등록 때 쓸 색 슬롯: 1부터 비어 있는 가장 작은 번호 */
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
