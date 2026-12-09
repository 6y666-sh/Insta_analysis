import type { Account, MyPost, Post, ReportAccountRow, WeeklyReport, WeeklyReportData } from "./types";
import type { AccountData } from "./data";
import { addDays, inWeek, lastCompletedWeekStart, kstMidnight } from "./dates";
import { average, countInWeek, engagementRate, followerChange, topPosts } from "./analytics";
import { buildSuggestionInput } from "./ai/input";
import { generateSuggestions, type SuggestionResult } from "./ai/suggestions";
import { loadAccountData } from "./data";
import { getStore } from "./store";
import { isMockMode } from "./config";

/** 순수 계산: 데이터 + 제안 → 리포트 본문 */
export function buildReportData(data: AccountData, weekStart: string, ai: SuggestionResult): WeeklyReportData {
  const weekEnd = addDays(weekStart, 6);
  const row = (username: string, name: string | null, isMe: boolean, colorSlot: number, posts: Post[], snaps: AccountData["me"]["snapshots"], followers: number): ReportAccountRow => {
    const fc = followerChange(snaps, addDays(weekStart, -1), weekEnd);
    const weekPosts = posts.filter((p) => inWeek(p.timestamp, weekStart));
    return {
      username,
      name,
      isMe,
      colorSlot,
      postsThisWeek: weekPosts.length,
      postsLastWeek: countInWeek(posts, addDays(weekStart, -7)),
      followersStart: fc.start,
      followersEnd: fc.end,
      followerDelta: fc.delta,
      avgEngagementRate: average(weekPosts.map((p) => engagementRate(p, followers))),
    };
  };

  const rows: ReportAccountRow[] = [
    row(data.account.username, data.account.name, true, 0, data.me.posts, data.me.snapshots, data.me.followers),
    ...data.competitors.map((c) => row(c.competitor.username, c.competitor.name, false, c.competitor.colorSlot, c.posts, c.snapshots, c.followers)),
  ];

  const compWeekPosts = data.competitors.flatMap((c) => c.posts).filter((p) => inWeek(p.timestamp, weekStart));
  const best = topPosts(compWeekPosts, data.followersByOwner, 1)[0] ?? null;
  const myWeek = data.me.posts.filter((p) => inWeek(p.timestamp, weekStart));
  const myBest: MyPost | null = [...myWeek].sort((a, b) => (b.reach ?? 0) - (a.reach ?? 0))[0] ?? null;

  const me = rows[0];
  const comps = rows.slice(1);
  const compAvg = comps.length ? comps.reduce((s, r) => s + r.postsThisWeek, 0) / comps.length : 0;
  const headline = comps.length
    ? `경쟁 가게는 평균 ${compAvg.toFixed(1)}회, 사장님은 ${me.postsThisWeek}회 올렸어요` +
      (me.followerDelta !== null ? ` · 팔로워 ${me.followerDelta >= 0 ? "+" : ""}${me.followerDelta}` : "")
    : `이번 주 ${me.postsThisWeek}회 올렸어요. 경쟁 가게를 등록하면 비교해 드려요`;

  return {
    headline,
    rows,
    bestCompetitorPost: best ? { ...best, engagementRate: best.engagementRate } : null,
    myBestPost: myBest,
    suggestions: ai.suggestions,
    suggestionSource: ai.source,
  };
}

/** 특정 주 리포트 생성·저장. 리포트는 해당 주 다음 월요일 기준 데이터로 계산합니다. */
export async function generateWeeklyReport(account: Account, weekStart: string): Promise<WeeklyReport> {
  const until = kstMidnight(addDays(weekStart, 7));
  const data = await loadAccountData(account, 35, until);
  const fourWeeks = await loadAccountData(account, 28, until);
  const ai = await generateSuggestions(buildSuggestionInput(fourWeeks));
  const report: WeeklyReport = { weekStart, generatedAt: new Date().toISOString(), data: buildReportData(data, weekStart, ai) };
  await getStore().saveReport(account.id, report);
  return report;
}

/**
 * 지난주 리포트가 없으면 만들어 둡니다 (월요일 크론이 놓쳤을 때의 안전장치).
 * 목업 모드에서는 "지난 리포트 보관" 화면을 볼 수 있게 4주치를 채웁니다.
 */
export async function ensureLatestReport(account: Account, now = new Date()): Promise<WeeklyReport> {
  const store = getStore();
  const latest = lastCompletedWeekStart(now);
  const weeks = isMockMode() ? [3, 2, 1, 0].map((i) => addDays(latest, -7 * i)) : [latest];
  let report: WeeklyReport | null = null;
  for (const ws of weeks) {
    report = (await store.getReport(account.id, ws)) ?? (await generateWeeklyReport(account, ws));
  }
  return report!;
}
