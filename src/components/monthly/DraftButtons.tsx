"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createDraftsAction } from "@/app/actions";

/** 게시물 하나 만들기 / 다시 만들기 */
export function DraftButton({ month, itemId, made }: { month: string; itemId: string; made: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="mt-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await createDraftsAction(month, itemId);
            setError(r.error);
            if (!r.error) router.refresh();
          })
        }
        className={
          made
            ? "w-full py-1.5 text-xs text-neutral-500 underline disabled:opacity-50"
            : "w-full rounded-lg bg-ig py-2.5 text-sm font-semibold text-white disabled:bg-none disabled:bg-neutral-400"
        }
      >
        {pending ? "만드는 중이에요…" : made ? "이 게시물 다시 만들기" : "이 게시물 만들기"}
      </button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

/** 아직 안 만든 게시물 전부 만들기 */
export function DraftAllButton({ month, remaining }: { month: string; remaining: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  if (remaining === 0) return <p className="rounded-xl bg-emerald-50 py-2.5 text-center text-sm font-medium text-emerald-800">모든 게시물을 만들었어요</p>;
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await createDraftsAction(month);
            setError(r.error);
            if (!r.error) router.refresh();
          })
        }
        className="w-full rounded-xl bg-brand-600 py-3.5 text-sm font-semibold text-white disabled:bg-none disabled:bg-neutral-400"
      >
        {pending ? `${remaining}개 만드는 중이에요… (최대 2분)` : `남은 게시물 ${remaining}개 한 번에 만들기`}
      </button>
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
    </div>
  );
}
