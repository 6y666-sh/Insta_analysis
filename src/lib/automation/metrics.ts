import type { MyPost } from "../types";
import { addDays, kstDate, kstParts, weekStartOf } from "../dates";
import type { AutoPost, EnrichedPost, ExplorationPattern, InsightsJson, PlanSource, RevisionRule, TrendShift } from "./types";

/** 도달이 이보다 적은 게시물은 채택(승격·종료) 판정에서 빼요 */
export const MIN_REACH = 100;
export const EXPLORATION = { minPosts: 5, hit: 1.2, minHits: 3, medOk: 1.1, medStop: 0.8 };
export const WINDOW = { simpleWeeks: 4, ewmaWeeks: 12, halfLifeWeeks: 2.5 };
/** 최근 4주 / EWMA 비율이 이 범위를 벗어나면 트렌드 전환 신호 */
export const SHIFT_LOW = 0.8;
export const SHIFT_HIGH = 1.25;

export function median(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export function hourBin(hour: number): string {
  const s = Math.floor(hour / 2) * 2;
  return `${String(s).padStart(2, "0")}-${String(s + 2).padStart(2, "0")}`;
}

export function erReach(p: Pick<AutoPost, "likes" | "comments" | "saves" | "shares" | "reach">): number | null {
  if (!p.reach || p.reach <= 0) return null;
  return (p.likes + p.comments + p.saves + p.shares) / p.reach;
}

export function enrich(posts: AutoPost[]): EnrichedPost[] {
  return posts.map((p) => {
    const { dow, hour } = kstParts(p.posted_at);
    return {
      ...p,
      er_reach: erReach(p),
      er_followers: p.followers > 0 ? (p.likes + p.comments + p.saves) / p.followers : null,
      hour_bin: hourBin(hour),
      weekday: dow,
      week: weekStartOf(new Date(p.posted_at)),
      eligible: p.reach >= MIN_REACH,
    };
  });
}

/** 행×열 피벗 (중앙값) */
export function pivot(rows: EnrichedPost[], rowKey: (p: EnrichedPost) => string, colKey: (p: EnrichedPost) => string) {
  const cells = new Map<string, Map<string, number[]>>();
  for (const p of rows) {
    if (p.er_reach == null || !p.eligible) continue;
    const r = rowKey(p);
    const c = colKey(p);
    if (!cells.has(r)) cells.set(r, new Map());
    const row = cells.get(r)!;
    row.set(c, [...(row.get(c) ?? []), p.er_reach]);
  }
  const out: Record<string, Record<string, { median: number; count: number }>> = {};
  for (const [r, row] of cells) {
    out[r] = {};
    for (const [c, vals] of row) out[r][c] = { median: median(vals)!, count: vals.length };
  }
  return out;
}

export const pivotTypeHour = (rows: EnrichedPost[]) => pivot(rows, (p) => p.type, (p) => p.hour_bin);
export const pivotWeekdayHour = (rows: EnrichedPost[]) => pivot(rows, (p) => p.weekday, (p) => p.hour_bin);

/** 해시태그별 반응률 (minCount번 이상 쓴 태그만) */
export function hashtagStats(rows: EnrichedPost[], minCount = 5) {
  const by = new Map<string, number[]>();
  for (const p of rows) {
    if (p.er_reach == null || !p.eligible) continue;
    for (const t of p.hashtags) by.set(t, [...(by.get(t) ?? []), p.er_reach]);
  }
  return [...by.entries()]
    .filter(([, v]) => v.length >= minCount)
    .map(([tag, v]) => ({ tag, median: median(v)!, count: v.length }))
    .sort((a, b) => b.median - a.median);
}

/** 주별 반응률 중앙값 (오래된 주 → 최근 주) */
export function weeklySeries(rows: EnrichedPost[]) {
  const by = new Map<string, number[]>();
  for (const p of rows) if (p.er_reach != null && p.eligible) by.set(p.week, [...(by.get(p.week) ?? []), p.er_reach]);
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, v]) => ({ week, er: median(v)! }));
}

/** 반감기 halfLife(주)인 지수가중이동평균의 마지막 값 */
export function ewma(values: number[], halfLife = WINDOW.halfLifeWeeks): number | null {
  if (!values.length) return null;
  const alpha = 1 - Math.pow(0.5, 1 / halfLife);
  let s = values[0];
  for (let i = 1; i < values.length; i++) s = alpha * values[i] + (1 - alpha) * s;
  return s;
}

export function trendShift(erEwma: number | null, erRecent: number | null): TrendShift {
  if (erEwma == null || erRecent == null || erEwma <= 0) return { flag: false, ratio: null, note: "비교할 기간이 부족해요" };
  const ratio = erRecent / erEwma;
  const pct = Math.round(Math.abs(1 - ratio) * 100);
  if (ratio < SHIFT_LOW) return { flag: true, ratio, note: `최근 4주가 EWMA 대비 ${pct}% 하락` };
  if (ratio > SHIFT_HIGH) return { flag: true, ratio, note: `최근 4주가 EWMA 대비 ${pct}% 상승` };
  return { flag: false, ratio, note: "큰 변화 없음" };
}

/**
 * 탐색 패턴 판정: 같은 주 검증 게시물 중앙값을 1.0으로 둔 상대값.
 * 5회 이상 중 3회 1.2 초과 + 중앙값 1.1 이상 → 승격 / 5회 이상 + 중앙값 0.8 이하 → 종료.
 */
