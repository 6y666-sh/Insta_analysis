"use client";

import { useRef } from "react";
import "pretendard/dist/web/static/pretendard-dynamic-subset.css";
import "./templates.css";
import { TEMPLATES, parsePairs, type ThemeId } from "@/lib/design/templates";
import type { PhotoPlacement, Slide } from "@/lib/design/model";
import { photoSrc } from "@/lib/design/local";
import { colorVars } from "@/lib/design/color";

export interface SlideViewProps {
  slide: Slide;
  theme: ThemeId;
  /** 사장님이 고른 색 (#RRGGBB). 있으면 기본 색보다 먼저 */
  color?: string;
  /** "2 / 5" (카드뉴스의 가운데 장) */
  page?: string;
  editable?: boolean;
  onText?: (key: string, value: string) => void;
  onPhoto?: (index: number, placement: PhotoPlacement) => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 사진 한 칸: 끌어서 위치 옮기기, 확대는 편집 패널에서 */
function Photo({ p, index, editable, onPhoto, label = "사진 넣기" }: { p: PhotoPlacement | null; index: number; editable?: boolean; onPhoto?: SlideViewProps["onPhoto"]; label?: string }) {
  const start = useRef<{ x: number; y: number; px: number; py: number; w: number; h: number } | null>(null);
  const src = p ? photoSrc(p.photoId) : "";
  if (!p || !src) return <div className="ph empty">{editable ? `＋ ${label}` : ""}</div>;
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editable || !onPhoto) return;
    const r = e.currentTarget.getBoundingClientRect();
    start.current = { x: e.clientX, y: e.clientY, px: p.x, py: p.y, w: r.width, h: r.height };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = start.current;
    if (!s || !onPhoto) return;
    const k = 120 / p.zoom;
    onPhoto(index, { ...p, x: clamp(s.px - ((e.clientX - s.x) / s.w) * k, 0, 100), y: clamp(s.py - ((e.clientY - s.y) / s.h) * k, 0, 100) });
  };
  const up = () => (start.current = null);
  return (
    <div className={`ph${editable ? " drag" : ""}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" style={{ objectPosition: `${p.x}% ${p.y}%`, transform: `scale(${p.zoom})`, transformOrigin: `${p.x}% ${p.y}%` }} draggable={false} crossOrigin="anonymous" />
    </div>
  );
}

export function SlideView({ slide, theme, color, page, editable, onText, onPhoto }: SlideViewProps) {
  const def = TEMPLATES[slide.template];
  const tx = slide.texts;
  const maxOf = (k: string) => def.fields.find((f) => f.key === k)?.max ?? 99;
  const long = (k: string) => [...(tx[k] ?? "")].length > maxOf(k);
  /** 눌러서 바로 고치는 글자 */
  const E = ({ k, className, style }: { k: string; className?: string; style?: React.CSSProperties }) => (
    <div
      key={`${slide.id}-${k}-${tx[k]}`}
      className={`${className ?? ""}${className?.includes("big") && long(k) ? " fit" : ""}`}
      style={style}
      contentEditable={editable && !!onText}
      suppressContentEditableWarning
      onBlur={(e) => onText?.(k, e.currentTarget.innerText.trim())}
    >
      {tx[k]}
    </div>
  );
  const photo = (i: number, label?: string) => <Photo p={slide.photos[i] ?? null} index={i} editable={editable} onPhoto={onPhoto} label={label} />;

  const body = (() => {
    switch (slide.template) {
      case "A1":
        return (
          <>
            {photo(0)}
            <div className="shade" />
            <div className="t white" style={{ bottom: "9cqw" }}>
              {tx.badge && <E k="badge" className="pill" style={{ display: "inline-block" }} />}
              <E k="title" className="big" style={{ marginTop: "3cqw" }} />
            </div>
          </>
        );
      case "A2":
        return (
          <>
            <div style={{ position: "absolute", left: 0, right: 0, top: "34%", bottom: 0 }}>{photo(0)}</div>
            <div className="band" style={{ top: 0, height: "34%", padding: "7cqw" }}>
              <E k="kicker" className="xs" />
              <E k="title" className="big" style={{ marginTop: "2cqw" }} />
            </div>
          </>
        );
      case "A3":
        return (
          <>
            {photo(0)}
            {page && <span className="num">{page}</span>}
            <div className="band" style={{ bottom: 0, padding: "5cqw 7cqw" }}>
              <E k="title" className="mid" />
              <E k="body" className="sm" style={{ opacity: 0.92 }} />
            </div>
          </>
        );
      case "A4":
        return (
          <>
            <div className="split">
              <div>
                <E k="left" className="tag" />
                {photo(0, "전 사진")}
              </div>
              <div>
                <E k="right" className="tag" />
                {photo(1, "후 사진")}
              </div>
            </div>
            <div className="band" style={{ bottom: 0, padding: "4cqw 7cqw" }}>
              <E k="title" className="mid" />
            </div>
          </>
        );
      case "A5":
        return (
          <div className="t" style={{ top: "9cqw" }}>
            {page && <div className="big" style={{ color: "var(--accent)" }}>{page.split(" / ")[0].padStart(2, "0")}</div>}
            <E k="title" className="mid" style={{ marginTop: "2cqw" }} />
            <E k="body" className="sm" style={{ marginTop: "3cqw" }} />
            {(tx.tip || editable) && <E k="tip" className="box sm" style={{ marginTop: "6cqw", minHeight: "1em" }} />}
          </div>
        );
      case "A6":
        return (
          <div style={{ position: "absolute", inset: 0, background: "var(--accent)", color: "var(--on)" }}>
            <div className="t" style={{ top: "20cqw", textAlign: "center" }}>
              <E k="cta" className="mid" />
              <div style={{ margin: "9cqw auto 0", width: "30cqw", height: ".4cqw", background: "currentColor", opacity: 0.5 }} />
              <E k="store" className="mid" style={{ marginTop: "7cqw" }} />
              <E k="info" className="sm" />
            </div>
          </div>
        );
      case "B1":
        return photo(0);
      case "B2":
        return (
          <>
            {photo(0)}
            <div className="badge">
              <E k="badge" />
              <E k="price" style={{ fontSize: "4cqw" }} />
            </div>
          </>
        );
      case "B3":
        return (
          <>
            {photo(0)}
            <div className="t" style={{ bottom: "6cqw", left: "6cqw", right: "6cqw", background: "var(--bg)", borderRadius: "3cqw", padding: "4cqw 5cqw", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "3cqw" }}>
              <div>
                <E k="kicker" className="xs" />
                <E k="name" className="mid" />
              </div>
              <E k="price" className="mid" style={{ color: "var(--accent)", whiteSpace: "nowrap" }} />
            </div>
          </>
        );
      case "C1":
        return (
          <div className="t" style={{ top: "12cqw", textAlign: "center" }}>
            <E k="badge" className="pill" />
            <E k="title" className="big" style={{ marginTop: "6cqw" }} />
            <E k="body" className="sm" style={{ marginTop: "6cqw" }} />
            <E k="store" className="xs" style={{ marginTop: "12cqw" }} />
          </div>
        );
      case "C2":
        return (
          <div className="t" style={{ top: "8cqw" }}>
            <E k="title" className="mid" style={{ textAlign: "center" }} />
            <div style={{ marginTop: "4cqw" }}>
              {parsePairs(tx.items ?? "").slice(0, 10).map(([a, b], i) => (
                <div className="row" key={i}>
                  <span>{a}</span>
                  <span>{b}</span>
                </div>
              ))}
            </div>
            {(tx.note || editable) && <E k="note" className="xs" style={{ marginTop: "4cqw", textAlign: "center", minHeight: "1em" }} />}
          </div>
        );
      case "C3":
        return (
          <>
            <div className="band" style={{ top: 0, height: "30%", padding: "7cqw", textAlign: "center" }}>
              <E k="kicker" className="sm" />
              <E k="title" className="big" />
            </div>
            <div className="t" style={{ top: "36%" }}>
              {parsePairs(tx.rows ?? "").slice(0, 5).map(([a, b], i) => (
                <div className="row" key={i}>
                  <span>{a}</span>
                  <span>{b}</span>
                </div>
              ))}
              {(tx.note || editable) && <E k="note" className="box sm" style={{ marginTop: "5cqw", textAlign: "center", minHeight: "1em" }} />}
            </div>
          </>
        );
      case "D1":
        return (
          <>
            {photo(0)}
            <div className="shade top" />
            <div className="t white" style={{ top: "14cqw" }}>
              <E k="kicker" className="xs" />
              <E k="title" className="big" />
            </div>
            {(tx.question || tx.opt1 || tx.opt2) && (
              <div className="poll">
                <E k="question" className="q" />
                <div className="opts">
                  <E k="opt1" />
                  <E k="opt2" />
                </div>
              </div>
            )}
          </>
        );
    }
  })();

  return (
    <div className={`tpl t-${theme}${slide.template === "D1" ? " story" : ""}`} style={colorVars(color) as React.CSSProperties | undefined}>
      {body}
    </div>
  );
}
