import type { Account, Category, ContentType } from "../types";
import { isMockMode } from "../config";
import { getStore } from "../store";
import { loadHits, liftLabel, type HitPost } from "../hits";
import { addDays, kstDate, kstMidnight, weekStartOf } from "../dates";
import { cutText } from "../format";
import { firstLineOf } from "../inspire/features";
import { TOPICS } from "../formulas/topics";
import { fillMenu } from "../formulas";
import { KINDS, STORY_IDEAS, classifyKind, kindAllowed, kindsOf, type KindDef, type KindId } from "../kinds";
import type { MonthlyInput, StoreProfile } from "../profile/types";
import { generateDraft, ruleDraft } from "../monthly/draft";
import { draftContext } from "../monthly/index";
import type { ContentPlanItem, PlanRef } from "../monthly/types";
import type { KindTrend, WeeklyPlan, WeeklyRec } from "./types";

export type { KindTrend, WeeklyPlan, WeeklyRec } from "./types";

/** 주당 추천 수 (기본 3개 = 한 달 12개) */
export const DEFAULT_PER_WEEK = 3;
/** 이 기간 안에 추천한 종류는 다시 넣지 않아요 */
export const NO_REPEAT_WEEKS = 2;
/** 이 기간 넘게 안 해 본 종류가 "새로 시도" 후보 */
export const TRY_AFTER_WEEKS = 5;
/** 달력에 미리 채워 두는 주 수 (이번 주 다음부터) */
export const AHEAD_WEEKS = 5;
const TREND_DAYS = 7;
const MIN_RECENT_HITS = 5;

/** 잘된 게시물 → 이번 주 뜨는 종류 순위. 지난 7일 게시물이 적으면 30일 전체로 */
export function kindTrends(hits: HitPost[], category: Category, now: Date): { trends: KindTrend[]; windowDays: number } {
  const since = now.getTime() - TREND_DAYS * 86400000;
  const recent = hits.filter((h) => Date.parse(h.timestamp) >= since);
  const use = recent.length >= MIN_RECENT_HITS ? recent : hits;
  const groups = new Map<KindId, HitPost[]>();
  for (const h of use) {
    const k = classifyKind(h.caption, h.contentType, category);
    groups.set(k, [...(groups.get(k) ?? []), h]);
  }
  const trends = [...groups.entries()]
    .map(([kindId, list]) => {
      const avgLift = list.reduce((s, h) => s + h.lift, 0) / list.length;
      return { kindId, count: list.length, avgLift, score: avgLift * Math.log2(list.length + 1) };
    })
    .sort((a, b) => b.score - a.score);
  return { trends, windowDays: use === recent ? TREND_DAYS : 30 };
}

/** 주당 개수 → 형식 순서. 영상을 못 찍으면 릴스 대신 사진 형식 */
export function formatsFor(perWeek: number, canVideo: boolean): ContentType[] {
  const base: ContentType[] = ["reels", "carousel", "photo", "reels", "carousel", "photo"];
  const alt: ContentType[] = ["carousel", "photo", "carousel", "photo", "carousel", "photo"];
  return (canVideo ? base : alt).slice(0, Math.max(1, Math.min(perWeek, base.length)));
}

export interface PickContext {
  weekStart: string;
  category: Category;
  trends: KindTrend[];
  hits: HitPost[];
  /** 최근 2주 추천한 종류 */
  recentKinds: KindId[];
  /** 최근 5주 추천한 종류 */
  olderKinds: KindId[];
  profile: StoreProfile | null;
  input: MonthlyInput | null;
  /** 이미 추천에 넣은 신메뉴·행사 */
  usedInputs: string[];
  perWeek?: number;
}

/** 같은 주에는 늘 같은 결과가 나오게 (주 시작일로 만든 숫자) */
function weekSeed(weekStart: string): number {
  return [...weekStart].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 100000, 7);
}

function refsFor(kindId: KindId, hits: HitPost[], category: Category): PlanRef[] {
  return hits
    .filter((h) => classifyKind(h.caption, h.contentType, category) === kindId)
    .sort((a, b) => b.lift - a.lift)
    .slice(0, 2)
    .map((h) => ({ label: `${h.ownerLabel} · ${cutText(firstLineOf(h.caption), 30)}`, permalink: h.permalink, caption: h.caption, liftText: liftLabel(h) }));
}

const liftText = (x: number) => (x >= 10 ? Math.round(x).toString() : x.toFixed(1));

