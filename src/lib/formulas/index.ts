import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Category, ContentType } from "../types";
import { CATEGORY_LABEL, CONTENT_TYPE_LABEL } from "../types";
import { isMockMode } from "../config";
import { kstParts, weekStartOf } from "../dates";
import { getStore } from "../store";
import { firstLineOf, hookStyleOf } from "../inspire/features";
import type { HookStyle } from "../inspire/types";
import { liftLabel, loadHits, type HitPost } from "../hits";
import { cutText } from "../format";
import { classifyTopic, TOPICS, type TopicId } from "./topics";

export interface FormulaRef {
  label: string;
  permalink: string;
  caption: string;
  contentType: ContentType;
  lift: number;
  liftText: string;
}

/** 잘된 게시물들의 공통점 = "공식". 문장이 아니라 구성이라 그대로 써도 베끼기가 아닙니다 */
export interface Formula {
  id: string; // `${topic}-${contentType}`
  category: Category;
  topic: TopicId;
  contentType: ContentType;
  name: string;
  summary: string;
  goal: string;
  hook: HookStyle;
  /** 구성 순서. {메뉴}는 가게 메뉴 이름으로 바뀝니다 */
  steps: string[];
  bestDow: string | null;
  bestHour: number | null;
  evidenceCount: number;
  avgLift: number;
  /** 근거 게시물이 2개 이하면 아직 약한 공식 */
  weak: boolean;
  refs: FormulaRef[];
}

export interface FormulaSet {
  category: Category;
  weekStart: string;
  generatedAt: string;
  source: "ai" | "rule";
  hitsCount: number;
  formulas: Formula[];
}

const MAX_FORMULAS = 15;

const HOOK_HINT: Record<HookStyle, string> = {
  question: "질문으로 시작 (예: 이거 무슨 메뉴일까요?)",
  event: "혜택을 첫 줄에",
  limited: "한정·마감을 첫 줄에",
  new: "'새로 나왔어요'를 첫 줄에",
  emoji: "짧은 문장 + 이모지",
  plain: "짧은 한 문장",
};
export { HOOK_HINT };

function mode<T>(values: T[]): T | null {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: T | null = null;
  let n = 0;
  for (const [v, c] of counts) if (c > n) [best, n] = [v, c];
  return best;
}

const strength = (f: Pick<Formula, "avgLift" | "evidenceCount">) => f.avgLift * Math.log2(f.evidenceCount + 1);

/** 규칙 기반 공식 뽑기: 주제 × 형식으로 묶고, 묶음마다 공통점을 정리 */
export function extractFormulas(hits: HitPost[], category: Category): Formula[] {
  const groups = new Map<string, HitPost[]>();
  for (const h of hits) {
    const key = `${classifyTopic(h.caption)}-${h.contentType}`;
    groups.set(key, [...(groups.get(key) ?? []), h]);
  }
  const formulas: Formula[] = [];
  for (const [id, list] of groups) {
    const [topic, contentType] = id.split("-") as [TopicId, ContentType];
    const def = TOPICS[topic];
    const sorted = [...list].sort((a, b) => b.lift - a.lift);
    const parts = list.map((h) => kstParts(h.timestamp));
    const avgLift = list.reduce((s, h) => s + h.lift, 0) / list.length;
    formulas.push({
      id,
      category,
      topic,
      contentType,
      name: def.name,
      summary: def.summary,
      goal: def.goal,
      hook: mode(list.map((h) => hookStyleOf(firstLineOf(h.caption)))) ?? "plain",
      steps: def.steps[contentType],
      bestDow: list.length >= 2 ? mode(parts.map((p) => p.dow)) : null,
      bestHour: list.length >= 2 ? mode(parts.map((p) => (p.hour < 11 ? 9 : p.hour < 14 ? 12 : p.hour < 17 ? 15 : p.hour < 21 ? 19 : 21))) : null,
      evidenceCount: list.length,
      avgLift,
      weak: list.length <= 2,
      refs: sorted.slice(0, 4).map((h) => ({
        label: `${h.ownerLabel} · ${cutText(firstLineOf(h.caption), 30)}`,
        permalink: h.permalink,
        caption: h.caption,
        contentType: h.contentType,
        lift: h.lift,
        liftText: liftLabel(h),
      })),
    });
  }
  return formulas.sort((a, b) => Number(a.weak) - Number(b.weak) || strength(b) - strength(a)).slice(0, MAX_FORMULAS);
}

