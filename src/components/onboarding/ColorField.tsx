"use client";

import { useState } from "react";
import { ColorPicker } from "@/components/design/ColorPicker";
import { colorVars } from "@/lib/design/color";

/** 가게 정보: 완성 이미지 기본 색 (왼쪽 예시 + 오른쪽 색 팔레트) */
export function ColorField({ defaultColor, storeName, photo }: { defaultColor: string; storeName: string; photo?: string | null }) {
  const [color, setColor] = useState(defaultColor);
  const vars = colorVars(color) ?? {};
  return (
    <div className="mt-1 flex items-start gap-3">
      <input type="hidden" name="color" value={color} />
      <div className="relative aspect-[4/5] w-[42%] shrink-0 overflow-hidden rounded-lg shadow" style={{ background: vars["--bg"] }} aria-label="예시 완성 이미지">
        <div className="absolute inset-x-0 top-0 h-[44%] px-[8%] pt-[9%]" style={{ background: vars["--accent"], color: vars["--on"] }}>
          <p className="truncate text-[9px] opacity-90">{storeName}</p>
          <p className="mt-1 text-[15px] font-extrabold leading-tight">
            신메뉴
            <br />
            새로 나왔어요
          </p>
        </div>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="예시 사진" className="absolute inset-x-0 bottom-0 h-[56%] w-full object-cover" />
        ) : (
          <div className="absolute inset-x-[8%] bottom-[8%] top-[52%] grid place-items-center rounded-md text-[11px] font-bold" style={{ background: vars["--soft"], color: vars["--ink"] }}>
            사진 자리
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <ColorPicker value={color} onChange={setColor} />
      </div>
    </div>
  );
}