/** 이번 주 추천 고르기: 형식·종류가 겹치지 않게, 최근 2주와 다르게, 뜨는 종류 우선 + 새로 시도 1개 */
export function pickWeekly(ctx: PickContext): WeeklyRec[] {
  const perWeek = ctx.perWeek ?? ctx.profile?.postsPerWeek ?? DEFAULT_PER_WEEK;
  const canShoot = ctx.profile?.canShoot ?? null;
  const formats = formatsFor(perWeek, canShoot?.video ?? true);
  const seed = weekSeed(ctx.weekStart);
  const chosen = new Set<KindId>();
  const score = new Map(ctx.trends.map((t) => [t.kindId, t]));
  const eligible = (format: ContentType, allowRecent = false) =>
    kindsOf(format).filter((k) => kindAllowed(k, ctx.category, canShoot) && !chosen.has(k.id) && (allowRecent || !ctx.recentKinds.includes(k.id)));
  const menus = ctx.profile?.menus.map((m) => m.name) ?? [];
  const menuAt = (i: number) => (menus.length ? menus[(seed + i) % menus.length] : undefined);

  const recs: (WeeklyRec | null)[] = formats.map(() => null);
  const make = (i: number, k: KindDef, slot: WeeklyRec["slot"], reason: string, menu?: string): WeeklyRec => {
    chosen.add(k.id);
    return { id: `${ctx.weekStart}-${i + 1}`, kindId: k.id, format: k.format, menu: menu ?? menuAt(i), slot, reason, refs: refsFor(k.id, ctx.hits, ctx.category) };
  };

  // 1) 사장님 입력: 행사 먼저, 없으면 신메뉴 (한 주에 하나)
  const event = ctx.input?.events.find((e) => !ctx.usedInputs.includes(e));
  const newMenu = ctx.input?.newMenus.find((m) => !ctx.usedInputs.includes(m));
  const inputKinds: [KindId, string, string][] = event
    ? [["c_event", event, `입력하신 행사라서 이번 주에 넣었어요.`]]
    : newMenu
      ? [["p_newclose", newMenu, `입력하신 신메뉴라서 이번 주에 넣었어요.`], ["c_newmenus", newMenu, `입력하신 신메뉴라서 이번 주에 넣었어요.`]]
      : [];
  for (const [kid, value, reason] of inputKinds) {
    const k = KINDS[kid];
    const i = formats.findIndex((f, j) => f === k.format && !recs[j]);
    if (i < 0 || !kindAllowed(k, ctx.category, canShoot) || chosen.has(kid)) continue;
    recs[i] = { ...make(i, k, "input", reason, kid === "c_event" ? undefined : value), input: value };
    if (kid === "c_event") recs[i]!.menu = undefined;
    break;
  }

  // 2) 마지막 빈자리는 "새로 시도" (3개 이상일 때), 나머지는 이번 주 뜨는 종류
  const open = formats.map((_, i) => i).filter((i) => !recs[i]);
  const tryIndex = perWeek >= 3 && open.length ? open[open.length - 1] : -1;
  for (const i of open) {
    if (i === tryIndex) continue;
    const list = eligible(formats[i]);
    const best = [...list].sort((a, b) => (score.get(b.id)?.score ?? 0) - (score.get(a.id)?.score ?? 0))[0] ?? eligible(formats[i], true)[0];
    if (!best) continue;
    const t = score.get(best.id);
    recs[i] = t
      ? make(i, best, "trend", `이번 주 같은 업종에서 잘된 게시물 ${t.count}개가 이 종류예요 (평균 평소의 ${liftText(t.avgLift)}배).`)
      : make(i, best, "try", "같은 업종 자료가 아직 적어서, 최근에 안 해 본 종류로 골랐어요.");
  }
  if (tryIndex >= 0) {
    const list = eligible(formats[tryIndex]);
    const fresh = list.filter((k) => !ctx.olderKinds.includes(k.id));
    const pool = fresh.length ? fresh : list.length ? list : eligible(formats[tryIndex], true);
    if (pool.length) {
      const k = pool[seed % pool.length];
      recs[tryIndex] = make(tryIndex, k, "try", fresh.length ? "한 달 넘게 안 해 본 종류라 새로 시도해 봐요." : "최근 2주와 겹치지 않는 종류로 골랐어요.");
    }
  }
  return recs.filter((r): r is WeeklyRec => !!r);
}

