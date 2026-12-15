"use client";

import { useState } from "react";
import type { AppSchedule } from "@/lib/automation/app-post";

const KST = 9 * 3600000;
const nowKst = () => new Date(Date.now() + KST).toISOString();

/** 추천 날짜·시간이 이미 지났으면 지금부터 30분 뒤(10분 단위)로 */
function defaultWhen(date: string, time: string): { date: string; time: string } {
  if (`${date}T${time}` > nowKst().slice(0, 16)) return { date, time };
  const t = new Date(Math.ceil((Date.now() + 30 * 60000) / 600000) * 600000 + KST).toISOString();
  return { date: t.slice(0, 10), time: t.slice(11, 16) };
}

const BLANK_RE = /\[[^\]\n]{1,20}\]/g;

interface Props {
  recId: string;
  format: "reels" | "carousel" | "photo";
  date: string;
  time: string;
  caption: string;
  hashtags: string[];
  slideCount: number;
  /** 장 안에 남은 빈칸 ([가격] 등) */
  slideBlanks: string[];
  initial: AppSchedule | null;
  /** 각 장을 1080px JPEG로 그려요 */
  render: () => Promise<{ blob: Blob; template: string }[]>;
  /** 체험 모드: 실제로 올라가지 않음 */
  local: boolean;
}

export function SchedulePanel(p: Props) {
  const init = defaultWhen(p.date, p.time);
  const [date, setDate] = useState(p.initial?.status === "approved" ? p.initial.date : init.date);
  const [time, setTime] = useState(p.initial?.status === "approved" ? p.initial.time : init.time);
  const [caption, setCaption] = useState(p.caption);
  const [tags, setTags] = useState(p.hashtags.map((t) => `#${t}`).join(" "));
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [schedule, setSchedule] = useState<AppSchedule | null>(p.initial);

  const captionBlanks = [...new Set(caption.match(BLANK_RE) ?? [])];
  const tooMany = p.slideCount > 10;
  const blocked = p.format === "reels" ? "릴스는 영상이 있어야 해서 여기서는 예약할 수 없어요. 영상은 인스타 앱에서 직접 올려 주세요." : tooMany ? "카드뉴스는 10장까지 올릴 수 있어요. 장을 줄여 주세요." : p.slideBlanks.length ? `이미지에 채울 빈칸이 남아 있어요: ${p.slideBlanks.slice(0, 4).join(", ")}` : captionBlanks.length ? `글에 채울 빈칸이 남아 있어요: ${captionBlanks.join(", ")}` : null;

  async function book() {
    setError(null);
    setBusy("이미지 만드는 중…");
    try {
      const imgs = await p.render();
      if (!imgs.length) throw new Error("이미지를 만들지 못했어요. 다시 눌러 주세요.");
      const fd = new FormData();
      fd.append("recId", p.recId);
      fd.append("date", date);
      fd.append("time", time);
      fd.append("caption", caption);
      fd.append("hashtags", tags);
      fd.append("confirmed", confirmed ? "on" : "");
      fd.append("templates", JSON.stringify(imgs.map((x) => x.template)));
      imgs.forEach((x, i) => fd.append("image", new File([x.blob], `slide-${i + 1}.jpg`, { type: "image/jpeg" })));
      setBusy("예약 거는 중…");
      const res = await fetch("/api/schedule-post", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "예약하지 못했어요.");
      setSchedule(json.schedule);
      setConfirmed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "예약하지 못했어요.");
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    setError(null);
    setBusy("취소하는 중…");
    try {
      const res = await fetch(`/api/schedule-post?recId=${encodeURIComponent(p.recId)}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "취소하지 못했어요.");
      setSchedule(json.schedule);
    } catch (e) {
      setError(e instanceof Error ? e.message : "취소하지 못했어요.");
    } finally {
      setBusy(null);
    }
  }

  const kind = (s: AppSchedule) => (s.mediaType === "CAROUSEL" ? `카드뉴스 ${s.count}장` : "사진");

  if (schedule?.status === "published") {
    return (
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
        <h2 className="text-base font-bold">{schedule.dryRun ? "올리기 연습 완료 (실제로는 안 올라감)" : "인스타에 올라갔어요 ✓"}</h2>
        <p className="mt-1">
          {schedule.date} {schedule.time} · {kind(schedule)}
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
      <div>
        <h2 className="text-base font-bold text-neutral-900">인스타에 예약 올리기</h2>
        <p className="mt-0.5 text-xs text-neutral-500">시간을 정해 두면 그 시각이 지나고 몇 분 안에 자동으로 올라가요. 앱을 닫아도 돼요 (컴퓨터의 서버는 켜 둬야 해요).</p>
      </div>

      {schedule?.status === "approved" && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-brand-50 p-3 text-sm text-brand-900">
          <span>
            <b>예약됨</b> · {schedule.date} {schedule.time} · {kind(schedule)}
          </span>
          <button onClick={cancel} disabled={!!busy} className="shrink-0 rounded-lg border border-brand-300 bg-white px-2 py-1 text-xs font-semibold disabled:opacity-60">
            예약 취소
          </button>
        </div>
      )}
      {schedule?.status === "failed" && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">지난 예약이 실패했어요: {schedule.error ?? "알 수 없는 오류"}. 고친 뒤 다시 예약해 주세요.</p>}
      {schedule?.status === "rejected" && <p className="rounded-xl bg-neutral-100 p-3 text-sm text-neutral-600">예약을 취소했어요.</p>}

      {blocked ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{blocked}</p>
      ) : null}

      {p.format !== "reels" && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-neutral-500">
              날짜
              <input type="date" value={date} min={nowKst().slice(0, 10)} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-[15px] text-neutral-900" />
            </label>
            <label className="text-xs text-neutral-500">
              시간 (한국 시간)
              <input type="time" value={time} step={600} onChange={(e) => setTime(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-[15px] text-neutral-900" />
            </label>
          </div>
          <label className="block text-xs text-neutral-500">
            올릴 글
            <textarea value={caption} rows={5} onChange={(e) => setCaption(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-[15px] text-neutral-900" />
          </label>
          <label className="block text-xs text-neutral-500">
            해시태그 (띄어쓰기로 구분)
            <input value={tags} onChange={(e) => setTags(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-[15px] text-brand-700" />
          </label>
          <label className="flex items-start gap-2 text-sm text-neutral-800">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />
            <span>
              {date} {time}에 {p.slideCount > 1 ? `카드뉴스 ${p.slideCount}장` : "사진 1장"}이 제 인스타 계정에 <b>공개로 올라가고, 올라간 뒤에는 되돌릴 수 없다</b>는 것을 확인했어요.
              {p.local && <span className="block text-xs text-neutral-500">체험 모드라 실제로는 올라가지 않고 연습 기록만 남아요.</span>}
            </span>
          </label>
          <button onClick={book} disabled={!!busy || !!blocked || !confirmed} className="w-full rounded-xl bg-brand-600 py-3 text-base font-bold text-white disabled:opacity-50">
            {busy ?? (schedule?.status === "approved" ? "이 내용으로 예약 바꾸기" : "예약 걸기")}
          </button>
        </>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
  );
}
