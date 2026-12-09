/**
 * 계정별 고정 색 (검증된 기본 범주 팔레트의 1~4번 슬롯).
 * 내 가게는 항상 파랑, 경쟁 가게는 등록 순서대로 주황·청록·노랑 — 순위가 바뀌어도 색은 그대로입니다.
 */
export const SERIES_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600"];

/** 경쟁 가게 등록 때 쓸 색 슬롯: 1부터 비어 있는 가장 작은 번호 */
export function nextColorSlot(used: number[]): number {
  let slot = 1;
  while (used.includes(slot)) slot++;
  return slot;
}

export function colorFor(index: number): string {
  return SERIES_COLORS[index % SERIES_COLORS.length];
}
