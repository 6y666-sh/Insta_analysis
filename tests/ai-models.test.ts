import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Claude 호출을 가짜로 바꿔, 어떤 모델로 불렸는지와 형식 실패 때 흐름을 확인해요
const parse = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = { messages: { parse } };
  },
}));

import {
  AI_FEATURES,
  AI_FEATURE_IDS,
  cleanSettings,
  estimateUsd,
  getAiModelSettings,
  modelFor,
  resolveModel,
  runWithModel,
  saveAiModelSettings,
  canEditAiSettings,
} from "@/lib/ai/models";
import { generateSuggestions } from "@/lib/ai/suggestions";
import { reviseTexts } from "@/lib/design/revise";
import { compareModels, REVISE_SAMPLE } from "@/lib/ai/compare";
import { buildSuggestionInput } from "@/lib/ai/input";
import { loadAccountData } from "@/lib/data";
import { DEMO_ACCOUNT_ID, MockStore, resetMockDb } from "@/lib/store/mock";

const HAIKU = "claude-haiku-5-5";
const SONNET = "claude-sonnet-5-5";

beforeEach(() => {
  resetMockDb();
  parse.mockReset();
  vi.stubEnv("MOCK_MODE", "true");
  vi.stubEnv("MOCK_AI", "true");
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await saveAiModelSettings({});
});

describe("기능별 기본 모델", () => {
  it("사용자가 정한 대로 Haiku 3개, Sonnet 5개", () => {
    const haiku = AI_FEATURE_IDS.filter((f) => AI_FEATURES[f].defaultModel === HAIKU).sort();
    const sonnet = AI_FEATURE_IDS.filter((f) => AI_FEATURES[f].defaultModel === SONNET).sort();
    expect(haiku).toEqual(["formulas", "revise", "suggestions"]);
    expect(sonnet).toEqual(["automationPlan", "inspire", "monthlyDraft", "monthlyPlan", "strategy"]);
  });

  it("Opus 같은 다른 모델·모르는 기능은 설정에서 버려요", () => {
    expect(cleanSettings({ revise: "claude-opus-5-5", inspire: HAIKU, nope: SONNET })).toEqual({ inspire: HAIKU });
    expect(cleanSettings(null)).toEqual({});
  });

  it("설정값이 있으면 그걸, 없으면 기본값", () => {
    expect(resolveModel("inspire")).toBe(SONNET);
    expect(resolveModel("inspire", { inspire: HAIKU })).toBe(HAIKU);
    expect(resolveModel("revise", { inspire: HAIKU })).toBe(HAIKU);
  });

  it("저장한 설정이 다음 호출부터 바로 적용", async () => {
    expect(await modelFor("strategy")).toBe(SONNET);
    await saveAiModelSettings({ strategy: HAIKU });
    expect(await getAiModelSettings()).toEqual({ strategy: HAIKU });
    expect(await modelFor("strategy")).toBe(HAIKU);
  });

  it("비교 실행 안에서는 설정과 상관없이 고른 모델, 동시에 돌려도 섞이지 않음", async () => {
    await saveAiModelSettings({ revise: SONNET });
    const [a, b] = await Promise.all([runWithModel(HAIKU, () => modelFor("revise")), runWithModel(SONNET, () => modelFor("revise"))]);
    expect(a.value).toBe(HAIKU);
    expect(b.value).toBe(SONNET);
    expect(a.trace.calls).toBe(1);
  });

  it("비용 계산 (100만 토큰당 Haiku $0.1/$0.5, Sonnet $2/$10)", () => {
    expect(estimateUsd(HAIKU, 1_000_000, 1_000_000)).toBeCloseTo(0.6);
    expect(estimateUsd(SONNET, 1_000_000, 1_000_000)).toBeCloseTo(12);
  });

  it("AI_SETTINGS_ADMINS가 있으면 그 계정만 바꿀 수 있음", () => {
    expect(canEditAiSettings({ username: "anyone" })).toBe(true);
    vi.stubEnv("AI_SETTINGS_ADMINS", "@Boss_cafe, other");
    expect(canEditAiSettings({ username: "boss_cafe" })).toBe(true);
    expect(canEditAiSettings({ username: "anyone" })).toBe(false);
  });
});

