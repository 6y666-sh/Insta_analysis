import type { Benchmark, ContentType, DailySnapshot, MyPost, Post } from "../types";
import { average, bestHashtags, contentTypeStats, engagementRate, hashtagStats, latestFollowers, topPosts, type ContentTypeStat, type HashtagStat, type RankedPost } from "../analytics";
import { extractFeatures } from "../inspire/features";
import type { HookStyle } from "../inspire/types";

export interface BenchmarkInput {
  benchmark: Benchmark;
  snapshots: DailySnapshot[];
  posts: Post[];
}

export interface BenchmarkAccountStats {
  benchmark: Benchmark;
  followers: number;
  followerGrowthPct: number | null;
  postsPerWeek: number;
  avgRate: number | null;
  topType: ContentType | null;
}

export interface SlotStat {
  label: string;
  dow: string;
  hour: number;
  posts: number;
  avgRate: number;
}

export interface HookStat {
  style: HookStyle;
  share: number;
  topShare: number;
  avgRate: number | null;
}

export interface CategoryPatterns {
  days: number;
  accounts: BenchmarkAccountStats[];
  postsPerWeek: number;
  typeStats: ContentTypeStat[];
  bestType: ContentType | null;
  bestSlots: SlotStat[];
  hooks: HookStat[];
  bestHook: HookStyle | null;
  topTags: HashtagStat[];
  ctaShareAll: number;
  ctaShareTop: number;
  topPosts: RankedPost[];
}

export interface MyStats {
  postsPerWeek: number;
  typeStats: ContentTypeStat[];
  avgRate: number | null;
  ctaShare: number;
  hookShares: Partial<Record<HookStyle, number>>;
}

// 동네 이름이 들어간 태그(예: 망원동카페, 강남역네일)는 우리 가게에 그대로 쓸 수 없어 빼고 봅니다
const LOCAL_TAG_RE = /[가-힣]+(동|역|구)(카페|네일|뷰티|맛집)?$/;

const HOOKS: HookStyle[] = ["question", "event", "limited", "new", "emoji", "plain"];

function slotLabel(dow: string, hour: number): { key: string; label: string; hour: number } {
  const band = hour < 11 ? 9 : hour < 14 ? 12 : hour < 17 ? 15 : hour < 21 ? 19 : 21;
  const name = band === 9 ? "아침" : band === 12 ? "점심" : band === 15 ? "오후" : band === 19 ? "저녁" : "밤";
  return { key: `${dow}-${band}`, label: `${dow}요일 ${name}`, hour: band };
}

/** 업종별 추천 계정들의 공통 패턴 */
export function computePatterns(inputs: BenchmarkInput[], days: number): CategoryPatterns {
  const weeks = days / 7;
  const followersBy: Record<string, number> = {};
  for (const i of inputs) followersBy[i.benchmark.username] = latestFollowers(i.snapshots);
  const allPosts = inputs.flatMap((i) => i.posts);

  const accounts: BenchmarkAccountStats[] = inputs.map((i) => {
    const f = followersBy[i.benchmark.username];
    const first = i.snapshots[0]?.followersCount;
    const types = contentTypeStats(i.posts, followersBy).filter((t) => t.count > 0).sort((a, b) => b.count - a.count);
    return {
      benchmark: i.benchmark,
      followers: f,
      followerGrowthPct: first ? ((f - first) / first) * 100 : null,
      postsPerWeek: i.posts.length / weeks,
      avgRate: average(i.posts.map((p) => engagementRate(p, f))),
      topType: types[0]?.contentType ?? null,
    };
  });

  const typeStats = contentTypeStats(allPosts, followersBy);
  const bestType = [...typeStats].filter((t) => t.count >= 3).sort((a, b) => (b.avgEngagementRate ?? 0) - (a.avgEngagementRate ?? 0))[0]?.contentType ?? null;

  const features = allPosts.map((p) => ({ post: p, f: extractFeatures(p, [], followersBy[p.ownerUsername] ?? 0) }));

  const slots = new Map<string, { label: string; dow: string; hour: number; rates: number[] }>();
  for (const { f } of features) {
    const s = slotLabel(f.dow, f.hour);
    const cur = slots.get(s.key) ?? { label: s.label, dow: f.dow, hour: s.hour, rates: [] };
    cur.rates.push(f.engagementRate);
    slots.set(s.key, cur);
  }
  const bestSlots = [...slots.values()]
    .filter((s) => s.rates.length >= 3)
    .map((s) => ({ label: s.label, dow: s.dow, hour: s.hour, posts: s.rates.length, avgRate: average(s.rates) ?? 0 }))
    .sort((a, b) => b.avgRate - a.avgRate)
    .slice(0, 3);

  // 상위 20% 게시물에서 어떤 첫 줄 방식이 많은지
  const sorted = [...features].sort((a, b) => b.f.engagementRate - a.f.engagementRate);
  const top = sorted.slice(0, Math.max(1, Math.ceil(sorted.length * 0.2)));
  const hooks: HookStat[] = HOOKS.map((style) => {
    const all = features.filter((x) => x.f.hookStyle === style);
    return {
      style,
      share: features.length ? all.length / features.length : 0,
      topShare: top.filter((x) => x.f.hookStyle === style).length / top.length,
      avgRate: average(all.map((x) => x.f.engagementRate)),
    };
  }).filter((h) => h.share > 0);
  const bestHook = [...hooks].filter((h) => h.share >= 0.05).sort((a, b) => b.topShare - b.share - (a.topShare - a.share))[0]?.style ?? null;

  const nonLocal = allPosts.map((p) => ({ ...p, caption: p.caption.replace(/#([^\s#]+)/g, (m, t: string) => (LOCAL_TAG_RE.test(t) ? "" : m)) }));
  const topTags = bestHashtags(hashtagStats(nonLocal, followersBy), 10, 3);

  return {
    days,
    accounts,
    postsPerWeek: average(accounts.map((a) => a.postsPerWeek)) ?? 0,
    typeStats,
    bestType,
    bestSlots,
    hooks,
    bestHook,
    topTags,
    ctaShareAll: features.length ? features.filter((x) => x.f.hasCallToAction).length / features.length : 0,
    ctaShareTop: top.length ? top.filter((x) => x.f.hasCallToAction).length / top.length : 0,
    topPosts: topPosts(allPosts, followersBy, 5),
  };
}

export function computeMyStats(posts: MyPost[], followers: number, days: number): MyStats {
  const features = posts.map((p) => extractFeatures(p, [], followers));
  const hookShares: Partial<Record<HookStyle, number>> = {};
  for (const f of features) hookShares[f.hookStyle] = (hookShares[f.hookStyle] ?? 0) + 1 / features.length;
  return {
    postsPerWeek: posts.length / (days / 7),
    typeStats: contentTypeStats(posts, { [posts[0]?.ownerUsername ?? ""]: followers }),
    avgRate: average(features.map((f) => f.engagementRate)),
    ctaShare: features.length ? features.filter((f) => f.hasCallToAction).length / features.length : 0,
    hookShares,
  };
}
