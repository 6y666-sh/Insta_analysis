"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { SlideView } from "@/components/design/SlideView";
import type { Slide } from "@/lib/design/model";
import type { ThemeId } from "@/lib/design/templates";
import type { ContentType } from "@/lib/types";
import { moveRecAction, swapRecAction } from "@/app/create/actions";
import { loadLocalDesignWithPhotos } from "@/lib/design/local";
import type { Design } from "@/lib/design/model";

export interface CalendarItem {
  id: string;
  date: string;
  time: string;
  format: ContentType;
  kindLabel: string;
  kindExample: string;
  photosNeeded: number;
  slot: "trend" | "try" | "input";
  subject: string | null;
  reason: string;
  refs: { label: string; permalink: string; liftText: string | null }[];
  caption: string;
  hashtags: string[];
  shotList: string[];
  reelScript: { time: string; scene: string; subtitle: string }[] | null;
  done: boolean;
  /** 미리보기에 예시 사진을 넣었는지 */
  sample?: boolean;
  ahead: boolean;
  theme: ThemeId;
  color?: string;
  slides: Slide[];
}

const FMT: Record<ContentType, { label: string; short: string; bg: string; dot: string }> = {
  reels: { label: "릴스", short: "릴스", bg: "bg-rose-500", dot: "bg-rose-500" },
  carousel: { label: "카드뉴스", short: "카드뉴스", bg: "bg-blue-600", dot: "bg-blue-600" },
  photo: { label: "사진 1장", short: "사진 1장", bg: "bg-emerald-600", dot: "bg-emerald-600" },
};
const SLOT = { trend: "요즘 잘되는 종류", try: "새로 시도", input: "입력하신 소식" } as const;
const DOW = ["일", "월", "화", "수", "목", "금", "토"];

const dowOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const md = (day: string) => {
  const [, m, d] = day.split("-").map(Number);
  return `${m}월 ${d}일 (${DOW[dowOf(day)]})`;
};

interface Props {
  month: string;
  prevMonth: string;
  nextMonth: string;
  today: string;
  grid: string[];
  closed: string[];
  items: CalendarItem[];
  initialSel: string | null;
  aheadUntil: string;
  /** 체험 모드: 이 휴대폰에 저장한 완성본을 달력에 반영 */
  local?: boolean;
}

