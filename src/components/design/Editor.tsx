"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toBlob, toCanvas } from "html-to-image";
import { SlideView } from "./SlideView";
import { TEMPLATES, type TemplateId } from "@/lib/design/templates";
import { THEME_ACCENT } from "@/lib/design/color";
import { ColorPicker } from "./ColorPicker";
import { SchedulePanel } from "./SchedulePanel";
import type { AppSchedule } from "@/lib/automation/app-post";
import { blanksOf, switchTemplate, type Design, type PhotoPlacement, type Slide } from "@/lib/design/model";
import { buildDesignAction, reviseSlideAction, saveDesignAction } from "@/app/create/actions";
import { isSamplePhoto } from "@/lib/samples";
import { loadLocalDesignWithPhotos, loadLocalPhotos, photoSrc, saveLocalDesign, saveLocalPhoto } from "@/lib/design/local";

export interface EditorProps {
  recId: string;
  kindLabel: string;
  formatLabel: string;
  photosNeeded: number;
  shotList: string[];
  caption: string;
  hashtags: string[];
  reelScript: { time: string; scene: string; subtitle: string }[] | null;
  initial: Design | null;
  /** 체험 모드: 사진·완성본을 휴대폰 브라우저에 저장 */
  local?: boolean;
  /** 예약 올리기: 추천 날짜·시간(KST), 형식, 지금 걸려 있는 예약 */
  format: "reels" | "carousel" | "photo";
  date: string;
  time: string;
  schedule: AppSchedule | null;
}

/** 휴대폰 사진을 긴 쪽 1600px JPEG로 줄여서 올려요 (용량·속도) */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", 0.86));
  } catch {
    return file;
  }
}

async function upload(file: File, local: boolean): Promise<string> {
  if (local) return saveLocalPhoto(await shrink(file));
  const fd = new FormData();
  fd.append("file", new File([await shrink(file)], "photo.jpg", { type: "image/jpeg" }));
  const res = await fetch("/api/photos", { method: "POST", body: fd });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "사진을 올리지 못했어요.");
  return json.id as string;
}

const pageOf = (slides: Slide[], i: number) => (slides.length > 2 && i > 0 && i < slides.length - 1 ? `${i + 1} / ${slides.length}` : undefined);
let newId = 0;

