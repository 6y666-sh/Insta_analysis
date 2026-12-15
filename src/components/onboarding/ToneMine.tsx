"use client";

import { useEffect, useRef, useState } from "react";
import { MIN_SAMPLE, analyzeToneSample, describeHabits } from "@/lib/profile/mimic";

/** 7번째 말투 "맞는 말투가 없나요? / 내 평소 글 붙여넣기": 고르면 붙여넣기 칸이 열리고, 읽은 습관을 바로 보여 줘요 */
export function ToneMine({ checked, defaultSample }: { checked: boolean; defaultSample: string }) {
  const [on, setOn] = useState(checked);
  const [text, setText] = useState(defaultSample);
  const ref = useRef<HTMLLabelElement>(null);

  // 다른 말투를 고르면 칸을 닫아요
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.name === "tone") setOn(t.value === "mine" && t.checked);
    };
    form.addEventListener("change", onChange);
    return () => form.removeEventListener("change", onChange);
  }, []);

  const habits = analyzeToneSample(text);
  const short = [...text.trim()].length < MIN_SAMPLE;

  return (
    <div className="sm:col-span-2">
      <label ref={ref} className="flex cursor-pointer items-start gap-2 rounded-xl border border-neutral-200 p-3 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
        <input type="radio" name="tone" value="mine" defaultChecked={checked} className="mt-1 h-4 w-4 shrink-0 accent-brand-600" />
        <span className="min-w-0 text-sm text-neutral-900">
          <span className="font-semibold">맞는 말투가 없나요?</span>
          <span className="mt-0.5 block font-semibold text-brand-700">내 평소 글 붙여넣기</span>
        </span>
      </label>
      <div className={on ? "mt-2 rounded-xl border border-brand-200 bg-white p-3" : "hidden"}>
        <p className="text-xs text-neutral-500">예전에 올린 게시물 글 1~2개를 넣어 주세요. 문장 길이·끝맺음·이모지 습관을 따라 써요.</p>
        <textarea
          name="toneSample"
          value={text}
          onChange={(e) => setText(e.target.value)}
          required={on}
          minLength={on ? MIN_SAMPLE : undefined}
          rows={5}
          maxLength={600}
          placeholder="예: 오늘도 문 열었어요 ☕ 비 오는 날엔 따뜻한 라떼 어떠세요?"
          className="mt-2 w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm leading-relaxed"
        />
        {habits ? (
          <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs leading-relaxed text-emerald-800">✓ 이렇게 읽었어요: {describeHabits(habits).join(" · ")}</p>
        ) : (
          <p className="mt-2 text-xs text-neutral-500">{short ? `${MIN_SAMPLE}자 이상 넣어 주세요.` : ""}</p>
        )}
      </div>
    </div>
  );
}
