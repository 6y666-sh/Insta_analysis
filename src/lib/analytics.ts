import type { ContentType, DailySnapshot, MyPost, Post } from "./types";
import { addDays, inWeek } from "./dates";

export function engagement(post: Post): number {
  return post.likeCount + post.commentsCount;
}

/** 팔로워 대비 참여율 = (좋아요 + 댓글) / 팔로워 수 */
export function engagementRate(post: Post, followers: number): number {
  if (followers <= 0) return 0;
  return engagement(post) / followers;
}

export function postsSince(posts: Post[], sinceIso: string): Post[] {
  const t = new Date(sinceIso).getTime();
  return posts.filter((p) => new Date(p.timestamp).getTime() >= t);
}

export function countInWeek(posts: Post[], weekStart: string): number {
  return posts.filter((p) => inWeek(p.timestamp, weekStart)).length;
}

/** 최근 n주(현재 주 제외) 주간 업로드 수 목록, 오래된 주부터 */
export function weeklyPostCounts(posts: Post[], currentWeekStart: string, weeks: number): { weekStart: string; count: number }[] {
  const out: { weekStart: string; count: number }[] = [];
  for (let i = weeks; i >= 1; i--) {
    const ws = addDays(currentWeekStart, -7 * i);
    out.push({ weekStart: ws, count: countInWeek(posts, ws) });
  }
  return out;
}

export function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export interface RankedPost extends Post {
  engagement: number;
  engagementRate: number;
}

/** 인기 게시물 TOP N — 팔로워 대비 참여율 기준, 동률이면 참여 수 */
export function topPosts(posts: Post[], followersByOwner: Record<string, number>, n = 10): RankedPost[] {
  return posts
    .map((p) => ({ ...p, engagement: engagement(p), engagementRate: engagementRate(p, followersByOwner[p.ownerUsername] ?? 0) }))
    .sort((a, b) => b.engagementRate - a.engagementRate || b.engagement - a.engagement)
    .slice(0, n);
}

/** 인기 게시물 정렬 기준: 많이 반응한 글 / 평소보다 잘된 글 */
export type TopPostMode = "reach" | "lift";

export interface ScoredPost extends RankedPost {
  /** 그 계정의 같은 기간 게시물 평균 반응(좋아요+댓글) */
  ownerAvgEngagement: number;
  /** 평소 대비 몇 배인지. 평균이 0이면 null */
  lift: number | null;
}

/**
 * 인기 게시물 TOP N (계정 규모 상관없이 고르는 두 가지 방식)
 * - reach: 좋아요+댓글 합계가 큰 순
 * - lift: 그 계정의 평소(같은 기간 게시물 평균) 반응 대비 몇 배인지 순.
 *   비교할 글이 너무 적으면 "평소"를 알 수 없으니 계정 게시물이 minPosts개 미만이면 뺍니다.
 */
export function rankPosts(
  posts: Post[],
  followersByOwner: Record<string, number>,
  mode: TopPostMode,
  n = 10,
  minPosts = 3,
): ScoredPost[] {
  const byOwner = new Map<string, { sum: number; count: number }>();
  for (const p of posts) {
    const s = byOwner.get(p.ownerUsername) ?? { sum: 0, count: 0 };
    s.sum += engagement(p);
    s.count += 1;
    byOwner.set(p.ownerUsername, s);
  }
  const scored = posts.map((p): ScoredPost => {
    const s = byOwner.get(p.ownerUsername)!;
    const avg = s.sum / s.count;
    const e = engagement(p);
    return {
      ...p,
      engagement: e,
      engagementRate: engagementRate(p, followersByOwner[p.ownerUsername] ?? 0),
      ownerAvgEngagement: avg,
      lift: avg > 0 ? e / avg : null,
    };
  });
  if (mode === "reach") return scored.sort((a, b) => b.engagement - a.engagement).slice(0, n);
  return scored
    .filter((p) => p.lift !== null && byOwner.get(p.ownerUsername)!.count >= minPosts)
    .sort((a, b) => b.lift! - a.lift! || b.engagement - a.engagement)
    .slice(0, n);
}

