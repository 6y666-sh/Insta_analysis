import { modelFor, trackUsage } from "@/lib/ai/models";
import { aiClient } from "@/lib/ai/client";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Category } from "../types";
import { CATEGORY_LABEL, CONTENT_TYPE_LABEL } from "../types";
import { aiEnabled } from "../config";
import { checkCopy } from "../inspire/similarity";
import { eulReul, eunNeun } from "../josa";
import { shortDay } from "./months";
import { TONES, mimicSampleOf, normalizeTone, type Register, type StoreProfile, type ToneId } from "../profile/types";
import { analyzeToneSample, describeHabits, mimicStyle } from "../profile/mimic";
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
  // "내 말투 따라 하기": 평소 글의 말끝·물결·웃음·느낌표·이모지 습관대로
  const sample = mimicSampleOf(profile);
  const habits = sample ? analyzeToneSample(sample) : null;
  if (habits) t = mimicStyle(t, habits);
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

/** 마무리 한 줄: 목적 × 문장 끝 형태(합니다체·해요체·반말) */
const CTA: Record<string, Record<Register, string>> = {
  "새 손님 끌기": { formal: "처음 오시는 분도 편하게 방문해 주세요.", yo: "처음 오시는 분도 편하게 들러 주세요.", banmal: "처음 와도 편하게 들러!" },
  "방문 늘리기": { formal: "이번 주에 들러 주시면 반갑게 맞이하겠습니다.", yo: "이번 주에 가볍게 들러 주세요!", banmal: "이번 주에 가볍게 들러!" },
  "예약 늘리기": { formal: "예약은 프로필 링크나 DM으로 받습니다.", yo: "예약은 프로필 링크나 DM으로 편하게 주세요.", banmal: "예약은 프로필 링크나 DM으로 편하게 해 줘." },
  "저장 늘리기": { formal: "필요하실 때 보실 수 있게 저장해 두세요.", yo: "필요할 때 다시 볼 수 있게 저장해 두세요.", banmal: "필요할 때 다시 보게 저장해 둬." },
  "단골 만들기": { formal: "여러분의 이야기도 댓글로 들려주세요.", yo: "여러분 이야기도 댓글로 들려주세요.", banmal: "여러분 이야기도 댓글로 들려줘." },
};
const CTA_DEFAULT: Record<Register, string> = { formal: "편하게 방문해 주세요.", yo: "편하게 들러 주세요", banmal: "편하게 들러!" };

export function toneOf(profile: StoreProfile | null | undefined): ToneId {
  return normalizeTone(profile?.tone);
}
function registerOf(profile: StoreProfile | null | undefined): Register {
  return TONES[toneOf(profile)].register;
}
export function ctaFor(goal: string, register: Register = "yo"): string {
  return CTA[goal]?.[register] ?? CTA_DEFAULT[register];
}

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
export function stepsToScenes(steps: string[], item: ContentPlanItem, register: Register = "yo"): ReelScene[] {
  const scenes = steps
    .map((s) => s.match(/^\s*([\d~]+초)\s*[:：]\s*(.+)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ time: m[1], scene: m[2], subtitle: "" }));
  if (scenes.length < 2) return [];
  scenes[0].subtitle = item.goal === "저장 늘리기" ? (register === "banmal" ? "이것만 알면 돼" : register === "formal" ? "이것만 알면 됩니다" : "이것만 알면 돼요") : "";
  scenes[Math.min(1, scenes.length - 1)].subtitle ||= item.topic;
  scenes[scenes.length - 1].subtitle = ctaFor(item.goal, register);
  return scenes;
}

export function ruleReelScript(item: ContentPlanItem, register: Register = "yo"): ReelScene[] {
  const fromFormula = item.steps ? stepsToScenes(item.steps, item, register) : [];
  if (fromFormula.length >= 3) return fromFormula;
  return [
    { time: "0~2초", scene: "완성된 모습을 화면 가득 클로즈업 (첫 장면이 가장 중요해요)", subtitle: "" },
    { time: "2~5초", scene: "만드는 손이나 준비하는 과정을 위에서 2~3컷", subtitle: item.topic },
    { time: "5~9초", scene: "가장 맛있어 보이는(예뻐 보이는) 순간을 천천히", subtitle: register === "banmal" ? "직접 보여 줄게" : register === "formal" ? "직접 보여 드립니다" : "직접 보여 드릴게요" },
    { time: "9~12초", scene: "가게 간판·메뉴판 또는 자리 전체 모습", subtitle: ctaFor(item.goal, register) },
  ];
}