const RefineSchema = z.object({
  formulas: z.array(
    z.object({
      id: z.string(),
      name: z.string().describe("공식 이름, 18자 안팎, 쉬운 말 (예: 새 메뉴는 이름보다 모습 먼저)"),
      summary: z.string().describe("한 문장 설명"),
      steps: z.array(z.string()).min(2).max(6).describe("구성 순서. 릴스는 '0~2초: …', 넘겨 보는 사진은 '1장: …'. 가게 메뉴 자리는 {메뉴}"),
    }),
  ),
});

const SYSTEM = `당신은 동네 소상공인(카페·네일숍·뷰티숍) 인스타그램 콘텐츠 분석가입니다.
같은 업종에서 평소보다 반응이 크게 좋았던 게시물들을 주제·형식별로 묶어 두었습니다.
묶음마다 "다른 가게도 따라 할 수 있는 구성 공식"을 정리합니다.

원칙:
- 원문 문장·상호·고유 메뉴 이름·이벤트 내용은 가져오지 않습니다. 구성(장면 순서, 첫 줄 방식, 마무리)만 씁니다.
- 가게 메뉴가 들어갈 자리는 {메뉴}로 씁니다.
- 사장님이 바로 이해하는 쉬운 한국어로 씁니다. "도달·참여율·캐러셀·후킹" 대신 "본 사람, 좋아요·댓글, 넘겨 보는 사진, 첫 장면"이라고 씁니다.`;

/** 키가 있으면 AI가 공식 이름·설명·구성 순서를 근거 게시물에 맞게 다듬습니다 (업종별 주 1번) */
async function refineWithAi(formulas: Formula[], category: Category): Promise<Formula[] | null> {
  if (isMockMode() || !process.env.ANTHROPIC_API_KEY || formulas.length === 0) return null;
  try {
    const client = new Anthropic();
    const payload = {
      업종: CATEGORY_LABEL[category],
      묶음: formulas.map((f) => ({
        id: f.id,
        주제: TOPICS[f.topic].label,
        형식: CONTENT_TYPE_LABEL[f.contentType],
        기본구성: f.steps,
        평소대비: `${f.avgLift.toFixed(1)}배`,
        근거게시물캡션: f.refs.map((r) => r.caption.replace(/#[^\s#]+/g, "").trim().slice(0, 300)),
      })),
    };
    const response = await client.beta.messages.parse({
      model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5",
      max_tokens: 16000,
      system: SYSTEM,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(RefineSchema) },
      messages: [{ role: "user", content: JSON.stringify(payload) }],
    });
    const out = response.parsed_output;
    if (response.stop_reason === "refusal" || !out) return null;
    const byId = new Map(out.formulas.map((f) => [f.id, f]));
    return formulas.map((f) => {
      const r = byId.get(f.id);
      return r ? { ...f, name: r.name, summary: r.summary, steps: r.steps } : f;
    });
  } catch (e) {
    console.error("공식 다듬기 실패, 기본 공식을 씁니다", e);
    return null;
  }
}

/** 이번 주 업종 공식: 저장된 게 있으면 그대로, 없으면 만들어 저장 (업종마다 주 1번, 모든 가게가 같이 씀) */
export async function getFormulaSet(category: Category, now = new Date(), hits?: HitPost[]): Promise<FormulaSet> {
  const store = getStore();
  const weekStart = weekStartOf(now);
  const saved = await store.getFormulaSet(category, weekStart);
  if (saved) return saved;
  const list = hits ?? (await loadHits(category, now));
  const rule = extractFormulas(list, category);
  const refined = await refineWithAi(rule, category);
  const set: FormulaSet = {
    category,
    weekStart,
    generatedAt: new Date().toISOString(),
    source: refined ? "ai" : "rule",
    hitsCount: list.length,
    formulas: refined ?? rule,
  };
  await store.saveFormulaSet(set);
  return set;
}

/** {메뉴} 자리에 실제 메뉴 이름 넣기 */
export function fillMenu(text: string, menu: string): string {
  return text.replaceAll("{메뉴}", menu);
}
