"use client";

import { useMemo, useRef, useState } from "react";

export interface LineSeries {
  name: string;
  color: string;
  points: { x: string; y: number; detail?: string }[];
}

interface Props {
  series: LineSeries[];
  height?: number;
  /** 서버 컴포넌트에서 함수를 넘길 수 없어 형식 이름으로 받습니다 */
  yFormat?: "percentChange" | "count";
  ariaLabel: string;
}

const PAD = { top: 12, right: 12, bottom: 24, left: 44 };
const WIDTH = 360;

/** 선 그래프 — 십자선 + 툴팁, 범례, 표 보기 제공 */
const formatX = (x: string) => x.slice(5).replace("-", "/");

function formatterFor(kind: Props["yFormat"]): (v: number) => string {
  if (kind === "percentChange") return (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
  return (v) => Math.round(v).toLocaleString("ko-KR");
}

export function LineChart({ series, height = 200, yFormat = "count", ariaLabel }: Props) {
  const formatY = formatterFor(yFormat);
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const xs = useMemo(() => [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort(), [series]);
  const ys = series.flatMap((s) => s.points.map((p) => p.y));
  if (xs.length < 2 || ys.length === 0) {
    return <p className="text-sm text-neutral-500 py-6 text-center">아직 기록이 부족해요. 매일 쌓이면 그래프가 그려져요.</p>;
  }
  let min = Math.min(...ys);
  let max = Math.max(...ys);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  min -= span * 0.08;
  max += span * 0.08;

  const iw = WIDTH - PAD.left - PAD.right;
  const ih = height - PAD.top - PAD.bottom;
  const xPos = (x: string) => PAD.left + (xs.indexOf(x) / (xs.length - 1)) * iw;
  const yPos = (y: number) => PAD.top + (1 - (y - min) / (max - min)) * ih;
  const ticks = [0, 0.5, 1].map((t) => min + (max - min) * t);

  const onMove = (clientX: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const rel = ((clientX - rect.left) / rect.width) * WIDTH - PAD.left;
    const i = Math.round((rel / iw) * (xs.length - 1));
    setHover(Math.max(0, Math.min(xs.length - 1, i)));
  };

  const hx = hover !== null ? xs[hover] : null;

  return (
    <div>
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${WIDTH} ${height}`}
          className="w-full touch-none select-none"
          role="img"
          aria-label={ariaLabel}
          onPointerMove={(e) => onMove(e.clientX)}
          onPointerDown={(e) => onMove(e.clientX)}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={WIDTH - PAD.right} y1={yPos(t)} y2={yPos(t)} stroke="#e5e5e5" strokeWidth={1} />
              <text x={PAD.left - 6} y={yPos(t) + 4} textAnchor="end" fontSize={10} fill="#666666">
                {formatY(t)}
              </text>
            </g>
          ))}
          <text x={PAD.left} y={height - 6} fontSize={10} fill="#666666">
            {formatX(xs[0])}
          </text>
          <text x={WIDTH - PAD.right} y={height - 6} fontSize={10} fill="#666666" textAnchor="end">
            {formatX(xs[xs.length - 1])}
          </text>
          {series.map((s) => (
            <polyline
              key={s.name}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={s.points.map((p) => `${xPos(p.x)},${yPos(p.y)}`).join(" ")}
            />
          ))}
          {hx && (
            <>
              <line x1={xPos(hx)} x2={xPos(hx)} y1={PAD.top} y2={PAD.top + ih} stroke="#999999" strokeWidth={1} strokeDasharray="3 3" />
              {series.map((s) => {
                const p = s.points.find((pt) => pt.x === hx);
                return p ? <circle key={s.name} cx={xPos(hx)} cy={yPos(p.y)} r={4} fill={s.color} stroke="#ffffff" strokeWidth={2} /> : null;
              })}
            </>
          )}
        </svg>
        {hx && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs shadow-md"
            // 누른 곳 반대편 위쪽에 띄워서 카드 밖으로 넘치지 않게 합니다
            style={xs.indexOf(hx) > xs.length / 2 ? { left: 0 } : { right: 0 }}
          >
            <div className="mb-1 font-semibold text-neutral-900">{formatX(hx)}</div>
            {series.map((s) => {
              const p = s.points.find((pt) => pt.x === hx);
              if (!p) return null;
              return (
                <div key={s.name} className="flex items-center gap-1.5 whitespace-nowrap text-neutral-700">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
                  <span>{s.name}</span>
                  <span className="ml-auto pl-2 font-medium text-neutral-900">{p.detail ?? formatY(p.y)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-700">
        {series.map((s) => (
          <span key={s.name} className="flex items-center gap-1">
            <span className="inline-block h-0.5 w-3 rounded" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
        <button type="button" className="ml-auto text-neutral-500 underline" onClick={() => setShowTable((v) => !v)}>
          {showTable ? "표 닫기" : "표로 보기"}
        </button>
      </div>
      {showTable && (
        <div className="mt-2 max-h-48 overflow-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-neutral-500">
                <th className="py-1">날짜</th>
                {series.map((s) => (
                  <th key={s.name} className="py-1 text-right">
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {xs.map((x) => (
                <tr key={x} className="border-t border-neutral-100">
                  <td className="py-1">{formatX(x)}</td>
                  {series.map((s) => {
                    const p = s.points.find((pt) => pt.x === x);
                    return (
                      <td key={s.name} className="py-1 text-right">
                        {p ? (p.detail ?? formatY(p.y)) : "-"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
