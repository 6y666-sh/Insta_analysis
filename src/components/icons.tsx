/**
 * 인스타 파일럿 아이콘 (시안처럼 동글동글한 꽉 찬 모양).
 * 기본은 글자색(currentColor), tone 을 주면 분홍→보라 또는 노랑→주황 그라데이션으로 칠해요.
 */
export type IconName = "home" | "spark" | "chart" | "photo" | "gear" | "calendar" | "bulb" | "search";

const TONES = {
  pink: ["#f2609e", "#8e44e0"],
  sun: ["#ffd43b", "#fb8c3a"],
} as const;

export function Icon({ name, className = "h-6 w-6", tone }: { name: IconName; className?: string; tone?: keyof typeof TONES }) {
  const id = tone ? `ip-grad-${tone}` : undefined;
  const fill = id ? `url(#${id})` : "currentColor";
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill={fill}>
      {tone && (
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={TONES[tone][0]} />
            <stop offset="1" stopColor={TONES[tone][1]} />
          </linearGradient>
        </defs>
      )}
      {SHAPES[name](fill)}
    </svg>
  );
}

const hole = "#ffffff";

const SHAPES: Record<IconName, (fill: string) => React.ReactNode> = {
  home: () => (
    <>
      <path d="M10.6 3.2a2.2 2.2 0 0 1 2.8 0l6.8 5.6c.5.4.8 1 .8 1.7V19a2 2 0 0 1-2 2h-3.6v-5.2a1.4 1.4 0 0 0-1.4-1.4h-4a1.4 1.4 0 0 0-1.4 1.4V21H5a2 2 0 0 1-2-2v-8.5c0-.7.3-1.3.8-1.7z" />
    </>
  ),
  spark: () => (
    <>
      <path d="M10 3.5c.3 0 .6.2.7.5l1.3 3.9c.3.9 1 1.6 1.9 1.9l3.9 1.3c.6.2.6 1.1 0 1.4l-3.9 1.3c-.9.3-1.6 1-1.9 1.9l-1.3 3.9c-.2.6-1.1.6-1.4 0L8 15.7c-.3-.9-1-1.6-1.9-1.9l-3.9-1.3c-.6-.2-.6-1.1 0-1.4l3.9-1.3c.9-.3 1.6-1 1.9-1.9L9.3 4c.1-.3.4-.5.7-.5z" />
      <path d="M18.5 2c.2 0 .3.1.4.3l.5 1.4c.1.3.4.6.7.7l1.4.5c.3.1.3.6 0 .7l-1.4.5c-.3.1-.6.4-.7.7l-.5 1.4c-.1.3-.6.3-.7 0l-.5-1.4c-.1-.3-.4-.6-.7-.7l-1.4-.5c-.3-.1-.3-.6 0-.7l1.4-.5c.3-.1.6-.4.7-.7l.5-1.4c0-.2.2-.3.3-.3z" />
    </>
  ),
  chart: () => (
    <>
      <rect x="3" y="12" width="5" height="9" rx="1.8" />
      <rect x="9.5" y="7" width="5" height="14" rx="1.8" />
      <rect x="16" y="3" width="5" height="18" rx="1.8" />
    </>
  ),
  photo: () => (
    <>
      <rect x="2.5" y="4" width="19" height="16" rx="4" />
      <path d="M5.5 17.5 9.6 12a1 1 0 0 1 1.6 0l2.3 3 1.5-1.7a1 1 0 0 1 1.5 0l2.5 3.2z" fill={hole} />
      <circle cx="16" cy="8.6" r="1.8" fill={hole} />
    </>
  ),
  gear: () => (
    <>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <rect key={a} x="10" y="1.6" width="4" height="5" rx="1.3" transform={`rotate(${a} 12 12)`} />
      ))}
      <circle cx="12" cy="12" r="7.2" />
      <circle cx="12" cy="12" r="2.8" fill={hole} />
    </>
  ),
  calendar: () => (
    <>
      <rect x="3" y="4.5" width="18" height="16.5" rx="4" />
      <rect x="6.8" y="2.5" width="2.4" height="5" rx="1.2" />
      <rect x="14.8" y="2.5" width="2.4" height="5" rx="1.2" />
      {[
        [7, 11],
        [11, 11],
        [15, 11],
        [7, 15],
        [11, 15],
        [15, 15],
      ].map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="2.4" height="2.4" rx=".7" fill={hole} />
      ))}
    </>
  ),
  bulb: () => (
    <>
      <path d="M12 2.5a7 7 0 0 0-4.2 12.6c.6.4.9 1.1.9 1.8v.3h6.6v-.3c0-.7.3-1.4.9-1.8A7 7 0 0 0 12 2.5z" />
      <rect x="8.7" y="18.2" width="6.6" height="1.9" rx=".95" />
      <rect x="9.9" y="20.6" width="4.2" height="1.8" rx=".9" />
      <path d="M9.6 9.2a2.8 2.8 0 0 1 2.4-2.3" stroke={hole} strokeWidth="1.6" strokeLinecap="round" fill="none" opacity=".8" />
    </>
  ),
  search: (fill) => (
    <>
      <circle cx="10.5" cy="10.5" r="6.3" fill="none" stroke={fill} strokeWidth="3.2" />
      <path d="M15.4 15.4 20.5 20.5" stroke={fill} strokeWidth="3.4" strokeLinecap="round" />
    </>
  ),
};
