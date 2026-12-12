"use client";

import { useState, useTransition } from "react";
import { createStrategyAction, type StrategyState } from "@/app/actions";
import type { BenchmarkStrategy, Category } from "@/lib/types";
import { CONTENT_TYPE_LABEL } from "@/lib/types";

export function StrategyPanel({ category, initial }: { category: Category; initial: BenchmarkStrategy | null }) {
  const [state, setState] = useState<StrategyState>({ strategy: initial, error: null });
  const [pending, start] = useTransition();
  const s = state.strategy;

  if (!s) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-neutral-600">잘된 계정들의 공통점과 사장님 계정을 비교해서, 이번 주에 따라 할 전략과 게시 계획을 만들어 드려요.</p>
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => setState(await createStrategyAction(category)))}
          className="w-full rounded-xl bg-ig py-3.5 text-sm font-semibold text-white disabled:bg-none disabled:bg-neutral-400"
        >
          {pending ? "전략을 만드는 중이에요… (최대 1분)" : "이번 주 전략 만들기"}
        </button>
        {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-[15px] font-semibold leading-snug text-neutral-900">{s.summary}</p>
      <ol className="space-y-2">
        {s.strategies.map((it, i) => (
          <li key={i} className="rounded-xl bg-neutral-50 p-3">
            <div className="text-sm font-semibold text-neutral-900">
              {i + 1}. {it.title}
            </div>
            <div className="mt-1 text-xs text-neutral-600">근거: {it.evidence}</div>
            <div className="mt-1 text-sm text-brand-800">👉 {it.action}</div>
          </li>
        ))}
      </ol>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-neutral-800">이번 주 게시 계획</h3>
        <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
          {s.weeklyPlan.map((p, i) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <span className="w-14 shrink-0 font-semibold text-neutral-900">{p.day}</span>
              <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-700">{CONTENT_TYPE_LABEL[p.contentType]}</span>
              <span className="text-neutral-700">{p.idea}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-center text-[11px] text-neutral-400">
        {s.source === "ai" ? "AI가 만든 이번 주 전략이에요" : "기본 분석 규칙으로 만든 이번 주 전략이에요"} · 매주 새로 만들 수 있어요
      </p>
    </div>
  );
}
