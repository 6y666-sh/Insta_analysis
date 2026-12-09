export function num(n: number | null | undefined): string {
  if (n === null || n === undefined) return "-";
  return n.toLocaleString("ko-KR");
}

export function pct(rate: number | null | undefined, digits = 1): string {
  if (rate === null || rate === undefined) return "-";
  return `${(rate * 100).toFixed(digits)}%`;
}

export function signed(n: number | null | undefined): string {
  if (n === null || n === undefined) return "-";
  return `${n > 0 ? "+" : ""}${n.toLocaleString("ko-KR")}`;
}

/** 글자 수 자르기 (이모지가 반으로 잘려 깨지지 않게 코드 포인트 단위로) */
export function cutText(text: string, n: number): string {
  const chars = Array.from(text);
  return chars.length > n ? chars.slice(0, n).join("") : text;
}
