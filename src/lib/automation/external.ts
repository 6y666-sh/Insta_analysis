import type { Account, DailySnapshot, Post } from "../types";
import { getStore } from "../store";
import { addDays, kstDate, kstParts } from "../dates";
import { latestFollowers } from "../analytics";
import { firstLineOf } from "../inspire/features";
import { hashtagsOf, hourBin, median } from "./metrics";
import type { ExternalInsights } from "./types";

/**
 * 외부 계정 분석: 사장님이 등록한 경쟁 가게 + 업종 인기 가게(추천 계정).
 * 남의 계정은 도달을 볼 수 없어서 "그 계정 평소(중앙값) 대비 몇 배 반응"(rel)으로 비교해요.
 * 반응 = 좋아요 + 댓글×3 (댓글은 받기 어려워서 가중)
 */
export const EXTERNAL_DAYS = 60;
export const HIT_REL = 2;

export interface ExternalAccountInput {
  username: string;
  kind: "competitor" | "benchmark";
  snapshots: DailySnapshot[];
  posts: Post[];
}

const weighted = (p: Post) => p.likeCount + p.commentsCount * 3;

export function analyzeExternal(inputs: ExternalAccountInput[], days = EXTERNAL_DAYS): ExternalInsights {
  type Row = { username: string; kind: ExternalAccountInput["kind"]; post: Post; rel: number; hour_bin: string; weekday: string; tags: string[] };
  const rows: Row[] = [];
  const accounts: ExternalInsights["accounts"] = [];
  for (const a of inputs) {
    const usual = median(a.posts.map(weighted));
    const followers = latestFollowers(a.snapshots);
    const accRows: Row[] = [];
    if (usual && a.posts.length >= 3) {
      for (const p of a.posts) {
        const { dow, hour } = kstParts(p.timestamp);
        accRows.push({ username: a.username, kind: a.kind, post: p, rel: weighted(p) / usual, hour_bin: hourBin(hour), weekday: dow, tags: hashtagsOf(p.caption) });
      }
    }
    rows.push(...accRows);
    const byType = new Map<string, number[]>();
    for (const r of accRows) byType.set(r.post.contentType, [...(byType.get(r.post.contentType) ?? []), r.rel]);
    const bestType = [...byType.entries()].filter(([, v]) => v.length >= 2).sort(([, x], [, y]) => median(y)! - median(x)!)[0]?.[0] ?? null;
    accounts.push({
      username: a.username,
      kind: a.kind,
      followers: followers || null,
      posts: a.posts.length,
      posts_per_week: Math.round((a.posts.length / (days / 7)) * 10) / 10,
      per100: followers && a.posts.length ? Math.round((a.posts.reduce((s, p) => s + p.likeCount + p.commentsCount, 0) / a.posts.length / followers) * 1000) / 10 : null,
      best_type: (bestType as ExternalInsights["accounts"][number]["best_type"]) ?? null,
      analyzed: accRows.length > 0,
    });
  }

  const group = <K extends string>(key: (r: Row) => K[] | K) => {
    const m = new Map<K, number[]>();
    for (const r of rows) for (const k of ([] as K[]).concat(key(r))) m.set(k, [...(m.get(k) ?? []), r.rel]);
    return [...m.entries()].map(([k, v]) => ({ key: k, median: median(v)!, count: v.length }));
  };
  const types = group((r) => r.post.contentType).filter((x) => x.count >= 3).sort((a, b) => b.median - a.median);
  const hours = group((r) => r.hour_bin).filter((x) => x.count >= 3).sort((a, b) => b.median - a.median);
  const tags = group((r) => r.tags).filter((x) => x.count >= 3).sort((a, b) => b.median - a.median);
  const typeHour = group((r) => `${r.post.contentType}|${r.weekday}|${r.hour_bin}`);

  return {
    window_days: days,
    accounts,
    best_type: (types[0]?.key as ExternalInsights["best_type"]) ?? null,
    type_rel: types.map((t) => ({ type: t.key as ExternalInsights["best_type"] & string, rel_median: round(t.median), count: t.count })),
    best_hours: hours.slice(0, 3).map((h) => h.key),
    top_hashtags: tags.slice(0, 10).map((t) => t.key),
    heat: typeHour.map((c) => {
      const [type, weekday, hour] = c.key.split("|");
      return { type, weekday, hour, rel_median: round(c.median), count: c.count };
    }),
    hits: rows
      .filter((r) => r.rel >= HIT_REL)
      .sort((a, b) => b.rel - a.rel)
      .slice(0, 8)
      .map((r) => ({ username: r.username, kind: r.kind, type: r.post.contentType, hour: r.hour_bin, weekday: r.weekday, rel: round(r.rel), first_line: firstLineOf(r.post.caption).slice(0, 80), permalink: r.post.permalink })),
  };
}

const round = (x: number) => Math.round(x * 100) / 100;

/** 저장소에서 경쟁 가게(사장님이 등록) + 같은 업종 인기 가게(추천 계정) 데이터를 불러와 분석 */
export async function loadExternalInsights(account: Account, now = new Date()): Promise<ExternalInsights> {
  const store = getStore();
  const sinceDay = addDays(kstDate(now), -EXTERNAL_DAYS);
  const sinceIso = new Date(now.getTime() - EXTERNAL_DAYS * 86400000).toISOString();
  const [competitors, benchmarks] = await Promise.all([store.listCompetitors(account.id), store.listBenchmarks(account.category)]);
  const inputs: ExternalAccountInput[] = [
    ...(await Promise.all(
      competitors
        .filter((c) => c.status === "active")
        .map(async (c) => ({ username: c.username, kind: "competitor" as const, snapshots: await store.getCompetitorSnapshots(c.id, sinceDay), posts: await store.getCompetitorPosts(c.id, sinceIso) })),
    )),
    ...(await Promise.all(
      benchmarks
        .filter((b) => b.status === "active")
        .map(async (b) => ({ username: b.username, kind: "benchmark" as const, snapshots: await store.getBenchmarkSnapshots(b.id, sinceDay), posts: await store.getBenchmarkPosts(b.id, sinceIso) })),
    )),
  ];
  return analyzeExternal(inputs);
}
