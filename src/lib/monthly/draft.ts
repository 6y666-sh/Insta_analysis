import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Category } from "../types";
import { CATEGORY_LABEL, CONTENT_TYPE_LABEL } from "../types";
import { isMockMode } from "../config";
import { checkCopy } from "../inspire/similarity";
import { eulReul } from "../josa";
import { shortDay } from "./months";
import type { ContentDraft, ContentPlanItem, ReelScene } from "./types";

export interface DraftContext {
  category: Category;
  storeName: string;
  /** 우리 가게가 자주 쓰는 해시태그 (# 없이) */
  myTags: string[];
  /** 우리 가게 최근 캡션 첫 줄 (말투 참고) */
  myFirstLines: string[];
}

const CATEGORY_TAG: Record<Category, string[]> = {
  cafe: ["카페", "카페추천", "디저트맛집"],
  nail: ["네일", "네일아트", "젤네일"],
  beauty: ["뷰티", "피부관리", "뷰티샵"],
};

const CTA: Record<string, string> = {
  "새 손님 끌기": "처음 오시는 분도 편하게 들러 주세요.",
  "방문 늘리기": "이번 주에 가볍게 들러 주세요!",
  "예약 늘리기": "예약은 프로필 링크나 DM으로 편하게 주세요.",
  "저장 늘리기": "필요할 때 다시 볼 수 있게 저장해 두세요.",
  "단골 만들기": "여러분 이야기도 댓글로 들려주세요.",
};

const SEASON_TAGS: [RegExp, string][] = [
  [/크리스마스/, "크리스마스"],
  [/연말/, "연말"],
  [/새해/, "새해"],
  [/발렌타인/, "발렌타인데이"],
  [/벚꽃/, "벚꽃"],
  [/봄/, "봄신메뉴"],
  [/여름/, "여름메뉴"],
  [/가을/, "가을감성"],
];

/** 규칙 기반 해시태그: 우리 가게가 자주 쓰는 태그 + 계절 태그 + 업종 태그 (주제 문장을 억지로 쪼개지 않음) */
export function ruleHashtags(item: ContentPlanItem, ctx: DraftContext): string[] {
  const season = SEASON_TAGS.filter(([re]) => re.test(item.topic)).map(([, t]) => t);
  return [...new Set([...ctx.myTags.slice(0, 6), ...season, ...CATEGORY_TAG[ctx.category]])].slice(0, 12);
}

export function ruleReelScript(item: ContentPlanItem): ReelScene[] {
  return [
    { time: "0~2초", scene: "완성된 모습을 화면 가득 클로즈업 (첫 장면이 가장 중요해요)", subtitle: "" },
    { time: "2~5초", scene: "만드는 손이나 준비하는 과정을 위에서 2~3컷", subtitle: item.topic },
    { time: "5~9초", scene: "가장 맛있어 보이는(예뻐 보이는) 순간을 천천히", subtitle: "직접 보여 드릴게요" },
    { time: "9~12초", scene: "가게 간판·메뉴판 또는 자리 전체 모습", subtitle: CTA[item.goal] ?? "편하게 들러 주세요" },
  ];
}

export function ruleSlides(item: ContentPlanItem): string[] {
  return [
    `1장 (표지): "${item.topic}" 큰 글씨 + 대표 사진`,
    "2장: 첫 번째 내용 사진 + 한 줄 설명",
    "3장: 두 번째 내용 사진 + 한 줄 설명",
    "4장: 세 번째 내용 사진 + 한 줄 설명",
    `5장 (마무리): "${CTA[item.goal] ?? "저장해 두세요"}" 안내`,
  ];
}

export function ruleShotList(item: ContentPlanItem, category: Category): string[] {
  const light = "창가 자연광, 배경은 단순하게";
  if (item.contentType === "reels") return ["세로 화면으로 찍기 (전체 10~15초)", ...ruleReelScript(item).map((s) => `${s.time}: ${s.scene}`), light];
  if (item.contentType === "carousel") return ["같은 자리·같은 각도로 4~5장", "표지 사진은 가장 눈에 띄는 한 장", light];
  return [category === "cafe" ? "45도 각도로 메뉴가 화면의 3분의 2를 차지하게" : "결과가 잘 보이게 정면에서 한 장", light, "손이나 사람이 살짝 나오면 더 생동감 있어요"];
}

/** 키가 없거나 AI가 실패할 때 쓰는 규칙 기반 초안 */
export function ruleDraft(item: ContentPlanItem, ctx: DraftContext): ContentDraft {
  const firstLine =
    item.goal === "저장 늘리기"
      ? `${item.topic}, 저장해 두고 보세요 📌`
      : item.goal === "단골 만들기"
        ? `오늘은 ${eulReul(item.topic)} 이야기해 볼게요`
        : `${item.topic} ✨`;
  const body =
    item.contentType === "carousel"
      ? "넘겨 보시면 하나씩 자세히 보여 드릴게요."
      : item.contentType === "reels"
        ? "짧은 영상으로 담아 봤어요."
        : `${ctx.storeName}에서 정성껏 준비했어요.`;
  const caption = `${firstLine}\n${body}\n${CTA[item.goal] ?? ""}`.trim();
  const draft: ContentDraft = {
    itemId: item.id,
    source: "rule",
    createdAt: new Date().toISOString(),
    firstLine,
    caption,
    hashtags: ruleHashtags(item, ctx),
    shotList: ruleShotList(item, ctx.category),
    reelScript: item.contentType === "reels" ? ruleReelScript(item) : null,
    slides: item.contentType === "carousel" ? ruleSlides(item) : null,
    copyNote: "",
  };
  return withCopyNote(draft, item);
}

