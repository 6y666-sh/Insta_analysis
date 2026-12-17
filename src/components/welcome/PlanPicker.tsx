"use client";

import { useState } from "react";
import Link from "next/link";

export type PlanCard = { id: string; name: string; price: string; tagline: string; features: string[]; recommended?: boolean };

/** 로그인 전에 고르는 요금제. 유료를 고르면 로그인 뒤 결제 화면으로 이어져요. */
export function PlanPicker({ plans }: { plans: PlanCard[] }) {
  const [picked, setPicked] = useState(plans.find((p) => p.recommended)?.id ?? plans[0].id);
  return (
    <>
      <div className="space-y-3" role="radiogroup" aria-label="요금제">
        {plans.map((p) => {
          const on = p.id === picked;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setPicked(p.id)}
              className={`relative w-full rounded-2xl border-2 bg-white p-4 text-left transition ${on ? "border-brand-500 shadow-lg shadow-brand-500/15" : "border-transparent shadow-sm"}`}
            >
              {p.recommended && <span className="absolute -top-2.5 right-4 rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-amber-950">👑 추천</span>}
              <div className="flex items-baseline justify-between">
                <span className="pl-round text-lg text-neutral-900">{p.name}</span>
                <span className="pl-round text-xl text-brand-700">
                  {p.price}
                  {p.price !== "0원" && <span className="text-xs font-medium text-neutral-500"> /월</span>}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-neutral-500">{p.tagline}</p>
              <ul className="mt-2 space-y-1 text-[13px] text-neutral-700">
                {p.features.map((f) => (
                  <li key={f}>
                    <span className={on ? "text-brand-600" : "text-neutral-400"}>✓</span> {f}
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>
      <Link
        href={`/start/login?plan=${picked}`}
        className="pl-round mt-5 block w-full rounded-2xl bg-linear-to-r from-ig-orange via-ig-pink to-ig-purple py-4 text-center text-lg text-white shadow-lg shadow-brand-500/25"
      >
        계속하기
      </Link>
    </>
  );
}