const HASHTAG_RE = /#([\p{L}\p{N}_]+)/gu;

export function extractHashtags(caption: string): string[] {
  const tags = new Set<string>();
  for (const m of caption.matchAll(HASHTAG_RE)) tags.add(m[1].toLowerCase());
  return [...tags];
}

export interface HashtagStat {
  tag: string;
  uses: number;
  accounts: number;
  avgEngagementRate: number;
}

/** 해시태그별 사용 횟수와 평균 참여율 */
export function hashtagStats(posts: Post[], followersByOwner: Record<string, number>): HashtagStat[] {
  const acc = new Map<string, { uses: number; owners: Set<string>; rateSum: number }>();
  for (const p of posts) {
    const rate = engagementRate(p, followersByOwner[p.ownerUsername] ?? 0);
    for (const tag of extractHashtags(p.caption)) {
      const s = acc.get(tag) ?? { uses: 0, owners: new Set(), rateSum: 0 };
      s.uses += 1;
      s.owners.add(p.ownerUsername);
      s.rateSum += rate;
      acc.set(tag, s);
    }
  }
  return [...acc.entries()]
    .map(([tag, s]) => ({ tag, uses: s.uses, accounts: s.owners.size, avgEngagementRate: s.rateSum / s.uses }))
    .sort((a, b) => b.uses - a.uses || b.avgEngagementRate - a.avgEngagementRate);
}

/** 반응 좋은 태그 — 2회 이상 쓰인 태그 중 평균 참여율 순 */
export function bestHashtags(stats: HashtagStat[], n = 10, minUses = 2): HashtagStat[] {
  return stats
    .filter((s) => s.uses >= minUses)
    .sort((a, b) => b.avgEngagementRate - a.avgEngagementRate)
    .slice(0, n);
}

export interface ContentTypeStat {
  contentType: ContentType;
  count: number;
  share: number;
  avgEngagement: number | null;
  avgEngagementRate: number | null;
}

const TYPES: ContentType[] = ["photo", "reels", "carousel"];

/** 콘텐츠 유형(사진·릴스·캐러셀)별 게시 수와 평균 반응 */
export function contentTypeStats(posts: Post[], followersByOwner: Record<string, number>): ContentTypeStat[] {
  return TYPES.map((t) => {
    const ps = posts.filter((p) => p.contentType === t);
    return {
      contentType: t,
      count: ps.length,
      share: posts.length ? ps.length / posts.length : 0,
      avgEngagement: average(ps.map(engagement)),
      avgEngagementRate: average(ps.map((p) => engagementRate(p, followersByOwner[p.ownerUsername] ?? 0))),
    };
  });
}

/** 기간 시작·끝 팔로워 수 (스냅샷 기준) */
export function followerChange(snapshots: DailySnapshot[], startDay: string, endDay: string) {
  const inRange = snapshots.filter((s) => s.date >= startDay && s.date <= endDay).sort((a, b) => a.date.localeCompare(b.date));
  if (inRange.length === 0) return { start: null, end: null, delta: null };
  const start = inRange[0].followersCount;
  const end = inRange[inRange.length - 1].followersCount;
  return { start, end, delta: end - start };
}

export function latestFollowers(snapshots: DailySnapshot[]): number {
  if (snapshots.length === 0) return 0;
  return [...snapshots].sort((a, b) => a.date.localeCompare(b.date))[snapshots.length - 1].followersCount;
}

export interface MyPerformanceSummary {
  posts: number;
  avgReach: number | null;
  avgViews: number | null;
  avgSaved: number | null;
  avgShares: number | null;
}

export function myPerformanceSummary(posts: MyPost[]): MyPerformanceSummary {
  const vals = (k: "reach" | "views" | "saved" | "shares") =>
    posts.map((p) => p[k]).filter((v): v is number => v !== null);
  return {
    posts: posts.length,
    avgReach: average(vals("reach")),
    avgViews: average(vals("views")),
    avgSaved: average(vals("saved")),
    avgShares: average(vals("shares")),
  };
}

export function sinceDaysIso(now: Date, days: number): string {
  return new Date(now.getTime() - days * 86400000).toISOString();
}

