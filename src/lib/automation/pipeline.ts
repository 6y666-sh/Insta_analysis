import type { Account } from "../types";
import { aiEnabled } from "../config";
import { loadAccountData } from "../data";
import { kstDate, weekStartOf, addDays } from "../dates";
import { generateDraft } from "../monthly/draft";
import { draftContext } from "../monthly/index";
import type { ContentPlanItem } from "../monthly/types";
import { makeCard, promoteRepeatedEdits } from "./approval";
import { normalizeTag } from "./checks";
import { buildInsights, fromMyPosts } from "./metrics";
import { checkCumulative, countSources, planWeek, type PlanContext, type PlanResult } from "./plan";
import { agentLogLines, planWeekWithAgent, type AgentTrace } from "./plan-agent";
import { getAgentSettings } from "../ai/agents";
import { scorePlanPost } from "./score";
import { automationStore, RunLog, stopReason, writeStop } from "./storage";
import { filterTrends } from "./trends";
import { loadTrends } from "./trend-source";
import { loadExternalInsights } from "./external";

/** 하드 위반으로 막힌 초안이 같은 이유로 이만큼 나오면 멈춰요 */
export const SAME_BLOCK_LIMIT = 3;
export const DEFAULT_POSTS_PER_WEEK = 3;

/**
 * 주간 자동화 한 번 돌리기: 분석 → 인사이트 JSON → 트렌드 → 기획(70/20/10) → 점수 → 초안 → 결정적 검사 → 승인 카드.
 * 발행은 여기서 하지 않아요. 승인된 카드만 스케줄러가 발행해요.
 */
export async function runWeeklyAutomation(account: Account, { now = new Date(), nPosts = DEFAULT_POSTS_PER_WEEK, weekStart }: { now?: Date; nPosts?: number; weekStart?: string } = {}) {
  const run = new RunLog("plan", now);
  const stopped = await stopReason();
  if (stopped) {
    await run.log("guard", "stop", ["멈춤 파일이 있어 실행하지 않아요"]);
    return { ...(await run.finish("멈춤 파일 있음")), cards: 0, round: 0, week: weekStart ?? null, stopped: true };
  }
  const week = weekStart ?? addDays(weekStartOf(now), 7);

  // 1~4. 수집 → 분석 → 인사이트 JSON + 트렌드 + 경쟁·인기 가게
  const prep = await buildPlanContext(account, { now, nPosts, weekStart: week });
  const { ctx, insights, trendFilter, allowed } = prep;
  await automationStore.saveInsights(insights);
  for (const l of prep.logs) await run.log(l.step, l.code, l.reasons);

  // 5. 기획 (설정에서 켜 두면 에이전트: 자료를 골라 보고 검사·점수 도구로 스스로 고친 뒤 제출)
  const useAgent = aiEnabled() && (await getAgentSettings()).automationPlan;
  const plan: PlanResult & { agent?: AgentTrace } = useAgent ? await planWeekWithAgent(ctx) : await planWeek(ctx);
  if (plan.agent) await run.log("agent", plan.agent.stop === "submitted" ? "ok" : "warn", agentLogLines(plan.agent));
  for (const r of plan.rounds) {
    await run.log("plan", r.issues.length ? "warn" : "ok", [r.attempt === 0 ? "에이전트" : `${r.attempt}회차`, ...r.issues.map((i) => i.message), ...(r.droppedHashtags ? [`목록에 없는 해시태그 ${r.droppedHashtags}개 뺌`] : [])]);
  }
  await run.log("plan", plan.source === "ai" ? "ok" : "warn", [plan.source === "ai" ? (plan.agent?.stop === "submitted" ? "AI 기획 사용 (에이전트)" : plan.agent ? "AI 기획 사용 (에이전트 실패 → 기존 방식)" : "AI 기획 사용") : aiEnabled() ? "AI 결과가 검사를 두 번 통과하지 못해 규칙 기반으로" : "AI 꺼짐(키 없음 또는 체험 모드) → 규칙 기반"]);

  // 6. 점수 → 바로 생성 / 탐색 후보 / 건너뜀 (회차별 저장)
  const scored = plan.calendar.posts.map((p) => scorePlanPost(p, insights, trendFilter.forExploration));
  const keep = scored.filter((s) => s.band !== "skip");
  const skipped = scored.filter((s) => s.band === "skip");
  const round = await automationStore.savePlanRound(week, { plan, scored, skipped });
  for (const s of skipped) await run.log("score", "skip", [`${s.post.topic} ${s.score}점`, ...s.reasons]);

  // 7~9. 초안 → 결정적 검사 → 승인 카드
  const dctx = await draftContext(account, week.slice(0, 7));
  const blocks: string[] = [];
  let made = 0;
  for (const s of keep) {
    const item: ContentPlanItem = { id: `${week}-${s.post.date}-${s.post.time}`, date: s.post.date, time: s.post.time, contentType: s.post.type, topic: s.post.topic, goal: "방문 늘리기", reason: s.post.basis };
    const draft = await generateDraft(item, dctx);
    // 해시태그도 사실 확인: 실제로 쓴 적 있는 태그 + 기획에서 고른 태그만
    const okTags = new Set([...allowed, ...s.post.hashtags]);
    const tags = [...new Set([...s.post.hashtags, ...draft.hashtags.map(normalizeTag).filter((t) => okTags.has(t))])];
    const r = makeCard(s, { caption: draft.caption, hashtags: tags }, now);
    if ("blocked" in r) {
      const codes = r.blocked.hard.map((h) => h.code);
      blocks.push(...codes);
      await run.log("check", "bad", [s.post.topic, ...r.blocked.hard.map((h) => `${h.message}${h.sentence ? ` — "${h.sentence}"` : ""}`)]);
      continue;
    }
    await automationStore.saveCard(r.card);
    made++;
    await run.log("card", r.card.warnings.length ? "warn" : "ok", [r.card.title, ...r.card.warnings]);
  }

  let stopBecause: string | undefined;
  const top = [...new Set(blocks)].find((c) => blocks.filter((b) => b === c).length >= SAME_BLOCK_LIMIT);
  if (top) {
    stopBecause = `같은 하드 위반(${top})이 ${SAME_BLOCK_LIMIT}번 이상 반복`;
    await writeStop(stopBecause);
  }

  // 다음 주 준비: trend/internal 번갈아, 최근 4주 비율 기록
  const counts = countSources(plan.calendar.posts);
  const state = await automationStore.getState();
  state.nextTurn = state.nextTurn === "trend" ? "internal" : "trend";
  state.lastPlannedWeek = week;
  state.weekCounts = [...state.weekCounts.filter((w) => w.week !== week), { week, counts }].slice(-8);
  await automationStore.saveState(state);
  const cum = checkCumulative(state.weekCounts.map((w) => w.counts as ReturnType<typeof countSources>));
  await run.log("ratio", cum.ok ? "ok" : "warn", [cum.note]);

  return { ...(await run.finish(stopBecause)), cards: made, round, week, stopped: !!stopBecause };
}

