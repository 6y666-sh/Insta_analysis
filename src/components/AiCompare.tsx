"use client";

import { useActionState, useState } from "react";
import { compareModelsAction, type CompareState } from "@/app/settings/ai-actions";
import { AI_FEATURES, AI_MODELS } from "@/lib/ai/modelCatalog";
import type { CompareFeature, ReviseInput } from "@/lib/ai/compare";

const FEATURES: CompareFeature[] = ["suggestions", "strategy", "inspire", "revise", "automationPlan"];

export function AiCompare({ reviseSample }: { reviseSample: ReviseInput }) {
  const [state, action, pending] = useActionState<CompareState, FormData>(compareModelsAction, { result: null, error: null });
  const [feature, setFeature] = useState<CompareFeature>("suggestions");
  const r = state.result;
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
        <div className="text-sm font-semibold text-neutral-900">어떤 기능으로 비교할까요?</div>
        <div className="grid grid-cols-2 gap-2">
          {FEATURES.map((f) => (
            <label key={f} className={`cursor-pointer rounded-xl border px-3 py-2 text-sm ${feature === f ? "border-brand-700 bg-brand-50 font-semibold" : "border-neutral-300"}`}>
              <input type="radio" name="feature" value={f} checked={feature === f} onChange={() => setFeature(f)} className="sr-only" />
              {AI_FEATURES[f].label}
              <div className="text-[11px] font-normal text-neutral-500">기본 {AI_MODELS[AI_FEATURES[f].defaultModel].short}</div>
            </label>
          ))}
        </div>
        {feature === "revise" && (
          <div className="space-y-2">
            <input name="title" defaultValue={reviseSample.title} maxLength={24} placeholder="제목" className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm" />
            <textarea name="body" defaultValue={reviseSample.body} maxLength={60} rows={2} placeholder="설명" className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm" />
            <input name="instruction" defaultValue={reviseSample.instruction} maxLength={200} placeholder="고칠 요청 (예: 더 짧게)" className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm" />
          </div>
        )}
        <button disabled={pending} className="w-full rounded-xl bg-ig py-2.5 text-sm font-semibold text-white disabled:bg-neutral-300">
          {pending ? `두 모델로 만드는 중… (최대 ${feature === "automationPlan" ? 2 : 1}분)` : "Haiku · Sonnet 나란히 만들기"}
        </button>
        <p className="text-xs text-neutral-500">결과는 저장하지 않아요. 두 모델을 한 번씩 부르니 AI 비용이 들어요.</p>
        {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      </form>

      {r && (
        <section className="space-y-2">
          <p className="text-xs text-neutral-500">같은 입력: {r.inputNote}</p>
          {!r.aiOn && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
              지금은 AI가 꺼져 있어서(체험 모드 또는 ANTHROPIC_API_KEY 없음) 두 쪽 모두 규칙 기반 결과예요. 체험 모드에서 AI로 비교하려면 MOCK_AI=true와 키가 필요해요.
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {r.sides.map((s) => (
              <article key={s.model} className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
                <header className="mb-2 flex flex-wrap items-baseline justify-between gap-1">
                  <h2 className="text-base font-bold text-neutral-900">{AI_MODELS[s.model].label}</h2>
                  <span className="text-xs text-neutral-500">
                    {(s.ms / 1000).toFixed(1)}초 · 토큰 {(s.trace.inputTokens + (s.trace.cacheReadTokens ?? 0) + (s.trace.cacheWriteTokens ?? 0)).toLocaleString()}+{s.trace.outputTokens.toLocaleString()} · 약 ${s.usd.toFixed(4)}
                  </span>
                </header>
                <div className={`mb-3 inline-block rounded-full px-2 py-0.5 text-[11px] ${s.usedAi ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-800"}`}>
                  {s.error ?? (s.usedAi ? "AI 결과" : r.aiOn ? "형식 검사 실패·오류로 규칙 기반 결과" : "규칙 기반 결과")}
                  {s.trace.calls > 1 && (r.feature === "automationPlan" ? ` · 에이전트 왕복 ${s.trace.calls}번` : ` · AI ${s.trace.calls}번 호출(다시 만들기 포함)`)}
                </div>
                <div className="space-y-3">
                  {s.sections.map((sec, i) => (
                    <div key={i}>
                      <h3 className="text-sm font-semibold text-neutral-900">{sec.title}</h3>
                      <ul className="mt-1 space-y-1 text-sm text-neutral-700">
                        {sec.lines.map((l, j) => (
                          <li key={j} className="whitespace-pre-wrap">
                            {l}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
