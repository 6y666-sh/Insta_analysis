import { cutText } from "../format";
import type { ContentType, MyPost, Post } from "../types";
import { CONTENT_TYPE_LABEL } from "../types";
import type { AccountData } from "../data";
import { average, engagement, engagementRate, followerChange } from "../analytics";
import { addDays, kstDate, kstParts } from "../dates";
import { firstLineOf } from "../inspire/features";
import { eulReul, eunNeun } from "../josa";
import { firstDay, inMonth, lastDay, monthLabel, shiftMonth } from "./months";
import type { BarStat, GrowthEvent, MonthlyAccountRow, MonthlyPostCard, MonthlySummary } from "./types";

export interface MonthlyAnalysis {
  month: string;
  headline: string;
  subline: string;
  rank: number | null;
  summary: MonthlySummary;
  growthEvents: GrowthEvent[];
  followerSeries: { date: string; followers: number }[];
  rows: MonthlyAccountRow[];
  myTypes: BarStat[];
  mySlots: BarStat[];
  myTopPosts: MonthlyPostCard[];
  competitorTopPosts: MonthlyPostCard[];
  /** 제안 목록이 참고할 경쟁 가게 인기 게시물 원본 (캡션 포함, 베끼기 검사용) */
  competitorTopRaw: { card: MonthlyPostCard; caption: string; lift: number }[];
  findings: string[];
  bestType: ContentType | null;
  bestSlotHour: number | null;
  bestDows: string[];
}

const TYPES: ContentType[] = ["reels", "carousel", "photo"];

export const SLOTS: { label: string; from: number; to: number; hour: number }[] = [
  { label: "아침 (11시 전)", from: 0, to: 11, hour: 9 },
  { label: "점심 (11~14시)", from: 11, to: 14, hour: 12 },
  { label: "오후 (14~17시)", from: 14, to: 17, hour: 15 },
  { label: "저녁 (17~21시)", from: 17, to: 21, hour: 19 },
  { label: "밤 (21시 이후)", from: 21, to: 24, hour: 21 },
];

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

function title(caption: string): string {
  const line = firstLineOf(caption);
  return Array.from(line).length > 40 ? `${cutText(line, 40)}…` : line || "(캡션 없음)";
}

/** 하루 단위 팔로워 증감: 날짜 → 전날 대비 증가 수 */
export function dailyGains(snapshots: { date: string; followersCount: number }[]): Map<string, number> {
  const sorted = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const out = new Map<string, number>();
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].date === addDays(sorted[i - 1].date, 1)) out.set(sorted[i].date, sorted[i].followersCount - sorted[i - 1].followersCount);
  }
  return out;
}

/**
 * 팔로워를 늘린 게시물: 올린 다음 날 늘어난 팔로워가 그 달 평소(중앙값)의 1.5배 이상이고 3명 이상 많은 경우.
 * 많아야 6개, 날짜순.
 */
export function findGrowthEvents(posts: Post[], snapshots: { date: string; followersCount: number }[], month: string, max = 6): GrowthEvent[] {
  const gains = dailyGains(snapshots);
  const monthGains = [...gains.entries()].filter(([d]) => d.startsWith(month)).map(([, g]) => g);
  const base = Math.max(0, median(monthGains) ?? 0);
  const candidates = posts
    .filter((p) => inMonth(p.timestamp, month))
    .map((p) => {
      const day = kstDate(new Date(p.timestamp));
      return { p, day, gain: gains.get(addDays(day, 1)) ?? null };
    })
    .filter((c): c is { p: Post; day: string; gain: number } => c.gain !== null && c.gain >= base * 1.5 && c.gain >= base + 3);
  // 같은 날 여러 개를 올렸으면 하나만 (반응이 큰 쪽)
  const byDay = new Map<string, (typeof candidates)[number]>();
  for (const c of candidates) {
    const prev = byDay.get(c.day);
    if (!prev || engagement(c.p) > engagement(prev.p)) byDay.set(c.day, c);
  }
  return [...byDay.values()]
    .sort((a, b) => b.gain - a.gain)
    .slice(0, max)
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((c) => ({ postId: c.p.id, date: c.day, contentType: c.p.contentType, title: title(c.p.caption), permalink: c.p.permalink, gain: c.gain }));
}

function reach(p: MyPost): number | null {
  return p.reach ?? null;
}

export function typeStats(posts: MyPost[]): BarStat[] {
  return TYPES.map((t) => {
    const ps = posts.filter((p) => p.contentType === t);
    return { label: CONTENT_TYPE_LABEL[t], count: ps.length, value: average(ps.map(reach).filter((v): v is number => v !== null)) };
  });
}

