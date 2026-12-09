import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Category, Post } from "../types";
import { CATEGORY_LABEL } from "../types";
import { isMockMode } from "../config";
import { checkCopy } from "./similarity";
import { ruleIdea, ruleInspire } from "./rules";
import type { InspireResult, PostFeatures } from "./types";

export interface InspireInput {
  post: Post;
  ownerLabel: string;
  features: PostFeatures;
  category: Category;
  myStoreName: string;
  myRecentFirstLines: string[];
  myTags: string[];
}

const Schema = z.object({
  summary: z.string().describe("이 게시물이 반응이 좋았던 이유 한 문장"),
  factors: z
    .array(z.object({ label: z.string().describe("요인 이름, 15자 안팎"), detail: z.string().describe("근거 1~2문장, 입력 숫자만 사용") }))
    .min(3)
    .max(5),
  idea: z.object({
    title: z.string().describe("사장님 가게용 게시물 주제"),
    contentType: z.enum(["photo", "reels", "carousel"]),
    postingTime: z.string().describe("추천 요일과 시간, 예: 금요일 12시"),
    shotList: z.array(z.string()).min(3).max(5).describe("휴대폰으로 따라 찍을 촬영 순서·구도"),
    captionDraft: z.string().describe("사장님 가게 말투로 새로 쓴 캡션 2~4문장, 해시태그 제외"),
    hashtags: z.array(z.string()).describe("# 없이 3~6개"),
  }),
  avoid: z.array(z.string()).min(1).max(3).describe("원본에서 그대로 가져오면 안 되는 고유 요소"),
});

const SYSTEM = `당신은 동네 소상공인(카페·네일숍·뷰티숍)의 인스타그램 코치입니다.
경쟁 가게의 반응 좋은 게시물 하나를 보고 (1) 왜 반응이 좋았는지 분석하고 (2) 사장님 가게에 맞는 새 게시물 아이디어를 만듭니다.

반드시 지킬 것:
- 베끼지 않습니다. 원본 캡션의 문장·표현을 그대로 또는 살짝 바꿔 쓰지 말고, 사장님 가게 말투로 처음부터 새로 씁니다.
- 원본 사진·영상을 다시 올리거나 똑같이 재현하라고 하지 않습니다. 유형·구성·첫 줄 방식·시간대 같은 "패턴"만 가져옵니다.
- 경쟁 가게의 상호, 고유 메뉴 이름, 이벤트 내용, 동네 이름은 쓰지 않습니다.
- 혜택·가격·수량처럼 사장님이 정해야 하는 내용은 지어내지 말고 [혜택], [가격] 같은 빈칸으로 남깁니다.
- 분석 근거에는 입력에 있는 숫자만 씁니다. 없는 숫자를 만들지 않습니다.
- 촬영 순서는 사장님이 혼자 휴대폰으로 따라 할 수 있게 구체적으로 씁니다.
- 모든 문장은 쉬운 한국어 존댓말로 씁니다.`;

function userContent(input: InspireInput, feedback?: string) {
  const payload = {
    업종: CATEGORY_LABEL[input.category],
    내가게: { 이름: input.myStoreName, 최근캡션첫줄: input.myRecentFirstLines, 자주쓰는태그: input.myTags },
    경쟁게시물: {
      가게: input.ownerLabel,
      캡션: input.post.caption.slice(0, 600),
      특징: {
        ...input.features,
        engagementRatePct: Math.round(input.features.engagementRate * 1000) / 10,
        accountAvgRatePct: input.features.accountAvgRate === null ? null : Math.round(input.features.accountAvgRate * 1000) / 10,
      },
    },
  };
  return `${JSON.stringify(payload)}${feedback ? `\n\n${feedback}` : ""}`;
}

async function callClaude(input: InspireInput, feedback?: string) {
  const client = new Anthropic();
  const response = await client.beta.messages.parse({
    model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5",
    max_tokens: 16000,
    system: SYSTEM,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(Schema) },
    messages: [{ role: "user", content: userContent(input, feedback) }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) return null;
  return response.parsed_output;
}

/** 원문과 너무 비슷하면 결과를 쓰지 않도록 검사 결과를 붙입니다 */
function withCopyCheck(original: string, result: Omit<InspireResult, "copyCheck">): InspireResult | null {
  const check = checkCopy(original, result.idea.captionDraft);
  if (check.tooSimilar) return null;
  return {
    ...result,
    copyCheck: { passed: true, note: `원문과 겹치는 표현 검사 통과 (겹침 ${Math.round(check.ratio * 100)}%)` },
  };
}

/**
 * 비슷한 콘텐츠 만들기.
 * Claude가 분석·아이디어를 만들고, 캡션이 원문과 너무 비슷하면 한 번 다시 요청합니다.
 * 키가 없거나, 실패하거나, 다시 해도 비슷하면 규칙 기반 결과를 씁니다.
 */
export async function generateInspiration(input: InspireInput): Promise<InspireResult> {
  const fallback = (): InspireResult => {
    const rule = ruleInspire(input.features, input.ownerLabel, input.category, input.myTags);
    const check = checkCopy(input.post.caption, rule.idea.captionDraft);
    return { ...rule, copyCheck: { passed: !check.tooSimilar, note: `원문과 겹치는 표현 검사 ${check.tooSimilar ? "주의" : "통과"} (겹침 ${Math.round(check.ratio * 100)}%)` } };
  };

  if (isMockMode() || !process.env.ANTHROPIC_API_KEY) return fallback();

  try {
    const first = await callClaude(input);
    if (!first) return fallback();
    const ok = withCopyCheck(input.post.caption, { source: "ai", ...first, idea: { ...first.idea, hashtags: first.idea.hashtags.map((t) => t.replace(/^#/, "")) } });
    if (ok) return ok;

    const overlap = checkCopy(input.post.caption, first.idea.captionDraft).overlap;
    const second = await callClaude(
      input,
      `앞서 만든 캡션이 원문과 너무 비슷했습니다${overlap ? `(겹친 부분: "${overlap}")` : ""}. 원문 표현을 쓰지 말고 완전히 새로 써 주세요.`,
    );
    if (second) {
      const ok2 = withCopyCheck(input.post.caption, { source: "ai", ...second, idea: { ...second.idea, hashtags: second.idea.hashtags.map((t) => t.replace(/^#/, "")) } });
      if (ok2) return ok2;
      // 분석은 살리고 캡션만 규칙 기반 문장으로 바꿈
      return {
        source: "ai",
        ...second,
        idea: { ...second.idea, captionDraft: ruleIdea(input.features, input.category, input.myTags).captionDraft },
        copyCheck: { passed: true, note: "AI 캡션이 원문과 비슷해서 기본 캡션으로 바꿨어요." },
      };
    }
    return fallback();
  } catch (e) {
    console.error("비슷한 콘텐츠 생성 실패, 규칙 기반으로 대체합니다", e);
    return fallback();
  }
}
