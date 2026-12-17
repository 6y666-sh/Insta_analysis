"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAccount, clearSession } from "@/lib/session";
import { addCompetitor, collectBenchmarks, UserFacingError } from "@/lib/collect";
import { getStore } from "@/lib/store";
import { isMockMode } from "@/lib/config";
import type { BenchmarkStrategy, Category } from "@/lib/types";
import { getOrCreateStrategy } from "@/lib/benchmarks";
import { loadInspireContext } from "@/lib/inspire";
import { generateInspiration } from "@/lib/inspire/generate";
import type { InspireResult } from "@/lib/inspire/types";
import { refreshWeeklyPlanIfUntouched } from "@/lib/weekly";
import { createDrafts, generateMonthlyReport, lastCompletedMonth, replan } from "@/lib/monthly";
import { isValidMonth, shiftMonth } from "@/lib/monthly/months";
import { parseClosedDays, splitList, type StoreProfile, normalizeTone, styleChanged } from "@/lib/profile/types";
import { analyzeToneSample } from "@/lib/profile/mimic";
import { normalizeHex } from "@/lib/design/color";
import type { ContentDraft } from "@/lib/monthly/types";
import { PlanLimitError, getPlan, requireFeature, consumeContentCredit } from "@/lib/billing";

export interface AddState {
  error: string | null;
  ok: string | null;
}

export async function addCompetitorAction(_prev: AddState, form: FormData): Promise<AddState> {
  const account = await getCurrentAccount();
  if (!account) return { error: "다시 로그인해 주세요.", ok: null };
  try {
    const c = await addCompetitor(account, String(form.get("username") ?? ""));
    revalidatePath("/", "layout");
    return { error: null, ok: `@${c.username}을(를) 넣었어요. 계정 분석 화면에서 바로 볼 수 있어요.` };
  } catch (e) {
    if (e instanceof UserFacingError) return { error: e.message, ok: null };
    console.error(e);
    return { error: "등록 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.", ok: null };
  }
}

/** 업종별 잘된 가게 중 오늘 아직 안 모은 곳만 지금 모으기 (실제 모드 전용) */
export async function collectBenchmarksNowAction(form: FormData) {
  const account = await getCurrentAccount();
  if (!account || isMockMode()) return;
  const raw = String(form.get("category") ?? "");
  const category = (["cafe", "nail", "beauty"] as const).find((c) => c === raw);
  if (!category) return;
  await collectBenchmarks({ category, onlyMissingToday: true });
  revalidatePath("/analysis");
}

export async function removeCompetitorAction(form: FormData) {
  const account = await getCurrentAccount();
  if (!account) return;
  await getStore().removeCompetitor(account.id, String(form.get("id")));
  revalidatePath("/", "layout");
}

export async function updateCategoryAction(form: FormData) {
  const account = await getCurrentAccount();
  const category = String(form.get("category")) as Category;
  if (!account || !["cafe", "nail", "beauty"].includes(category)) return;
  await getStore().updateCategory(account.id, category);
  revalidatePath("/", "layout");
}

/** 연결 해제 + 저장된 모든 데이터 삭제 (Meta 데이터 삭제 요건) */
export async function disconnectAction() {
  const account = await getCurrentAccount();
  if (account) await getStore().deleteAccount(account.id);
  if (!isMockMode()) await clearSession();
  redirect("/");
}

export type InspireState = { result: InspireResult | null; error: string | null };

/** 비슷한 콘텐츠 만들기: 버튼을 눌렀을 때만 AI를 호출해 비용을 아낍니다 */
export async function inspireAction(competitorId: string, mediaId: string): Promise<InspireState> {
  const account = await getCurrentAccount();
  if (!account) return { result: null, error: "다시 로그인해 주세요." };
  const ctx = await loadInspireContext(account, competitorId, mediaId);
  if (!ctx) return { result: null, error: "게시물을 찾지 못했어요. 경쟁 가게가 삭제됐거나 90일이 지난 게시물일 수 있어요." };
  try {
    await consumeContentCredit(account.id);
  } catch (e) {
    if (e instanceof PlanLimitError) return { result: null, error: e.message };
    throw e;
  }
  try {
    return { result: await generateInspiration(ctx.input), error: null };
  } catch (e) {
    console.error(e);
    return { result: null, error: "분석 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요." };
  }
}

export type StrategyState = { strategy: BenchmarkStrategy | null; error: string | null };

/** 이번 주 전략 만들기 — 버튼을 눌렀을 때만, 주 1회 저장 */
export async function createStrategyAction(category: Category): Promise<StrategyState> {
  const account = await getCurrentAccount();
  if (!account) return { strategy: null, error: "다시 로그인해 주세요." };
  if (!["cafe", "nail", "beauty"].includes(category)) return { strategy: null, error: "업종을 다시 골라 주세요." };
  try {
    const strategy = await getOrCreateStrategy(account, category, { create: true });
    if (!strategy) return { strategy: null, error: "이 업종은 아직 추천 계정 데이터가 없어요." };
    return { strategy, error: null };
  } catch (e) {
    console.error(e);
    return { strategy: null, error: "전략을 만드는 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요." };
  }
}

export type DraftState = { drafts: Record<string, ContentDraft> | null; error: string | null };

