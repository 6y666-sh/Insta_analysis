"use client";

import { useActionState } from "react";
import { saveAiModelsAction, type AiModelsState } from "@/app/settings/ai-actions";
import { AI_FEATURES, AI_FEATURE_IDS, AI_MODELS, AI_MODEL_IDS, type AiModelSettings } from "@/lib/ai/modelCatalog";

export function AiModelSettingsForm({ settings, canEdit }: { settings: AiModelSettings; canEdit: boolean }) {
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
