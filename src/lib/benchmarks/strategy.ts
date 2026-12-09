import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { BenchmarkStrategy, Category, ContentType, StrategyItem, WeeklyPlanItem } from "../types";
import { CATEGORY_LABEL, CONTENT_TYPE_LABEL } from "../types";
import { isMockMode } from "../config";
import { euroRo, ieyo } from "../josa";
import type { HookStyle } from "../inspire/types";
import type { CategoryPatterns, MyStats } from "./patterns";

export const HOOK_NAME: Record<HookStyle, string> = {
  question: "질문으로 시작",
  event: "혜택을 먼저 제시",
  limited: "한정·품절 강조",
  new: "새 메뉴·새 시술 알림",
  emoji: "이모지로 분위기",
  plain: "담백한 한 줄",
};

const pct = (r: number | null | undefined) => `${((r ?? 0) * 100).toFixed(1)}%`;

const PLAN_IDEAS: Record<Category, string[]> = {
  cafe: ["대표 메뉴 만드는 과정", "이번 주 신메뉴·시즌 메뉴 소개", "매장 분위기와 좌석 소개", "단골이 많이 찾는 메뉴 모음", "이번 주 혜택 안내"],
  nail: ["이번 주 인기 디자인 시술 과정", "시즌 컬러 모음", "손님 후기와 완성 사진", "숏네일·오피스 디자인 추천", "예약 가능 시간 안내"],
  beauty: ["시술 전후 비교", "관리 꿀팁 짧은 영상", "시술 과정 핵심 장면", "손님 후기", "예약 가능 시간 안내"],
};

/** 키가 없거나 AI가 실패할 때 쓰는 규칙 기반 전략 */
export function ruleStrategy(p: CategoryPatterns, me: MyStats, category: Category, weekStart: string): BenchmarkStrategy {
  const items: StrategyItem[] = [];
  const target = Math.max(2, Math.min(5, Math.round(p.postsPerWeek)));

  if (me.postsPerWeek < p.postsPerWeek * 0.7) {
    items.push({
      title: `주 ${target}회로 올리는 횟수 늘리기`,
      evidence: `잘된 계정들은 평균 주 ${p.postsPerWeek.toFixed(1)}회, 사장님은 주 ${me.postsPerWeek.toFixed(1)}회 올렸어요.`,
      action: "한 번에 여러 컷을 찍어 두고 요일을 정해 나눠 올려 보세요.",
    });
  }
  if (p.bestType) {
    const bench = p.typeStats.find((t) => t.contentType === p.bestType);
    const mine = me.typeStats.find((t) => t.contentType === p.bestType);
    if ((mine?.share ?? 0) < (bench?.share ?? 0)) {
      items.push({
        title: `${CONTENT_TYPE_LABEL[p.bestType]} 비중 늘리기`,
        evidence: `잘된 계정들의 ${CONTENT_TYPE_LABEL[p.bestType]} 평균 참여율은 ${pct(bench?.avgEngagementRate)}로 가장 높고, 게시물의 ${pct(bench?.share)}가 ${ieyo(CONTENT_TYPE_LABEL[p.bestType])}. 사장님은 ${pct(mine?.share)}예요.`,
        action: `이번 주 게시물 중 절반을 ${euroRo(CONTENT_TYPE_LABEL[p.bestType])} 만들어 보세요.`,
      });
    }
  }
  if (p.bestHook) {
    const h = p.hooks.find((x) => x.style === p.bestHook)!;
    items.push({
      title: `첫 줄은 "${HOOK_NAME[p.bestHook]}"`,
      evidence: `반응 상위 20% 게시물의 ${pct(h.topShare)}가 이 방식이에요 (전체 평균 ${pct(h.share)}).`,
      action: "캡션 첫 줄만 보고도 눌러 보고 싶게, 한 줄로 짧게 써 보세요.",
    });
  }
  if (p.bestSlots[0]) {
    items.push({
      title: `${p.bestSlots[0].label}에 올리기`,
      evidence: `잘된 계정들이 이 시간대에 올린 게시물 평균 참여율이 ${pct(p.bestSlots[0].avgRate)}로 가장 높았어요.`,
      action: "가장 공들인 게시물을 이 시간대에 맞춰 올려 보세요.",
    });
  }
  if (p.ctaShareTop > me.ctaShare + 0.15) {
    items.push({
      title: "캡션 끝에 다음 행동 알려 주기",
      evidence: `반응 상위 게시물의 ${pct(p.ctaShareTop)}가 예약·DM·저장 같은 문구로 끝나요. 사장님은 ${pct(me.ctaShare)}예요.`,
      action: '"저장해 두세요", "예약은 DM으로" 같은 한 줄을 붙여 보세요.',
    });
  }

  const days = p.bestSlots.length ? [...new Set(p.bestSlots.map((s) => s.dow))] : [];
  for (const d of ["화", "목", "토", "월", "금"]) if (days.length < target && !days.includes(d)) days.push(d);
  const types: ContentType[] = [p.bestType ?? "reels", "carousel", "photo"];
  const ideas = PLAN_IDEAS[category];
  const WEEK = ["월", "화", "수", "목", "금", "토", "일"];
  const chosen = days.slice(0, target).sort((a, b) => WEEK.indexOf(a) - WEEK.indexOf(b));
  const weeklyPlan: WeeklyPlanItem[] = chosen.map((day, i) => ({
    day: `${day}요일`,
    contentType: types[i % types.length],
    idea: ideas[i % ideas.length],
  }));

  return {
    weekStart,
    category,
    generatedAt: new Date().toISOString(),
    source: "rule",
    summary: `${CATEGORY_LABEL[category]} 업종의 잘된 계정들은 주 ${p.postsPerWeek.toFixed(1)}회 올리고${p.bestType ? `, ${CONTENT_TYPE_LABEL[p.bestType]} 반응이 가장 좋았어요` : ""}.`,
    strategies: items.slice(0, 4),
    weeklyPlan,
  };
}

