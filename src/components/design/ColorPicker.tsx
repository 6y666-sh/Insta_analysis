"use client";

import { useEffect, useRef, useState } from "react";
import { hexToHsv, hsvToHex, normalizeHex } from "@/lib/design/color";

/** 그림판 같은 색 팔레트: 네모(진하기·밝기) + 무지개 막대(색) + 색 코드 */
export function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const [hsv, setHsv] = useState<[number, number, number]>(() => hexToHsv(value) ?? [22, 0.65, 0.78]);
  const [text, setText] = useState(value);
  const last = useRef(value);

  // 밖에서 값이 바뀌면 (예: 되돌리기) 따라가기
  useEffect(() => {
    if (value === last.current) return;
    last.current = value;
    const v = hexToHsv(value);
    if (v) setHsv(v);
    setText(value);
  }, [value]);

  const emit = (next: [number, number, number]) => {
    setHsv(next);
    const hex = hsvToHex(...next);
    last.current = hex;
    setText(hex);
    onChange(hex);
  };

  const drag = (fn: (x: number, y: number) => void) => (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const go = (ev: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      fn(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)));
    };
    go(e);
    const move = (ev: PointerEvent) => go(ev);
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const [h, s, v] = hsv;
  const hex = hsvToHex(h, s, v);
  return (
    <div className="select-none">
      <div
        role="slider"
        aria-label="진하기·밝기"
        aria-valuetext={hex}
        className="relative aspect-square w-full cursor-crosshair touch-none rounded-xl"
        style={{ backgroundColor: `hsl(${h},100%,50%)`, backgroundImage: "linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,transparent)" }}
        onPointerDown={drag((x, y) => emit([h, x, 1 - y]))}
      >
        <i className="pointer-events-none absolute h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_0_0_1px_#0006,0_1px_4px_#0005]" style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%`, background: hex }} />
      </div>
      <div
        role="slider"
        aria-label="색"
        aria-valuenow={Math.round(h)}
        className="relative mt-2.5 h-[18px] cursor-pointer touch-none rounded-full"
        style={{ background: "linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)" }}
        onPointerDown={drag((x) => emit([x * 359.9, s, v]))}
      >
        <i className="pointer-events-none absolute top-1/2 h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_0_0_1px_#0006,0_1px_4px_#0005]" style={{ left: `${(h / 360) * 100}%`, background: `hsl(${h},100%,50%)` }} />
      </div>
      <label className="mt-3 flex items-center gap-2">
        <span className="h-9 w-9 shrink-0 rounded-lg border border-black/10" style={{ background: hex }} />
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const n = normalizeHex(e.target.value);
            const next = n && hexToHsv(n);
            if (n && next) {
              setHsv(next);
              last.current = n;
              onChange(n);
            }
          }}
          maxLength={7}
          aria-label="색 코드"
          placeholder="#BC632B"
          className="min-w-0 flex-1 rounded-xl border border-neutral-300 px-3 py-2 font-mono text-[15px] tracking-wide"
        />
      </label>
    </div>
  );
}