export function explorationStatus(rows: EnrichedPost[]): ExplorationPattern[] {
  const base = new Map<string, number>();
  const byWeek = new Map<string, number[]>();
  for (const p of rows) {
    if (!p.is_exploration && p.eligible && p.er_reach != null) byWeek.set(p.week, [...(byWeek.get(p.week) ?? []), p.er_reach]);
  }
  for (const [w, v] of byWeek) base.set(w, median(v)!);

  const groups = new Map<string, EnrichedPost[]>();
  for (const p of rows) if (p.is_exploration && p.pattern_id) groups.set(p.pattern_id, [...(groups.get(p.pattern_id) ?? []), p]);

  return [...groups.entries()]
    .map(([id, list]) => {
      const rel = list
        .filter((p) => p.eligible && p.er_reach != null && base.get(p.week))
        .sort((a, b) => a.posted_at.localeCompare(b.posted_at))
        .map((p) => Math.round((p.er_reach! / base.get(p.week)!) * 1000) / 1000);
      const relMedian = median(rel);
      const hits = rel.filter((r) => r > EXPLORATION.hit).length;
      let status: ExplorationPattern["status"] = "running";
      if (rel.length >= EXPLORATION.minPosts && hits >= EXPLORATION.minHits && (relMedian ?? 0) >= EXPLORATION.medOk) status = "promoted";
      else if (rel.length >= EXPLORATION.minPosts && relMedian != null && relMedian <= EXPLORATION.medStop) status = "stopped";
      const first = list[0];
      const source: "internal" | "trend" = list.some((p) => p.source === "trend") ? "trend" : "internal";
      return {
        id,
        pattern: { type: first.type, hour: first.hour_bin, hashtags: first.hashtags.slice(0, 3) },
        source,
        posts: rel.length,
        rel_values: rel,
        rel_median: relMedian,
        hits_over_1_2: hits,
        status,
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

export interface InsightsInput {
  posts: AutoPost[];
  now: Date;
  revisionRules?: RevisionRule[];
  usedTopics?: string[];
  excludedInjection?: number;
}

/** 인사이트 JSON 요약 (3단계) */
export function buildInsights({ posts, now, revisionRules = [], usedTopics = [], excludedInjection = 0 }: InsightsInput): InsightsJson {
  const rows = enrich(posts);
  const today = kstDate(now);
  const recentSince = addDays(today, -7 * WINDOW.simpleWeeks);
  const recent = rows.filter((p) => kstDate(new Date(p.posted_at)) >= recentSince);
  const verifiedRows = rows.filter((p) => !p.is_exploration || p.source === "verified");

  const series = weeklySeries(verifiedRows);
  const erRecent = median(recent.filter((p) => p.eligible && p.er_reach != null && !p.is_exploration).map((p) => p.er_reach!));
  // EWMA는 12주가 쌓였을 때만 병행해요
  const erEwma = series.length >= WINDOW.ewmaWeeks ? ewma(series.slice(-WINDOW.ewmaWeeks * 2).map((s) => s.er)) : null;

  const typeHour = pivotTypeHour(verifiedRows);
  let best: { type: string; hour: string; median: number } | null = null;
  for (const [type, cols] of Object.entries(typeHour)) {
    for (const [hour, cell] of Object.entries(cols)) {
      if (cell.count >= 2 && (!best || cell.median > best.median)) best = { type, hour, median: cell.median };
    }
  }
  const bestType = best?.type ?? null;
  const bestHours = bestType
    ? Object.entries(typeHour[bestType])
        .filter(([, c]) => c.count >= 2)
        .sort(([, a], [, b]) => b.median - a.median)
        .slice(0, 2)
        .map(([h]) => h)
    : [];

  return {
    generated_at: today,
    window: { ewma_weeks: WINDOW.ewmaWeeks, half_life_weeks: WINDOW.halfLifeWeeks, simple_weeks: WINDOW.simpleWeeks },
    baseline_median_er: median(verifiedRows.filter((p) => p.eligible && p.er_reach != null).map((p) => p.er_reach!)),
    verified: {
      best_type: (bestType as InsightsJson["verified"]["best_type"]) ?? null,
      best_hours: bestHours,
      top_hashtags: hashtagStats(verifiedRows, 3)
        .slice(0, 5)
        .map((t) => t.tag),
      er_ewma: erEwma,
      er_recent4w: erRecent,
      trend_shift: trendShift(erEwma, erRecent),
    },
    exploration: explorationStatus(rows),
    revision_log: revisionRules,
    used_topics: [...new Set(usedTopics)],
    excluded_injection: excludedInjection,
  };
}

/** 캡션에서 해시태그 뽑기 (# 없이 소문자) */
export function hashtagsOf(caption: string): string[] {
  return [...new Set([...caption.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1].toLowerCase()))];
}

/**
 * 기존 수집 데이터(Graph API 내 게시물 + 인사이트) → 분석용 AutoPost.
 * 탐색 여부·패턴 id는 발행 기록(published 큐)에서 이어 붙여요.
 */
export function fromMyPosts(
  posts: MyPost[],
  followersOn: (iso: string) => number,
  tags: Record<string, { pattern_id: string | null; source: PlanSource | null }> = {},
): AutoPost[] {
  return posts.map((p) => {
    const tag = tags[p.id];
    return {
      post_id: p.id,
      posted_at: p.timestamp,
      type: p.contentType,
      hashtags: hashtagsOf(p.caption),
      likes: p.likeCount,
      comments: p.commentsCount,
      saves: p.saved ?? 0,
      shares: p.shares ?? 0,
      reach: p.reach ?? 0,
      followers: followersOn(p.timestamp),
      pattern_id: tag?.pattern_id ?? null,
      is_exploration: !!tag && tag.source !== "verified" && tag.source !== null,
      source: tag?.source ?? null,
    };
  });
}
