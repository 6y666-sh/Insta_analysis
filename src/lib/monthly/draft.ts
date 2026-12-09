import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Category } from "../types";
import { CATEGORY_LABEL, CONTENT_TYPE_LABEL } from "../types";
import { isMockMode } from "../config";
import { checkCopy } from "../inspire/similarity";
import { eulReul, eunNeun } from "../josa";
import { shortDay } from "./months";
import type { StoreProfile } from "../profile/types";
import { refsOf, type ContentDraft, type ContentPlanItem, type ReelScene } from "./types";

export interface DraftContext {
  category: Category;
  storeName: string;
  /** 우리 가게가 자주 쓰는 해시태그 (# 없이) */
  myTags: string[];
  /** 우리 가게 최근 캡션 첫 줄 (말투 참고) */
  myFirstLines: string[];
  /** 사장님이 입력한 가게 정보 (없으면 기본값) */
  profile?: StoreProfile | null;
}

const EMOJI_ALL = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;

/** 사장님 설정 반영: 이모지 적게, 쓰면 안 되는 말 빼기 */
export function applyStyle(text: string, profile: StoreProfile | null | undefined): string {
  let t = text;
  if (profile?.emoji === "few") t = t.replace(EMOJI_ALL, "").replace(/[ \t]+\n/g, "\n").replace(/ {2,}/g, " ").trim();
  for (const w of profile?.bannedWords ?? []) if (w) t = t.split(w).join("");
  return t;
}

const CATEGORY_WORD: Record<Category, string> = { cafe: "카페", nail: "네일", beauty: "뷰티" };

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
  const p = ctx.profile;
  const menuTags = [item.menu ?? "", ...(p?.menus ?? []).map((m) => m.name)]
    .map((m) => m.replace(/\s+/g, ""))
    .filter((m) => m && item.topic.replace(/\s+/g, "").includes(m));
  const local = p?.area ? [`${p.area.replace(/\s+/g, "")}${CATEGORY_WORD[ctx.category]}`] : [];
  const banned = p?.bannedWords ?? [];
  return [...new Set([...menuTags, ...local, ...ctx.myTags.slice(0, 6), ...season, ...CATEGORY_TAG[ctx.category]])]
    .filter((t) => !banned.some((w) => w && t.includes(w)))
    .slice(0, 12);
}

/** 공식 구성("0~2초: …")을 릴스 장면으로 */
export function stepsToScenes(steps: string[], item: ContentPlanItem): ReelScene[] {
  const scenes = steps
    .map((s) => s.match(/^\s*([\d~]+초)\s*[:：]\s*(.+)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ time: m[1], scene: m[2], subtitle: "" }));
  if (scenes.length < 2) return [];
  scenes[0].subtitle = item.goal === "저장 늘리기" ? "이것만 알면 돼요" : "";
  scenes[Math.min(1, scenes.length - 1)].subtitle ||= item.topic;
  scenes[scenes.length - 1].subtitle = CTA[item.goal] ?? "편하게 들러 주세요";
  return scenes;
}

export function ruleReelScript(item: ContentPlanItem): ReelScene[] {
  const fromFormula = item.steps ? stepsToScenes(item.steps, item) : [];
  if (fromFormula.length >= 3) return fromFormula;
  return [
    { time: "0~2초", scene: "완성된 모습을 화면 가득 클로즈업 (첫 장면이 가장 중요해요)", subtitle: "" },
    { time: "2~5초", scene: "만드는 손이나 준비하는 과정을 위에서 2~3컷", subtitle: item.topic },
    { time: "5~9초", scene: "가장 맛있어 보이는(예뻐 보이는) 순간을 천천히", subtitle: "직접 보여 드릴게요" },
    { time: "9~12초", scene: "가게 간판·메뉴판 또는 자리 전체 모습", subtitle: CTA[item.goal] ?? "편하게 들러 주세요" },
  ];
}

