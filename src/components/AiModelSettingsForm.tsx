"use client";

import { useActionState } from "react";
import { saveAiModelsAction, type AiModelsState } from "@/app/settings/ai-actions";
import { AI_FEATURES, AI_FEATURE_IDS, AI_MODELS, AI_MODEL_IDS, type AiModelSettings } from "@/lib/ai/modelCatalog";
import type { AiAgentSettings } from "@/lib/ai/agents";

export function AiModelSettingsForm({ settings, agents, canEdit }: { settings: AiModelSettings; agents: AiAgentSettings; canEdit: boolean }) {
  const [state, action, pending] = useActionState<AiModelsState, FormData>(saveAiModelsAction, { ok: null, error: null });
  return (
    <form action={action} className="space-y-3">
      <ul className="divide-y divide-neutral-100">
        {AI_FEATURE_IDS.map((f) => {
          const def = AI_FEATURES[f];
          const current = settings[f] ?? def.defaultModel;
          return (
            <li key={f} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <label htmlFor={`ai-${f}`} className="block text-sm font-medium text-neutral-900">
                  {def.label}
                </label>
                <div className="text-xs text-neutral-500">
                  {def.desc} · 기본 {AI_MODELS[def.defaultModel].short}
                </div>
              </div>
              <select
                id={`ai-${f}`}
                name={f}
                defaultValue={current}
                disabled={!canEdit || pending}
                className={`shrink-0 rounded-xl border px-2.5 py-2 text-sm ${current !== def.defaultModel ? "border-brand-700 font-semibold" : "border-neutral-300"}`}
              >
                {AI_MODEL_IDS.map((m) => (
                  <option key={m} value={m}>
                    {AI_MODELS[m].label} ({AI_MODELS[m].desc})
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
      <label className="flex items-start gap-3 rounded-xl bg-neutral-50 px-3 py-2.5">
        <input type="checkbox" name="agent_automationPlan" defaultChecked={agents.automationPlan} disabled={!canEdit || pending} className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="min-w-0">
          <span className="block text-sm font-medium text-neutral-900">자동화 캘린더를 에이전트로 만들기</span>
          <span className="block text-xs text-neutral-500">
            AI가 필요한 자료를 골라 보고, 검사·점수로 스스로 확인해 틀린 칸만 고친 뒤 제출해요. 1~2분 걸리고 비용은 3~5배예요. 실패하면 예전 방식으로 돌아가요.
          </span>
        </span>
      </label>
      {canEdit ? (
        <button disabled={pending} className="w-full rounded-xl bg-ig py-2.5 text-sm font-semibold text-white disabled:bg-neutral-300">
          {pending ? "저장 중…" : "모델 설정 저장"}
        </button>
      ) : (
        <p className="text-xs text-neutral-500">운영자 계정만 바꿀 수 있어요.</p>
      )}
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-700">{state.ok}</p>}
    </form>
  );
}
