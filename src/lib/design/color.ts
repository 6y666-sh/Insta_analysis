/** 완성본 색: 사장님이 고른 색 하나로 제목 띠·강조·연한 배경·글자색을 맞춰요 */

export const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** 기본 색 3가지가 쓰던 강조색 (예전 완성본·가게 정보용) */
export const THEME_ACCENT = { cream: "#C8794A", mono: "#111111", pastel: "#E58FA8" } as const;

export function normalizeHex(raw: unknown): string | undefined {
  const s = String(raw ?? "").trim();
  const v = s.startsWith("#") ? s : `#${s}`;
  return HEX_RE.test(v) ? v.toUpperCase() : undefined;
}

type RGB = [number, number, number];
const toRgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (c: RGB) => `#${c.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
/** a를 w만큼 b 쪽으로 */
const mix = (a: RGB, b: RGB, w: number): RGB => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * w) as RGB;
const lum = ([r, g, b]: RGB) => {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

/** 템플릿 CSS 변수: 배경은 아주 연하게, 상자는 조금 더 진하게, 글자는 그 색이 섞인 짙은 색 */
export function colorVars(hex?: string | null): Record<string, string> | undefined {
  const h = hex ? normalizeHex(hex) : undefined;
  if (!h) return undefined;
  const c = toRgb(h);
  const white: RGB = [255, 255, 255];
  const dark: RGB = [26, 24, 22];
  return {
    "--accent": h,
    "--bg": toHex(mix(c, white, 0.93)),
    "--soft": toHex(mix(c, white, 0.82)),
    "--ink": toHex(mix(c, dark, 0.8)),
    // 밝은 색 띠 위에는 짙은 글자
    "--on": lum(c) > 0.55 ? toHex(mix(c, dark, 0.85)) : "#FFFFFF",
  };
}

/** 색 팔레트용: HSV ↔ HEX */
export function hsvToHex(h: number, s: number, v: number): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255;
  };
  return toHex([f(5), f(3), f(1)]);
}

export function hexToHsv(hex: string): [number, number, number] | null {
  const h = normalizeHex(hex);
  if (!h) return null;
  const [r, g, b] = toRgb(h).map((x) => x / 255);
  const mx = Math.max(r, g, b);
  const d = mx - Math.min(r, g, b);
  let hh = 0;
  if (d) {
    hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh *= 60;
    if (hh < 0) hh += 360;
  }
  return [hh, mx ? d / mx : 0, mx];
}
