import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Category, ContentType } from "../types";
import { CATEGORY_LABEL, CONTENT_TYPE_LABEL } from "../types";
import { isMockMode } from "../config";
import { eunNeun, iGa } from "../josa";
import type { MonthlyAnalysis } from "./analyze";
import { daysOf, dowOf, monthLabel } from "./months";
import type { ContentPlanItem } from "./types";

export const PLAN_SIZE = 12;

interface Idea {
  topic: string;
  goal: string;
  season?: boolean;
}

const IDEAS: Record<Category, Idea[]> = {
  cafe: [
    { topic: "대표 메뉴 만드는 과정", goal: "새 손님 끌기" },
    { topic: "시즌 메뉴 첫 공개", goal: "방문 늘리기", season: true },
    { topic: "단골이 가장 많이 시키는 메뉴 모음", goal: "저장 늘리기" },
    { topic: "오늘 갓 나온 빵·디저트", goal: "방문 늘리기" },
    { topic: "집에서 더 맛있게 먹는 법", goal: "저장 늘리기" },
    { topic: "매장 자리와 분위기 소개", goal: "방문 늘리기" },
    { topic: "음료 만드는 소리와 장면", goal: "새 손님 끌기" },
    { topic: "사장님이 재료를 고르는 이유", goal: "단골 만들기" },
    { topic: "시즌 한정 포장·선물 세트", goal: "방문 늘리기", season: true },
    { topic: "손님 후기 한 컷", goal: "단골 만들기" },
    { topic: "가게 오픈 준비 30초", goal: "새 손님 끌기" },
    { topic: "이번 달 혜택 안내", goal: "방문 늘리기" },
  ],
  nail: [
    { topic: "인기 디자인 시술 과정", goal: "새 손님 끌기" },
    { topic: "시즌 컬러 첫 공개", goal: "예약 늘리기", season: true },
    { topic: "이번 달 인기 디자인 모음", goal: "저장 늘리기" },
    { topic: "손톱이 짧아도 예쁜 디자인", goal: "저장 늘리기" },
    { topic: "젤네일 오래 유지하는 법", goal: "저장 늘리기" },
    { topic: "손님 완성 사진과 한마디", goal: "단골 만들기" },
    { topic: "케어 과정 클로즈업", goal: "새 손님 끌기" },
    { topic: "시즌 파티 네일", goal: "예약 늘리기", season: true },
    { topic: "오피스용 심플 디자인", goal: "예약 늘리기" },
    { topic: "매장 분위기와 자리 소개", goal: "방문 늘리기" },
    { topic: "이번 주 예약 가능 시간", goal: "예약 늘리기" },
    { topic: "이번 달 혜택 안내", goal: "예약 늘리기" },
  ],
  beauty: [
    { topic: "시술 전후 비교", goal: "새 손님 끌기" },
    { topic: "시즌 관리 코스 소개", goal: "예약 늘리기", season: true },
    { topic: "집에서 하는 관리 팁", goal: "저장 늘리기" },
    { topic: "시술 과정 핵심 장면", goal: "새 손님 끌기" },
    { topic: "자주 받는 질문 모음", goal: "저장 늘리기" },
    { topic: "손님 후기와 결과 사진", goal: "단골 만들기" },
    { topic: "사용하는 제품과 고르는 이유", goal: "단골 만들기" },
    { topic: "시즌 모임 전 관리", goal: "예약 늘리기", season: true },
    { topic: "관리 주기 알려 드려요", goal: "저장 늘리기" },
    { topic: "매장 분위기와 자리 소개", goal: "방문 늘리기" },
    { topic: "이번 주 예약 가능 시간", goal: "예약 늘리기" },
    { topic: "이번 달 혜택 안내", goal: "예약 늘리기" },
  ],
};

const SEASON: Record<number, string> = {
  1: "새해", 2: "발렌타인", 3: "봄", 4: "벚꽃", 5: "가정의 달", 6: "초여름",
  7: "여름", 8: "한여름", 9: "가을", 10: "가을", 11: "늦가을", 12: "연말·크리스마스",
};

