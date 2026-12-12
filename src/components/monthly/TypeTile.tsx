import type { ContentType } from "@/lib/types";
import { CONTENT_TYPE_LABEL } from "@/lib/types";

const STYLE: Record<ContentType, { bg: string; mark: string }> = {
  reels: { bg: "bg-brand-600", mark: "▶" },
  carousel: { bg: "bg-orange-500", mark: "▤" },
  photo: { bg: "bg-emerald-600", mark: "◼" },
};

/** 게시물 미리보기 자리: 형식을 색과 기호로 크게 보여 줍니다 (실제 사진은 인스타 링크로) */
export function TypeTile({ type, size = "md", badge }: { type: ContentType; size?: "sm" | "md" | "lg"; badge?: string }) {
  const s = STYLE[type];
  const box = size === "sm" ? "h-14 w-11 text-base" : size === "lg" ? "aspect-[4/5] w-full text-4xl" : "h-20 w-16 text-2xl";
  return (
    <div className={`relative grid shrink-0 place-items-center overflow-hidden rounded-lg text-white ${s.bg} ${box}`} aria-hidden>
      <span className="opacity-90">{s.mark}</span>
      <span className="absolute left-1 top-1 rounded bg-black/50 px-1 text-[10px] font-semibold leading-4">{CONTENT_TYPE_LABEL[type]}</span>
      {badge && <span className="absolute right-1 top-1 rounded-full bg-white px-1.5 text-[11px] font-bold leading-5 text-neutral-900">{badge}</span>}
    </div>
  );
}