export function CalendarView({ month, prevMonth, nextMonth, today, grid, closed, items: serverItems, initialSel, aheadUntil, local }: Props) {
  const router = useRouter();
  const [sel, setSel] = useState<string | null>(initialSel);
  const [moving, setMoving] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const detailRef = useRef<HTMLDivElement>(null);
  const [mine, setMine] = useState<Record<string, Design>>({});
  const ids = serverItems.map((it) => it.id).join(",");
  useEffect(() => {
    if (!local) return;
    let alive = true;
    (async () => {
      const found: Record<string, Design> = {};
      for (const id of ids.split(",").filter(Boolean)) {
        const d = await loadLocalDesignWithPhotos(id);
        if (d) found[id] = d;
      }
      if (alive) setMine(found);
    })();
    return () => {
      alive = false;
    };
  }, [local, ids]);
  const items = serverItems.map((it) => (mine[it.id] ? { ...it, done: true, sample: false, theme: mine[it.id].theme, color: mine[it.id].color, slides: mine[it.id].slides } : it));
  const byDate = new Map(items.map((it) => [it.date, it]));
  const closedSet = new Set(closed);
  const inMonth = items.filter((it) => it.date.startsWith(month));
  const [, mm] = month.split("-").map(Number);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2000);
    return () => clearTimeout(t);
  }, [toast]);

  const pick = (day: string) => {
    if (moving) {
      if (closedSet.has(day)) return setToast("쉬는 날로는 옮길 수 없어요");
      if (day < today) return setToast("지난 날짜로는 옮길 수 없어요");
      if (byDate.has(day)) return setToast("그날은 이미 게시물이 있어요");
      const id = moving;
      start(async () => {
        const res = await moveRecAction(id, day);
        if (!res.ok) return setToast(res.error);
        setMoving(null);
        setSel(day);
        setToast("날짜를 옮겼어요");
        router.refresh();
      });
      return;
    }
    setSel(day);
    requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const copy = (text: string, msg: string) => {
    navigator.clipboard?.writeText(text).then(
      () => setToast(msg),
      () => setToast("복사하지 못했어요. 글을 길게 눌러 복사해 주세요"),
    );
  };

  const item = sel ? byDate.get(sel) : undefined;

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5 text-xs font-semibold">
        <span className="rounded-full border border-neutral-200 bg-white px-2.5 py-1">이번 달 {inMonth.length}개</span>
        {(Object.keys(FMT) as ContentType[]).map((f) => (
          <span key={f} className="rounded-full border border-neutral-200 bg-white px-2.5 py-1">
            <i className={`mr-1 inline-block h-2 w-2 rounded-full align-[1px] ${FMT[f].dot}`} />
            {FMT[f].label} {inMonth.filter((it) => it.format === f).length}개
          </span>
        ))}
      </div>

      {moving && (
        <div className="sticky top-0 z-10 mb-2 flex items-center justify-between rounded-xl bg-amber-600 px-3 py-2 text-sm font-bold text-white">
          <span>{pending ? "옮기는 중…" : "옮길 빈 날짜를 눌러 주세요"}</span>
          <button onClick={() => setMoving(null)} className="rounded-lg bg-white px-2 py-0.5 text-amber-700">
            취소
          </button>
        </div>
      )}

      <div className="mb-2 flex items-center justify-between">
        <Link href={`/calendar?m=${prevMonth}`} aria-label="이전 달" className="grid h-9 w-9 place-items-center rounded-xl border border-neutral-200 bg-white">
          ‹
        </Link>
        <b className="text-lg">
          {month.slice(0, 4)}년 {mm}월
        </b>
        <Link href={`/calendar?m=${nextMonth}`} aria-label="다음 달" className="grid h-9 w-9 place-items-center rounded-xl border border-neutral-200 bg-white">
          ›
        </Link>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {DOW.map((d, i) => (
          <div key={d} className={`py-1 text-center text-[11px] ${i === 0 ? "text-red-500" : i === 6 ? "text-blue-600" : "text-neutral-500"}`}>
            {d}
          </div>
        ))}
        {grid.map((day) => {
          const it = byDate.get(day);
          const out = !day.startsWith(month);
          const isClosed = closedSet.has(day);
          const dow = dowOf(day);
          const target = moving && !it && !isClosed && day >= today;
          return (
            <button
              key={day}
              onClick={() => pick(day)}
              aria-label={`${md(day)}${it ? ` ${FMT[it.format].label} ${it.kindLabel}` : ""}${isClosed ? " 쉬는 날" : ""}`}
              className={[
                "relative flex min-h-[78px] flex-col items-center gap-0.5 rounded-xl border-2 p-1",
                isClosed ? "bg-[repeating-linear-gradient(45deg,#f3efe9,#f3efe9_6px,#ebe5dc_6px,#ebe5dc_12px)]" : "bg-white",
                sel === day ? "border-amber-500 ring-2 ring-amber-200" : day === today ? "border-neutral-900" : "border-transparent",
                target ? "outline-dashed outline-2 outline-amber-500" : "",
                out ? "opacity-40" : "",
              ].join(" ")}
            >
              <span
                className={`text-xs font-semibold ${day === today ? "rounded-full bg-neutral-900 px-1.5 text-white" : dow === 0 ? "text-red-500" : dow === 6 ? "text-blue-600" : "text-neutral-800"}`}
              >
                {Number(day.slice(8))}
              </span>
              {isClosed && <span className="text-[10px] font-bold text-neutral-500">휴무</span>}
              {it && (
                <>
                  {it.done && <span className="absolute right-1 top-0.5 text-[11px] font-black text-emerald-600">✓</span>}
                  <div className="pointer-events-none w-[34px] overflow-hidden rounded-[5px] shadow-sm">
                    <SlideView slide={it.slides[0]} theme={it.theme} color={it.color} />
                  </div>
                  <span className={`whitespace-nowrap rounded-[5px] px-1 text-[9.5px] font-extrabold text-white ${FMT[it.format].bg}`}>{FMT[it.format].short}</span>
                </>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-neutral-500">
        {(Object.keys(FMT) as ContentType[]).map((f) => (
          <span key={f}>
            <i className={`mr-1 inline-block h-2 w-2 rounded-full ${FMT[f].dot}`} />
            {FMT[f].label}
          </span>
        ))}
        <span>✓ 완성한 게시물</span>
        <span>빗금 = 쉬는 날</span>
      </div>
      {grid[grid.length - 1] > aheadUntil && <p className="mt-1 text-[11.5px] text-neutral-500">{md(aheadUntil)} 뒤로는 날짜가 가까워지면 채워져요.</p>}

      <div ref={detailRef} className="scroll-mt-4">
        {!sel ? (
          <p className="my-6 text-center text-sm text-neutral-500">위 달력에서 날짜를 눌러 보세요</p>
        ) : !item ? (
          <section className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
            <h2 className="text-base font-extrabold">{md(sel)}</h2>
            <p className="mt-2 text-sm text-neutral-500">
              {closedSet.has(sel) ? "쉬는 날이라 게시물을 넣지 않았어요." : sel > aheadUntil ? "날짜가 가까워지면 추천이 채워져요." : "이날은 올릴 게시물이 없어요. 다른 날 게시물을 '날짜 옮기기'로 가져올 수 있어요."}
            </p>
          </section>
        ) : (
          <Detail item={item} today={today} onMove={() => (setMoving(item.id), window.scrollTo({ top: 0, behavior: "smooth" }))} copy={copy} />
        )}
      </div>

      {toast && (
        <div role="status" className="fixed bottom-20 left-1/2 z-30 max-w-[90vw] -translate-x-1/2 rounded-xl bg-neutral-900 px-4 py-2.5 text-sm text-white">
          {toast}
        </div>
      )}
    </div>
  );
}

function Detail({ item: it, today, onMove, copy }: { item: CalendarItem; today: string; onMove: () => void; copy: (t: string, m: string) => void }) {
  const status = it.done ? ["bg-emerald-50 text-emerald-700", "완성 ✓"] : it.date === today ? ["bg-neutral-900 text-white", "오늘 올릴 차례"] : it.date < today ? ["bg-neutral-100 text-neutral-500", "지난 날짜"] : ["bg-neutral-100 text-neutral-700", it.photosNeeded ? "사진 올리면 완성" : "바로 만들 수 있어요"];
  const many = it.slides.length > 1;
  return (
    <section className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[17px] font-extrabold">
          {md(it.date)} {it.time}
        </h2>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${status[0]}`}>{status[1]}</span>
      </div>
      <h3 className="mt-2 text-xl font-extrabold tracking-tight">
        <i className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle ${FMT[it.format].dot}`} />
        {FMT[it.format].label} · {it.kindLabel}
      </h3>
      <p className="text-sm text-neutral-500">
        {it.subject ? `${it.subject} · ` : ""}
        {SLOT[it.slot]}
      </p>

      <div className="relative">
      {it.sample && <span className="pointer-events-none absolute bottom-5 left-3 z-10 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white">예시 사진</span>}
      <div className="-mx-1 mt-3 flex snap-x gap-2 overflow-x-auto px-1 pb-2">
        {it.slides.map((s, i) => (
          <div key={s.id} className={`shrink-0 snap-start overflow-hidden rounded-xl shadow ${s.template === "D1" ? "w-[46%]" : many ? "w-[62%]" : "w-[70%]"}`}>
            <SlideView slide={s} theme={it.theme} color={it.color} page={many && i > 0 && i < it.slides.length - 1 ? `${i + 1} / ${it.slides.length}` : undefined} />
          </div>
        ))}
      </div>
      </div>
      <p className="text-center text-[11.5px] text-neutral-500">
        {many ? `옆으로 넘겨 보세요 · ${it.slides.length}장` : ""}
        {!it.done && it.photosNeeded > 0 ? `${many ? " · " : ""}${it.sample ? "예시 사진이에요. 내 사진을 올리면 바뀌어요" : "빈 칸은 사진을 올리면 채워져요"}` : ""}
      </p>

      <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm leading-relaxed text-neutral-800">💡 {it.reason}</p>
      {it.refs.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {it.refs.map((ref) => (
            <li key={ref.permalink} className="truncate text-xs">
              <a href={ref.permalink} target="_blank" rel="noreferrer" className="text-blue-700">
                근거 게시물: {ref.label}
                {ref.liftText ? ` (${ref.liftText})` : ""} ↗
              </a>
            </li>
          ))}
        </ul>
      )}

      {it.caption && (
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between">
            <h4 className="text-sm font-bold">글</h4>
            <button onClick={() => copy(it.caption, "글을 복사했어요")} className="rounded-lg border border-neutral-200 px-2 py-1 text-xs font-semibold">
              글 복사
            </button>
          </div>
          <p className="whitespace-pre-line rounded-xl bg-neutral-50 p-3 text-sm leading-relaxed">{it.caption}</p>
          {it.ahead && <p className="mt-1 text-[11.5px] text-neutral-500">미리 잡아 둔 글이에요. 그 주가 되면 요즘 반응을 반영해 다시 다듬어져요.</p>}
        </div>
      )}

      {it.hashtags.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between">
            <h4 className="text-sm font-bold">해시태그 {it.hashtags.length}개</h4>
            <button onClick={() => copy(it.hashtags.map((t) => `#${t}`).join(" "), "해시태그를 복사했어요")} className="rounded-lg border border-neutral-200 px-2 py-1 text-xs font-semibold">
              태그 복사
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {it.hashtags.map((t) => (
              <span key={t} className="rounded-lg bg-blue-50 px-2 py-0.5 text-[12.5px] text-blue-700">
                #{t}
              </span>
            ))}
          </div>
        </div>
      )}

      {it.reelScript && it.reelScript.length > 0 && (
        <div className="mt-4">
          <h4 className="mb-1.5 text-sm font-bold">릴스 장면 순서</h4>
          <table className="w-full text-sm">
            <tbody>
              {it.reelScript.map((s, i) => (
                <tr key={i} className="border-t border-neutral-100 align-top">
                  <td className="w-14 whitespace-nowrap py-1.5 font-bold text-neutral-500">{s.time}</td>
                  <td className="py-1.5">
                    {s.scene}
                    {s.subtitle && <span className="block font-semibold text-amber-700">자막: {s.subtitle}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {it.shotList.length > 0 && (
        <div className="mt-4">
          <h4 className="mb-1.5 text-sm font-bold">촬영할 것</h4>
          <ul className="list-disc space-y-0.5 pl-5 text-sm leading-relaxed">
            {it.shotList.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 flex gap-2">
        {it.date >= today && (
          <button onClick={onMove} className="flex-1 rounded-xl bg-neutral-100 px-3 py-3 text-sm font-bold text-neutral-800">
            날짜 옮기기
          </button>
        )}
        <Link href={`/create/${it.id}`} className="flex-1 rounded-xl bg-neutral-900 px-3 py-3 text-center text-sm font-bold text-white">
          {it.done ? "완성본 열어서 고치기" : it.photosNeeded ? `사진 올리고 만들기 (${it.photosNeeded}장)` : "바로 만들기"}
        </Link>
      </div>
      {!it.done && (
        <form action={swapRecAction} className="mt-2">
          <input type="hidden" name="recId" value={it.id} />
          <button className="w-full rounded-xl bg-neutral-100 px-3 py-3 text-sm font-bold text-neutral-800">다른 추천으로 바꾸기</button>
        </form>
      )}
    </section>
  );
}
