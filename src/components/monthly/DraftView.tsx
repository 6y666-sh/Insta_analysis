"use client";

import { useState } from "react";
import type { ContentDraft } from "@/lib/monthly/types";

/** 만들어진 게시물 초안: 캡션·해시태그(복사), 릴스 대본, 넘겨 보는 사진 구성, 촬영 목록 */
export function DraftView({ draft }: { draft: ContentDraft }) {
  const [copied, setCopied] = useState(false);
  const full = `${draft.caption}\n\n${draft.hashtags.map((t) => `#${t}`).join(" ")}`;
  return (
    <div className="mt-3 space-y-3 rounded-xl border border-blue-100 bg-blue-50/40 p-3">
      <div>
        <div className="text-xs font-semibold text-blue-700">캡션</div>
        <p className="mt-1 whitespace-pre-line rounded-lg bg-white p-2.5 text-sm text-neutral-800">
          {draft.caption}
          {"\n\n"}
          <span className="text-blue-700">{draft.hashtags.map((t) => `#${t}`).join(" ")}</span>
        </p>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(full);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
          className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white py-2 text-sm text-neutral-800"
        >
          {copied ? "복사했어요" : "캡션 + 해시태그 복사"}
        </button>
      </div>

      {draft.reelScript && (
        <div>
          <div className="text-xs font-semibold text-blue-700">릴스 대본</div>
          <ol className="mt-1 space-y-1.5">
            {draft.reelScript.map((s, i) => (
              <li key={i} className="grid grid-cols-[3.8rem_1fr] gap-2 rounded-lg bg-white p-2 text-sm">
                <span className="font-semibold whitespace-nowrap text-neutral-900">{s.time}</span>
                <span className="text-neutral-800">
                  {s.scene}
                  {s.subtitle && <span className="mt-0.5 block text-xs text-neutral-500">자막: “{s.subtitle}”</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {draft.slides && (
        <div>
          <div className="text-xs font-semibold text-blue-700">넘겨 보는 사진 구성</div>
          <ol className="mt-1 space-y-1 text-sm text-neutral-800">
            {draft.slides.map((s, i) => (
              <li key={i} className="rounded-lg bg-white p-2">
                {s}
              </li>
            ))}
          </ol>
        </div>
      )}

      <div>
        <div className="text-xs font-semibold text-blue-700">촬영 목록</div>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-neutral-800">
          {draft.shotList.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      </div>

      <p className="text-[11px] text-neutral-500">
        ✓ {draft.copyNote} · {draft.source === "ai" ? "AI가 만들었어요" : "기본 규칙으로 만들었어요"}
      </p>
    </div>
  );
}
