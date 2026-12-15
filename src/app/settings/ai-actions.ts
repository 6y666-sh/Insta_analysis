"use server";

import { revalidatePath } from "next/cache";
import { getCurrentAccount } from "@/lib/session";
import { AI_FEATURE_IDS, canEditAiSettings, isAiModelId, saveAiModelSettings, type AiModelSettings } from "@/lib/ai/models";
import { saveAgentSettings } from "@/lib/ai/agents";
import { compareModels, isCompareFeature, type CompareResult } from "@/lib/ai/compare";

export type AiModelsState = { ok: string | null; error: string | null };

/** 기능별 AI 모델 저장 (서비스 전체에 적용) */
export async function saveAiModelsAction(_prev: AiModelsState, form: FormData): Promise<AiModelsState> {
  const account = await getCurrentAccount();
  if (!account) return { ok: null, error: "다시 로그인해 주세요." };
  if (!canEditAiSettings(account)) return { ok: null, error: "이 계정은 모델 설정을 바꿀 수 없어요." };
  const settings: AiModelSettings = {};
  for (const f of AI_FEATURE_IDS) {
    const v = form.get(f);
    if (isAiModelId(v)) settings[f] = v;
  }
  try {
    await saveAiModelSettings(settings);
    await saveAgentSettings({ automationPlan: form.get("agent_automationPlan") === "on" });
  } catch (e) {
    console.error(e);
    return { ok: null, error: "저장하지 못했어요. Supabase에 0010_app_settings.sql을 실행했는지 확인해 주세요." };
  }
  revalidatePath("/settings");
  return { ok: "저장했어요. 다음 AI 호출부터 바로 적용돼요.", error: null };
}

export type CompareState = { result: CompareResult | null; error: string | null };

/** 같은 입력으로 Haiku·Sonnet 결과 나란히 만들기 (저장 안 함) */
export async function compareModelsAction(_prev: CompareState, form: FormData): Promise<CompareState> {
  const account = await getCurrentAccount();
  if (!account) return { result: null, error: "다시 로그인해 주세요." };
  const feature = form.get("feature");
  if (!isCompareFeature(feature)) return { result: null, error: "비교할 기능을 골라 주세요." };
  const str = (k: string, max: number) => String(form.get(k) ?? "").trim().slice(0, max);
  try {
    const r = await compareModels(account, feature, { title: str("title", 24), body: str("body", 60), instruction: str("instruction", 200) });
    return typeof r === "string" ? { result: null, error: r } : { result: r, error: null };
  } catch (e) {
    console.error(e);
    return { result: null, error: "비교 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요." };
  }
}