export function slotStats(posts: MyPost[]): BarStat[] {
  return SLOTS.map((s) => {
    const ps = posts.filter((p) => {
      const h = kstParts(p.timestamp).hour;
      return h >= s.from && h < s.to;
    });
    return { label: s.label, count: ps.length, value: average(ps.map(reach).filter((v): v is number => v !== null)) };
  });
}

function per100(posts: Post[], followers: number): number | null {
  const r = average(posts.map((p) => engagementRate(p, followers)));
  return r === null ? null : round1(r * 100);
}

function covers(snapshots: { date: string }[], month: string): boolean {
  return snapshots.some((s) => s.date <= firstDay(month));
}

export function analyzeMonth(data: AccountData, month: string): MonthlyAnalysis {
  const prev = shiftMonth(month, -1);
  const start = firstDay(month);
  const end = lastDay(month);
  const followers = data.me.followers;

  // ── 우리 가게
  const fc = followerChange(data.me.snapshots, addDays(start, -1), end);
  const myPosts = data.me.posts.filter((p) => inMonth(p.timestamp, month));
  const hasPrev = covers(data.me.snapshots, prev);
  const prevPosts = hasPrev ? data.me.posts.filter((p) => inMonth(p.timestamp, prev)) : null;
  const sum = (ps: MyPost[], k: "saved") => {
    const v = ps.map((p) => p[k]).filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) : null;
  };
  const avgReach = (ps: MyPost[]) => average(ps.map(reach).filter((v): v is number => v !== null));
  const summary: MonthlySummary = {
    followersStart: fc.start,
    followersEnd: fc.end,
    followerDelta: fc.delta,
    posts: myPosts.length,
    prevPosts: prevPosts ? prevPosts.length : null,
    avgReach: avgReach(myPosts),
    prevAvgReach: prevPosts ? avgReach(prevPosts) : null,
    saved: sum(myPosts, "saved"),
    prevSaved: prevPosts ? sum(prevPosts, "saved") : null,
    reactionsPer100: per100(myPosts, followers),
    prevReactionsPer100: prevPosts ? per100(prevPosts, followers) : null,
  };

  const growthEvents = findGrowthEvents(data.me.posts, data.me.snapshots, month);
  const followerSeries = [...data.me.snapshots]
    .filter((x) => x.date >= addDays(start, -1) && x.date <= end)
    .sort((x, y) => x.date.localeCompare(y.date))
    .map((x) => ({ date: x.date, followers: x.followersCount }));

  // ── 경쟁 가게와 비교
  const rows: MonthlyAccountRow[] = [
    {
      username: data.account.username,
      name: data.account.name ?? data.account.username,
      isMe: true,
      colorSlot: 0,
      followersEnd: fc.end,
      followerDelta: fc.delta,
      growthRate: fc.start && fc.delta !== null ? fc.delta / fc.start : null,
      posts: myPosts.length,
      reels: myPosts.filter((p) => p.contentType === "reels").length,
      reactionsPer100: summary.reactionsPer100,
    },
    ...data.competitors.map((c) => {
      const cf = followerChange(c.snapshots, addDays(start, -1), end);
      const ps = c.posts.filter((p) => inMonth(p.timestamp, month));
      return {
        username: c.competitor.username,
        name: c.competitor.name ?? c.competitor.username,
        isMe: false,
        colorSlot: c.competitor.colorSlot,
        followersEnd: cf.end,
        followerDelta: cf.delta,
        growthRate: cf.start && cf.delta !== null ? cf.delta / cf.start : null,
        posts: ps.length,
        reels: ps.filter((p) => p.contentType === "reels").length,
        reactionsPer100: per100(ps, c.followers),
      };
    }),
  ].sort((a, b) => (b.growthRate ?? -Infinity) - (a.growthRate ?? -Infinity));
  const rank = rows[0].growthRate === null ? null : rows.findIndex((r) => r.isMe) + 1;

  // ── 형식·시간대
  const myTypes = typeStats(myPosts);
  const mySlots = slotStats(myPosts);
  const bestTypeStat = [...myTypes].filter((t) => t.value !== null).sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0];
  const bestType = bestTypeStat ? TYPES[myTypes.indexOf(bestTypeStat)] : null;
  const bestSlotStat = [...mySlots].filter((s) => s.value !== null).sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0];
  const bestSlot = bestSlotStat ? SLOTS[mySlots.indexOf(bestSlotStat)] : null;

  // 반응 좋았던 요일 (내 게시물 기준, 본 사람 평균)
  const dowReach = new Map<string, number[]>();
  for (const p of myPosts) {
    const r = reach(p);
    if (r === null) continue;
    const { dow } = kstParts(p.timestamp);
    dowReach.set(dow, [...(dowReach.get(dow) ?? []), r]);
  }
  const bestDows = [...dowReach.entries()]
    .map(([d, v]) => ({ d, avg: average(v) ?? 0 }))
    .sort((a, b) => b.avg - a.avg)
    .map((x) => x.d)
    .slice(0, 3);

  // ── 잘된 게시물
  const myTopPosts: MonthlyPostCard[] = [...myPosts]
    .sort((a, b) => (reach(b) ?? engagement(b)) - (reach(a) ?? engagement(a)))
    .slice(0, 3)
    .map((p) => {
      const ev = growthEvents.find((e) => e.postId === p.id);
      return {
        id: p.id,
        ownerUsername: p.ownerUsername,
        ownerName: data.account.name ?? data.account.username,
        isMine: true,
        competitorId: null,
        contentType: p.contentType,
        title: title(p.caption),
        timestamp: p.timestamp,
        permalink: p.permalink,
        big: p.reach !== null ? `${fmt(p.reach)}명` : `${fmt(engagement(p))}개`,
        bigLabel: p.reach !== null ? "이 봄" : "좋아요·댓글",
        note: ev ? `다음 날 팔로워 +${ev.gain}명` : p.saved !== null ? `저장 ${fmt(p.saved)}번` : "",
      };
    });

  const competitorTopRaw = data.competitors
    .flatMap((c) => {
      const base = median(c.posts.map(engagement));
      if (!base || c.posts.length < 3) return [];
      return c.posts
        .filter((p) => inMonth(p.timestamp, month))
        .map((p) => ({ c, p, lift: engagement(p) / base }));
    })
    .sort((a, b) => b.lift - a.lift)
    .slice(0, 3)
    .map(({ c, p, lift }) => ({
      lift,
      caption: p.caption,
      card: {
        id: p.id,
        ownerUsername: p.ownerUsername,
        ownerName: c.competitor.name ?? c.competitor.username,
        isMine: false,
        competitorId: c.competitor.id,
        contentType: p.contentType,
        title: title(p.caption),
        timestamp: p.timestamp,
        permalink: p.permalink,
        big: `${round1(lift)}배`,
        bigLabel: "평소보다 좋아요·댓글",
        note: `좋아요 ${fmt(p.likeCount)} · 댓글 ${fmt(p.commentsCount)}`,
      } satisfies MonthlyPostCard,
    }));

  // ── 한 줄 발견 (쉬운 말)
  const findings: string[] = [];
  if (growthEvents.length && fc.delta && fc.delta > 0) {
    const g = growthEvents.reduce((a, e) => a + e.gain, 0);
    findings.push(`늘어난 팔로워 ${fmt(fc.delta)}명 중 ${fmt(g)}명이 게시물 ${growthEvents.length}개를 올린 다음 날 늘었어요.`);
  }
  if (bestTypeStat?.value) {
    const worst = [...myTypes].filter((t) => t.value !== null && t !== bestTypeStat).sort((a, b) => (a.value ?? 0) - (b.value ?? 0))[0];
    findings.push(
      worst?.value
        ? `${eunNeun(bestTypeStat.label)} 1개당 평균 ${fmt(bestTypeStat.value)}명이 봐서, ${worst.label}(${fmt(worst.value)}명)의 ${round1(bestTypeStat.value / worst.value)}배예요.`
        : `${eulReul(bestTypeStat.label)} 1개당 평균 ${fmt(bestTypeStat.value)}명이 봤어요.`,
    );
  }
  if (bestSlotStat?.value) findings.push(`${bestSlotStat.label}에 올린 게시물을 가장 많이 봤어요 (1개당 평균 ${fmt(bestSlotStat.value)}명).`);
  const compPosts = rows.filter((r) => !r.isMe).map((r) => r.posts);
  if (compPosts.length) {
    findings.push(`경쟁 가게는 한 달에 평균 ${round1(average(compPosts) ?? 0)}개를 올렸고, 우리 가게는 ${myPosts.length}개였어요.`);
  }

  const m = monthLabel(month);
  const headline = rank === 1 ? `${m}, 동네 1위` : rank ? `${m}, 동네 ${rank}위` : `${m} 리포트`;
  const subline =
    rank && rows.length > 1
      ? `경쟁 가게 포함 ${rows.length}곳 중 팔로워가 ${rank === 1 ? "가장 많이" : `${rank}번째로 많이`} 늘었어요`
      : fc.delta !== null
        ? `팔로워가 ${fc.delta >= 0 ? `${fmt(fc.delta)}명 늘었어요` : `${fmt(-fc.delta)}명 줄었어요`}`
        : "아직 기록이 부족해요";

  return {
    month,
    headline,
    subline,
    rank,
    summary,
    growthEvents,
    followerSeries,
    rows,
    myTypes,
    mySlots,
    myTopPosts,
    competitorTopPosts: competitorTopRaw.map((x) => x.card),
    competitorTopRaw,
    findings,
    bestType,
    bestSlotHour: bestSlot?.hour ?? null,
    bestDows,
  };
}
