import { AsyncLocalStorage } from "node:async_hooks";
import type { Account } from "../types";
import { AI_MODELS, cleanSettings, resolveModel, type AiFeature, type AiModelId, type AiModelSettings } from "./modelCatalog";

export * from "./modelCatalog";

// ── 설정 읽기·저장 (30초 캐시: AI 호출마다 DB를 읽지 않게) ──
export const AI_SETTINGS_KEY = "ai_models";
let cache: { at: number; value: AiModelSettings } | null = null;

export async function getAiModelSettings(): Promise<AiModelSettings> {
  if (cache && Date.now() - cache.at < 30_000) return cache.value;
  try {
    const { getStore } = await import("../store");
    const value = cleanSettings(await getStore().getAppSetting(AI_SETTINGS_KEY));
    cache = { at: Date.now(), value };
    return value;
  } catch (e) {
    // 설정 표(0010)가 아직 없거나 DB가 잠깐 안 될 때도 AI 기능은 기본 모델로 계속 돌아가요
    console.error("AI 모델 설정을 못 읽어 기본값을 씁니다", e);
    return {};
  }
}

export async function saveAiModelSettings(settings: AiModelSettings): Promise<void> {
  const { getStore } = await import("../store");
  const value = cleanSettings(settings);
  await getStore().saveAppSetting(AI_SETTINGS_KEY, value);
  cache = { at: Date.now(), value };
}

/**
 * 모델 설정을 바꿀 수 있는 계정. AI_SETTINGS_ADMINS(쉼표로 구분한 인스타 아이디)가 있으면 그 계정만,
 * 없으면 (베타 동안) 연결된 계정 누구나 바꿀 수 있어요. 설정은 서비스 전체에 적용돼요.
 */
export function canEditAiSettings(account: Pick<Account, "username">): boolean {
  const admins = (process.env.AI_SETTINGS_ADMINS ?? "")
    .split(",")
    .map((s) => s.trim().replace(/^@/, "").toLowerCase())
    .filter(Boolean);
  return admins.length === 0 || admins.includes(account.username.toLowerCase());
}

// ── 비교 화면용: 한 번의 실행 안에서만 모델을 바꾸고, 쓴 토큰을 모아요 ──
export interface AiRunTrace {
  model?: AiModelId;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** 캐시에서 읽은 입력 토큰 (값이 입력의 1/10) — 에이전트처럼 여러 번 왕복할 때 생겨요 */
  cacheReadTokens?: number;
  /** 캐시에 새로 쓴 입력 토큰 (값이 입력의 1.25배) */
  cacheWriteTokens?: number;
  /** 형식 검사 실패·거절·오류로 규칙 기반 결과를 쓴 횟수 */
  fallbacks: number;
}
const runContext = new AsyncLocalStorage<AiRunTrace>();

/** fn 안의 모든 AI 호출을 model로 돌리고, 호출 수·토큰을 함께 돌려줘요 */
export async function runWithModel<T>(model: AiModelId, fn: () => Promise<T>): Promise<{ value: T; trace: AiRunTrace }> {
  const trace: AiRunTrace = { model, calls: 0, inputTokens: 0, outputTokens: 0, fallbacks: 0 };
  const value = await runContext.run(trace, fn);
  return { value, trace };
}

/** AI 호출 직전에 부르는 함수: 이 기능에 쓸 모델 */
export async function modelFor(feature: AiFeature): Promise<AiModelId> {
  const trace = runContext.getStore();
  if (trace) trace.calls++;
  if (trace?.model) return trace.model;
  return resolveModel(feature, await getAiModelSettings());
}

/** AI 응답을 받은 뒤 부르는 함수: 비교 화면에서 비용을 보여 주려고 토큰을 모아요 */
export function trackUsage(
  usage: { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null } | null | undefined,
): void {
  const trace = runContext.getStore();
  if (!trace || !usage) return;
  trace.inputTokens += usage.input_tokens ?? 0;
  trace.outputTokens += usage.output_tokens ?? 0;
  if (usage.cache_read_input_tokens) trace.cacheReadTokens = (trace.cacheReadTokens ?? 0) + usage.cache_read_input_tokens;
  if (usage.cache_creation_input_tokens) trace.cacheWriteTokens = (trace.cacheWriteTokens ?? 0) + usage.cache_creation_input_tokens;
}

/** AI 결과를 못 쓰고 규칙 기반으로 바꿨을 때 (결과에 source가 없는 기능용) */
export function noteFallback(): void {
  const trace = runContext.getStore();
  if (trace) trace.fallbacks++;
}

/** 토큰 수로 계산한 대략의 비용(달러). 캐시 읽기는 입력의 0.1배, 캐시 쓰기는 1.25배로 쳐요 */
export function estimateUsd(model: AiModelId, inputTokens: number, outputTokens: number, cacheReadTokens = 0, cacheWriteTokens = 0): number {
  const p = AI_MODELS[model];
  const input = inputTokens + cacheReadTokens * 0.1 + cacheWriteTokens * 1.25;
  return (input * p.inputUsdPerM + outputTokens * p.outputUsdPerM) / 1_000_000;
}
