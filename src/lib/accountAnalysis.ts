import type { ContentType, DailySnapshot, Post } from "./types";
import { average, contentTypeStats, engagement, engagementRate, extractHashtags, hashtagStats, type ContentTypeStat, type HashtagStat } from "./analytics";
import { addDays, kstDate, kstParts } from "./dates";

/**
 * 분석할 계정 하나의 공개 지표 분석.
 * Business Discovery로 받을 수 있는 숫자(팔로워 수, 게시물별 좋아요·댓글·릴스 조회수, 올린 시각, 형식, 캡션)만 씁니다.
 */

export const WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"] as const;

export const TIME_SLOTS = [
  { key: "morning", label: "아침 6~11시", from: 6, to: 11 },
  { key: "lunch", label: "점심 11~14시", from: 11, to: 14 },
  { key: "afternoon", label: "오후 14~18시", from: 14, to: 18 },
  { key: "evening", label: "저녁 18~22시", from: 18, to: 22 },
  { key: "night", label: "밤 22~6시", from: 22, to: 30 },
] as const;

export const CAPTION_BUCKETS = [
  { key: "short", label: "짧게 (50자 미만)", max: 50 },
  { key: "medium", label: "보통 (50~200자)", max: 200 },
  { key: "long", label: "길게 (200자 이상)", max: Infinity },
] as const;

/** 요일·시간대·캡션 길이처럼 게시물을 묶어 본 결과 */
export interface GroupStat {
  label: string;
  count: number;
  /** 팔로워 100명 중 반응한 사람 수 (평균) */
  per100: number | null;
}

export interface RankedPost extends Post {
  engagement: number;
  per100: number;
}

export interface AccountAnalysis {
  postsAnalyzed: number;
  /** 분석한 게시물 중 가장 오래된·최근 게시물 시각 */
  periodFrom: string | null;
  periodTo: string | null;
  followers: number;
  /** 최근 30일 팔로워 증감 (등록한 날부터 쌓인 기록 기준, 기록이 하루뿐이면 null) */
  followerDelta30: number | null;
  /** 최근 4주 평균 주당 업로드 수 */
  postsPerWeek: number;
  avgLikes: number | null;
  avgComments: number | null;
  /** 팔로워 100명 중 반응 = (좋아요+댓글) / 팔로워 × 100, 게시물 평균 */
  per100: number | null;
  /** 릴스 평균 조회수 (API가 조회수를 준 릴스만) */
  avgReelViews: number | null;
  mainType: ContentType | null;
  types: ContentTypeStat[];
  weekdays: GroupStat[];
  timeSlots: GroupStat[];
  /** 2개 이상 올린 요일·시간대 중 반응이 가장 좋은 곳 */
  bestWeekday: GroupStat | null;
  bestTimeSlot: GroupStat | null;
  captions: GroupStat[];
  avgCaptionLength: number | null;
  avgHashtags: number | null;
  frequentTags: HashtagStat[];
  topPosts: RankedPost[];
}

function per100Of(post: Post, followers: number): number {
  return engagementRate(post, followers) * 100;
}

function group(posts: Post[], followers: number, labels: readonly string[], keyOf: (p: Post) => number): GroupStat[] {
  return labels.map((label, i) => {
    const ps = posts.filter((p) => keyOf(p) === i);
    return { label, count: ps.length, per100: average(ps.map((p) => per100Of(p, followers))) };
  });
}

function best(stats: GroupStat[], minCount = 2): GroupStat | null {
  const ok = stats.filter((s) => s.count >= minCount && s.per100 !== null);
  if (ok.length < 2) return null; // 비교할 곳이 하나뿐이면 "가장 좋다"고 말하지 않음
  return ok.reduce((a, b) => ((b.per100 ?? 0) > (a.per100 ?? 0) ? b : a));
}

export function weekdayIndex(iso: string): number {
  const dow = kstParts(iso).dow; // 일~토
  return ["월", "화", "수", "목", "금", "토", "일"].indexOf(dow);
}

export function timeSlotIndex(iso: string): number {
  const h = kstParts(iso).hour;
  const hh = h < 6 ? h + 24 : h;
  return TIME_SLOTS.findIndex((s) => hh >= s.from && hh < s.to);
}

/** 캡션 길이 (해시태그 제외, 글자 단위) */
export function captionLength(caption: string): number {
  return Array.from(caption.replace(/#[\p{L}\p{N}_]+/gu, "").replace(/\s+/g, " ").trim()).length;
}

export function captionBucketIndex(caption: string): number {
  const len = captionLength(caption);
  return CAPTION_BUCKETS.findIndex((b) => len < b.max);
}

/** 최근 4주(오늘 포함 28일) 평균 주당 업로드 수 */
export function postsPerWeek(posts: Post[], now: Date): number {
  const since = now.getTime() - 28 * 86400000;
  return posts.filter((p) => new Date(p.timestamp).getTime() >= since).length / 4;
}

export function followerDelta(snapshots: DailySnapshot[], now: Date, days = 30): number | null {
  const since = addDays(kstDate(now), -days);
  const s = snapshots.filter((x) => x.date >= since).sort((a, b) => a.date.localeCompare(b.date));
  if (s.length < 2) return null;
  return s[s.length - 1].followersCount - s[0].followersCount;
}

export function analyzeAccount(input: { posts: Post[]; snapshots: DailySnapshot[]; followers: number; now: Date; topN?: number }): AccountAnalysis {
  const { posts, snapshots, followers, now } = input;
  const owner: Record<string, number> = Object.fromEntries(posts.map((p) => [p.ownerUsername, followers]));
  const types = contentTypeStats(posts, owner);
  const weekdays = group(posts, followers, WEEKDAYS, (p) => weekdayIndex(p.timestamp));
  const timeSlots = group(
    posts,
    followers,
    TIME_SLOTS.map((s) => s.label),
    (p) => timeSlotIndex(p.timestamp),
  );
  const captions = group(
    posts,
    followers,
    CAPTION_BUCKETS.map((b) => b.label),
    (p) => captionBucketIndex(p.caption),
  );
  const reelViews = posts.filter((p) => p.contentType === "reels" && p.viewCount !== null).map((p) => p.viewCount as number);
  const mainType = posts.length ? [...types].sort((a, b) => b.count - a.count)[0].contentType : null;
  const sortedTimes = posts.map((p) => p.timestamp).sort();

  return {
    postsAnalyzed: posts.length,
    periodFrom: sortedTimes[0] ?? null,
    periodTo: sortedTimes[sortedTimes.length - 1] ?? null,
    followers,
    followerDelta30: followerDelta(snapshots, now),
    postsPerWeek: postsPerWeek(posts, now),
    avgLikes: average(posts.map((p) => p.likeCount)),
    avgComments: average(posts.map((p) => p.commentsCount)),
    per100: followers > 0 ? average(posts.map((p) => per100Of(p, followers))) : null,
    avgReelViews: average(reelViews),
    mainType,
    types,
    weekdays,
    timeSlots,
    bestWeekday: best(weekdays),
    bestTimeSlot: best(timeSlots),
    captions,
    avgCaptionLength: average(posts.map((p) => captionLength(p.caption))),
    avgHashtags: average(posts.map((p) => extractHashtags(p.caption).length)),
    frequentTags: hashtagStats(posts, owner).slice(0, 12),
    topPosts: posts
      .map((p) => ({ ...p, engagement: engagement(p), per100: per100Of(p, followers) }))
      .sort((a, b) => b.per100 - a.per100 || b.engagement - a.engagement)
      .slice(0, input.topN ?? 6),
  };
}
