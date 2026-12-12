"use client";

import { useState, useTransition } from "react";
import { inspireAction, type InspireState } from "@/app/actions";
import { CONTENT_TYPE_LABEL } from "@/lib/types";

export function InspireRunner({ competitorId, mediaId }: { competitorId: string; mediaId: string }) {
  const [state, setState] = useState<InspireState>({ result: null, error: null });
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const run = () => start(async () => setState(await inspireAction(competitorId, mediaId)));
  const r = state.result;

  if (!r) {
    return (
      <div className="space-y-2">
        <button
          type="button"
          onClick={run}
          disabled={pending}
          className="w-full rounded-xl bg-ig py-3.5 text-sm font-semibold text-white disabled:bg-none disabled:bg-neutral-400"
        >
          {pending ? "분석하는 중이에요… (최대 1분)" : "왜 잘 됐는지 분석하고 내 가게용 아이디어 만들기"}
        </button>
        {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      </div>
    );
  }

  const caption = `${r.idea.captionDraft}\n\n${r.idea.hashtags.map((t) => `#${t}`).join(" ")}`;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold text-neutral-900">왜 반응이 좋았을까요?</h2>
        <p className="mt-1 text-sm text-neutral-700">{r.summary}</p>
        <ul className="mt-3 space-y-2">
          {r.factors.map((f, i) => (
            <li key={i} className="rounded-xl bg-neutral-50 p-3">
              <div className="text-sm font-semibold text-neutral-900">{f.label}</div>
              <div className="mt-0.5 text-xs text-neutral-600">{f.detail}</div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-brand-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-medium text-brand-700">우리 가게 버전</p>
        <h2 className="mt-0.5 text-base font-semibold text-neutral-900">{r.idea.title}</h2>
        <p className="mt-0.5 text-xs text-neutral-500">
          {CONTENT_TYPE_LABEL[r.idea.contentType]} · {r.idea.postingTime}에 올려 보세요
        </p>

        <h3 className="mt-4 text-sm font-semibold text-neutral-800">📸 이렇게 찍어 보세요</h3>
        <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-neutral-700">
          {r.idea.shotList.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>

        <h3 className="mt-4 text-sm font-semibold text-neutral-800">✍️ 캡션 초안</h3>
        <p className="mt-1.5 whitespace-pre-line rounded-xl bg-neutral-50 p-3 text-sm text-neutral-800">
          {r.idea.captionDraft}
          {"\n\n"}
          <span className="text-brand-700">{r.idea.hashtags.map((t) => `#${t}`).join(" ")}</span>
        </p>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(caption);
            setCopied(true);
          }}
          className="mt-2 w-full rounded-xl border border-neutral-300 py-2.5 text-sm text-neutral-800"
        >
          {copied ? "복사했어요" : "캡션 복사하기"}
        </button>
        <p className="mt-2 text-[11px] text-neutral-500">✓ {r.copyCheck.note}</p>
      </section>

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <h2 className="text-sm font-semibold text-amber-900">그대로 가져오면 안 되는 것</h2>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-amber-900">
          {r.avoid.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      </section>

      <p className="text-center text-[11px] text-neutral-400">{r.source === "ai" ? "AI가 분석했어요" : "기본 분석 규칙으로 만들었어요"}</p>
      <button type="button" onClick={run} disabled={pending} className="w-full text-sm text-neutral-500 underline disabled:opacity-50">
        {pending ? "다시 만드는 중…" : "다른 아이디어로 다시 만들기"}
      </button>
    </div>
  );
}
