import type { Account } from "../types";
import { CATEGORY_LABEL, CONTENT_TYPE_LABEL } from "../types";
import { aiEnabled } from "../config";
import { getStore } from "../store";
import { loadAccountData } from "../data";
import { buildSuggestionInput } from "./input";
import { generateSuggestions } from "./suggestions";
import { loadBenchmarkPatterns, loadMyStats } from "../benchmarks";
import { generateStrategy } from "../benchmarks/strategy";
import { weekStartOf } from "../dates";
import { loadInspireContext } from "../inspire";
import { generateInspiration } from "../inspire/generate";
import { reviseTexts } from "../design/revise";
import { buildPlanContext } from "../automation/pipeline";
import { agentLogLines, planWeekWithAgent } from "../automation/plan-agent";
import { planWeek } from "../automation/plan";
import { AI_MODEL_IDS, estimateUsd, runWithModel, type AiFeature, type AiModelId, type AiRunTrace } from "./models";

/**
 * 같은 입력으로 Haiku와 Sonnet 결과를 나란히 보기.
 * 저장은 하지 않아요 (리포트·전략·초안이 바뀌지 않음). 두 모델을 동시에 불러요.
 */
export const COMPARE_FEATURES = ["suggestions", "strategy", "inspire", "revise", "automationPlan"] as const satisfies readonly AiFeature[];
export type CompareFeature = (typeof COMPARE_FEATURES)[number];
export function isCompareFeature(v: unknown): v is CompareFeature {
  return typeof v === "string" && (COMPARE_FEATURES as readonly string[]).includes(v);
}

export interface ReviseInput {
  title: string;
  body: string;
  instruction: string;
}
export const REVISE_SAMPLE: ReviseInput = {
  title: "12월 한정 딸기라떼 출시했어요",
  body: "생딸기를 듬뿍 갈아 넣어 달콤하고 상큼해요. 연말까지만 팔아요. 한 잔 4,800원.",
  instruction: "더 짧고 설레게, 가격은 빼 줘",
};

export interface Section {
  title: string;
  lines: string[];
}
export interface CompareSide {
  model: AiModelId;
  /** AI 결과를 그대로 썼는지 (false면 형식 검사 실패·오류로 규칙 기반 결과) */
  usedAi: boolean;
  ms: number;
  trace: AiRunTrace;
  usd: number;
  sections: Section[];
  error: string | null;
}
export interface CompareResult {
  feature: CompareFeature;
  inputNote: string;
  aiOn: boolean;
  sides: CompareSide[];
}

type Job = { inputNote: string; run: () => Promise<{ usedAi: boolean; sections: Section[] }> };