/** "다른 걸로 바꾸기": 같은 형식에서 이번 주·최근 2주에 없는 다른 종류로 */
export function swapPick(plan: WeeklyPlan, recId: string, ctx: Omit<PickContext, "weekStart" | "trends" | "usedInputs">): WeeklyRec | null {
  const rec = plan.recs.find((r) => r.id === recId);
  if (!rec) return null;
  const taken = new Set(plan.recs.map((r) => r.kindId));
  const score = new Map(plan.trends.map((t) => [t.kindId, t]));
  const list = kindsOf(rec.format)
    .filter((k) => kindAllowed(k, ctx.category, ctx.profile?.canShoot ?? null) && !taken.has(k.id))
    .sort((a, b) => Number(ctx.recentKinds.includes(a.id)) - Number(ctx.recentKinds.includes(b.id)) || (score.get(b.id)?.score ?? 0) - (score.get(a.id)?.score ?? 0));
  const k = list[0];
  if (!k) return null;
  const t = score.get(k.id);
  return {
    id: `${recId}-${k.id}`,
    kindId: k.id,
    format: k.format,
    menu: rec.menu,
    slot: t ? "trend" : "try",
    reason: t ? `바꿔 드린 종류예요. 이번 주 잘된 게시물 ${t.count}개 (평균 평소의 ${liftText(t.avgLift)}배).` : "바꿔 드린 종류예요. 최근에 안 해 본 것으로 골랐어요.",
    refs: refsFor(k.id, ctx.hits, ctx.category),
  };
}

/** 추천 → 초안 만들기용 계획 항목 (기존 캡션 규칙·AI 초안을 그대로 씀) */
export function recToPlanItem(rec: WeeklyRec, weekStart: string): ContentPlanItem {
  const eventName = rec.kindId === "c_event" ? rec.input : undefined;
  const k = KINDS[rec.kindId];
  const menu = rec.menu ?? "";
  const topic =
    k.id === "c_event" ? `${eventName ?? "이번 행사"} 안내`
    : k.id === "p_notice" ? "이번 주 공지"
    : k.id === "c_menuboard" ? "메뉴판"
    : k.id === "c_faq" ? "자주 묻는 질문"
    : k.id === "r_qna" ? "자주 받는 질문"
    : k.id === "c_tips" ? `${menu || "우리 가게"} 꿀팁`
    : `${menu ? `${menu} ` : ""}${k.label}`;
  return {
    id: rec.id,
    date: weekStart,
    time: "19:00",
    contentType: rec.format,
    topic,
    goal: k.goal,
    reason: rec.reason,
    formulaId: `${k.topic}-${rec.format}`,
    formulaName: k.label,
    menu: rec.menu,
    steps: TOPICS[k.topic].steps[rec.format].map((s) => fillMenu(s, menu || "대표 메뉴")),
    refs: rec.refs,
  };
}

function monthOf(day: string) {
  return day.slice(0, 7);
}

/** 형식별로 올리기 좋은 요일 (월요일부터 0~6): 카드뉴스는 화요일, 릴스는 금요일 저녁, 사진 1장은 일요일 */
const DAY_PREF: Record<ContentType, number[]> = {
  carousel: [1, 3, 5, 0, 2, 4, 6],
  reels: [4, 2, 0, 5, 3, 6, 1],
  photo: [6, 5, 3, 0, 1, 2, 4],
};
const TIME_OF: Record<ContentType, string> = { carousel: "12:00", reels: "19:00", photo: "11:00" };

/** 추천마다 올릴 날짜·시각 정하기: 형식별 좋은 요일에서 쉬는 날과 겹치는 날을 피해요 */
export function scheduleRecs(recs: WeeklyRec[], weekStart: string, closed: Set<string> = new Set()): WeeklyRec[] {
  const taken = new Set<string>();
  return recs.map((r) => {
    if (r.date) {
      taken.add(r.date);
      return r;
    }
    const days = DAY_PREF[r.format].map((o) => addDays(weekStart, o));
    const date = days.find((d) => !taken.has(d) && !closed.has(d)) ?? days.find((d) => !taken.has(d)) ?? days[0];
    taken.add(date);
    return { ...r, date, time: r.time ?? TIME_OF[r.format] };
  });
}