export function ruleSlides(item: ContentPlanItem, register: Register = "yo"): string[] {
  const fromFormula = (item.steps ?? []).filter((x) => /^\s*\d+(~\d+)?장/.test(x));
  if (fromFormula.length >= 3) return fromFormula;
  return [
    `1장 (표지): "${item.topic}" 큰 글씨 + 대표 사진`,
    "2장: 첫 번째 내용 사진 + 한 줄 설명",
    "3장: 두 번째 내용 사진 + 한 줄 설명",
    "4장: 세 번째 내용 사진 + 한 줄 설명",
    `5장 (마무리): "${ctaFor(item.goal, register)}" 안내`,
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

type Caption = { firstLine: string; lines: string[] };

/** 규칙 기반 캡션 본문: 공식 주제 × 말투. 사장님이 채울 빈칸([가격] 등)은 남깁니다 */
export function ruleCaption(item: ContentPlanItem, ctx: DraftContext): Caption {
  const tone = toneOf(ctx.profile);
  const reg = TONES[tone].register;
  const by = <T>(m: Record<ToneId, T>): T => m[tone];
  const r3 = (formal: string, yo: string, banmal: string) => (reg === "formal" ? formal : reg === "banmal" ? banmal : yo);
  const menu = item.menu ?? item.topic;
  const store = ctx.storeName;
  const price = ctx.profile?.menus.find((m) => m.name === item.menu)?.price || "[가격]";
  const priceLine = `가격: ${price} · 기간: [기간]`;
  switch (topicOf(item)) {
    case "new":
      return by<Caption>({
        polite: { firstLine: `${eulReul(menu)} 새로 선보입니다.`, lines: [`${store}에서 이번에 새로 준비했습니다.`, priceLine] },
        warm: { firstLine: `${menu} 새로 나왔어요, 꼭 보여 드리고 싶었어요 :)`, lines: [`${store}에서 정성껏 준비했어요.`, priceLine] },
        playful: { firstLine: `${menu} 나왔습니다~ 준비하면서 저희가 제일 신났어요 😂`, lines: [`${store} 이번 달 야심작이에요.`, priceLine] },
        emotional: { firstLine: `이번 계절의 ${menu}.`, lines: ["계절을 담아 천천히 준비했어요.", priceLine] },
        info: { firstLine: `신메뉴 ${menu} · ${price} · 기간 [기간]`, lines: [`${store}에서 판매합니다.`] },
        casual: { firstLine: `${menu} 새로 나왔어! ✨`, lines: [`${store}에서 이번에 새로 만들었어.`, priceLine] },
      });
    case "event": {
      const ev = item.topic.replace(/\s*안내$/, "");
      const lines = ["무엇을: [내용]", "방법: [예약·참여 방법]", "마감: [마감일]"];
      return by<Caption>({
        polite: { firstLine: `${ev} 안내드립니다.`, lines },
        warm: { firstLine: `${ev}, 지금 받고 있어요 📌`, lines },
        playful: { firstLine: `${ev} 시작합니다~ 놓치면 아쉬워요 📌`, lines },
        emotional: { firstLine: `${ev}, 특별한 날을 함께 준비해요.`, lines },
        info: { firstLine: `${ev} · 마감 [마감일]`, lines: lines.slice(0, 2) },
        casual: { firstLine: `${ev} 지금 받는 중! 📌`, lines },
      });
    }
    case "process": {
      const line = r3("처음부터 끝까지 짧게 담았습니다.", "처음부터 끝까지 짧게 담아 봤어요.", "처음부터 끝까지 짧게 찍어 봤어.");
      return by<Caption>({
        polite: { firstLine: `${eunNeun(menu)} 이렇게 만들어집니다.`, lines: [line] },
        warm: { firstLine: `${menu}, 이렇게 정성껏 만들어요 👀`, lines: [line] },
        playful: { firstLine: `${menu} 만드는 과정 대공개 👀 (생각보다 손이 많이 가요)`, lines: [line] },
        emotional: { firstLine: `${menu}, 완성되기까지의 시간.`, lines: [line] },
        info: { firstLine: `${menu} 만드는 과정 · [소요 시간]`, lines: ["순서대로 짧게 정리했습니다."] },
        casual: { firstLine: `${menu} 이렇게 만들어 👀`, lines: [line] },
      });
    }
    case "info": {
      const line = r3("넘겨 보시면 하나씩 정리되어 있습니다.", "넘겨 보시면 하나씩 정리해 뒀어요.", "넘기면 하나씩 정리해 뒀어.");
      return by<Caption>({
        polite: { firstLine: `${item.topic}, 정리해 드립니다.`, lines: [line] },
        warm: { firstLine: `${item.topic}, 저장해 두고 보세요 📌`, lines: [line] },
        playful: { firstLine: `${item.topic}, 이것만 알면 단골 인정 📌`, lines: [line] },
        emotional: { firstLine: `${item.topic}, 천천히 넘겨 보세요.`, lines: [line] },
        info: { firstLine: `${item.topic} 한눈에 정리`, lines: [line] },
        casual: { firstLine: `${item.topic}, 저장해 두고 봐 📌`, lines: [line] },
      });
    }
    case "people": {
      const lines = [r3("(허락받고 올립니다)", "(허락받고 올려요)", "(허락받고 올려)"), r3("다음 주인공을 댓글로 추천해 주세요.", "다음 주인공을 댓글로 추천해 주세요!", "다음 주인공 댓글로 추천해 줘!")];
      return by<Caption>({
        polite: { firstLine: "오늘은 단골 손님 이야기를 전합니다.", lines },
        warm: { firstLine: "오늘의 단골 손님 이야기 🙌", lines },
        playful: { firstLine: "오늘의 단골 손님 등장 🙌 (사장님보다 메뉴를 더 잘 아세요)", lines },
        emotional: { firstLine: "자주 오시는 얼굴, 오늘의 이야기.", lines },
        info: { firstLine: "단골 손님 인터뷰 · [이름 또는 별명]", lines },
        casual: { firstLine: "오늘의 단골 손님 이야기 🙌", lines },
      });
    }
    case "mood":
      return by<Caption>({
        polite: { firstLine: `${store}의 자리를 소개합니다.`, lines: ["[영업시간]"] },
        warm: { firstLine: `${store}, 이런 자리가 있어요 ☀️`, lines: ["[영업시간]"] },
        playful: { firstLine: `${store} 명당 자리 공개합니다 ☀️ (일찍 오셔야 해요)`, lines: ["[영업시간]"] },
        emotional: { firstLine: `오후의 빛이 머무는 자리, ${store}.`, lines: ["[영업시간]"] },
        info: { firstLine: `${store} 자리 안내 · [좌석 수] · [영업시간]`, lines: [] },
        casual: { firstLine: `${store}에 이런 자리 있어 ☀️`, lines: ["[영업시간]"] },
      });
    case "showcase":
      return by<Caption>({
        polite: { firstLine: `오늘의 ${menu}입니다.`, lines: [`가격: ${price}`] },
        warm: { firstLine: `오늘의 ${menu}, 정성껏 준비했어요 ✨`, lines: [`가격: ${price}`] },
        playful: { firstLine: `오늘의 ${menu} ✨ 사진보다 실물이 더 나아요`, lines: [`가격: ${price}`] },
        emotional: { firstLine: `오늘의 ${menu}, 오늘의 기분.`, lines: [`가격: ${price}`] },
        info: { firstLine: `${menu} · ${price}`, lines: [] },
        casual: { firstLine: `오늘의 ${menu} ✨`, lines: [`가격: ${price}`] },
      });
  }
  const firstLine =
    item.goal === "저장 늘리기"
      ? `${item.topic}, ${r3("저장해 두고 보세요", "저장해 두고 보세요", "저장해 두고 봐")} 📌`
      : item.goal === "단골 만들기"
        ? r3(`오늘은 ${eulReul(item.topic)} 이야기하겠습니다`, `오늘은 ${eulReul(item.topic)} 이야기해 볼게요`, `오늘은 ${eulReul(item.topic)} 이야기해 볼게`)
        : by({
            polite: `${item.topic}, 소개합니다.`,
            warm: `${item.topic} ✨`,
            playful: `${item.topic} 나왔습니다~ ✨`,
            emotional: `${item.topic}, 오늘의 장면.`,
            info: `${item.topic} 안내`,
            casual: `${item.topic} 보러 와 ✨`,
          });
  const body =
    item.contentType === "carousel"
      ? r3("넘겨 보시면 하나씩 자세히 보여 드립니다.", "넘겨 보시면 하나씩 자세히 보여 드릴게요.", "넘겨 보면 하나씩 자세히 보여 줄게.")
      : item.contentType === "reels"
        ? r3("짧은 영상으로 담았습니다.", "짧은 영상으로 담아 봤어요.", "짧은 영상으로 담아 봤어.")
        : r3(`${store}에서 정성껏 준비했습니다.`, `${store}에서 정성껏 준비했어요.`, `${store}에서 정성껏 준비했어.`);
  return { firstLine, lines: [body] };
}

/** 키가 없거나 AI가 실패할 때 쓰는 규칙 기반 초안 */
export function ruleDraft(item: ContentPlanItem, ctx: DraftContext): ContentDraft {
  const { firstLine, lines } = ruleCaption(item, ctx);
  const reg = registerOf(ctx.profile);
  const caption = applyStyle([firstLine, ...lines, ctaFor(item.goal, reg)].join("\n").trim(), ctx.profile);
  const draft: ContentDraft = {
    itemId: item.id,
    source: "rule",
    createdAt: new Date().toISOString(),
    firstLine: applyStyle(firstLine, ctx.profile),
    caption,
    hashtags: ruleHashtags(item, ctx),
    shotList: ruleShotList(item, ctx.category),
    reelScript: item.contentType === "reels" ? ruleReelScript(item, reg) : null,
    slides: item.contentType === "carousel" ? ruleSlides(item, reg) : null,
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

export const DraftSchema = z.object({
  firstLine: z.string().describe("캡션 첫 줄, 25자 안팎, 눌러 보고 싶게"),
  caption: z.string().describe("첫 줄을 포함한 캡션 전체 3~5줄, 해시태그 제외"),
  hashtags: z.array(z.string()).describe("# 없이, 8~15개"),
  shotList: z.array(z.string()).describe("휴대폰으로 따라 찍을 촬영 목록, 3~6개"),
  reelScript: z
    .array(z.object({ time: z.string().describe("예: 0~2초"), scene: z.string(), subtitle: z.string().describe("화면 자막, 없으면 빈 문자열") }))
    .nullable()
    .describe("릴스일 때만 4~6장면, 아니면 null"),
  slides: z.array(z.string()).nullable().describe("카드뉴스일 때만 장별 내용 4~7개, 아니면 null"),
});

export const DRAFT_SYSTEM = `당신은 동네 소상공인(카페·네일숍·뷰티숍) 사장님이 직접 쓰는 인스타 콘텐츠 제작 도구입니다.
이번 달 게시물 계획 하나와 그 계획이 따르는 "공식"(같은 업종 잘된 게시물의 구성)을 받아, 사장님이 바로 찍고 올릴 수 있는 게시물 초안을 만듭니다.

반드시 지킬 것:
- 캡션·첫 줄·릴스 자막·카드뉴스 글은 가게정보.말투(설명과 예시 문장)를 따라 새로 씁니다. 반말 말투면 반말로 씁니다. "사장님글예시"가 있으면 그 글의 문장 길이·끝맺음(예: ~용)·물결·웃음(ㅎㅎ)·느낌표·이모지 습관을 가장 먼저 그대로 따르되, 문장을 그대로 가져오지는 않습니다.
- 공식의 구성 순서를 따릅니다. 근거 게시물은 구성만 참고하고, 문장·표현·상호·고유 메뉴·이벤트 내용은 가져오지 않습니다.
- 사장님이 정한 "쓰면 안 되는 말"은 쓰지 않습니다.
- 메뉴 가격은 사장님이 입력한 값만 씁니다.
- 가격·혜택·수량처럼 사장님이 정해야 하는 내용은 지어내지 말고 [가격], [혜택]처럼 빈칸으로 둡니다.
- 촬영 목록과 릴스 대본은 휴대폰 하나로 혼자 따라 할 수 있게 구체적으로 씁니다.
- 촬영 목록 같은 사장님께 드리는 안내는 쉬운 한국어 존댓말로 씁니다.`;

/** 초안 요청에 넣는 입력 (모델 비교 스크립트도 같은 입력을 써요) */
export function draftPayload(item: ContentPlanItem, ctx: DraftContext) {
  return {
    업종: CATEGORY_LABEL[ctx.category],
    가게: ctx.storeName,
    말투참고: ctx.myFirstLines,
    자주쓰는태그: ctx.myTags,
    계획: { 날짜: `${shortDay(item.date)} ${item.time}`, 형식: CONTENT_TYPE_LABEL[item.contentType], 주제: item.topic, 목적: item.goal, 근거: item.reason },
    가게정보: ctx.profile
      ? {
          동네: ctx.profile.area,
          메뉴와가격: ctx.profile.menus,
          말투: mimicSampleOf(ctx.profile)
            ? { 이름: "사장님 평소 말투 따라 하기", 설명: "사장님글예시의 말투를 1순위로 그대로 따름", 읽은습관: describeHabits(analyzeToneSample(mimicSampleOf(ctx.profile)!) ?? analyzeToneSample("오늘도 준비했어요. 편하게 들러 주세요.")!) }
            : { 이름: TONES[toneOf(ctx.profile)].label, 설명: TONES[toneOf(ctx.profile)].guide, 예시문장: TONES[toneOf(ctx.profile)].samples[ctx.category] },
          사장님글예시: mimicSampleOf(ctx.profile) ?? undefined,
          이모지: ctx.profile.emoji === "few" ? "거의 안 씀" : "적당히",
          쓰면안되는말: ctx.profile.bannedWords,
          찍을수있는것: ctx.profile.canShoot,
        }
      : null,
    공식: item.formulaName ? { 이름: item.formulaName, 구성순서: item.steps ?? [] } : null,
    근거게시물: refsOf(item).map((r) => ({ 설명: r.label, 캡션: r.caption.slice(0, 500) })),
  };
}

async function callClaude(item: ContentPlanItem, ctx: DraftContext, feedback?: string) {
  const client = aiClient("monthlyDraft");
  const payload = draftPayload(item, ctx);
  const response = await client.beta.messages.parse({
    model: await modelFor("monthlyDraft"),
    max_tokens: 16000,
    system: DRAFT_SYSTEM,
    output_config: { effort: "medium", format: betaZodOutputFormat(DraftSchema) },
    messages: [{ role: "user", content: `${JSON.stringify(payload)}${feedback ? `\n\n${feedback}` : ""}` }],
  });
  trackUsage(response.usage);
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
    // 구조화 출력은 배열 개수를 강제하지 않아서, 개수는 여기서 맞춰요 (모자라면 규칙 태그로 채우고 15개로 자름)
    hashtags: [...new Set([...out.hashtags.map((t) => t.replace(/^#/, "").trim()).filter(Boolean), ...ruleHashtags(item, ctx)])]
      .filter((t) => !(ctx.profile?.bannedWords ?? []).some((w) => w && t.includes(w)))
      .slice(0, Math.max(8, Math.min(15, out.hashtags.length))),
    shotList: out.shotList.length >= 3 ? out.shotList.slice(0, 6) : [...out.shotList, ...ruleShotList(item, ctx.category)].slice(0, 6),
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
  if (!aiEnabled()) return ruleDraft(item, ctx);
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
