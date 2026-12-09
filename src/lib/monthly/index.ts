import type { Account } from "../types";
import { getStore } from "../store";
import { loadAccountData } from "../data";
import { extractHashtags } from "../analytics";
import { addDays, kstMidnight } from "../dates";
import { firstLineOf } from "../inspire/features";
import { analyzeMonth } from "./analyze";
import { generateContentPlan } from "./plan";
import { generateDraft, type DraftContext } from "./draft";
import { lastCompletedMonth, lastDay, shiftMonth } from "./months";
import type { ContentDraft, MonthlyReport } from "./types";

/** 리포트 달 + 그 전달까지 비교하려고 약 70일을 불러옵니다 */
const LOOKBACK_DAYS = 70;

async function load(account: Account, month: string) {
  const until = kstMidnight(addDays(lastDay(month), 1));
  return loadAccountData(account, LOOKBACK_DAYS, until);
}

/** 월간 리포트 = 우리 가게 분석 + 경쟁 가게 분석 + 다음 달 제안 콘텐츠 목록 */
export async function generateMonthlyReport(account: Account, month: string): Promise<MonthlyReport> {
  const data = await load(account, month);
  const a = analyzeMonth(data, month);
  const planMonth = shiftMonth(month, 1);
  const { plan, source } = await generateContentPlan(a, account.category, planMonth, account.name ?? account.username);
  const report: MonthlyReport = {
    month,
    generatedAt: new Date().toISOString(),
    data: {
      month,
      planMonth,
      headline: a.headline,
      subline: a.subline,
      rank: a.rank,
      summary: a.summary,
      growthEvents: a.growthEvents,
      followerSeries: a.followerSeries,
      rows: a.rows,
      myTypes: a.myTypes,
      mySlots: a.mySlots,
      myTopPosts: a.myTopPosts,
      competitorTopPosts: a.competitorTopPosts,
      findings: a.findings,
      plan,
      planSource: source,
      drafts: {},
    },
  };
  await getStore().saveMonthlyReport(account.id, report);
  return report;
}

/** 지난달 리포트가 없으면 만듭니다 (화면을 처음 열 때, 목업 모드 체험용) */
export async function ensureLatestMonthlyReport(account: Account, now = new Date()): Promise<void> {
  const month = lastCompletedMonth(now);
  if (!(await getStore().getMonthlyReport(account.id, month))) await generateMonthlyReport(account, month);
}

async function draftContext(account: Account, month: string): Promise<DraftContext> {
  const data = await load(account, month);
  const counts = new Map<string, number>();
  for (const p of data.me.posts) for (const t of extractHashtags(p.caption)) counts.set(t, (counts.get(t) ?? 0) + 1);
  return {
    category: account.category,
    storeName: account.name ?? account.username,
    myTags: [...counts.entries()].sort((x, y) => y[1] - x[1]).map(([t]) => t).slice(0, 8),
    myFirstLines: data.me.posts.slice(0, 5).map((p) => firstLineOf(p.caption)).filter(Boolean),
  };
}

/**
 * 제안 목록 → 게시물 초안.
 * 결과는 리포트에 함께 저장해 다시 열어도 남아 있습니다.
 */
export async function createDrafts(account: Account, month: string, itemIds?: string[]): Promise<Record<string, ContentDraft>> {
  const store = getStore();
  const report = await store.getMonthlyReport(account.id, month);
  if (!report) throw new Error("리포트를 찾지 못했어요.");
  // 번호를 주면 그 게시물을 (다시) 만들고, 안 주면 아직 안 만든 것만
  const targets = report.data.plan.filter((p) => (itemIds ? itemIds.includes(p.id) : !report.data.drafts[p.id]));
  if (targets.length === 0) return report.data.drafts;
  const ctx = await draftContext(account, month);
  const made = await Promise.all(targets.map((item) => generateDraft(item, ctx)));
  // 동시에 다른 요청이 저장했을 수 있으니 다시 읽고 합칩니다
  const latest = (await store.getMonthlyReport(account.id, month)) ?? report;
  const drafts = { ...latest.data.drafts, ...Object.fromEntries(made.map((d) => [d.itemId, d])) };
  await store.saveMonthlyReport(account.id, { ...latest, data: { ...latest.data, drafts } });
  return drafts;
}

export { lastCompletedMonth } from "./months";
