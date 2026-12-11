import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Category, ContentType } from "../types";
import { CATEGORY_LABEL, CONTENT_TYPE_LABEL } from "../types";
import { isMockMode } from "../config";
import { fillMenu, type Formula } from "../formulas";
import { TOPICS, type TopicId } from "../formulas/topics";
import type { MonthlyInput, StoreProfile } from "../profile/types";
import { daysOf, dowOf, monthLabel } from "./months";
import type { ContentPlanItem } from "./types";

export const PLAN_SIZE = 12;

export const SEASON: Record<number, string> = {
  1: "새해", 2: "발렌타인", 3: "봄", 4: "벚꽃", 5: "가정의 달", 6: "초여름",
  7: "여름", 8: "한여름", 9: "가을", 10: "가을", 11: "늦가을", 12: "연말·크리스마스",
};

/** 메뉴 정보가 없을 때 {메뉴} 자리에 넣는 말 */
const MENU_WORD: Record<Category, string> = { cafe: "대표 메뉴", nail: "대표 디자인", beauty: "대표 시술" };

const INFO_TOPICS: Record<Category, string[]> = {
  cafe: ["집에서 {메뉴} 더 맛있게 먹는 법", "처음 오신 분께 추천하는 메뉴 3가지", "{메뉴} 포장해 갈 때 알아 둘 것"],
  nail: ["젤네일 오래 유지하는 법", "손톱이 짧아도 예쁜 디자인 고르는 법", "이번 달 인기 디자인 모음"],
  beauty: ["집에서 하는 관리 팁 3가지", "관리 주기, 이렇게 맞춰 주세요", "자주 받는 질문 모음"],
};

/** 형식 순서: 가장 잘 된 형식이 절반, 나머지 두 형식을 2:1로 (사진 1장은 적게) */
export function typeSequence(best: ContentType | null, n: number): ContentType[] {
  const lead: ContentType = best ?? "reels";
  const others = (["reels", "carousel", "photo"] as ContentType[]).filter((t) => t !== lead);
  const odd = [others[0], others[1], others[0]];
  return Array.from({ length: n }, (_, i) => (i % 2 === 0 ? lead : odd[((i - 1) / 2) % 3]));
}

/** 한 달 안에서 고른 요일들의 날짜를 n개, 고르게. 쉬는 날(날짜 숫자)은 뺍니다 */
export function pickDates(planMonth: string, preferred: string[], n: number, closedDays: number[] = []): string[] {
  const open = daysOf(planMonth).filter((d) => !closedDays.includes(Number(d.slice(8, 10))));
  const order = [...new Set([...preferred, "금", "화", "토", "수", "목", "월", "일"])];
  for (let k = 3; k <= 7; k++) {
    const dows = order.slice(0, k);
    const days = open.filter((d) => dows.includes(dowOf(d)));
    if (days.length >= n) {
      const step = days.length / n;
      return Array.from({ length: n }, (_, i) => days[Math.floor(i * step)]);
    }
  }
  return open.slice(0, n);
}

/** 사진·영상 여건에 맞는 형식별 개수 (12개 기준: 릴스 6 · 카드뉴스 4 · 사진 1장 2) */
export function typeQuota(canVideo: boolean, n = PLAN_SIZE): Record<ContentType, number> {
  if (!canVideo) {
    const carousel = Math.round(n * 0.6);
    return { reels: 0, carousel, photo: n - carousel };
  }
  const reels = Math.round(n / 2);
  const carousel = Math.round(n / 3);
  return { reels, carousel, photo: n - reels - carousel };
}

export interface PlanContext {
  category: Category;
  planMonth: string;
  storeName: string;
  profile: StoreProfile | null;
  input: MonthlyInput | null;
  formulas: Formula[];
  /** 우리 가게 지난달 기록에서 본 시간·요일 (없으면 공식·기본값) */
  fallbackHour: number | null;
  preferredDows: string[];
}

/** 사장님이 찍을 수 없는 장면이 들어간 공식은 뺍니다 */
export function usableFormula(f: Pick<Formula, "topic" | "contentType">, profile: StoreProfile | null): boolean {
  if (!profile) return true;
  if (f.contentType === "reels" && !profile.canShoot.video) return false;
  if (f.topic === "people" && !profile.canShoot.customers) return false;
  if (f.topic === "process" && !profile.canShoot.kitchen) return false;
  return true;
}

