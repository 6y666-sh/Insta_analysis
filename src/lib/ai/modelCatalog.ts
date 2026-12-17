// 화면(클라이언트)에서도 쓰는 목록이라 서버 전용 코드를 넣지 않아요.
/**
 * AI 기능별 모델 나눠 쓰기.
 * 모델은 Claude Haiku 5.5(싸고 빠름)와 Claude Sonnet 5.5(더 꼼꼼함) 두 가지만 써요. Opus는 쓰지 않아요.
 * 기능마다 기본 모델이 있고, 설정 화면에서 바꾼 값(app_settings.ai_models)이 있으면 그걸 써요.
 */
export const AI_MODELS = {
  "claude-haiku-5-5": { label: "Haiku 5.5", short: "Haiku", desc: "싸고 빨라요", inputUsdPerM: 0.1, outputUsdPerM: 0.5 },
  "claude-sonnet-5-5": { label: "Sonnet 5.5", short: "Sonnet", desc: "더 꼼꼼해요", inputUsdPerM: 2, outputUsdPerM: 10 },
} as const;
export type AiModelId = keyof typeof AI_MODELS;
export const AI_MODEL_IDS = Object.keys(AI_MODELS) as AiModelId[];

export const AI_FEATURES = {
  revise: { label: "디자인 글 고치기", desc: "\"더 짧게\" 같은 요청을 이미지 속 글에 반영", defaultModel: "claude-haiku-5-5" },
  formulas: { label: "콘텐츠 공식 정리", desc: "업종별 이번 주 공식 다듬기 (주 1번, 업종 공용)", defaultModel: "claude-haiku-5-5" },
  suggestions: { label: "다음 주 할 일 제안", desc: "주간 리포트의 게시물 제안 3개", defaultModel: "claude-haiku-5-5" },
  inspire: { label: "비슷한 콘텐츠 만들기", desc: "잘된 게시물 패턴으로 우리 가게용 아이디어", defaultModel: "claude-sonnet-5-5" },
  monthlyDraft: { label: "월간 게시물 초안", desc: "캡션·촬영 목록·릴스 대본", defaultModel: "claude-sonnet-5-5" },
  monthlyPlan: { label: "월간 계획", desc: "다음 달 올릴 게시물 목록", defaultModel: "claude-sonnet-5-5" },
  automationPlan: { label: "콘텐츠 자동화 캘린더", desc: "한 주 게시 계획 (검증·재시도 포함)", defaultModel: "claude-sonnet-5-5" },
  strategy: { label: "업종 전략", desc: "잘된 가게 패턴으로 이번 주 전략", defaultModel: "claude-sonnet-5-5" },
} as const satisfies Record<string, { label: string; desc: string; defaultModel: AiModelId }>;
export type AiFeature = keyof typeof AI_FEATURES;
export const AI_FEATURE_IDS = Object.keys(AI_FEATURES) as AiFeature[];

export type AiModelSettings = Partial<Record<AiFeature, AiModelId>>;

export function isAiModelId(v: unknown): v is AiModelId {
  return typeof v === "string" && v in AI_MODELS;
}
export function isAiFeature(v: unknown): v is AiFeature {
  return typeof v === "string" && v in AI_FEATURES;
}

/** 저장된 값에서 알 수 없는 기능·모델(예: 예전 Opus 값)은 버려요 */
export function cleanSettings(raw: unknown): AiModelSettings {
  const out: AiModelSettings = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw)) if (isAiFeature(k) && isAiModelId(v)) out[k] = v;
  return out;
}

/** 설정값 + 기본값으로 실제 쓸 모델 */
export function resolveModel(feature: AiFeature, settings: AiModelSettings = {}): AiModelId {
  return settings[feature] ?? AI_FEATURES[feature].defaultModel;
}