async function prepare(account: Account, feature: CompareFeature, revise: ReviseInput): Promise<Job | string> {
  const now = new Date();
  if (feature === "suggestions") {
    const input = buildSuggestionInput(await loadAccountData(account, 28, now));
    return {
      inputNote: "지난 4주 내 계정·분석할 계정 데이터",
      run: async () => {
        const r = await generateSuggestions(input);
        return {
          usedAi: r.source === "ai",
          sections: r.suggestions.map((s, i) => ({
            title: `${i + 1}. ${s.title}`,
            lines: [`${CONTENT_TYPE_LABEL[s.contentType]} · ${s.postingTime}`, `캡션: ${s.captionDraft}`, `촬영 팁: ${s.photoTip}`, `근거: ${s.reason}`, `#${s.hashtags.join(" #")}`],
          })),
        };
      },
    };
  }
  if (feature === "strategy") {
    const [patterns, me] = await Promise.all([loadBenchmarkPatterns(account.category, now), loadMyStats(account, now)]);
    if (patterns.accounts.length === 0) return "이 업종은 아직 추천 계정 데이터가 없어요.";
    const weekStart = weekStartOf(now);
    return {
      inputNote: `${CATEGORY_LABEL[account.category]} 추천 계정 ${patterns.accounts.length}곳 패턴 + 내 계정`,
      run: async () => {
        const r = await generateStrategy(patterns, me, account.category, weekStart);
        return {
          usedAi: r.source === "ai",
          sections: [
            { title: "요약", lines: [r.summary] },
            ...r.strategies.map((s) => ({ title: s.title, lines: [`근거: ${s.evidence}`, `할 일: ${s.action}`] })),
            { title: "이번 주 계획", lines: r.weeklyPlan.map((p) => `${p.day} · ${CONTENT_TYPE_LABEL[p.contentType]} · ${p.idea}`) },
          ],
        };
      },
    };
  }
  if (feature === "inspire") {
    const store = getStore();
    const since = new Date(now.getTime() - 30 * 86400000).toISOString();
    let best: { competitorId: string; mediaId: string; score: number; who: string } | null = null;
    for (const c of await store.listCompetitors(account.id)) {
      for (const p of await store.getCompetitorPosts(c.id, since)) {
        const score = p.likeCount + p.commentsCount;
        if (!best || score > best.score) best = { competitorId: c.id, mediaId: p.id, score, who: c.name ?? c.username };
      }
    }
    if (!best) return "분석할 계정의 최근 30일 게시물이 없어요. 설정에서 분석할 계정을 먼저 넣어 주세요.";
    const ctx = await loadInspireContext(account, best.competitorId, best.mediaId);
    if (!ctx) return "게시물을 찾지 못했어요.";
    return {
      inputNote: `${best.who}의 최근 30일 반응이 가장 많은 게시물 (좋아요+댓글 ${best.score.toLocaleString()})`,
      run: async () => {
        const r = await generateInspiration(ctx.input);
        return {
          usedAi: r.source === "ai",
          sections: [
            { title: "잘된 이유", lines: [r.summary, ...r.factors.map((f) => `${f.label}: ${f.detail}`)] },
            {
              title: `우리 가게용: ${r.idea.title}`,
              lines: [`${CONTENT_TYPE_LABEL[r.idea.contentType]} · ${r.idea.postingTime}`, ...r.idea.shotList.map((s) => `촬영: ${s}`), `캡션: ${r.idea.captionDraft}`, `#${r.idea.hashtags.join(" #")}`],
            },
            { title: "베끼기 검사", lines: [r.copyCheck.note] },
          ],
        };
      },
    };
  }
  if (feature === "automationPlan") {
    const { ctx } = await buildPlanContext(account, { now });
    return {
      inputNote: `${ctx.weekStart} 주 · 게시 ${ctx.nPosts}개 · 내 게시물 ${ctx.posts?.length ?? 0}개 (에이전트 방식, 저장 안 함)`,
      run: async () => {
        // 비교 화면은 2분 제한이라 90초 안에 못 끝내면 규칙 기반으로 보여 줘요
        const r = await planWeekWithAgent(ctx, { deadlineMs: 90_000, fallback: (c) => planWeek(c, null) });
        return {
          usedAi: r.agent?.stop === "submitted",
          sections: [
            { title: "이번 주 기획", lines: r.calendar.posts.map((p) => `${p.date} ${p.time} · ${CONTENT_TYPE_LABEL[p.type]} · [${p.source}] ${p.topic} — ${p.basis}`) },
            ...(r.agent ? [{ title: "에이전트가 한 일", lines: agentLogLines(r.agent) }] : []),
          ],
        };
      },
    };
  }
  // revise: 공지 템플릿(C1)의 제목·설명 칸으로 글 고치기
  const texts = { badge: "NEW", title: revise.title.slice(0, 24), body: revise.body.slice(0, 60), store: "" };
  const profile = await getStore().getStoreProfile(account.id);
  return {
    inputNote: `공지 템플릿 · 요청 "${revise.instruction}"`,
    run: async () => {
      const out = await reviseTexts("C1", texts, revise.instruction, profile);
      return {
        usedAi: true, // 규칙으로 바꿨는지는 trace.fallbacks로 판단
        sections: [{ title: "고친 글", lines: [`꼬리표: ${out.badge}`, `제목: ${out.title}`, `설명: ${out.body}`] }],
      };
    },
  };
}

export async function compareModels(account: Account, feature: CompareFeature, revise: ReviseInput = REVISE_SAMPLE): Promise<CompareResult | string> {
  if (feature === "revise" && !revise.instruction.trim()) return "고칠 요청을 적어 주세요.";
  const job = await prepare(account, feature, revise);
  if (typeof job === "string") return job;
  const aiOn = aiEnabled();
  const sides = await Promise.all(
    AI_MODEL_IDS.map(async (model): Promise<CompareSide> => {
      const started = Date.now();
      try {
        const { value, trace } = await runWithModel(model, job.run);
        return {
          model,
          usedAi: aiOn && value.usedAi && trace.fallbacks === 0 && trace.inputTokens > 0,
          ms: Date.now() - started,
          trace,
          usd: estimateUsd(model, trace.inputTokens, trace.outputTokens, trace.cacheReadTokens, trace.cacheWriteTokens),
          sections: value.sections,
          error: null,
        };
      } catch (e) {
        console.error("모델 비교 실패", model, e);
        return { model, usedAi: false, ms: Date.now() - started, trace: { model, calls: 0, inputTokens: 0, outputTokens: 0, fallbacks: 0 }, usd: 0, sections: [], error: "만드는 중 문제가 생겼어요." };
      }
    }),
  );
  return { feature, inputNote: job.inputNote, aiOn, sides };
}