export function ruleSlides(item: ContentPlanItem): string[] {
  const fromFormula = (item.steps ?? []).filter((x) => /^\s*\d+(~\d+)?장/.test(x));
  if (fromFormula.length >= 3) return fromFormula;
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
  if (item.contentType === "photo" && item.steps?.length) return [...item.steps, light];
  if (item.contentType === "reels") return ["세로 화면으로 찍기 (전체 10~15초)", ...ruleReelScript(item).map((s) => `${s.time}: ${s.scene}`), light];
  if (item.contentType === "carousel") return ["같은 자리·같은 각도로 4~5장", "표지 사진은 가장 눈에 띄는 한 장", light];
  return [category === "cafe" ? "45도 각도로 메뉴가 화면의 3분의 2를 차지하게" : "결과가 잘 보이게 정면에서 한 장", light, "손이나 사람이 살짝 나오면 더 생동감 있어요"];
}

function topicOf(item: ContentPlanItem): string {
  return item.formulaId?.split("-")[0] ?? "";
}

/** 규칙 기반 캡션 본문: 공식 주제별로 사장님이 채울 빈칸([가격] 등)을 남깁니다 */
function ruleCaption(item: ContentPlanItem, ctx: DraftContext): { firstLine: string; lines: string[] } {
  const friendly = ctx.profile?.tone !== "polite";
  const menu = item.menu ?? item.topic;
  const price = ctx.profile?.menus.find((m) => m.name === item.menu)?.price || "[가격]";
  switch (topicOf(item)) {
    case "new":
      return {
        firstLine: friendly ? `${menu} 새로 나왔어요 ✨` : `${eulReul(menu)} 새로 선보입니다.`,
        lines: [`${ctx.storeName}에서 이번에 새로 준비했어요.`, `가격: ${price} · 기간: [기간]`],
      };
    case "event": {
      const ev = item.topic.replace(/\s*안내$/, "");
      return { firstLine: `${ev}, 지금 받고 있어요 📌`, lines: ["무엇을: [내용]", "방법: [예약·참여 방법]", "마감: [마감일]"] };
    }
    case "process":
      return { firstLine: friendly ? `${menu}, 이렇게 만들어요 👀` : `${eunNeun(menu)} 이렇게 만들어집니다.`, lines: ["처음부터 끝까지 짧게 담아 봤어요."] };
    case "info":
      return { firstLine: `${item.topic}, 저장해 두고 보세요 📌`, lines: ["넘겨 보시면 하나씩 정리해 뒀어요."] };
    case "people":
      return { firstLine: friendly ? "오늘의 단골 손님 이야기 🙌" : "오늘은 단골 손님 이야기를 전합니다.", lines: ["(허락받고 올려요)", "다음 주인공을 댓글로 추천해 주세요!"] };
    case "mood":
      return { firstLine: friendly ? `${ctx.storeName}, 이런 자리가 있어요 ☀️` : `${ctx.storeName}의 자리를 소개합니다.`, lines: ["[영업시간]"] };
    case "showcase":
      return { firstLine: friendly ? `오늘의 ${menu} ✨` : `오늘의 ${menu}입니다.`, lines: [`가격: ${price}`] };
  }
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
  return { firstLine, lines: [body] };
}

/** 키가 없거나 AI가 실패할 때 쓰는 규칙 기반 초안 */
export function ruleDraft(item: ContentPlanItem, ctx: DraftContext): ContentDraft {
  const { firstLine, lines } = ruleCaption(item, ctx);
  const caption = applyStyle([firstLine, ...lines, CTA[item.goal] ?? ""].join("\n").trim(), ctx.profile);
  const draft: ContentDraft = {
    itemId: item.id,
    source: "rule",
    createdAt: new Date().toISOString(),
    firstLine: applyStyle(firstLine, ctx.profile),
    caption,
    hashtags: ruleHashtags(item, ctx),
    shotList: ruleShotList(item, ctx.category),
    reelScript: item.contentType === "reels" ? ruleReelScript(item) : null,
    slides: item.contentType === "carousel" ? ruleSlides(item) : null,
    copyNote: "",
  };
  return withCopyNote(draft, item);
}