/** 업종 근거가 없을 때 쓰는 기본 공식 */
function defaultFormula(category: Category, topic: TopicId, contentType: ContentType): Formula {
  const def = TOPICS[topic];
  return {
    id: `${topic}-${contentType}`,
    category,
    topic,
    contentType,
    name: def.name,
    summary: def.summary,
    goal: def.goal,
    hook: "plain",
    steps: def.steps[contentType],
    bestDow: null,
    bestHour: null,
    evidenceCount: 0,
    avgLift: 1,
    weak: true,
    refs: [],
  };
}

interface Slot {
  formula: Formula;
  menu: string;
  topic: string;
  kind: "new" | "event" | "fill";
}

function topicText(f: Formula, menu: string, category: Category, season: string, infoIdx: number): string {
  switch (f.topic) {
    case "new":
      return `${season} ${menu} 소개`;
    case "process":
      return category === "cafe" ? `${menu} 만드는 과정` : `${menu} 시술 과정`;
    case "info":
      return fillMenu(INFO_TOPICS[category][infoIdx % INFO_TOPICS[category].length], menu);
    case "people":
      return "단골 손님 한 컷";
    case "mood":
      return "가게 자리와 분위기";
    case "event":
      return "이번 달 혜택 안내";
    default:
      return `오늘의 ${menu}`;
  }
}

/**
 * 규칙 기반 한 달 계획: 업종 공식 × 사장님 가게 정보.
 * 1) 이번 달 신메뉴마다 "새 메뉴 공개" 공식, 행사마다 "행사 안내" 공식을 먼저 넣고
 * 2) 남은 자리는 강한 공식부터 형식별 개수에 맞춰 채웁니다 (같은 공식은 최대 2번).
 * 행사·신메뉴는 사장님이 넣은 것만 씁니다. 없는 행사를 지어내지 않습니다.
 */