describe("실제 호출 흐름", () => {
  async function suggestionInput() {
    const account = (await new MockStore().getAccount(DEMO_ACCOUNT_ID))!;
    return buildSuggestionInput(await loadAccountData(account, 28));
  }

  it("다음 주 제안은 기본 Haiku로 부르고, 형식 검사 실패(예외)면 규칙 기반으로", async () => {
    parse.mockRejectedValueOnce(new Error("Failed to parse structured output"));
    const r = await generateSuggestions(await suggestionInput());
    expect(parse).toHaveBeenCalledTimes(1);
    expect(parse.mock.calls[0][0].model).toBe(HAIKU);
    expect(r.source).toBe("rule");
    expect(r.suggestions).toHaveLength(3);
  });

  it("parsed_output이 비어 와도 규칙 기반으로", async () => {
    parse.mockResolvedValueOnce({ stop_reason: "end_turn", parsed_output: null, usage: { input_tokens: 10, output_tokens: 5 } });
    expect((await generateSuggestions(await suggestionInput())).source).toBe("rule");
  });

  it("설정에서 Sonnet으로 바꾸면 Sonnet으로 불러요", async () => {
    await saveAiModelSettings({ suggestions: SONNET });
    parse.mockRejectedValueOnce(new Error("x"));
    await generateSuggestions(await suggestionInput());
    expect(parse.mock.calls[0][0].model).toBe(SONNET);
  });

  it("글 고치기 실패는 비교 화면에서 '규칙 기반'으로 잡혀요", async () => {
    parse.mockRejectedValueOnce(new Error("x"));
    const { trace } = await runWithModel(HAIKU, () => reviseTexts("C1", { badge: "", title: "긴 제목입니다", body: "설명", store: "" }, "더 짧게", null));
    expect(trace.fallbacks).toBe(1);
  });

  it("모델 비교: 같은 입력으로 Haiku·Sonnet을 각각 부르고 결과·토큰을 따로 보여 줌", async () => {
    parse.mockImplementation(async (req: { model: string }) => ({
      stop_reason: "end_turn",
      usage: { input_tokens: 100, output_tokens: 20 },
      parsed_output: { fields: [{ key: "title", value: req.model === HAIKU ? "하이쿠 제목" : "소네트 제목" }] },
    }));
    const account = (await new MockStore().getAccount(DEMO_ACCOUNT_ID))!;
    const r = await compareModels(account, "revise", REVISE_SAMPLE);
    if (typeof r === "string") throw new Error(r);
    expect(r.aiOn).toBe(true);
    expect(r.sides.map((s) => s.model)).toEqual([HAIKU, SONNET]);
    expect(r.sides.every((s) => s.usedAi && s.trace.inputTokens === 100)).toBe(true);
    expect(r.sides[0].sections[0].lines.join()).toContain("하이쿠 제목");
    expect(r.sides[1].sections[0].lines.join()).toContain("소네트 제목");
  });

  it("체험 모드(AI 꺼짐)에서도 비교 화면이 규칙 기반 결과로 동작", async () => {
    vi.stubEnv("MOCK_AI", "false");
    const account = (await new MockStore().getAccount(DEMO_ACCOUNT_ID))!;
    for (const f of ["suggestions", "strategy", "inspire", "revise"] as const) {
      const r = await compareModels(account, f);
      if (typeof r === "string") throw new Error(`${f}: ${r}`);
      expect(r.aiOn).toBe(false);
      expect(r.sides).toHaveLength(2);
      expect(r.sides.every((s) => !s.usedAi && s.sections.length > 0 && !s.error)).toBe(true);
    }
    expect(parse).not.toHaveBeenCalled();
  });
});
