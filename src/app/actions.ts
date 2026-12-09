"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAccount, clearSession } from "@/lib/session";
import { addCompetitor, UserFacingError } from "@/lib/collect";
import { getStore } from "@/lib/store";
import { isMockMode } from "@/lib/config";
import type { Category } from "@/lib/types";
import { loadInspireContext } from "@/lib/inspire";
import { generateInspiration } from "@/lib/inspire/generate";
import type { InspireResult } from "@/lib/inspire/types";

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
    return { error: null, ok: `@${c.username}을(를) 등록했어요.` };
  } catch (e) {
    if (e instanceof UserFacingError) return { error: e.message, ok: null };
    console.error(e);
    return { error: "등록 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.", ok: null };
  }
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
    return { result: await generateInspiration(ctx.input), error: null };
  } catch (e) {
    console.error(e);
    return { result: null, error: "분석 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요." };
  }
}
