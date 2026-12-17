/**
 * 모델 비교: 같은 입력(실제 인사이트 JSON·초안 입력)으로 Claude Haiku와 OpenAI 호환 모델들의
 * 주간 기획·게시물 초안을 만들어 검사 통과율·속도·토큰을 비교해요. 앱 기본 모델은 바꾸지 않아요.
 *
 * 실행 (프로젝트 폴더에서):
 *   npx -y tsx --env-file=.env.local scripts/compare-models.ts [반복수=3]
 *
 * .env.local에 넣을 값 (커밋 금지):
 *   COMPARE_1_NAME=qwen   COMPARE_1_BASE_URL=https://.../v1   COMPARE_1_MODEL=...   COMPARE_1_API_KEY=...
 *   COMPARE_2_NAME=gemma  COMPARE_2_BASE_URL=https://.../v1   COMPARE_2_MODEL=...   COMPARE_2_API_KEY=...
 * 결과: automation-data/model-compare/<시각>/report.md, results.json
 */
import fs from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
// 이 스크립트는 Haiku와 외부 모델을 비교해요 (앱의 기능별 모델 설정과 별개)
const AI_MODEL = "claude-haiku-5-5";
import { getStore } from "@/lib/store";
import { loadAccountData } from "@/lib/data";
import { addDays, kstDate, weekStartOf } from "@/lib/dates";
import { buildInsights, fromMyPosts } from "@/lib/automation/metrics";
import { loadExternalInsights } from "@/lib/automation/external";
import { filterTrends } from "@/lib/automation/trends";
import { loadTrends } from "@/lib/automation/trend-source";
import { automationStore } from "@/lib/automation/storage";
import { promoteRepeatedEdits } from "@/lib/automation/approval";
import { checkContent, normalizeTag } from "@/lib/automation/checks";
import { CalendarSchema, planWeek, rulePlan, type PlanContext, type PlanGenerator } from "@/lib/automation/plan";
import { DRAFT_SYSTEM, DraftSchema, draftPayload } from "@/lib/monthly/draft";
import { draftContext } from "@/lib/monthly/index";
import type { ContentPlanItem } from "@/lib/monthly/types";

// Haiku 5.5 가격 (프롬프트 10만 토큰 이하, 100만 토큰당 달러)
const HAIKU_PRICE = { input: 0.1, output: 0.5 };

interface CallStat {
  ms: number;
  inTok: number;
  outTok: number;
  ok: boolean;
  error?: string;
}
interface Model {
  name: string;
  json: (system: string, user: string, schema: z.ZodType) => Promise<{ data: unknown; stat: CallStat }>;
}

function haiku(): Model {
  const client = new Anthropic();
  return {
    name: `haiku (${AI_MODEL})`,
    async json(system, user, schema) {
      const t0 = performance.now();
      try {
        const r = await client.beta.messages.parse({
          model: AI_MODEL,
          max_tokens: 16000,
          system,
          output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
          messages: [{ role: "user", content: user }],
        });
        const data = r.stop_reason === "refusal" ? null : r.parsed_output;
        return { data, stat: { ms: performance.now() - t0, inTok: r.usage.input_tokens, outTok: r.usage.output_tokens, ok: data != null } };
      } catch (e) {
        return { data: null, stat: { ms: performance.now() - t0, inTok: 0, outTok: 0, ok: false, error: String(e instanceof Error ? e.message : e).slice(0, 200) } };
      }
    },
  };
}