/** 예전에 만든 추천(날짜 없음)도 달력에 놓을 수 있게 */
export function datedRecs(plan: WeeklyPlan): (WeeklyRec & { date: string; time: string })[] {
  return scheduleRecs(plan.recs, plan.weekStart).map((r) => ({ ...r, date: r.date!, time: r.time ?? TIME_OF[r.format] }));
}

/** 그 주에 걸친 달들의 쉬는 날 → YYYY-MM-DD */
async function closedDaysOf(accountId: string, weekStart: string): Promise<Set<string>> {
  const months = [...new Set([monthOf(weekStart), monthOf(addDays(weekStart, 6))])];
  const inputs = await Promise.all(months.map((m) => getStore().getMonthlyInput(accountId, m)));
  const out = new Set<string>();
  inputs.forEach((inp, i) => inp?.closedDays.forEach((d) => out.add(`${months[i]}-${String(d).padStart(2, "0")}`)));
  return out;
}

export interface EnsureOptions {
  force?: boolean;
  /** 이번 주 말고 다른 주 (달력에서 미리 잡을 때) */
  weekStart?: string;
}

/**
 * 그 주 추천이 없으면 만들기 (분석 → 고르기 → 날짜 → 초안). 있으면 그대로.
 * 다음 주부터는 "미리 잡은 주"라 기본 글로 빠르게 채우고, 그 주가 오면 아직 안 만든 게시물만 AI 글로 다시 써요.
 */
export async function ensureWeeklyPlan(account: Account, now = new Date(), { force = false, weekStart: target }: EnsureOptions = {}): Promise<WeeklyPlan> {
  const store = getStore();
  const current = weekStartOf(now);
  const weekStart = target ?? current;
  const ahead = weekStart > current;
  const existing = await store.getWeeklyPlan(account.id, weekStart);
  if (existing && !force) {
    if (existing.ahead && !ahead) return upgradeAheadPlan(account, existing, now);
    return existing;
  }
  const [hits, history, profile, input, closed] = await Promise.all([
    loadHits(account.category, now),
    store.listWeeklyPlans(account.id, TRY_AFTER_WEEKS + AHEAD_WEEKS + 2),
    store.getStoreProfile(account.id),
    store.getMonthlyInput(account.id, monthOf(weekStart)),
    closedDaysOf(account.id, weekStart),
  ]);
  const past = history.filter((p) => p.weekStart < weekStart);
  const within = (weeks: number) => past.filter((p) => p.weekStart >= addDays(weekStart, -7 * weeks)).flatMap((p) => p.recs.map((r) => r.kindId));
  const usedInputs = past.flatMap((p) => p.recs.map((r) => r.input).filter((v): v is string => !!v));
  const { trends, windowDays } = kindTrends(hits, account.category, now);
  const picked = pickWeekly({ weekStart, category: account.category, trends, hits, recentKinds: within(NO_REPEAT_WEEKS), olderKinds: within(TRY_AFTER_WEEKS), profile, input, usedInputs });
  // 다시 고를 때도 사장님이 옮겨 둔 날짜는 그대로
  const keepDates = new Map((existing?.recs ?? []).map((r) => [r.id, r]));
  const recs = scheduleRecs(
    picked.map((r) => {
      const old = keepDates.get(r.id);
      return old?.date ? { ...r, date: old.date, time: old.time } : r;
    }),
    weekStart,
    closed,
  );
  const ctx = await draftContext(account, monthOf(ahead ? weekStart : kstDate(now)));
  const drafts = ahead ? recs.map((r) => ruleDraft(recToPlanItem(r, weekStart), ctx)) : await Promise.all(recs.map((r) => generateDraft(recToPlanItem(r, weekStart), ctx).catch(() => null)));
  recs.forEach((r, i) => (r.draft = drafts[i]));
  const plan: WeeklyPlan = {
    weekStart,
    createdAt: now.toISOString(),
    trendWindowDays: windowDays,
    trends: trends.slice(0, 5),
    recs,
    story: { ...STORY_IDEAS[weekSeedIndex(weekStart)] },
    ...(ahead ? { ahead: true } : {}),
  };
  await store.saveWeeklyPlan(account.id, plan);
  return plan;
}

