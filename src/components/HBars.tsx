export interface HBar {
  label: string;
  value: number;
  display: string;
  color: string;
  note?: string;
}

/** 가로 막대 — 값은 막대 옆에 글자로 표시 (색만으로 구분하지 않음) */
export function HBars({ bars, max }: { bars: HBar[]; max?: number }) {
  const top = max ?? Math.max(...bars.map((b) => b.value), 0);
  return (
    <ul className="space-y-2">
      {bars.map((b) => (
        <li key={b.label} title={`${b.label}: ${b.display}`}>
          <div className="mb-0.5 flex justify-between text-xs">
            <span className="truncate text-neutral-700">{b.label}</span>
            <span className="font-medium text-neutral-900">{b.display}</span>
          </div>
          <div className="h-2.5 rounded-full bg-neutral-100">
            <div
              className="h-2.5 rounded-full"
              style={{ width: `${top > 0 ? Math.max(2, (b.value / top) * 100) : 0}%`, background: b.color }}
            />
          </div>
          {b.note && <div className="mt-0.5 text-[11px] text-neutral-500">{b.note}</div>}
        </li>
      ))}
    </ul>
  );
}
