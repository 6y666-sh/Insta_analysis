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
