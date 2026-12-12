import { INJECTION_RE } from "./checks";
import type { TrendItem } from "./types";

export const TREND_MIN_FIT = 30;

/**
 * 트렌드 입력 필터 (4단계).
 * - fit 30 미만, risk high는 아예 제외
 * - 수명 단계 peak(정점 근처)·null(판단 어려움)은 검증 슬롯에서 빼고 탐색 슬롯에서만 허용
 * - 지시문처럼 보이는 글이 섞인 트렌드는 통째로 제외하고 건수만 기록
 */
export function filterTrends(items: TrendItem[]) {
  let excludedInjection = 0;
  const usable: TrendItem[] = [];
  for (const t of items) {
    const text = [t.name, t.risk.label, ...t.ideas.flatMap((i) => [i.title, i.detail])].join(" ");
    if (INJECTION_RE.test(text)) {
      excludedInjection++;
      continue;
    }
    if (t.fit < TREND_MIN_FIT || t.risk.level === "high") continue;
    usable.push({ ...t, ideas: t.ideas.slice(0, 3) });
  }
  const forVerified = usable.filter((t) => t.spread.stage === "early" || t.spread.stage === "spreading");
  return { forExploration: usable, forVerified, excludedInjection };
}

/** 화면 표시용 위험 라벨 */
export function riskBadge(t: TrendItem): string {
  return t.risk.level === "low" ? "[안전]" : "[주의]";
}
