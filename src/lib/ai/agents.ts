/**
 * 에이전트 방식 켜기·끄기 (서비스 전체). 지금은 주간 자동 기획 하나뿐이에요.
 * 설정은 app_settings 표의 "ai_agents" 키에 저장해요. 읽지 못하면 기본값(켜짐)으로 돌아가요.
 */
export const AI_AGENTS_KEY = "ai_agents";

export interface AiAgentSettings {
  /** 주간 자동 기획을 에이전트로 (끄면 예전처럼 한 번 쓰고 검사) */
  automationPlan: boolean;
}
export const DEFAULT_AGENT_SETTINGS: AiAgentSettings = { automationPlan: true };

export function cleanAgentSettings(raw: unknown): AiAgentSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { automationPlan: typeof r.automationPlan === "boolean" ? r.automationPlan : DEFAULT_AGENT_SETTINGS.automationPlan };
}

let cache: { at: number; value: AiAgentSettings } | null = null;

export async function getAgentSettings(): Promise<AiAgentSettings> {
  if (cache && Date.now() - cache.at < 30_000) return cache.value;
  try {
    const { getStore } = await import("../store");
    const value = cleanAgentSettings(await getStore().getAppSetting(AI_AGENTS_KEY));
    cache = { at: Date.now(), value };
    return value;
  } catch (e) {
    console.error("에이전트 설정을 못 읽어 기본값을 씁니다", e);
    return DEFAULT_AGENT_SETTINGS;
  }
}

export async function saveAgentSettings(settings: AiAgentSettings): Promise<void> {
  const { getStore } = await import("../store");
  const value = cleanAgentSettings(settings);
  await getStore().saveAppSetting(AI_AGENTS_KEY, value);
  cache = { at: Date.now(), value };
}
