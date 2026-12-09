import type { Category, ContentType, Post } from "../types";
import type { HashtagPost } from "../hashtags";
import { latestFollowers } from "../analytics";
import { addDays, kstDate } from "../dates";
import { getStore } from "../store";
import type { BenchmarkInput } from "../benchmarks/patterns";
import { HIT_MIN_REACTIONS, HIT_MULTIPLIER } from "../benchmarks/patterns";

/** 최근 이 기간 안에 올라온 게시물만 봅니다 (시즌이 바뀌면 공식도 바뀌니까) */
export const HIT_DAYS = 30;
/** 댓글은 좋아요보다 받기 어려워 3배로 셉니다 */
export const COMMENT_WEIGHT = 3;
/** 한 계정에서 잘된 게시물로 인정하는 최대 개수 (한 계정이 공식을 독차지하지 않게) */
export const MAX_PER_ACCOUNT = 3;
/** 엄격한 기준으로 이만큼 안 모이면 평소의 1.5배 이상까지 넓힙니다 */
export const MIN_HITS = 15;
export const MAX_HITS = 60;
const RELAXED_LIFT = 1.5;
const HASHTAG_MIN_REACTIONS = 30;
const HASHTAG_TOP_SHARE = 0.2;

/** 같은 업종에서 "잘된 게시물" 하나 */
export interface HitPost {
  id: string;
  source: "benchmark" | "hashtag";
  category: Category;
  /** "@아이디" 또는 "#해시태그 인기 게시물" */
  ownerLabel: string;
  contentType: ContentType;
  caption: string;
  timestamp: string;
  permalink: string;
  /** 좋아요 + 댓글 */
  reactions: number;
  /** 평소(같은 계정 또는 같은 해시태그의 중앙값) 대비 몇 배 */
  lift: number;
  /** 팔로워 100명 중 반응 (해시태그 게시물은 계정을 몰라 null) */
  per100: number | null;
  /** 엄격한 기준(평소의 3배, 해시태그 상위 20%)을 넘었는지 */
  strict: boolean;
}

const weighted = (likes: number, comments: number) => likes + comments * COMMENT_WEIGHT;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** 추천(벤치마크) 계정 게시물: 그 계정 평소보다 몇 배 반응을 받았는지 */
export function benchmarkCandidates(inputs: BenchmarkInput[], category: Category): HitPost[] {
  const out: HitPost[] = [];
  for (const i of inputs) {
    if (i.posts.length < 3) continue;
    const usual = median(i.posts.map((p) => weighted(p.likeCount, p.commentsCount)));
    if (!usual) continue;
    const followers = latestFollowers(i.snapshots);
    for (const p of i.posts) {
      const reactions = p.likeCount + p.commentsCount;
      const lift = weighted(p.likeCount, p.commentsCount) / usual;
      out.push(toHit(p, category, `@${i.benchmark.username}`, "benchmark", reactions, lift, followers ? (reactions / followers) * 100 : null, lift >= HIT_MULTIPLIER && reactions >= HIT_MIN_REACTIONS));
    }
  }
  return out;
}

function toHit(p: Post, category: Category, ownerLabel: string, source: HitPost["source"], reactions: number, lift: number, per100: number | null, strict: boolean): HitPost {
  return {
    id: p.id,
    source,
    category,
    ownerLabel,
    contentType: p.contentType,
    caption: p.caption,
    timestamp: p.timestamp,
    permalink: p.permalink,
    reactions,
    lift,
    per100,
    strict,
  };
}

