"use client";

import { useActionState } from "react";
import { addCompetitorAction, type AddState } from "@/app/actions";

/** 추천 가게를 바로 "분석할 계정"에 넣는 버튼 */
export function AddAccountButton({ username, added, full }: { username: string; added: boolean; full: boolean }) {
  const [state, action, pending] = useActionState<AddState, FormData>(addCompetitorAction, { error: null, ok: null });
  if (added || state.ok) {
    return <p className="rounded-xl bg-green-50 px-3 py-2.5 text-center text-sm text-green-700">분석할 계정에 들어 있어요</p>;
  }
  return (
    <form action={action}>
      <input type="hidden" name="username" value={username} />
      <button
        type="submit"
        disabled={pending || full}
        className="w-full rounded-xl bg-neutral-900 py-2.5 text-sm font-semibold text-white disabled:bg-neutral-300"
      >
        {pending ? "가져오는 중…" : full ? "분석할 계정이 꽉 찼어요 (10곳)" : "＋ 분석할 계정에 넣기"}
      </button>
      {state.error && <p className="mt-1 text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
