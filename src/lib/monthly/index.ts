import type { Account } from "../types";
import { getStore } from "../store";
import { loadAccountData } from "../data";
import { extractHashtags } from "../analytics";
import { addDays, kstMidnight } from "../dates";
import { firstLineOf } from "../inspire/features";
import { loadHits, liftLabel, type HitPost } from "../hits";
import { getFormulaSet, type Formula } from "../formulas";
import { cutText } from "../format";
import { classifyTopic, TOPICS } from "../formulas/topics";
import { analyzeMonth, type MonthlyAnalysis } from "./analyze";
import { generateContentPlan, type PlanContext } from "./plan";
import { generateDraft, type DraftContext } from "./draft";
import { lastCompletedMonth, lastDay, shiftMonth } from "./months";
import type { ContentDraft, ContentPlanItem, HitCard, MonthlyReport } from "./types";

/** 리포트 달 + 그 전달까지 비교하려고 약 70일을 불러옵니다 */
const LOOKBACK_DAYS = 70;
const HIT_CARDS = 8;
const FORMULA_CARDS = 6;

async function load(account: Account, month: string) {
  const until = kstMidnight(addDays(lastDay(month), 1));
  return loadAccountData(account, LOOKBACK_DAYS, until);
}

export function toHitCard(h: HitPost): HitCard {
  return {
    id: h.id,
    source: h.source,
    ownerLabel: h.ownerLabel,
    contentType: h.contentType,
    title: cutText(firstLineOf(h.caption), 40) || "(캡션 없음)",
    topicLabel: TOPICS[classifyTopic(h.caption)].label,
    permalink: h.permalink,
    timestamp: h.timestamp,
    reactions: h.reactions,
    liftText: liftLabel(h),
    per100: h.per100 === null ? null : Math.round(h.per100 * 10) / 10,
  };
}

/** 계획에 쓴 공식을 먼저, 모자라면 강한 공식으로 채워 보여 줍니다 */
function formulasForReport(plan: ContentPlanItem[], all: Formula[]): Formula[] {
  const usedIds = [...new Set(plan.map((p) => p.formulaId).filter((x): x is string => !!x))];
  const used = usedIds.map((id) => all.find((f) => f.id === id)).filter((f): f is Formula => !!f);
  const rest = all.filter((f) => !usedIds.includes(f.id) && !f.weak);
  return [...used, ...rest].slice(0, FORMULA_CARDS);
}

async function planContext(account: Account, planMonth: string, a: MonthlyAnalysis, formulas: Formula[]): Promise<PlanContext> {
  const store = getStore();
  const [profile, input] = await Promise.all([store.getStoreProfile(account.id), store.getMonthlyInput(account.id, planMonth)]);
  return {
    category: account.category,
    planMonth,
    storeName: profile?.storeName || account.name || account.username,
    profile,
    input,
    formulas,
    fallbackHour: a.bestSlotHour,
    preferredDows: a.bestDows,
  };
}

/**
 * 월간 리포트 (v2)
 * 같은 업종 잘된 게시물 → 이번 주 공식 → 사장님 가게 정보로 다음 달 게시물 12개.
 * 우리 가게 지난달 성과는 "확인" 용도로 뒤에 붙입니다.
 */
export async function generateMonthlyReport(account: Account, month: string, now = new Date()): Promise<MonthlyReport> {
  const data = await load(account, month);
  const a = analyzeMonth(data, month);
  const planMonth = shiftMonth(month, 1);
  const hits = await loadHits(account.category, now);
  const set = await getFormulaSet(account.category, now, hits);
  const ctx = await planContext(account, planMonth, a, set.formulas);
  const { plan, source } = await generateContentPlan(ctx);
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
      hits: hits.slice(0, HIT_CARDS).map(toHitCard),
      hitsTotal: hits.length,
      formulas: formulasForReport(plan, set.formulas),
      usedProfile: !!ctx.profile,
      usedInput: ctx.input,
    },
  };
  await getStore().saveMonthlyReport(account.id, report);
  return report;
}

/** 지난달 리포트가 없으면 만듭니다 (화면을 처음 열 때, 목업 모드 체험용) */
export async function ensureLatestMonthlyReport(account: Account, now = new Date()): Promise<void> {
  const month = lastCompletedMonth(now);
  if (!(await getStore().getMonthlyReport(account.id, month))) await generateMonthlyReport(account, month, now);
}

/**
 * 사장님이 가게 정보·이번 달 정보를 바꾼 뒤 계획만 다시 만들기.
 * 날짜·형식·주제·공식이 그대로인 게시물은 만들어 둔 초안을 남깁니다.
 */
export async function replan(account: Account, month: string, now = new Date(), { keepDrafts = true } = {}): Promise<void> {
  const store = getStore();
  const report = await store.getMonthlyReport(account.id, month);
  if (!report) {
    await generateMonthlyReport(account, month, now);
    return;
  }
  const data = await load(account, month);
  const a = analyzeMonth(data, month);
  const set = await getFormulaSet(account.category, now);
  const ctx = await planContext(account, report.data.planMonth, a, set.formulas);
  const { plan, source } = await generateContentPlan(ctx);
  const sameKey = (p: ContentPlanItem) => `${p.date}|${p.contentType}|${p.topic}|${p.formulaId ?? ""}`;
  const oldByKey = new Map(report.data.plan.map((p) => [sameKey(p), p.id]));
  const drafts: Record<string, ContentDraft> = {};
  for (const p of plan) {
    const oldId = oldByKey.get(sameKey(p));
    const d = oldId && keepDrafts ? report.data.drafts[oldId] : undefined;
    if (d) drafts[p.id] = { ...d, itemId: p.id };
  }
  await store.saveMonthlyReport(account.id, {
    ...report,
    data: {
      ...report.data,
      plan,
      planSource: source,
      drafts,
      formulas: formulasForReport(plan, set.formulas),
      usedProfile: !!ctx.profile,
      usedInput: ctx.input,
    },
  });
}

export async function draftContext(account: Account, month: string): Promise<DraftContext> {
  const data = await load(account, month);
  const profile = await getStore().getStoreProfile(account.id);
  const counts = new Map<string, number>();
  for (const p of data.me.posts) for (const t of extractHashtags(p.caption)) counts.set(t, (counts.get(t) ?? 0) + 1);
  return {
    category: account.category,
    storeName: profile?.storeName || account.name || account.username,
    myTags: [...counts.entries()].sort((x, y) => y[1] - x[1]).map(([t]) => t).slice(0, 8),
    myFirstLines: data.me.posts.slice(0, 5).map((p) => firstLineOf(p.caption)).filter(Boolean),
    profile,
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
