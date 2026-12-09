import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Suggestion } from "../types";
import { CATEGORY_LABEL } from "../types";
import { isMockMode } from "../config";
import type { SuggestionInput } from "./input";
import { ruleBasedSuggestions } from "./rules";

const SuggestionSchema = z.object({
  suggestions: z
    .array(
      z.object({
        title: z.string().describe("게시물 주제 (20자 안팎)"),
        contentType: z.enum(["photo", "reels", "carousel"]),
        postingTime: z.string().describe("추천 요일과 시간, 예: 목요일 12시"),
        captionDraft: z.string().describe("바로 쓸 수 있는 캡션 초안 (해시태그 제외, 2~4문장)"),
        hashtags: z.array(z.string()).describe("# 없이 3~6개"),
        photoTip: z.string().describe("사장님이 휴대폰으로 직접 찍을 때의 촬영 구도 팁 1~2문장"),
        reason: z.string().describe("경쟁 가게 데이터의 어떤 근거로 제안하는지 1문장, 숫자 포함"),
      }),
    )
    .length(3),
});

const SYSTEM = `당신은 동네 소상공인(카페·네일숍·뷰티숍)의 인스타그램 운영을 돕는 마케팅 코치입니다.
경쟁 가게의 공개 게시물 지표와 사장님 본인 계정의 성과를 보고, 다음 주에 올릴 게시물 3개를 제안합니다.

원칙:
- "경쟁 가게에서 잘 된 패턴 중 사장님이 아직 안 해 본 것"을 우선 고릅니다.
- 경쟁 가게 게시물을 베끼라고 하지 말고, 패턴(유형·주제·시간대·태그)만 참고해 사장님 가게에 맞게 바꿉니다.
- 사진·영상은 사장님이 직접 찍어야 하므로 촬영 팁은 휴대폰으로 바로 따라 할 수 있게 씁니다.
- 근거에는 입력 데이터에 있는 숫자만 씁니다. 없는 숫자를 지어내지 않습니다.
- 모든 문장은 한국어 존댓말로, 사장님이 바로 이해할 수 있게 쉽게 씁니다.`;

export interface SuggestionResult {
  suggestions: Suggestion[];
  source: "ai" | "rule";
}

/** Claude로 다음 주 제안 3개를 만듭니다. 키가 없거나 실패하면 규칙 기반 제안을 씁니다. */
export async function generateSuggestions(input: SuggestionInput): Promise<SuggestionResult> {
  if (isMockMode() || !process.env.ANTHROPIC_API_KEY) {
    return { suggestions: ruleBasedSuggestions(input), source: "rule" };
  }
  try {
    const client = new Anthropic();
    const response = await client.beta.messages.parse({
      model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5",
      max_tokens: 16000,
      system: SYSTEM,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(SuggestionSchema) },
      messages: [
        {
          role: "user",
          content: `업종: ${CATEGORY_LABEL[input.category]}\n아래는 지난 4주 데이터입니다(JSON). 다음 주 게시물 3개를 제안해 주세요.\n\n${JSON.stringify(input)}`,
        },
      ],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      return { suggestions: ruleBasedSuggestions(input), source: "rule" };
    }
    return {
      suggestions: response.parsed_output.suggestions.map((s) => ({ ...s, hashtags: s.hashtags.map((t) => t.replace(/^#/, "")) })),
      source: "ai",
    };
  } catch (e) {
    console.error("AI 제안 생성 실패, 규칙 기반 제안으로 대체합니다", e);
    return { suggestions: ruleBasedSuggestions(input), source: "rule" };
  }
}
