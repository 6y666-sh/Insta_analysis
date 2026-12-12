import type { InsightsJson, PlanPost, TrendItem } from "./types";

/**
 * 6단계 기획안 점수. 구간 설명을 먼저 정하고, 숫자는 기록을 보며 나중에 조정해요.
 * 점수는 회차 번호를 붙여 저장하고(덮어쓰기 금지), 걸러진 것도 이유와 함께 보관해요.
 */
export const SCORE_BANDS = [
  { min: 8, band: "make", label: "바로 생성", desc: "검증된 형식·시간대와 맞고 근거가 분명함" },
  { min: 5, band: "explore", label: "탐색 후보", desc: "근거는 있지만 검증이 덜 됨. 탐색 몫으로 만들어 봄" },
  { min: 0, band: "skip", label: "건너뜀", desc: "근거가 약하거나 위험함. 이유만 기록" },
] as const;

export type ScoreBand = (typeof SCORE_BANDS)[number]["band"];

export interface ScoredPost {
  post: PlanPost;
  score: number;
  band: ScoreBand;
  reasons: string[];
}

export function scorePlanPost(post: PlanPost, ins: InsightsJson, trends: TrendItem[] = []): ScoredPost {
  let score = 4;
  const reasons: string[] = [];
  const hour = Number(post.time.split(":")[0]);
  // 내 데이터가 없으면 경쟁·인기 가게 기준으로 봐요
  const bestType = ins.verified.best_type ?? ins.external?.best_type ?? null;
  const bestHours = ins.verified.best_hours.length ? ins.verified.best_hours : (ins.external?.best_hours ?? []);
  const topTags = ins.verified.top_hashtags.length ? ins.verified.top_hashtags : (ins.external?.top_hashtags ?? []);
  const inBest = bestHours.some((b) => {
    const [s, e] = b.split("-").map(Number);
    return hour >= s && hour < e;
  });
  if (bestType && post.type === bestType) {
    score += 2;
    reasons.push("검증된 형식");
  }
  if (inBest) {
    score += 2;
    reasons.push("검증된 시간대");
  }
  if (post.hashtags.some((t) => topTags.includes(t))) {
    score += 1;
    reasons.push("반응 좋은 해시태그");
  }
  if (post.basis.trim().length >= 5) score += 1;
  else reasons.push("근거 부족");
  if (post.source === "exploration") {
    const e = ins.exploration.find((x) => x.id === post.pattern_id);
    if (e?.status === "running" && (e.rel_median ?? 0) >= 1) {
      score += 1;
      reasons.push("진행 중 패턴이 기준 이상");
    }
    if (e?.status === "stopped") {
      score -= 4;
      reasons.push("이미 종료된 패턴");
    }
  }
  if (post.source === "trend") {
    const t = trends.find((x) => post.topic.includes(x.name) || post.basis.includes(x.name));
    if (t) {
      if (t.fit >= 70) score += 1;
      if (t.risk.level === "mid") {
        score -= 1;
        reasons.push("트렌드 위험 [주의]");
      }
    } else {
      score -= 2;
      reasons.push("트렌드 근거 없음");
    }
  }
  score = Math.max(0, Math.min(10, score));
  const band = SCORE_BANDS.find((b) => score >= b.min)!.band;
  return { post, score, band, reasons };
}