type LogLine = { step: string; code: "ok" | "warn" | "bad" | "stop" | "skip"; reasons: string[] };

/**
 * 1~4단계: 내 게시물 → 인사이트 JSON → 트렌드 → 경쟁·인기 가게 → 기획 입력(PlanContext).
 * 저장은 하지 않아요 (비교 화면도 같은 입력을 쓰려고 따로 뺐어요). 실행 기록에 남길 줄은 logs로 돌려줘요.
 */
export async function buildPlanContext(account: Account, { now = new Date(), nPosts = DEFAULT_POSTS_PER_WEEK, weekStart }: { now?: Date; nPosts?: number; weekStart?: string } = {}) {
  const week = weekStart ?? addDays(weekStartOf(now), 7);
  const logs: LogLine[] = [];
  // 1~2. 수집된 내 게시물(Graph API) → 분석
  const data = await loadAccountData(account, 7 * 24, now);
  const snaps = [...data.me.snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const followersOn = (iso: string) => {
    const day = kstDate(new Date(iso));
    return [...snaps].reverse().find((s) => s.date <= day)?.followersCount ?? snaps[0]?.followersCount ?? 0;
  };
  const posts = fromMyPosts(data.me.posts, followersOn, await automationStore.publishedTags());
  logs.push({ step: "collect", code: posts.length ? "ok" : "warn", reasons: [`내 게시물 ${posts.length}개`] });

  // 3~4. 인사이트 JSON + 트렌드
  const edits = await automationStore.listEdits();
  const cards = await automationStore.listCards();
  const trendFilter = filterTrends(await loadTrends());
  const insights = buildInsights({
    posts,
    now,
    revisionRules: promoteRepeatedEdits(edits),
    usedTopics: cards.map((c) => c.plan.topic),
    excludedInjection: trendFilter.excludedInjection,
  });
  // 경쟁 가게 + 업종 인기 가게 분석 (내 게시물이 적을 때 기획 근거)
  insights.external = await loadExternalInsights(account, now);
  logs.push({ step: "external", code: insights.external.accounts.some((a) => a.analyzed) ? "ok" : "warn", reasons: [
    `경쟁 가게 ${insights.external.accounts.filter((a) => a.kind === "competitor").length}곳 · 인기 가게 ${insights.external.accounts.filter((a) => a.kind === "benchmark").length}곳`,
    `잘되는 형식 ${insights.external.best_type ?? "-"} · 시간대 ${insights.external.best_hours.join("/") || "-"}`,
  ] });
  logs.push({ step: "insights", code: "ok", reasons: [`기준 반응률 ${insights.baseline_median_er?.toFixed(4) ?? "-"}`, `트렌드 ${trendFilter.forExploration.length}개`, `지시문 제외 ${trendFilter.excludedInjection}건`] });

  // 기획 입력
  const state = await automationStore.getState();
  const allowed = [
    ...new Set([...posts.flatMap((p) => p.hashtags), ...(insights.external?.top_hashtags ?? []), ...trendFilter.forExploration.map((t) => normalizeTag(t.name.replace(/\s+/g, "")))]),
  ];
  const ctx: PlanContext = { weekStart: week, nPosts, insights, trends: trendFilter, allowedHashtags: allowed, turn: state.nextTurn, posts };
  return { ctx, insights, trendFilter, allowed, logs };
}