/** 미리 잡아 둔 주가 이번 주가 되면: 종류·날짜는 그대로 두고, 아직 안 만든 게시물 글만 AI로 다시 써요 */
async function upgradeAheadPlan(account: Account, plan: WeeklyPlan, now: Date): Promise<WeeklyPlan> {
  const store = getStore();
  const ctx = await draftContext(account, monthOf(kstDate(now)));
  const designs = await Promise.all(plan.recs.map((r) => store.getDesign(account.id, r.id)));
  const recs = await Promise.all(
    plan.recs.map(async (r, i) => (designs[i] ? r : { ...r, draft: (await generateDraft(recToPlanItem(r, plan.weekStart), ctx).catch(() => null)) ?? r.draft })),
  );
  const { ahead: _ahead, ...rest } = plan;
  void _ahead;
  const updated: WeeklyPlan = { ...rest, recs };
  await store.saveWeeklyPlan(account.id, updated);
  return updated;
}

/** 달력 한 달 칸(일요일 시작, 앞뒤 달 날짜 포함) */
export function monthGrid(month: string): string[] {
  const first = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const start = addDays(first, -new Date(`${first}T00:00:00Z`).getUTCDay());
  const end = addDays(last, 6 - new Date(`${last}T00:00:00Z`).getUTCDay());
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 달력 칸에 걸친 주 시작일(월요일)들 */
export function monthWeekStarts(month: string): string[] {
  const grid = monthGrid(month);
  const out: string[] = [];
  for (let ws = weekStartOf(kstMidnight(grid[0])); ws <= grid[grid.length - 1]; ws = addDays(ws, 7)) out.push(ws);
  return out;
}

/**
 * 달력에 보여 줄 주간 계획들. 지난 주는 저장된 것만, 이번 주는 만들고,
 * 다음 주부터는 AHEAD_WEEKS 안에서 순서대로 미리 잡아요 (앞 주와 종류가 겹치지 않게 차례로).
 */
export async function plansForMonth(account: Account, month: string, now = new Date()): Promise<{ plans: WeeklyPlan[]; aheadUntil: string }> {
  const store = getStore();
  const current = weekStartOf(now);
  const aheadUntil = addDays(current, 7 * AHEAD_WEEKS);
  const weeks = monthWeekStarts(month);
  const lastNeeded = weeks.filter((w) => w <= aheadUntil).at(-1);
  const made = new Map<string, WeeklyPlan>();
  if (lastNeeded && lastNeeded >= current) {
    for (let ws = current; ws <= lastNeeded; ws = addDays(ws, 7)) made.set(ws, await ensureWeeklyPlan(account, now, { weekStart: ws }));
  }
  const plans = await Promise.all(weeks.map(async (w) => made.get(w) ?? (w < current ? store.getWeeklyPlan(account.id, w) : null)));
  return { plans: plans.filter((p): p is WeeklyPlan => !!p), aheadUntil };
}

function weekSeedIndex(weekStart: string) {
  return weekSeed(weekStart) % STORY_IDEAS.length;
}

/** 추천 하나를 다른 종류로 바꾸고 초안도 새로 */
export async function swapWeeklyRec(account: Account, weekStart: string, recId: string): Promise<WeeklyPlan | null> {
  const store = getStore();
  const plan = await store.getWeeklyPlan(account.id, weekStart);
  if (!plan) return null;
  const [hits, history, profile] = await Promise.all([loadHits(account.category), store.listWeeklyPlans(account.id, AHEAD_WEEKS + NO_REPEAT_WEEKS + 2), store.getStoreProfile(account.id)]);
  const recentKinds = history.filter((p) => p.weekStart < weekStart && p.weekStart >= addDays(weekStart, -7 * NO_REPEAT_WEEKS)).flatMap((p) => p.recs.map((r) => r.kindId));
  const old = plan.recs.find((r) => r.id === recId);
  const next = swapPick(plan, recId, { category: account.category, hits, recentKinds, olderKinds: [], profile, input: null });
  if (!next) return plan;
  next.date = old?.date;
  next.time = old?.time;
  const ctx = await draftContext(account, monthOf(kstDate(new Date())));
  next.draft = plan.ahead ? ruleDraft(recToPlanItem(next, weekStart), ctx) : await generateDraft(recToPlanItem(next, weekStart), ctx).catch(() => null);
  // 바꾼 추천의 완성본은 새로 만들어야 하니 지난 것은 지워요
  await store.deleteDesign(account.id, recId);
  const updated = { ...plan, recs: plan.recs.map((r) => (r.id === recId ? next : r)) };
  await store.saveWeeklyPlan(account.id, updated);
  return updated;
}

/** 가게 정보·이번 달 정보가 바뀌면, 아직 만든 완성본이 없는 이번 주·미리 잡은 주 추천은 새로 (옮겨 둔 날짜는 그대로) */
export async function refreshWeeklyPlanIfUntouched(account: Account, now = new Date()): Promise<void> {
  const store = getStore();
  const current = weekStartOf(now);
  const plans = (await store.listWeeklyPlans(account.id, AHEAD_WEEKS + 2)).filter((p) => p.weekStart >= current).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  for (const plan of plans) {
    const designs = await Promise.all(plan.recs.map((r) => store.getDesign(account.id, r.id)));
    if (designs.some(Boolean)) continue;
    await ensureWeeklyPlan(account, now, { force: true, weekStart: plan.weekStart });
  }
}

export type MoveResult = { ok: true } | { ok: false; error: string };

/** 달력에서 게시물 날짜 옮기기: 빈 날로만, 쉬는 날은 안 돼요 */
export async function moveWeeklyRec(account: Account, recId: string, date: string, now = new Date()): Promise<MoveResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return { ok: false, error: "날짜를 다시 골라 주세요." };
  const store = getStore();
  const weekStart = recId.slice(0, 10);
  const plan = /^\d{4}-\d{2}-\d{2}$/.test(weekStart) ? await store.getWeeklyPlan(account.id, weekStart) : null;
  if (!plan || !plan.recs.some((r) => r.id === recId)) return { ok: false, error: "게시물을 찾지 못했어요." };
  if (date < kstDate(now)) return { ok: false, error: "지난 날짜로는 옮길 수 없어요." };
  const closed = await closedDaysOf(account.id, weekStartOf(kstMidnight(date)));
  if (closed.has(date)) return { ok: false, error: "쉬는 날로는 옮길 수 없어요." };
  const nearby = await store.listWeeklyPlans(account.id, AHEAD_WEEKS + NO_REPEAT_WEEKS + 8);
  const taken = nearby.flatMap((p) => datedRecs(p)).some((r) => r.date === date && r.id !== recId);
  if (taken) return { ok: false, error: "그날은 이미 게시물이 있어요." };
  const recs = datedRecs(plan).map((r) => (r.id === recId ? { ...r, date } : r));
  await store.saveWeeklyPlan(account.id, { ...plan, recs });
  return { ok: true };
}