/** 형식 순서: 가장 잘 된 형식이 절반, 나머지 두 형식을 2:1로 (사진 1장은 적게) */
export function typeSequence(best: ContentType | null, n: number): ContentType[] {
  const lead: ContentType = best ?? "reels";
  const others = (["reels", "carousel", "photo"] as ContentType[]).filter((t) => t !== lead);
  const odd = [others[0], others[1], others[0]];
  return Array.from({ length: n }, (_, i) => (i % 2 === 0 ? lead : odd[((i - 1) / 2) % 3]));
}

/** 한 달 안에서 고른 요일들의 날짜를 n개, 고르게 */
export function pickDates(planMonth: string, preferred: string[], n: number): string[] {
  const order = [...new Set([...preferred, "금", "화", "토", "수", "목", "월", "일"])];
  for (let k = 3; k <= 7; k++) {
    const dows = order.slice(0, k);
    const days = daysOf(planMonth).filter((d) => dows.includes(dowOf(d)));
    if (days.length >= n) {
      const step = days.length / n;
      return Array.from({ length: n }, (_, i) => days[Math.floor(i * step)]);
    }
  }
  return daysOf(planMonth).slice(0, n);
}

/** 키가 없거나 AI가 실패할 때 쓰는 규칙 기반 제안 목록 */
export function ruleContentPlan(a: MonthlyAnalysis, category: Category, planMonth: string, n = PLAN_SIZE): ContentPlanItem[] {
  const season = SEASON[Number(planMonth.slice(5, 7))];
  const dates = pickDates(planMonth, a.bestDows, n);
  const types = typeSequence(a.bestType, n);
  const time = `${String(a.bestSlotHour ?? 19).padStart(2, "0")}:00`;
  const ideas = IDEAS[category];
  const refs = [...a.competitorTopRaw];
  const bestStat = a.myTypes.find((t) => t.label === CONTENT_TYPE_LABEL[a.bestType ?? "reels"]);

  return dates.map((date, i) => {
    const idea = ideas[i % ideas.length];
    const contentType = types[i];
    const refIdx = refs.findIndex((r) => r.card.contentType === contentType);
    const ref = refIdx >= 0 ? refs.splice(refIdx, 1)[0] : null;
    const topic = idea.season ? `${season} ${idea.topic}` : idea.topic;
    let reason: string;
    if (ref) {
      reason = `${ref.card.ownerName}의 ${eunNeun(CONTENT_TYPE_LABEL[ref.card.contentType])} 평소보다 ${ref.card.big} 반응이 좋았어요. 구성만 참고해 우리 가게 버전으로 만들어요.`;
    } else if (contentType === a.bestType && bestStat?.value) {
      reason = `지난달 ${eunNeun(CONTENT_TYPE_LABEL[contentType])} 1개당 평균 ${Math.round(bestStat.value).toLocaleString("ko-KR")}명이 봐서 가장 많이 퍼졌어요.`;
    } else if (idea.goal === "저장 늘리기") {
      reason = "따라 하거나 다시 보고 싶은 정보는 저장이 많아서, 다음에도 보여지기 쉬워요.";
    } else if (idea.goal === "단골 만들기") {
      reason = "가게 사람과 손님 이야기는 댓글이 많이 달려 단골과 가까워져요.";
    } else {
      reason = `형식을 섞어야 팔로워가 지루해하지 않아요. ${iGa(CONTENT_TYPE_LABEL[contentType])} 이번 달 ${types.filter((t) => t === contentType).length}개 들어가요.`;
    }
    return {
      id: `p${i + 1}`,
      date,
      time,
      contentType,
      topic,
      goal: idea.goal,
      reason,
      ref: ref ? { label: `${ref.card.ownerName} · ${ref.card.title}`, permalink: ref.card.permalink, caption: ref.caption } : null,
    };
  });
}

const PlanSchema = z.object({
  items: z
    .array(
      z.object({
        date: z.string().describe("YYYY-MM-DD, 반드시 대상 달 안의 날짜"),
        time: z.string().describe("HH:MM, 24시간"),
        contentType: z.enum(["photo", "reels", "carousel"]),
        topic: z.string().describe("게시물 주제, 20자 안팎"),
        goal: z.string().describe("새 손님 끌기 / 방문 늘리기 / 예약 늘리기 / 저장 늘리기 / 단골 만들기 중 하나"),
        reason: z.string().describe("입력 숫자를 근거로 한 쉬운 말 1문장"),
        refIndex: z.number().int().nullable().describe("참고한 경쟁 가게 인기 게시물 번호(0부터), 없으면 null"),
      }),
    )
    .length(PLAN_SIZE),
});