export function ruleContentPlan(ctx: PlanContext, n = PLAN_SIZE): ContentPlanItem[] {
  const { category, planMonth, profile, input } = ctx;
  const season = SEASON[Number(planMonth.slice(5, 7))];
  const quota = typeQuota(profile?.canShoot.video ?? true, n);
  const usable = ctx.formulas.filter((f) => usableFormula(f, profile));
  const menus = profile?.menus.map((m) => m.name).filter(Boolean) ?? [];
  let menuIdx = 0;
  const nextMenu = () => (menus.length ? menus[menuIdx++ % menus.length] : MENU_WORD[category]);

  const left = { ...quota };
  const pickFor = (topic: TopicId, prefer: ContentType[]): Formula => {
    const order = [...prefer, ...(["reels", "carousel", "photo"] as ContentType[]).filter((t) => !prefer.includes(t))].filter((t) => left[t] > 0);
    // 근거가 충분한 공식이 있으면 형식과 상관없이 그것부터 (공식 목록은 이미 강한 순)
    const strong = usable.find((x) => x.topic === topic && !x.weak && left[x.contentType] > 0);
    if (strong) return strong;
    for (const t of order) {
      const f = usable.find((x) => x.topic === topic && x.contentType === t);
      if (f) return f;
    }
    const t = order[0] ?? "carousel";
    return defaultFormula(category, topic, t);
  };

  const fixed: Slot[] = [];
  for (const m of (input?.newMenus ?? []).slice(0, 3)) {
    const f = pickFor("new", ["reels", "carousel", "photo"]);
    left[f.contentType]--;
    fixed.push({ formula: f, menu: m, topic: `${m} 첫 공개`, kind: "new" });
  }
  for (const e of (input?.events ?? []).slice(0, 2)) {
    const f = pickFor("event", ["carousel", "photo", "reels"]);
    left[f.contentType]--;
    fixed.push({ formula: f, menu: menus[0] ?? MENU_WORD[category], topic: `${e} 안내`, kind: "event" });
  }

  // 남은 자리: 강한 공식부터. 행사 공식은 사장님이 행사를 넣었을 때만, 새 메뉴 공식은 신메뉴가 없으면 1번만(계절 메뉴)
  const fills: Slot[] = [];
  const used = new Map<string, number>();
  let newUsed = fixed.some((s) => s.kind === "new") ? 99 : 0;
  let infoIdx = 0;
  const candidates = usable.filter((f) => f.topic !== "event");
  for (let round = 0; round < 2 && fills.length < n - fixed.length; round++) {
    for (const f of candidates) {
      if (fills.length >= n - fixed.length) break;
      if (left[f.contentType] <= 0 || (used.get(f.id) ?? 0) > round) continue;
      if (f.topic === "new" && newUsed >= 1) continue;
      if (f.topic === "new") newUsed++;
      const menu = nextMenu();
      fills.push({ formula: f, menu, topic: topicText(f, menu, category, season, f.topic === "info" ? infoIdx++ : 0), kind: "fill" });
      used.set(f.id, (used.get(f.id) ?? 0) + 1);
      left[f.contentType]--;
    }
  }
  // 그래도 모자라면 기본 공식으로 (근거가 적은 업종·조건)
  const fallbackTopics: TopicId[] = ["showcase", "info", "mood", "process", "people"];
  let k = 0;
  while (fills.length < n - fixed.length && k < 50) {
    const topic = fallbackTopics[k % fallbackTopics.length];
    const t = (["reels", "carousel", "photo"] as ContentType[]).find((x) => left[x] > 0) ?? "carousel";
    k++;
    if (!usableFormula({ topic, contentType: t }, profile)) continue;
    const f = defaultFormula(category, topic, t);
    const menu = nextMenu();
    fills.push({ formula: f, menu, topic: topicText(f, menu, category, season, topic === "info" ? infoIdx++ : 0), kind: "fill" });
    left[t] = Math.max(0, left[t] - 1);
  }

  // 순서: 행사 안내는 앞쪽(마감 전에), 신메뉴는 달 전체에 고르게, 나머지는 사이사이
  const order: (Slot | undefined)[] = Array(n).fill(undefined);
  const events = fixed.filter((s) => s.kind === "event");
  const news = fixed.filter((s) => s.kind === "new");
  events.forEach((s, i) => (order[i * 3 + 1] = s));
  news.forEach((s, i) => {
    let pos = Math.min(n - 1, Math.floor((i * n) / news.length));
    while (order[pos]) pos = (pos + 1) % n;
    order[pos] = s;
  });
  let fi = 0;
  for (let i = 0; i < n; i++) if (!order[i] && fi < fills.length) order[i] = fills[fi++];
  const slots = order.filter((s): s is Slot => !!s);

  const preferred = [...new Set([...slots.map((s) => s.formula.bestDow).filter((d): d is string => !!d), ...ctx.preferredDows])];
  const dates = pickDates(planMonth, preferred, slots.length, input?.closedDays ?? []);

  return slots.map((s, i) => {
    const f = s.formula;
    const hour = f.bestHour ?? ctx.fallbackHour ?? 19;
    let reason: string;
    if (s.kind === "new") reason = `이번 달 신메뉴라서 넣었어요. `;
    else if (s.kind === "event") reason = `입력하신 행사라서 앞쪽에 안내해요. `;
    else reason = "";
    reason +=
      f.evidenceCount > 0
        ? `같은 업종 잘된 게시물 ${f.evidenceCount}개가 쓴 구성이에요 (평소의 ${f.avgLift.toFixed(1)}배 반응).`
        : "아직 업종 근거가 적어 기본 구성으로 넣었어요.";
    return {
      id: `p${i + 1}`,
      date: dates[i],
      time: `${String(hour).padStart(2, "0")}:00`,
      contentType: f.contentType,
      topic: s.topic,
      goal: s.kind === "event" ? (category === "cafe" ? "방문 늘리기" : "예약 늘리기") : f.goal,
      reason,
      formulaId: f.id,
      formulaName: f.name,
      menu: s.kind === "event" ? undefined : s.menu,
      steps: f.steps.map((x) => fillMenu(x, s.menu)),
      refs: f.refs.slice(0, 2).map((r) => ({ label: r.label, permalink: r.permalink, caption: r.caption, liftText: r.liftText })),
    };
  });
}

const PlanSchema = z.object({
  items: z
    .array(
      z.object({
        date: z.string().describe("YYYY-MM-DD, 반드시 대상 달 안의 날짜, 쉬는 날 제외"),
        time: z.string().describe("HH:MM, 24시간"),
        formulaId: z.string().describe("쓸 공식 id (입력 목록 중 하나)"),
        topic: z.string().describe("게시물 주제, 20자 안팎, 가게 메뉴 이름을 넣어서"),
        menu: z.string().describe("이 게시물의 주인공 메뉴(디자인·시술) 이름"),
        goal: z.string().describe("새 손님 끌기 / 방문 늘리기 / 예약 늘리기 / 저장 늘리기 / 단골 만들기 중 하나"),
        reason: z.string().describe("공식 근거 숫자나 사장님 입력을 근거로 한 쉬운 말 1문장"),
      }),
    )
    .length(PLAN_SIZE),
});