/** 근거 게시물 전부와 비교해 가장 많이 겹친 결과 */
export function copyAgainstRefs(item: ContentPlanItem, caption: string) {
  const checks = refsOf(item).map((r) => checkCopy(r.caption, caption));
  if (checks.length === 0) return null;
  return checks.reduce((a, b) => (b.tooSimilar && !a.tooSimilar) || b.ratio > a.ratio ? b : a);
}

function withCopyNote(d: ContentDraft, item: ContentPlanItem): ContentDraft {
  const c = copyAgainstRefs(item, d.caption);
  if (!c) return { ...d, copyNote: "참고 게시물 없이 새로 썼어요." };
  return { ...d, copyNote: `근거 게시물과 겹치는 표현 검사 ${c.tooSimilar ? "주의" : "통과"} (겹침 ${Math.round(c.ratio * 100)}%)` };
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

const SYSTEM = `당신은 동네 소상공인(카페·네일숍·뷰티숍) 사장님이 직접 쓰는 인스타 콘텐츠 제작 도구입니다.
이번 달 게시물 계획 하나와 그 계획이 따르는 "공식"(같은 업종 잘된 게시물의 구성)을 받아, 사장님이 바로 찍고 올릴 수 있는 게시물 초안을 만듭니다.

반드시 지킬 것:
- 사장님이 고른 말투(존댓말/친근한 말투, 이모지 양)와 최근 캡션 첫 줄에 맞춰 새로 씁니다.
- 공식의 구성 순서를 따릅니다. 근거 게시물은 구성만 참고하고, 문장·표현·상호·고유 메뉴·이벤트 내용은 가져오지 않습니다.
- 사장님이 정한 "쓰면 안 되는 말"은 쓰지 않습니다.
- 메뉴 가격은 사장님이 입력한 값만 씁니다.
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
    가게정보: ctx.profile
      ? {
          동네: ctx.profile.area,
          메뉴와가격: ctx.profile.menus,
          말투: ctx.profile.tone === "polite" ? "차분한 존댓말" : "친근한 말투(~요)",
          이모지: ctx.profile.emoji === "few" ? "거의 안 씀" : "적당히",
          쓰면안되는말: ctx.profile.bannedWords,
          찍을수있는것: ctx.profile.canShoot,
        }
      : null,
    공식: item.formulaName ? { 이름: item.formulaName, 구성순서: item.steps ?? [] } : null,
    근거게시물: refsOf(item).map((r) => ({ 설명: r.label, 캡션: r.caption.slice(0, 500) })),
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

function fromAi(item: ContentPlanItem, out: z.infer<typeof DraftSchema>, ctx: DraftContext): ContentDraft {
  return {
    itemId: item.id,
    source: "ai",
    createdAt: new Date().toISOString(),
    firstLine: applyStyle(out.firstLine, ctx.profile),
    caption: applyStyle(out.caption, ctx.profile),
    hashtags: out.hashtags.map((t) => t.replace(/^#/, "")).filter((t) => !(ctx.profile?.bannedWords ?? []).some((w) => w && t.includes(w))),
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
    const d1 = fromAi(item, first, ctx);
    const c1 = copyAgainstRefs(item, d1.caption);
    if (!c1 || !c1.tooSimilar) return withCopyNote(d1, item);

    const overlap = c1.overlap;
    const second = await callClaude(item, ctx, `앞서 쓴 캡션이 근거 게시물과 너무 비슷했습니다${overlap ? `(겹친 부분: "${overlap}")` : ""}. 완전히 새로 써 주세요.`);
    if (second) {
      const d2 = fromAi(item, second, ctx);
      if (!copyAgainstRefs(item, d2.caption)?.tooSimilar) return withCopyNote(d2, item);
      const rule = ruleDraft(item, ctx);
      return { ...d2, firstLine: rule.firstLine, caption: rule.caption, copyNote: "AI 캡션이 근거 게시물과 비슷해서 기본 캡션으로 바꿨어요." };
    }
    return ruleDraft(item, ctx);
  } catch (e) {
    console.error("게시물 초안 생성 실패, 규칙 기반으로 대체합니다", e);
    return ruleDraft(item, ctx);
  }
}