const SYSTEM = `당신은 동네 소상공인(카페·네일숍·뷰티숍) 인스타그램을 대신 운영하는 마케터입니다.
지난달 우리 가게 분석과 경쟁 가게 분석을 보고, 다음 달에 올릴 게시물 ${PLAN_SIZE}개 목록을 만듭니다.

원칙:
- 지난달 가장 많이 퍼진 형식·시간대·요일을 중심으로 짜고, 형식이 한쪽에 몰리지 않게 섞습니다.
- 날짜는 대상 달 안에서 고르게 나눕니다. 같은 날 2개를 넣지 않습니다.
- 경쟁 가게 인기 게시물은 구성 방식만 참고합니다. 상호·고유 메뉴·이벤트 내용은 가져오지 않습니다.
- 근거에는 입력에 있는 숫자만 씁니다. 없는 숫자, 없는 행사·할인은 지어내지 않습니다.
- 사장님이 바로 이해할 수 있는 쉬운 한국어 존댓말로 씁니다. "도달·참여율·캐러셀" 같은 말 대신 "본 사람, 좋아요·댓글, 넘겨 보는 사진"이라고 씁니다.`;

export async function generateContentPlan(
  a: MonthlyAnalysis,
  category: Category,
  planMonth: string,
  storeName: string,
): Promise<{ plan: ContentPlanItem[]; source: "ai" | "rule" }> {
  const fallback = () => ({ plan: ruleContentPlan(a, category, planMonth), source: "rule" as const });
  if (isMockMode() || !process.env.ANTHROPIC_API_KEY) return fallback();
  try {
    const client = new Anthropic();
    const payload = {
      업종: CATEGORY_LABEL[category],
      가게: storeName,
      대상달: `${planMonth} (${monthLabel(planMonth)}, 계절: ${SEASON[Number(planMonth.slice(5, 7))]})`,
      지난달요약: a.summary,
      발견: a.findings,
      팔로워늘린게시물: a.growthEvents.map((e) => ({ 날짜: e.date, 형식: CONTENT_TYPE_LABEL[e.contentType], 첫줄: e.title, 다음날증가: e.gain })),
      형식별1개당본사람: a.myTypes.map((t) => ({ 형식: t.label, 개수: t.count, 평균: t.value && Math.round(t.value) })),
      시간대별1개당본사람: a.mySlots.map((s) => ({ 시간대: s.label, 개수: s.count, 평균: s.value && Math.round(s.value) })),
      반응좋은요일: a.bestDows,
      경쟁가게비교: a.rows.map((r) => ({ 가게: r.isMe ? "우리 가게" : r.name, 게시물: r.posts, 릴스: r.reels, 팔로워증가: r.followerDelta, 팔로워100명당반응: r.reactionsPer100 })),
      경쟁가게인기게시물: a.competitorTopRaw.map((r, i) => ({ 번호: i, 가게: r.card.ownerName, 형식: CONTENT_TYPE_LABEL[r.card.contentType], 첫줄: r.card.title, 평소대비: r.card.big })),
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
    const valid = daysOf(planMonth);
    const items = out.items
      .filter((x) => valid.includes(x.date) && /^\d{2}:\d{2}$/.test(x.time))
      .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
    if (items.length < PLAN_SIZE * 0.75) return fallback();
    return {
      source: "ai",
      plan: items.map((x, i) => {
        const r = x.refIndex !== null ? a.competitorTopRaw.at(x.refIndex) : undefined;
        return {
          id: `p${i + 1}`,
          date: x.date,
          time: x.time,
          contentType: x.contentType,
          topic: x.topic,
          goal: x.goal,
          reason: x.reason,
          ref: r ? { label: `${r.card.ownerName} · ${r.card.title}`, permalink: r.card.permalink, caption: r.caption } : null,
        };
      }),
    };
  } catch (e) {
    console.error("제안 목록 생성 실패, 규칙 기반으로 대체합니다", e);
    return fallback();
  }
}