/** 응답 글에서 JSON만 꺼내기 (생각 태그·코드 블록 제거) */
function extractJson(text: string): unknown {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/```(?:json)?/g, "").trim();
  const start = cleaned.search(/[[{]/);
  const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
  if (start < 0 || end < start) throw new Error("JSON 없음");
  return JSON.parse(cleaned.slice(start, end + 1));
}

function openaiCompat(name: string, baseUrl: string, model: string, apiKey: string): Model {
  const url = `${baseUrl.replace(/\/$/, "")}/chat/completions`;
  let schemaMode: "json_schema" | "json_object" | "none" = "json_schema";
  return {
    name: `${name} (${model})`,
    async json(system, user, schema) {
      const jsonSchema = z.toJSONSchema(schema);
      const t0 = performance.now();
      const body = (mode: typeof schemaMode) => ({
        model,
        temperature: 0.7,
        max_tokens: 8000,
        messages: [
          { role: "system", content: system },
          { role: "user", content: `${user}\n\n아래 JSON 스키마에 맞는 JSON 하나만 출력하세요. 다른 글은 쓰지 마세요.\n${JSON.stringify(jsonSchema)}` },
        ],
        ...(mode === "json_schema" ? { response_format: { type: "json_schema", json_schema: { name: "output", schema: jsonSchema } } } : {}),
        ...(mode === "json_object" ? { response_format: { type: "json_object" } } : {}),
      });
      try {
        let res: Response | null = null;
        // 서버가 구조화 출력 형식을 거절하면 한 단계씩 낮춰서 다시 시도
        for (;;) {
          res = await fetch(url, {
            method: "POST",
            headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
            body: JSON.stringify(body(schemaMode)),
            signal: AbortSignal.timeout(300_000),
          });
          if (res.status === 400 && schemaMode !== "none") {
            schemaMode = schemaMode === "json_schema" ? "json_object" : "none";
            continue;
          }
          break;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 150)}`);
        const j = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
        const text = j.choices?.[0]?.message?.content ?? "";
        let data: unknown = null;
        let error: string | undefined;
        try {
          data = extractJson(text);
        } catch (e) {
          error = `JSON 파싱 실패: ${String(e instanceof Error ? e.message : e)} · ${text.slice(0, 80)}`;
        }
        return { data, stat: { ms: performance.now() - t0, inTok: j.usage?.prompt_tokens ?? 0, outTok: j.usage?.completion_tokens ?? 0, ok: data != null, error } };
      } catch (e) {
        return { data: null, stat: { ms: performance.now() - t0, inTok: 0, outTok: 0, ok: false, error: String(e instanceof Error ? e.message : e).slice(0, 200) } };
      }
    },
  };
}

function models(): Model[] {
  const list: Model[] = [];
  if (process.env.ANTHROPIC_API_KEY) list.push(haiku());
  for (let i = 1; i <= 5; i++) {
    const base = process.env[`COMPARE_${i}_BASE_URL`];
    const model = process.env[`COMPARE_${i}_MODEL`];
    if (!base || !model) continue;
    list.push(openaiCompat(process.env[`COMPARE_${i}_NAME`] || `model${i}`, base, model, process.env[`COMPARE_${i}_API_KEY`] ?? ""));
  }
  return list;
}

/** 한국어 자연스러움을 대략 보는 지표: 한글 비율, 한자(중국어 섞임), 영어 단어 수 */
function koreanStats(text: string) {
  const hangul = (text.match(/[가-힣]/g) ?? []).length;
  const han = (text.match(/[一-鿿]/g) ?? []).length;
  const kana = (text.match(/[぀-ヿ]/g) ?? []).length;
  const latinWords = (text.match(/[A-Za-z]{3,}/g) ?? []).length;
  const letters = hangul + han + kana + (text.match(/[A-Za-z]/g) ?? []).length;
  return { hangulRatio: letters ? hangul / letters : 0, han, kana, latinWords };
}