const Schema = z.object({
  summary: z.string().describe("잘된 계정들의 공통점 한두 문장"),
  strategies: z
    .array(
      z.object({
        title: z.string().describe("전략 이름, 20자 안팎"),
        evidence: z.string().describe("입력 숫자를 근거로 1~2문장"),
        action: z.string().describe("이번 주에 바로 할 행동 1문장"),
      }),
    )
    .min(3)
    .max(4),
  weeklyPlan: z
    .array(z.object({ day: z.string().describe("예: 화요일"), contentType: z.enum(["photo", "reels", "carousel"]), idea: z.string().describe("게시물 주제") }))
    .min(2)
    .max(5),
});

const SYSTEM = `당신은 동네 소상공인(카페·네일숍·뷰티숍)의 인스타그램 전략 코치입니다.
같은 업종에서 잘된 계정들의 공통 패턴과 사장님 계정 수치를 비교해, 사장님이 이번 주부터 따라 할 전략 3~4개와 한 주 게시 계획을 만듭니다.

원칙:
- 근거에는 입력 데이터의 숫자만 씁니다. 없는 숫자를 지어내지 않습니다.
- 잘된 계정을 베끼라고 하지 않습니다. 빈도·유형·시간대·첫 줄 방식 같은 패턴만 가져와 사장님 가게에 맞게 바꿉니다.
- 다른 계정 이름은 언급하지 않습니다.
- 사장님 혼자 휴대폰으로 할 수 있는 수준의 행동으로 씁니다.
- 쉬운 한국어 존댓말로 씁니다.`;

export async function generateStrategy(p: CategoryPatterns, me: MyStats, category: Category, weekStart: string): Promise<BenchmarkStrategy> {
  const fallback = () => ruleStrategy(p, me, category, weekStart);
  if (isMockMode() || !process.env.ANTHROPIC_API_KEY) return fallback();
  try {
    const client = new Anthropic();
    const payload = {
      업종: CATEGORY_LABEL[category],
      잘된계정공통: {
        계정수: p.accounts.length,
        주평균업로드: Number(p.postsPerWeek.toFixed(1)),
        유형별: p.typeStats.map((t) => ({ 유형: CONTENT_TYPE_LABEL[t.contentType], 비중: pct(t.share), 평균참여율: pct(t.avgEngagementRate) })),
        좋은시간대: p.bestSlots.map((s) => ({ 시간대: s.label, 평균참여율: pct(s.avgRate), 게시물수: s.posts })),
        첫줄방식: p.hooks.map((h) => ({ 방식: HOOK_NAME[h.style], 전체비중: pct(h.share), 상위20퍼센트비중: pct(h.topShare) })),
        반응좋은태그: p.topTags.map((t) => t.tag),
        행동유도문구비중: { 전체: pct(p.ctaShareAll), 상위: pct(p.ctaShareTop) },
        인기게시물캡션첫줄: p.topPosts.map((x) => ({ 유형: CONTENT_TYPE_LABEL[x.contentType], 첫줄: x.caption.split("\n")[0].slice(0, 80), 참여율: pct(x.engagementRate) })),
      },
      내가게: {
        주평균업로드: Number(me.postsPerWeek.toFixed(1)),
        유형별: me.typeStats.map((t) => ({ 유형: CONTENT_TYPE_LABEL[t.contentType], 비중: pct(t.share), 평균참여율: pct(t.avgEngagementRate) })),
        평균참여율: pct(me.avgRate),
        행동유도문구비중: pct(me.ctaShare),
      },
    };
    const response = await client.beta.messages.parse({
      model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5",
      max_tokens: 16000,
      system: SYSTEM,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(Schema) },
      messages: [{ role: "user", content: JSON.stringify(payload) }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) return fallback();
    return { weekStart, category, generatedAt: new Date().toISOString(), source: "ai", ...response.parsed_output };
  } catch (e) {
    console.error("전략 생성 실패, 규칙 기반으로 대체합니다", e);
    return fallback();
  }
}