/**
 * 추천 하나 찾기. 체험 모드에서는 요청을 받은 서버의 메모리가 비어 있을 수 있어서,
 * 없으면 같은 추천을 다시 만들어요 (같은 날·같은 주는 늘 같은 결과).
 */
export async function findWeeklyRec(account: Account, recId: string, now = new Date()): Promise<{ plan: WeeklyPlan; rec: WeeklyRec } | null> {
  const weekStart = recId.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) return null;
  const store = getStore();
  let plan = await store.getWeeklyPlan(account.id, weekStart);
  const hit = plan?.recs.find((r) => r.id === recId);
  if (plan && hit) return { plan, rec: hit };
  if (!isMockMode()) return null;

  if (!plan) {
    const current = weekStartOf(now);
    if (weekStart <= current) plan = await ensureWeeklyPlan(account, now, { weekStart });
    else for (let ws = current; ws <= weekStart; ws = addDays(ws, 7)) plan = await ensureWeeklyPlan(account, now, { weekStart: ws });
  }
  if (!plan) return null;
  const again = plan.recs.find((r) => r.id === recId);
  if (again) return { plan, rec: again };

  // "다른 걸로 바꾸기"로 만든 추천: 번호 = 원래 추천 번호 + 바꾼 종류
  const m = recId.match(/^(\d{4}-\d{2}-\d{2}-\d+)-([a-z_]+)$/);
  const base = m ? plan.recs.find((r) => r.id === m[1]) : undefined;
  const kind = m ? (KINDS as Record<string, KindDef | undefined>)[m[2]] : undefined;
  if (!m || !base || !kind || kind.format !== base.format) return null;
  const ctx = await draftContext(account, monthOf(weekStart));
  const rec: WeeklyRec = { ...base, id: recId, kindId: kind.id, slot: "try", reason: "바꿔 드린 종류예요.", refs: [] };
  rec.draft = ruleDraft(recToPlanItem(rec, weekStart), ctx);
  const updated = { ...plan, recs: plan.recs.map((r) => (r.id === base.id ? rec : r)) };
  await store.saveWeeklyPlan(account.id, updated);
  return { plan: updated, rec };
}
