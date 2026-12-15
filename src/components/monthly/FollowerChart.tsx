import type { GrowthEvent } from "@/lib/monthly/types";

const W = 360;
const H = 200;
const PAD = { top: 30, right: 12, bottom: 24, left: 44 };

/** 한 달 팔로워 수 + 팔로워를 늘린 게시물 번호 표시 (번호는 아래 카드와 같음) */
export function FollowerChart({ series, events }: { series: { date: string; followers: number }[]; events: GrowthEvent[] }) {
  if (series.length < 2) return <p className="py-6 text-center text-sm text-neutral-500">아직 기록이 부족해요. 매일 쌓이면 그래프가 그려져요.</p>;
  const ys = series.map((s) => s.followers);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const span = Math.max(1, hi - lo);
  const x = (i: number) => PAD.left + (i / (series.length - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - lo) / span) * (H - PAD.top - PAD.bottom);
  const idx = new Map(series.map((s, i) => [s.date, i]));
  const path = series.map((s, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(s.followers).toFixed(1)}`).join("");
  const ticks = [lo, Math.round((lo + hi) / 2), hi];
  const label = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  const xTicks = [0, Math.floor((series.length - 1) / 2), series.length - 1];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`팔로워 ${lo.toLocaleString("ko-KR")}명에서 ${series.at(-1)!.followers.toLocaleString("ko-KR")}명으로 변화, 번호는 팔로워를 늘린 게시물`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#eee" />
          <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#737373">
            {t.toLocaleString("ko-KR")}
          </text>
        </g>
      ))}
      {xTicks.map((i) => (
        <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="#737373">
          {label(series[i].date)}
        </text>
      ))}
      <path d={path} fill="none" stroke="#c13584" strokeWidth="2.5" strokeLinejoin="round" />
      {events.map((e, n) => {
        // 게시 다음 날 늘어난 지점에 번호
        const i = idx.get(series.find((s) => s.date > e.date)?.date ?? "") ?? null;
        if (i === null) return null;
        const px = x(i);
        const py = y(series[i].followers);
        const ly = Math.max(12, py - 20);
        return (
          <g key={e.postId}>
            <line x1={px} x2={px} y1={py} y2={ly + 8} stroke="#c13584" strokeDasharray="2 2" />
            <circle cx={px} cy={ly} r="8" fill="#c13584" />
            <text x={px} y={ly + 3.5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">
              {n + 1}
            </text>
            <text x={px > W - 50 ? px - 11 : px + 11} y={ly + 3.5} textAnchor={px > W - 50 ? "end" : "start"} fontSize="10" fontWeight="700" fill="#c13584">
              +{e.gain}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
