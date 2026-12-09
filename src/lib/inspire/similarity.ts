/**
 * 베끼기 방지: AI가 만든 캡션이 경쟁 가게 원문과 너무 비슷한지 검사합니다.
 * 해시태그·이모지·공백·문장부호를 빼고 비교합니다.
 */

export function normalizeForCompare(text: string): string {
  return text
    .replace(/#[^\s#]+/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}️]/gu, "")
    .replace(/[\s.,!?~·…'"()[\]{}:;\-_/\\|*+=<>@^`]/g, "")
    .toLowerCase();
}

/** 가장 긴 공통 부분 문자열 */
export function longestCommonSubstring(a: string, b: string): string {
  if (!a || !b) return "";
  let best = 0;
  let end = 0;
  let prev = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) {
        cur[j] = prev[j - 1] + 1;
        if (cur[j] > best) {
          best = cur[j];
          end = i;
        }
      }
    }
    prev = cur;
  }
  return a.slice(end - best, end);
}

function grams(s: string, n: number): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + n <= s.length; i++) out.add(s.slice(i, i + n));
  return out;
}

/** 3글자 묶음 기준, 초안 중 원문과 겹치는 비율 (0~1) */
export function gramOverlap(original: string, draft: string, n = 3): number {
  const a = grams(original, n);
  const b = grams(draft, n);
  if (b.size === 0) return 0;
  let shared = 0;
  for (const g of b) if (a.has(g)) shared++;
  return shared / b.size;
}

export interface CopyCheck {
  tooSimilar: boolean;
  overlap: string | null;
  ratio: number;
}

/** 10글자 이상 그대로 겹치거나, 3글자 묶음의 35% 이상이 겹치면 "너무 비슷함" */
export function checkCopy(original: string, draft: string): CopyCheck {
  const a = normalizeForCompare(original);
  const b = normalizeForCompare(draft);
  const lcs = longestCommonSubstring(a, b);
  const ratio = gramOverlap(a, b);
  return { tooSimilar: lcs.length >= 10 || ratio >= 0.35, overlap: lcs.length >= 6 ? lcs : null, ratio };
}