export function Editor(props: EditorProps) {
  const [design, setDesign] = useState<Design | null>(props.initial);
  const [pool, setPool] = useState<string[]>(props.initial?.photoIds ?? []);
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<"saved" | "saving" | "idle">("idle");
  const [ask, setAsk] = useState("");
  const [copied, setCopied] = useState(false);
  const [sampleOk, setSampleOk] = useState(false);
  const [, startTransition] = useTransition();
  const exportRefs = useRef<(HTMLDivElement | null)[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const swapPhotoAt = useRef<number | null>(null);
  const local = !!props.local;
  const [ready, setReady] = useState(!local);

  // 체험 모드: 이 휴대폰에 저장해 둔 완성본·사진 불러오기
  useEffect(() => {
    if (!local) return;
    let alive = true;
    (async () => {
      const mine = await loadLocalDesignWithPhotos(props.recId);
      const d = mine ?? props.initial;
      if (d) await loadLocalPhotos(d.photoIds);
      if (!alive) return;
      if (d) {
        setDesign(d);
        setPool(d.photoIds);
      }
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [local, props.recId, props.initial]);

  // 고칠 때마다 0.8초 뒤 자동 저장
  const update = useCallback((next: Design) => {
    setDesign(next);
    setSaved("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      if (local) {
        saveLocalDesign(next);
        return setSaved("saved");
      }
      const r = await saveDesignAction(next);
      setSaved(r.ok ? "saved" : "idle");
      if (!r.ok) setError(r.error ?? "저장하지 못했어요.");
    }, 800);
  }, [local]);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const setSlide = (i: number, fn: (s: Slide) => Slide) => design && update({ ...design, slides: design.slides.map((s, j) => (j === i ? fn(s) : s)) });

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    setBusy(`사진 ${files.length}장 올리는 중…`);
    try {
      const ids: string[] = [];
      for (const f of Array.from(files).slice(0, 10)) ids.push(await upload(f, local));
      setPool((p) => [...p, ...ids]);
      // 편집 중에 "사진 바꾸기"로 올린 사진은 그 자리에 바로 넣어요
      if (design && swapPhotoAt.current !== null) {
        const idx = swapPhotoAt.current;
        const next = { ...design, photoIds: [...design.photoIds, ...ids], slides: design.slides.map((s, j) => (j === sel ? { ...s, photos: s.photos.map((p, k) => (k === idx ? { photoId: ids[0], x: 50, y: 50, zoom: 1 } : p)) } : s)) };
        update(next);
      } else if (design) update({ ...design, photoIds: [...design.photoIds, ...ids] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "사진을 올리지 못했어요.");
    } finally {
      swapPhotoAt.current = null;
      setBusy(null);
    }
  }

  function make() {
    setBusy("완성본 만드는 중…");
    startTransition(async () => {
      const r = await buildDesignAction(props.recId, pool);
      setBusy(null);
      if (r.error || !r.design) return setError(r.error ?? "만들지 못했어요.");
      if (local) saveLocalDesign(r.design);
      setDesign(r.design);
      setSel(0);
      setSaved("saved");
    });
  }

  async function revise() {
    if (!design || !ask.trim()) return;
    const s = design.slides[sel];
    setBusy("글 고치는 중…");
    const r = await reviseSlideAction(props.recId, s.template, s.texts, ask);
    setBusy(null);
    if (r.error || !r.texts) return setError(r.error ?? "고치지 못했어요.");
    setSlide(sel, (x) => ({ ...x, texts: r.texts! }));
    setAsk("");
  }

  async function savePng(indexes: number[]) {
    if (!design) return;
    // 예시 사진은 실제 우리 가게 메뉴가 아니라서, 실제 모드에서는 한 번 알려 드려요 (한 번 더 누르면 저장)
    const usesSample = indexes.some((i) => design.slides[i]?.photos.some((p) => p && isSamplePhoto(p.photoId)));
    if (!local && usesSample && !sampleOk) {
      setSampleOk(true);
      return setError("예시 사진이 들어 있어요. 실제 가게 사진이 아니니 내 사진으로 바꿔 주세요. 그래도 저장하려면 한 번 더 눌러 주세요.");
    }
    setBusy("이미지 만드는 중…");
    try {
      const files: File[] = [];
      for (const i of indexes) {
        const node = exportRefs.current[i];
        if (!node) continue;
        const def = TEMPLATES[design.slides[i].template];
        const blob = await toBlob(node, { width: def.width, height: def.height, pixelRatio: 1, cacheBust: false });
        if (blob) files.push(new File([blob], `post-${String(i + 1).padStart(2, "0")}.png`, { type: "image/png" }));
      }
      // 휴대폰은 공유 창으로 "사진에 저장", 컴퓨터는 내려받기
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.canShare?.({ files }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
        await nav.share({ files });
      } else {
        for (const f of files) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(f);
          a.download = f.name;
          a.click();
          await new Promise((r) => setTimeout(r, 300));
          URL.revokeObjectURL(a.href);
        }
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setError("이미지를 저장하지 못했어요. 다시 눌러 주세요.");
    } finally {
      setBusy(null);
    }
  }

  /** 예약 올리기용: 각 장을 실제 크기 JPEG로 (발행 API는 JPEG만 받아요) */
  async function renderJpegs(): Promise<{ blob: Blob; template: string }[]> {
    if (!design) return [];
    const out: { blob: Blob; template: string }[] = [];
    for (const [i, s] of design.slides.entries()) {
      const node = exportRefs.current[i];
      if (!node) continue;
      const def = TEMPLATES[s.template];
      const canvas = await toCanvas(node, { width: def.width, height: def.height, pixelRatio: 1, cacheBust: false, backgroundColor: "#ffffff" });
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.92));
      if (!blob) throw new Error("이미지를 만들지 못했어요. 다시 눌러 주세요.");
      out.push({ blob, template: s.template });
    }
    return out;
  }

  async function copyCaption() {
    const text = `${props.caption}\n\n${props.hashtags.map((t) => `#${t}`).join(" ")}`.trim();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("복사하지 못했어요. 캡션을 길게 눌러 복사해 주세요.");
    }
  }

  const fileInput = <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => (addPhotos(e.target.files), (e.target.value = ""))} />;

  if (!ready) return <p className="py-10 text-center text-sm text-neutral-500">불러오는 중…</p>;

  // 1단계: 사진 올리기
  if (!design) {
    return (
      <div className="space-y-4">
        {fileInput}
        <section className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-bold text-neutral-900">{props.photosNeeded ? `① 사진 ${props.photosNeeded}장 올리기` : "① 사진 없이 만들어요"}</h2>
          {props.photosNeeded > 0 && (
            <>
              <p className="mt-1 text-xs text-neutral-500">아래 촬영 목록대로 찍은 사진을 골라 주세요. 모자라면 빈자리로 만들고 나중에 넣어도 돼요.</p>
              <ul className="mt-2 list-inside list-disc space-y-0.5 text-sm text-neutral-700">
                {props.shotList.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {pool.map((id) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={id} src={photoSrc(id)} alt="" className="aspect-square w-full rounded-lg object-cover" />
                ))}
                <button onClick={() => fileRef.current?.click()} className="grid aspect-square place-items-center rounded-lg border-2 border-dashed border-neutral-300 text-sm text-neutral-500">
                  ＋ 사진
                </button>
              </div>
            </>
          )}
          <button onClick={make} disabled={!!busy} className="mt-4 w-full rounded-xl bg-brand-600 py-3 text-base font-bold text-white disabled:opacity-60">
            {busy ?? (pool.length || !props.photosNeeded ? "② 이 사진으로 완성본 만들기" : "예시 사진으로 먼저 만들어 보기")}
          </button>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        </section>
      </div>
    );
  }

  const slide = design.slides[sel] ?? design.slides[0];
  const def = TEMPLATES[slide.template];
  const blanks = blanksOf(design);
  const usesSample = design.slides.some((s) => s.photos.some((p) => p && isSamplePhoto(p.photoId)));
  const onPhoto = (idx: number, p: PhotoPlacement) => setSlide(sel, (s) => ({ ...s, photos: s.photos.map((x, k) => (k === idx ? p : x)) }));
  const move = (d: -1 | 1) => {
    const j = sel + d;
    if (j < 0 || j >= design.slides.length) return;
    const slides = [...design.slides];
    [slides[sel], slides[j]] = [slides[j], slides[sel]];
    update({ ...design, slides });
    setSel(j);
  };

  return (
    <div className="space-y-4">
      {fileInput}
      {usesSample && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          예시 사진으로 만든 완성본이에요. 아래 <b>사진</b>에서 <b>＋ 새 사진</b>을 눌러 내 사진으로 바꿔 주세요.
        </p>
      )}
      <div className="flex items-center justify-between text-xs text-neutral-500">
        <span>{saved === "saving" ? "저장 중…" : saved === "saved" ? "자동 저장됨 ✓" : ""}</span>
        <button
          onClick={() => {
            if (confirmReset()) update({ ...design, slides: structuredClone(design.original) });
          }}
          className="text-neutral-600 underline"
        >
          처음 상태로 되돌리기
        </button>
      </div>

      {/* 장 목록 (옆으로 넘기기) */}
      <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2">
        {design.slides.map((s, i) => (
          <div key={s.id} role="button" tabIndex={0} onClick={() => setSel(i)} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && setSel(i)} className={`w-[72%] max-w-[300px] shrink-0 snap-center rounded-md text-left ${i === sel ? "ring-2 ring-brand-600 ring-offset-2" : "cursor-pointer opacity-80"}`}>
            <SlideView slide={s} theme={design.theme} color={design.color} page={pageOf(design.slides, i)} editable={i === sel} onText={(k, v) => setSlide(i, (x) => ({ ...x, texts: { ...x.texts, [k]: v } }))} onPhoto={i === sel ? onPhoto : undefined} />
            <span className="mt-1 block text-center text-xs text-neutral-500">
              {i + 1}장 · {TEMPLATES[s.template].label}
            </span>
          </div>
        ))}
      </div>
      <p className="text-center text-xs text-neutral-500">글자를 눌러 바로 고치고, 사진은 끌어서 위치를 옮겨요.</p>

      {blanks.length > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">채울 빈칸 {blanks.length}개: {blanks.slice(0, 6).join(", ")}</p>}

      {/* 선택한 장 고치기 */}
      <section className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-neutral-900">{sel + 1}장 고치기</h2>
          <div className="flex gap-1 text-sm">
            <button onClick={() => move(-1)} disabled={sel === 0} className="rounded-lg border px-2 py-1 disabled:opacity-40" aria-label="앞으로">◀</button>
            <button onClick={() => move(1)} disabled={sel === design.slides.length - 1} className="rounded-lg border px-2 py-1 disabled:opacity-40" aria-label="뒤로">▶</button>
            <button
              onClick={() => {
                const copy: Slide = { ...structuredClone(slide), id: `n${Date.now()}${newId++}` };
                const slides = [...design.slides];
                slides.splice(sel + 1, 0, copy);
                update({ ...design, slides });
                setSel(sel + 1);
              }}
              disabled={design.slides.length >= 10}
              className="rounded-lg border px-2 py-1 disabled:opacity-40"
            >
              장 복사
            </button>
            <button
              onClick={() => {
                update({ ...design, slides: design.slides.filter((_, j) => j !== sel) });
                setSel(Math.max(0, sel - 1));
              }}
              disabled={design.slides.length <= 1}
              className="rounded-lg border px-2 py-1 text-red-600 disabled:opacity-40"
            >
              빼기
            </button>
          </div>
        </div>

        {def.swapWith.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-neutral-500">템플릿 바꾸기</p>
            <div className="mt-1 flex flex-wrap gap-2">
              {[slide.template, ...def.swapWith].map((t) => (
                <button key={t} onClick={() => setSlide(sel, (s) => switchTemplate(s, t as TemplateId))} className={`rounded-full border px-3 py-1 text-sm ${t === slide.template ? "border-brand-600 bg-brand-50 font-semibold" : "border-neutral-300"}`}>
                  {TEMPLATES[t as TemplateId].label}
                </button>
              ))}
            </div>
          </div>
        )}

        {def.photoSlots > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-neutral-500">사진</p>
            {slide.photos.map((p, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {design.photoIds.map((id) => (
                    <button key={id} onClick={() => onPhoto(idx, { photoId: id, x: 50, y: 50, zoom: 1 })} className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg ${p?.photoId === id ? "ring-2 ring-brand-600" : ""}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photoSrc(id)} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      swapPhotoAt.current = idx;
                      fileRef.current?.click();
                    }}
                    className="grid h-14 w-14 shrink-0 place-items-center rounded-lg border-2 border-dashed border-neutral-300 text-xs text-neutral-500"
                  >
                    ＋ 새 사진
                  </button>
                </div>
                {p && (
                  <label className="flex items-center gap-2 text-xs text-neutral-600">
                    확대
                    <input type="range" min={1} max={3} step={0.05} value={p.zoom} onChange={(e) => onPhoto(idx, { ...p, zoom: Number(e.target.value) })} className="flex-1" />
                  </label>
                )}
              </div>
            ))}
          </div>
        )}

        {def.fields.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-neutral-500">글</p>
            {def.fields.map((f) => {
              const v = slide.texts[f.key] ?? "";
              const over = [...v].length > f.max && !f.lines;
              return (
                <label key={f.key} className="block text-xs text-neutral-500">
                  {f.label} {over && <span className="text-amber-700">· 길어서 글자가 작아져요</span>}
                  {f.lines || f.max > 30 ? (
                    <textarea value={v} rows={f.lines ? 4 : 2} onChange={(e) => setSlide(sel, (s) => ({ ...s, texts: { ...s.texts, [f.key]: e.target.value } }))} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-[15px] text-neutral-900" />
                  ) : (
                    <input value={v} onChange={(e) => setSlide(sel, (s) => ({ ...s, texts: { ...s.texts, [f.key]: e.target.value } }))} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-[15px] text-neutral-900" />
                  )}
                </label>
              );
            })}
            <div className="flex gap-2">
              <input value={ask} onChange={(e) => setAsk(e.target.value)} onKeyDown={(e) => e.key === "Enter" && revise()} placeholder="말로 고치기: 예) 더 짧게, 가격 빼 줘" className="min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-[15px]" />
              <button onClick={revise} disabled={!!busy || !ask.trim()} className="rounded-lg bg-ig px-3 text-sm font-semibold text-white disabled:opacity-50">
                고치기
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-semibold text-neutral-500">색 (모든 장)</p>
        <div className="mt-2 flex items-start gap-3">
          <div className="w-[42%] shrink-0 overflow-hidden rounded-lg shadow">
            <SlideView slide={design.slides[sel] ?? design.slides[0]} theme={design.theme} color={design.color} page={pageOf(design.slides, sel)} />
          </div>
          <div className="min-w-0 flex-1">
            <ColorPicker value={design.color ?? THEME_ACCENT[design.theme]} onChange={(hex) => update({ ...design, color: hex })} />
          </div>
        </div>
      </section>

      {/* 저장·캡션 */}
      <section className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => savePng([sel])} disabled={!!busy} className="rounded-xl border border-neutral-300 py-3 text-sm font-semibold disabled:opacity-60">
            이 장만 저장
          </button>
          <button onClick={() => savePng(design.slides.map((_, i) => i))} disabled={!!busy} className="rounded-xl bg-brand-600 py-3 text-sm font-bold text-white disabled:opacity-60">
            {busy ?? `전체 ${design.slides.length}장 저장`}
          </button>
        </div>
        <div>
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-neutral-500">캡션 + 해시태그</p>
            <button onClick={copyCaption} className="text-sm font-semibold text-brand-700">
              {copied ? "복사됨 ✓" : "복사"}
            </button>
          </div>
          <p className="mt-1 whitespace-pre-line rounded-lg bg-neutral-50 p-3 text-sm text-neutral-800">
            {props.caption}
            {"\n\n"}
            <span className="text-brand-700">{props.hashtags.map((t) => `#${t}`).join(" ")}</span>
          </p>
        </div>
        {props.reelScript && (
          <div>
            <p className="text-xs font-semibold text-neutral-500">릴스 대본 (영상은 직접 찍어 올려요 · 위 이미지는 릴스 표지)</p>
            <ol className="mt-1 space-y-1 text-sm text-neutral-800">
              {props.reelScript.map((s, i) => (
                <li key={i}>
                  <b>{s.time}</b> {s.scene}
                  {s.subtitle && <span className="text-neutral-500"> · 자막 “{s.subtitle}”</span>}
                </li>
              ))}
            </ol>
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </section>

      <SchedulePanel
        recId={props.recId}
        format={props.format}
        date={props.date}
        time={props.time}
        caption={props.caption}
        hashtags={props.hashtags}
        slideCount={design.slides.length}
        slideBlanks={blanks}
        initial={props.schedule}
        render={renderJpegs}
        local={local}
      />

      {/* 저장용 실제 크기(1080px) 사본: 화면 밖에 그려 두고 이미지로 바꿔요 */}
      <div aria-hidden style={{ position: "fixed", left: -20000, top: 0, pointerEvents: "none" }}>
        {design.slides.map((s, i) => (
          <div key={s.id} ref={(el) => void (exportRefs.current[i] = el)} style={{ width: TEMPLATES[s.template].width }}>
            <SlideView slide={s} theme={design.theme} color={design.color} page={pageOf(design.slides, i)} />
          </div>
        ))}
      </div>
    </div>
  );
}

function confirmReset() {
  // 브라우저 확인 창 대신 두 번 누르기
  const w = window as unknown as { __resetArmed?: number };
  const now = Date.now();
  if (w.__resetArmed && now - w.__resetArmed < 3000) {
    w.__resetArmed = 0;
    return true;
  }
  w.__resetArmed = now;
  alertSoft("한 번 더 누르면 처음 상태로 돌아가요.");
  return false;
}

function alertSoft(msg: string) {
  const el = document.createElement("div");
  el.textContent = msg;
  el.className = "fixed inset-x-4 bottom-24 z-50 rounded-xl bg-neutral-900 p-3 text-center text-sm text-white";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2500);
}