/** 제안 목록 → 게시물 초안. itemId를 주면 그 하나를 (다시) 만들고, 없으면 아직 안 만든 것 전부 */
export async function createDraftsAction(month: string, itemId?: string): Promise<DraftState> {
  const account = await getCurrentAccount();
  if (!account) return { drafts: null, error: "다시 로그인해 주세요." };
  if (!isValidMonth(month)) return { drafts: null, error: "리포트 달이 올바르지 않아요." };
  try {
    await requireFeature(account.id, "monthlyReport");
  } catch (e) {
    if (e instanceof PlanLimitError) return { drafts: null, error: e.message };
    throw e;
  }
  try {
    const drafts = await createDrafts(account, month, itemId ? [itemId] : undefined);
    revalidatePath(`/monthly/${month}`);
    return { drafts, error: null };
  } catch (e) {
    console.error(e);
    return { drafts: null, error: "게시물을 만드는 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요." };
  }
}

/** 월간 리포트를 최신 데이터로 다시 만들기 (만들어 둔 초안은 지워집니다) */
export async function regenerateMonthlyReportAction(form: FormData) {
  const account = await getCurrentAccount();
  const month = String(form.get("month"));
  if (!account || !isValidMonth(month)) return;
  if (!(await getPlan(account.id)).plan.monthlyReport) return;
  await generateMonthlyReport(account, month);
  revalidatePath(`/monthly/${month}`);
}

const CATEGORIES: Category[] = ["cafe", "nail", "beauty"];

/** 말투: 기본 6가지 중 하나, 또는 "내 말투 따라 하기"(평소 글에서 끝맺음이 가장 가까운 기본 말투를 함께 저장) */
function toneFields(form: FormData): Pick<StoreProfile, "tone" | "toneMode" | "toneSample"> {
  const sample = String(form.get("toneSample") ?? "").trim().slice(0, 600) || undefined;
  const habits = form.get("tone") === "mine" && sample ? analyzeToneSample(sample) : null;
  if (habits) return { tone: habits.baseTone, toneMode: "mine", toneSample: sample };
  return { tone: normalizeTone(form.get("tone")), toneMode: "preset", toneSample: sample };
}

/** 가입 입력(가게 정보) 저장 → 이번 달 계획을 가게 정보로 다시 만들고 게시물 화면으로 */
export async function saveStoreProfileAction(form: FormData) {
  const account = await getCurrentAccount();
  if (!account) redirect("/");
  const text = (k: string, max = 40) => String(form.get(k) ?? "").trim().slice(0, max);
  const menus = Array.from({ length: 5 }, (_, i) => ({ name: text(`menu${i}`), price: text(`price${i}`, 20) })).filter((m) => m.name);
  const shoots = Number(form.get("shootsPerMonth"));
  const profile: StoreProfile = {
    storeName: text("storeName") || account.name || account.username,
    area: text("area", 20),
    menus,
    ...toneFields(form),
    emoji: form.get("emoji") === "few" ? "few" : "many",
    canShoot: {
      kitchen: form.get("kitchen") === "on",
      customers: form.get("customers") === "on",
      ownerFace: form.get("ownerFace") === "on",
      video: form.get("video") === "on",
    },
    shootsPerMonth: [2, 4, 8].includes(shoots) ? shoots : 4,
    postsPerWeek: [2, 3, 5].includes(Number(form.get("postsPerWeek"))) ? Number(form.get("postsPerWeek")) : 3,
    theme: (["cream", "mono", "pastel"] as const).find((t) => t === form.get("theme")) ?? "cream",
    color: normalizeHex(form.get("color")),
    bannedWords: splitList(String(form.get("bannedWords") ?? ""), 20),
    updatedAt: new Date().toISOString(),
  };
  const category = String(form.get("category")) as Category;
  const store = getStore();
  if (CATEGORIES.includes(category) && category !== account.category) await store.updateCategory(account.id, category);
  const before = await store.getStoreProfile(account.id);
  await store.saveStoreProfile(account.id, profile);
  const fresh = (await store.getAccount(account.id)) ?? account;
  const month = lastCompletedMonth(new Date());
  // 업종이 바뀌면 공식이 달라지니 리포트를 새로 만들고, 아니면 계획만 다시
  if (fresh.category !== account.category) await generateMonthlyReport(fresh, month);
  // 말투·이모지·금지어가 바뀌면 예전 글투로 쓴 초안은 지우고 새로 만들게 해요
  else await replan(fresh, month, new Date(), { keepDrafts: !styleChanged(before, profile) });
  await refreshWeeklyPlanIfUntouched(fresh);
  revalidatePath("/", "layout");
  redirect("/week?saved=profile");
}

/** 매달 1일 입력(신메뉴·행사·쉬는 날) 저장 → 계획 다시 만들기 (그대로인 게시물의 초안은 남김) */
export async function saveMonthlyInputAction(form: FormData) {
  const account = await getCurrentAccount();
  const month = String(form.get("month"));
  if (!account || !isValidMonth(month)) return;
  await getStore().saveMonthlyInput(account.id, {
    month: shiftMonth(month, 1),
    newMenus: splitList(String(form.get("newMenus") ?? ""), 3),
    events: splitList(String(form.get("events") ?? ""), 2),
    closedDays: parseClosedDays(String(form.get("closedDays") ?? "")),
    updatedAt: new Date().toISOString(),
  });
  await replan(account, month);
  await refreshWeeklyPlanIfUntouched(account);
  revalidatePath(`/monthly/${month}`);
  revalidatePath("/week");
  revalidatePath("/calendar");
}
