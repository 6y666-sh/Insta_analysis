"use client";

import { useActionState } from "react";
import { addCompetitorAction, type AddState } from "@/app/actions";

export function AddCompetitorForm({ disabled }: { disabled: boolean }) {
  const [state, action, pending] = useActionState<AddState, FormData>(addCompetitorAction, { error: null, ok: null });
  return (
    <form action={action} className="space-y-2">
      <label htmlFor="username" className="text-sm font-medium text-neutral-800">
        경쟁 가게 인스타 아이디
      </label>
      <div className="flex gap-2">
        <input
          id="username"
          name="username"
          required
          disabled={disabled || pending}
          placeholder="@아이디 또는 인스타 주소"
          autoCapitalize="none"
          autoCorrect="off"
          className="min-w-0 flex-1 rounded-xl border border-neutral-300 px-3 py-2.5 text-base outline-none focus:border-neutral-900 disabled:bg-neutral-100"
        />
        <button
          type="submit"
          disabled={disabled || pending}
          className="shrink-0 rounded-xl bg-ig px-4 py-2.5 text-sm font-semibold text-white disabled:bg-none disabled:bg-neutral-300"
        >
          {pending ? "확인 중…" : "등록"}
        </button>
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.ok && <p className="text-sm text-green-700">{state.ok}</p>}
      <p className="text-xs text-neutral-500">비즈니스·크리에이터 계정만 비교할 수 있어요. 개인 계정은 등록되지 않아요.</p>
    </form>
  );
}
