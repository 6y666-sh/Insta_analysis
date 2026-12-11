import type { Register, ToneId } from "./types";

/** 사장님 평소 글에서 읽어 낸 말투 습관 */
export interface ToneHabits {
  register: Register;
  /** "~용"으로 끝내는 습관 */
  yong: boolean;
  /** 물결 "~" */
  tilde: boolean;
  /** "ㅎㅎ" / "ㅋㅋ" */
  laugh: "ㅎㅎ" | "ㅋㅋ" | null;
  /** 느낌표 두 개 "!!" */
  doubleBang: boolean;
  /** 평소에 쓰는 이모지 (자주 쓰는 순) */
  emojis: string[];
  /** 이모지 빈도: 줄마다 / 가끔 / 안 씀 */
  emojiRate: "many" | "some" | "none";
  /** 가장 가까운 기본 말투 (끝맺음 기준) */
  baseTone: ToneId;
}

export const MIN_SAMPLE = 20;
const EMOJI = /\p{Extended_Pictographic}/gu;

/** 붙여 넣은 글 → 말투 습관 */
export function analyzeToneSample(raw: string): ToneHabits | null {
  const text = raw.trim();
  if ([...text].length < MIN_SAMPLE) return null;
  const clauses = text
    .split(/(?<=[.!?~\n])|(?<=ㅎㅎ|ㅋㅋ)/)
    .map((s) => s.replace(EMOJI, "").replace(/[\s.!?~ㅎㅋ^]+$/u, "").trim())
    .filter((s) => s.length >= 2);
  let formal = 0,
    yo = 0,
    banmal = 0;
  for (const c of clauses) {
    if (/(니다|니까|십시오)$/.test(c)) formal++;
    else if (/[요용]$/.test(c) || /(죠|세요|예요|에요)$/.test(c)) yo++;
    else if (/[다어아야지자게래해네걸까냐]$/.test(c)) banmal++;
  }
  const register: Register = formal > yo && formal >= banmal ? "formal" : banmal > yo && banmal > formal ? "banmal" : "yo";
  const emojiList = text.match(EMOJI) ?? [];
  const lines = Math.max(1, text.split(/\n+/).filter((l) => l.trim()).length, clauses.length / 2);
  const counts = new Map<string, number>();
  for (const e of emojiList) counts.set(e, (counts.get(e) ?? 0) + 1);
  const laughs = { "ㅎㅎ": (text.match(/ㅎㅎ/g) ?? []).length, "ㅋㅋ": (text.match(/ㅋㅋ/g) ?? []).length };
  return {
    register,
    yong: /용(?=[\s~!.?ㅎㅋ]|$|\p{Extended_Pictographic})/u.test(text),
    tilde: /~/.test(text),
    laugh: laughs["ㅎㅎ"] || laughs["ㅋㅋ"] ? (laughs["ㅋㅋ"] > laughs["ㅎㅎ"] ? "ㅋㅋ" : "ㅎㅎ") : null,
    doubleBang: /!!/.test(text),
    emojis: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([e]) => e).slice(0, 5),
    emojiRate: emojiList.length === 0 ? "none" : emojiList.length / lines >= 0.8 ? "many" : "some",
    baseTone: register === "formal" ? "polite" : register === "banmal" ? "casual" : "warm",
  };
}

/** 화면에 보여 줄 "이렇게 읽었어요" */
export function describeHabits(h: ToneHabits): string[] {
  const reg = { formal: "합니다체", yo: h.yong ? "해요체(~용 말끝)" : "해요체", banmal: "반말" }[h.register];
  const out = [reg];
  if (h.tilde) out.push('물결 "~"');
  if (h.laugh) out.push(`"${h.laugh}"`);
  if (h.doubleBang) out.push('느낌표 두 개 "!!"');
  out.push(h.emojiRate === "none" ? "이모지 안 씀" : `이모지 ${h.emojiRate === "many" ? "자주" : "가끔"}(${h.emojis.slice(0, 3).join("")})`);
  return out;
}

const SKIP = /^(가격|위치|영업|예약|문의|주소|운영|#|\[)/;

/**
 * 규칙으로 쓴 캡션을 사장님 습관대로 다듬기 (AI 없이도 평소 말투가 나오게).
 * 문장 내용은 그대로 두고 말끝·물결·웃음·느낌표·이모지만 바꿔요.
 */
export function mimicStyle(text: string, h: ToneHabits): string {
  const lines = text.split("\n");
  const prose = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.trim() && !SKIP.test(l.trim()));
  const first = prose[0]?.i ?? -1;
  const last = prose.at(-1)?.i ?? -1;
  const middle = prose.length > 2 ? prose[1].i : -1;
  const out = lines.map((line, i) => {
    if (!prose.some((p) => p.i === i)) return line;
    let l = line;
    if (h.emojiRate === "none") l = l.replace(EMOJI, "").replace(/\uFE0F/g, "").replace(/\s{2,}/g, " ").trim();
    // 말끝 분리: 본문 + 끝 장식(문장부호·이모지·웃음)
    const m = l.match(/^(.*?)([\s.!?~:)ㅎㅋ^\p{Extended_Pictographic}]*)$/u);
    let [body, tail] = m ? [m[1], m[2]] : [l, ""];
    if (h.yong && h.register === "yo" && (i === first || i === last)) body = body.replace(/요$/, "용");
    const ends = /[요용다어야지죠]$/.test(body);
    if (!ends) return l;
    const emo = (tail.match(EMOJI) ?? []).join("");
    let mark = /!/.test(tail) ? "!" : /\?/.test(tail) ? "?" : "";
    if (h.doubleBang && i === middle && mark !== "?") mark = "!!";
    if (h.tilde && (i === first || i === last) && mark !== "?") mark = "~";
    if (!mark && /:\)/.test(tail)) mark = " :)";
    let t = `${body}${mark}`;
    if (h.laugh && i === (middle >= 0 ? middle : last) && !/[?]$/.test(t)) t += h.laugh;
    if (emo && h.emojiRate !== "none") t += emo;
    return t;
  });
  return out.join("\n");
}