/** 해시태그 인기 게시물: 계정 규모를 모르니 같은 해시태그 안에서의 순위로 봅니다 */
export function hashtagCandidates(posts: HashtagPost[]): HitPost[] {
  const byTag = new Map<string, HashtagPost[]>();
  for (const p of posts) {
    if (p.likeCount === null) continue; // 좋아요를 숨긴 게시물은 비교할 수 없어 뺍니다
    byTag.set(p.tag, [...(byTag.get(p.tag) ?? []), p]);
  }
  const best = new Map<string, HitPost>();
  for (const [tag, list] of byTag) {
    if (list.length < 5) continue;
    const scores = list.map((p) => weighted(p.likeCount ?? 0, p.commentsCount));
    const usual = median(scores);
    if (!usual) continue;
    const cut = [...scores].sort((a, b) => b - a)[Math.max(0, Math.ceil(list.length * HASHTAG_TOP_SHARE) - 1)];
    for (const p of list) {
      const w = weighted(p.likeCount ?? 0, p.commentsCount);
      const reactions = (p.likeCount ?? 0) + p.commentsCount;
      const hit: HitPost = {
        id: p.id,
        source: "hashtag",
        category: p.category,
        ownerLabel: `#${tag} 인기 게시물`,
        contentType: p.contentType,
        caption: p.caption,
        timestamp: p.timestamp,
        permalink: p.permalink,
        reactions,
        lift: w / usual,
        per100: null,
        strict: w >= cut && w > usual && reactions >= HASHTAG_MIN_REACTIONS,
      };
      const prev = best.get(p.id);
      if (!prev || prev.lift < hit.lift) best.set(p.id, hit);
    }
  }
  return [...best.values()];
}

/**
 * 후보 중 잘된 게시물 고르기.
 * 엄격한 기준을 넘은 것부터, 모자라면 평소의 1.5배 이상까지 넓힙니다. 한 계정은 최대 3개.
 */
export function selectHits(candidates: HitPost[], opts: { min?: number; max?: number } = {}): HitPost[] {
  const min = opts.min ?? MIN_HITS;
  const max = opts.max ?? MAX_HITS;
  const sorted = [...candidates].sort((a, b) => b.lift - a.lift || b.reactions - a.reactions);
  const perOwner = new Map<string, number>();
  const picked: HitPost[] = [];
  const take = (h: HitPost) => {
    if (picked.length >= max || picked.some((p) => p.id === h.id)) return;
    if (h.source === "benchmark") {
      const n = perOwner.get(h.ownerLabel) ?? 0;
      if (n >= MAX_PER_ACCOUNT) return;
      perOwner.set(h.ownerLabel, n + 1);
    }
    picked.push(h);
  };
  for (const h of sorted) if (h.strict) take(h);
  if (picked.length < min) for (const h of sorted) if (!h.strict && h.lift >= RELAXED_LIFT && h.reactions >= HIT_MIN_REACTIONS) take(h);
  return picked.sort((a, b) => b.lift - a.lift);
}

/** 업종별 잘된 게시물 불러오기 (추천 계정 + 수집해 둔 해시태그 인기 게시물) */
export async function loadHits(category: Category, now = new Date()): Promise<HitPost[]> {
  const store = getStore();
  const sinceDay = addDays(kstDate(now), -HIT_DAYS);
  const sinceIso = new Date(now.getTime() - HIT_DAYS * 86400000).toISOString();
  const list = (await store.listBenchmarks(category)).filter((b) => b.status === "active");
  const inputs: BenchmarkInput[] = await Promise.all(
    list.map(async (benchmark) => ({
      benchmark,
      snapshots: await store.getBenchmarkSnapshots(benchmark.id, sinceDay),
      posts: await store.getBenchmarkPosts(benchmark.id, sinceIso),
    })),
  );
  const tagPosts = await store.getHashtagPosts(category, sinceIso);
  return selectHits([...benchmarkCandidates(inputs, category), ...hashtagCandidates(tagPosts)]);
}

/** "평소의 3.4배" */
export function liftLabel(h: Pick<HitPost, "lift" | "source">): string {
  return `${h.source === "hashtag" ? "같은 해시태그 평소의" : "평소의"} ${h.lift >= 10 ? Math.round(h.lift) : h.lift.toFixed(1)}배`;
}