function withCopyNote(d: ContentDraft, item: ContentPlanItem): ContentDraft {
  if (!item.ref) return { ...d, copyNote: "참고한 경쟁 게시물이 없어 새로 썼어요." };
  const c = checkCopy(item.ref.caption, d.caption);
  return { ...d, copyNote: `참고 게시물과 겹치는 표현 검사 ${c.tooSimilar ? "주의" : "통과"} (겹침 ${Math.round(c.ratio * 100)}%)` };
}

const DraftSchema = z.object({
  firstLine: z.string().describe("캡션 첫 줄, 25자 안팎, 눌러 보고 싶게"),
  caption: z.string().describe("첫 줄을 포함한 캡션 전체 3~5줄, 해시태그 제외"),
  hashtags: z.array(z.string()).min(8).max(15).describe("# 없이"),
  shotList: z.array(z.string()).min(3).max(6).describe("휴대폰으로 따라 찍을 촬영 목록"),
  reelScript: z
    .array(z.object({ time: z.string().describe("예: 0~2초"), scene: z.string(), subtitle: z.string().describe("화면 자막, 없으면 빈 문자열") }))
    .nullable()
    .describe("릴스일 때만 4~6장면, 아니면 null"),
  slides: z.array(z.string()).nullable().describe("넘겨 보는 사진일 때만 장별 내용 4~7개, 아니면 null"),
});

const SYSTEM = `당신은 동네 소상공인(카페·네일숍·뷰티숍) 인스타그램을 대신 운영하는 마케터입니다.
이번 달 게시물 계획 하나를 받아, 바로 찍고 올릴 수 있는 게시물 초안을 만듭니다.

반드시 지킬 것:
- 가게 말투(최근 캡션 첫 줄)에 맞춰 새로 씁니다.
- 참고 게시물이 있으면 구성만 참고하고, 문장·표현·상호·고유 메뉴·이벤트 내용은 가져오지 않습니다.
- 가격·혜택·수량처럼 사장님이 정해야 하는 내용은 지어내지 말고 [가격], [혜택]처럼 빈칸으로 둡니다.
- 촬영 목록과 릴스 대본은 휴대폰 하나로 혼자 따라 할 수 있게 구체적으로 씁니다.
- 쉬운 한국어 존댓말로 씁니다.`;

async function callClaude(item: ContentPlanItem, ctx: DraftContext, feedback?: string) {
  const client = new Anthropic();
  const payload = {
    업종: CATEGORY_LABEL[ctx.category],
    가게: ctx.storeName,
    말투참고: ctx.myFirstLines,
    자주쓰는태그: ctx.myTags,
    계획: { 날짜: `${shortDay(item.date)} ${item.time}`, 형식: CONTENT_TYPE_LABEL[item.contentType], 주제: item.topic, 목적: item.goal, 근거: item.reason },
    참고게시물: item.ref ? { 설명: item.ref.label, 캡션: item.ref.caption.slice(0, 500) } : null,
  };
  const response = await client.beta.messages.parse({
    model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5",
    max_tokens: 16000,
    system: SYSTEM,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(DraftSchema) },
    messages: [{ role: "user", content: `${JSON.stringify(payload)}${feedback ? `\n\n${feedback}` : ""}` }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) return null;
  return response.parsed_output;
}

function fromAi(item: ContentPlanItem, out: z.infer<typeof DraftSchema>): ContentDraft {
  return {
    itemId: item.id,
    source: "ai",
    createdAt: new Date().toISOString(),
    firstLine: out.firstLine,
    caption: out.caption,
    hashtags: out.hashtags.map((t) => t.replace(/^#/, "")),
    shotList: out.shotList,
    reelScript: item.contentType === "reels" ? out.reelScript : null,
    slides: item.contentType === "carousel" ? out.slides : null,
    copyNote: "",
  };
}

/**
 * 제안 목록 하나 → 게시물 초안.
 * 참고 게시물과 너무 비슷하면 한 번 다시 요청하고, 그래도 비슷하면 캡션만 규칙 기반 문장으로 바꿉니다.
 */
export async function generateDraft(item: ContentPlanItem, ctx: DraftContext): Promise<ContentDraft> {
  if (isMockMode() || !process.env.ANTHROPIC_API_KEY) return ruleDraft(item, ctx);
  try {
    const first = await callClaude(item, ctx);
    if (!first) return ruleDraft(item, ctx);
    const d1 = fromAi(item, first);
    if (!item.ref || !checkCopy(item.ref.caption, d1.caption).tooSimilar) return withCopyNote(d1, item);

    const overlap = checkCopy(item.ref.caption, d1.caption).overlap;
    const second = await callClaude(item, ctx, `앞서 쓴 캡션이 참고 게시물과 너무 비슷했습니다${overlap ? `(겹친 부분: "${overlap}")` : ""}. 완전히 새로 써 주세요.`);
    if (second) {
      const d2 = fromAi(item, second);
      if (!checkCopy(item.ref.caption, d2.caption).tooSimilar) return withCopyNote(d2, item);
      const rule = ruleDraft(item, ctx);
      return { ...d2, firstLine: rule.firstLine, caption: rule.caption, copyNote: "AI 캡션이 참고 게시물과 비슷해서 기본 캡션으로 바꿨어요." };
    }
    return ruleDraft(item, ctx);
  } catch (e) {
    console.error("게시물 초안 생성 실패, 규칙 기반으로 대체합니다", e);
    return ruleDraft(item, ctx);
  }
}
