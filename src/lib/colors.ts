/**
 * 계정별 고정 색. 내 가게는 항상 파랑(0번), 분석할 계정은 등록 때 받은 슬롯(1~10) 색을 계속 씁니다.
 * 앞의 4색은 기존과 같고, 계정이 10곳까지 늘어 7색을 더했습니다.
 */
export const SERIES_COLORS = [
  "#257de0",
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