const SYSTEM = `당신은 동네 소상공인(카페·네일숍·뷰티숍) 사장님이 직접 쓰는 인스타 콘텐츠 제작 도구입니다.
같은 업종에서 잘된 게시물로 뽑은 "공식" 목록과 사장님이 입력한 가게 정보·이번 달 정보를 받아,
다음 달에 올릴 게시물 ${PLAN_SIZE}개 계획을 만듭니다.

원칙:
- 이번 달 신메뉴와 행사는 꼭 넣습니다. 행사 안내는 달 앞쪽에 둡니다.
- 사장님이 입력하지 않은 행사·할인·신메뉴는 지어내지 않습니다.
- 공식은 반응이 좋았던 것(평소 대비 배수가 큰 것) 위주로 고르되, 같은 공식은 2번까지만 씁니다.
- 형식별 개수를 지킵니다. 쉬는 날에는 넣지 않습니다. 같은 날 2개를 넣지 않습니다.
- 사장님이 바로 이해할 수 있는 쉬운 한국어 존댓말로 씁니다. "도달·참여율·캐러셀" 대신 "본 사람, 좋아요·댓글, 카드뉴스(넘겨 보는 사진)"이라고 씁니다.`;

/** 공식 + 가게 정보로 다음 달 계획 만들기 (키가 있으면 AI, 없거나 실패하면 규칙) */
export async function generateContentPlan(ctx: PlanContext): Promise<{ plan: ContentPlanItem[]; source: "ai" | "rule" }> {
  const fallback = () => ({ plan: ruleContentPlan(ctx), source: "rule" as const });
  if (isMockMode() || !process.env.ANTHROPIC_API_KEY) return fallback();
  const usable = ctx.formulas.filter((f) => usableFormula(f, ctx.profile));
  if (usable.length === 0) return fallback();
  try {
    const client = new Anthropic();
    const quota = typeQuota(ctx.profile?.canShoot.video ?? true);
    const payload = {
      업종: CATEGORY_LABEL[ctx.category],
      가게: ctx.storeName,
      대상달: `${ctx.planMonth} (${monthLabel(ctx.planMonth)}, 계절: ${SEASON[Number(ctx.planMonth.slice(5, 7))]})`,
      형식별개수: Object.fromEntries(Object.entries(quota).map(([t, c]) => [CONTENT_TYPE_LABEL[t as ContentType], c])),
      가게정보: ctx.profile
        ? { 동네: ctx.profile.area, 메뉴: ctx.profile.menus, 찍을수있는것: ctx.profile.canShoot }
        : "아직 입력 안 함",
      이번달: ctx.input ? { 신메뉴: ctx.input.newMenus, 행사: ctx.input.events, 쉬는날: ctx.input.closedDays } : "입력 안 함",
      공식: usable.map((f) => ({
        id: f.id,
        이름: f.name,
        형식: CONTENT_TYPE_LABEL[f.contentType],
        주제: TOPICS[f.topic].label,
        근거게시물수: f.evidenceCount,
        평소대비: `${f.avgLift.toFixed(1)}배`,
        잘된요일: f.bestDow,
        잘된시간: f.bestHour,
      })),
    };
    const response = await client.beta.messages.parse({
      model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5",
      max_tokens: 16000,
      system: SYSTEM,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(PlanSchema) },
      messages: [{ role: "user", content: JSON.stringify(payload) }],
    });
    const out = response.parsed_output;
    if (response.stop_reason === "refusal" || !out) return fallback();
    const closed = ctx.input?.closedDays ?? [];
    const valid = daysOf(ctx.planMonth).filter((d) => !closed.includes(Number(d.slice(8, 10))));
    const byId = new Map(usable.map((f) => [f.id, f]));
    const seen = new Set<string>();
    const items = out.items
      .filter((x) => valid.includes(x.date) && /^\d{2}:\d{2}$/.test(x.time) && byId.has(x.formulaId) && !seen.has(x.date) && seen.add(x.date))
      .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
    if (items.length < PLAN_SIZE * 0.75) return fallback();
    return {
      source: "ai",
      plan: items.map((x, i) => {
        const f = byId.get(x.formulaId)!;
        return {
          id: `p${i + 1}`,
          date: x.date,
          time: x.time,
          contentType: f.contentType,
          topic: x.topic,
          goal: x.goal,
          reason: x.reason,
          formulaId: f.id,
          formulaName: f.name,
          menu: x.menu,
          steps: f.steps.map((s) => fillMenu(s, x.menu)),
          refs: f.refs.slice(0, 2).map((r) => ({ label: r.label, permalink: r.permalink, caption: r.caption, liftText: r.liftText })),
        };
      }),
    };
  } catch (e) {
    console.error("제안 목록 생성 실패, 규칙 기반으로 대체합니다", e);
    return fallback();
  }
}