async function buildContext() {
  const store = getStore();
  const id = process.env.AUTOMATION_ACCOUNT_ID?.trim() || (await store.listAccountIds())[0];
  if (!id) throw new Error("연결된 계정이 없어요");
  const account = await store.getAccount(id);
  if (!account) throw new Error("계정을 찾지 못했어요");
  const now = new Date();
  const week = addDays(weekStartOf(now), 7);
  const data = await loadAccountData(account, 7 * 24, now);
  const snaps = [...data.me.snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const followersOn = (iso: string) => {
    const day = kstDate(new Date(iso));
    return [...snaps].reverse().find((s) => s.date <= day)?.followersCount ?? snaps[0]?.followersCount ?? 0;
  };
  const posts = fromMyPosts(data.me.posts, followersOn, await automationStore.publishedTags());
  const trendFilter = filterTrends(await loadTrends());
  const insights = buildInsights({
    posts,
    now,
    revisionRules: promoteRepeatedEdits(await automationStore.listEdits()),
    usedTopics: (await automationStore.listCards()).map((c) => c.plan.topic),
    excludedInjection: trendFilter.excludedInjection,
  });
  insights.external = await loadExternalInsights(account, now);
  const allowed = [...new Set([...posts.flatMap((p) => p.hashtags), ...(insights.external?.top_hashtags ?? []), ...trendFilter.forExploration.map((t) => normalizeTag(t.name.replace(/\s+/g, "")))])];
  const ctx: PlanContext = { weekStart: week, nPosts: 3, insights, trends: trendFilter, allowedHashtags: allowed, turn: "trend" };
  return { account, ctx, week };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pctS = (x: number) => `${Math.round(x * 100)}%`;

async function main() {
  const reps = Math.max(1, Number(process.argv[2] ?? 3));
  const list = models();
  if (!list.length) throw new Error("비교할 모델이 없어요 (.env.local 확인)");
  const { account, ctx, week } = await buildContext();
  const dctx = await draftContext(account, week.slice(0, 7));
  // 초안 입력은 모든 모델에 똑같이: 규칙 기반 캘린더의 게시물들
  const items: ContentPlanItem[] = rulePlan(ctx).posts.map((p) => ({ id: `${p.date}-${p.time}`, date: p.date, time: p.time, contentType: p.type, topic: p.topic, goal: "방문 늘리기", reason: p.basis }));

  const results: Record<string, unknown>[] = [];
  const lines: string[] = [`# 모델 비교 (${new Date().toISOString()})`, "", `계정 업종 ${account.category} · 기획 주 ${week} · 반복 ${reps}회 · 초안 입력 ${items.length}개`, ""];
  const summary: string[] = ["| 모델 | 기획 1회차 통과 | 기획 AI 채택 | 기획 평균 시간 | 초안 형식 성공 | 초안 검사 통과 | 초안 평균 시간 | 한글 비율 | 한자 섞임 | 평균 토큰(입력/출력) | 예상 비용(1회 기획+초안) |", "|---|---|---|---|---|---|---|---|---|---|---|"];
  const samples: string[] = [];

  for (const m of list) {
    console.error(`▶ ${m.name}`);
    const planStats: CallStat[] = [];
    const planRuns: { source: string; firstPass: boolean; issues: string[]; topics: string[] }[] = [];
    for (let r = 0; r < reps; r++) {
      const gen: PlanGenerator = async ({ system, user }) => {
        const { data, stat } = await m.json(system, user, CalendarSchema);
        planStats.push(stat);
        if (stat.error) throw new Error(stat.error);
        return data;
      };
      const res = await planWeek(ctx, gen);
      planRuns.push({
        source: res.source,
        firstPass: res.source === "ai" && res.attempts === 1,
        issues: res.rounds.flatMap((x) => x.issues.map((i) => `${x.attempt}회차 ${i.message}`)),
        topics: res.source === "ai" ? res.calendar.posts.map((p) => `${p.date} ${p.time} ${p.type} [${p.source}] ${p.topic}`) : [],
      });
    }

    const draftStats: CallStat[] = [];
    const draftRuns: { item: string; schemaOk: boolean; checkOk: boolean; hard: string[]; warnings: number; ko: ReturnType<typeof koreanStats>; caption: string }[] = [];
    for (let r = 0; r < reps; r++) {
      for (const item of items) {
        const { data, stat } = await m.json(DRAFT_SYSTEM, JSON.stringify(draftPayload(item, dctx)), DraftSchema);
        draftStats.push(stat);
        const parsed = DraftSchema.safeParse(data);
        if (!parsed.success) {
          draftRuns.push({ item: item.topic, schemaOk: false, checkOk: false, hard: [stat.error ?? "스키마 불일치"], warnings: 0, ko: koreanStats(""), caption: "" });
          continue;
        }
        const d = parsed.data;
        const tags = d.hashtags.map((t) => normalizeTag(t.replace(/^#/, ""))).filter(Boolean);
        const check = checkContent({ caption: d.caption, hashtags: tags, image: null });
        const text = [d.caption, ...d.shotList, ...(d.slides ?? []), ...(d.reelScript ?? []).map((s) => `${s.scene} ${s.subtitle}`)].join("\n");
        draftRuns.push({ item: item.topic, schemaOk: true, checkOk: check.ok, hard: check.hard.map((h) => h.code), warnings: check.warnings.length, ko: koreanStats(text), caption: d.caption });
      }
    }

    const okPlan = planStats.filter((s) => s.ok);
    const okDraft = draftStats.filter((s) => s.ok);
    const all = [...planStats, ...draftStats];
    const inTok = avg(all.map((s) => s.inTok));
    const outTok = avg(all.map((s) => s.outTok));
    const perPlan = planStats.length / reps;
    const perDraftSet = draftStats.length / reps;
    const sumIn = (avg(planStats.map((s) => s.inTok)) * perPlan + avg(draftStats.map((s) => s.inTok)) * perDraftSet) / 1e6;
    const sumOut = (avg(planStats.map((s) => s.outTok)) * perPlan + avg(draftStats.map((s) => s.outTok)) * perDraftSet) / 1e6;
    const cost = m.name.startsWith("haiku") ? `$${(sumIn * HAIKU_PRICE.input + sumOut * HAIKU_PRICE.output).toFixed(4)}` : "GPU 시간 요금";
    const kos = draftRuns.filter((d) => d.schemaOk).map((d) => d.ko);
    summary.push(
      `| ${m.name} | ${pctS(avg(planRuns.map((p) => (p.firstPass ? 1 : 0))))} | ${pctS(avg(planRuns.map((p) => (p.source === "ai" ? 1 : 0))))} | ${(avg(okPlan.map((s) => s.ms)) / 1000).toFixed(1)}초 | ${pctS(avg(draftRuns.map((d) => (d.schemaOk ? 1 : 0))))} | ${pctS(avg(draftRuns.map((d) => (d.checkOk ? 1 : 0))))} | ${(avg(okDraft.map((s) => s.ms)) / 1000).toFixed(1)}초 | ${pctS(avg(kos.map((k) => k.hangulRatio)))} | ${kos.reduce((a, k) => a + k.han + k.kana, 0)}자 | ${Math.round(inTok)}/${Math.round(outTok)} | ${cost} |`,
    );

    samples.push(`## ${m.name}`, "", "### 기획 결과", "");
    planRuns.forEach((p, i) => {
      samples.push(`- ${i + 1}회: ${p.source === "ai" ? "AI 채택" : "규칙 기반으로 대체"}${p.issues.length ? ` · 문제: ${p.issues.join(" / ")}` : ""}`);
      for (const t of p.topics) samples.push(`  - ${t}`);
    });
    const errors = [...new Set(all.map((s) => s.error).filter(Boolean))];
    if (errors.length) samples.push("", `호출 오류: ${errors.join(" / ")}`);
    samples.push("", "### 초안 캡션 (1회차)", "");
    for (const d of draftRuns.slice(0, items.length)) {
      samples.push(`**${d.item}** ${d.checkOk ? "✅ 검사 통과" : `❌ ${d.hard.join(", ")}`}${d.warnings ? ` · 경고 ${d.warnings}` : ""}`, "", "```", d.caption || "(없음)", "```", "");
    }
    results.push({ model: m.name, planStats, planRuns, draftStats, draftRuns });
  }

  lines.push("## 요약", "", ...summary, "", "- 기획 1회차 통과: 비율(70/20/10)·사실(해시태그·패턴·트렌드)·스키마 검사를 다시 만들기 없이 통과한 비율", "- 초안 검사 통과: 금지어·링크·연락처·해시태그 개수 등 하드 규칙 위반이 없는 비율", "- 한글 비율·한자 섞임은 자연스러움의 대략적인 지표예요. 실제 문장은 아래 예시로 확인하세요.", "", ...samples);
  const dir = path.join(process.cwd(), "automation-data", "model-compare", new Date().toISOString().replace(/[:.]/g, "-"));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "report.md"), lines.join("\n"));
  await fs.writeFile(path.join(dir, "results.json"), JSON.stringify(results, null, 2));
  console.log(lines.join("\n"));
  console.error(`\n저장: ${dir}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
