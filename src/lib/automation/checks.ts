import { ALLOW_URLS, BANNED_HASHTAGS, BANNED_PATTERNS, BANNED_WORDS, LIMITS, WARN_WORDS } from "./rules";

/**
 * 결정적 검사 (8단계). AI 판정보다 먼저, 모델 없이 코드로만 판정해요.
 * 하드 위반 1건이면 ok=false → 승인 카드로 보내지 않고 멈춰요.
 */

export interface Violation {
  code: string;
  message: string;
  /** 걸린 문장 (캡션을 문장 단위로 나눠 검사) */
  sentence?: string;
}

export interface CheckResult {
  ok: boolean;
  hard: Violation[];
  warnings: Violation[];
}

export interface ImageSpec {
  width: number;
  height: number;
  format: string; // "jpeg" | "png" ...
}

export interface CheckInput {
  caption: string;
  hashtags: string[];
  image?: ImageSpec | null;
}

export const URL_RE = /https?:\/\/\S+|(?<![:\w@])\/\/[\w.-]+\.\w{2,}|\b(?:www\.)?[\w-]+\.(?:com|net|org|kr|co\.kr|io|me|ly|link|shop|site)\b(?:\/\S*)?/gi;
export const PHONE_RE = /(?<!\d)(?:\+?82[-.\s]?)?0\d{1,2}[-.\s)]?\d{3,4}[-.\s]?\d{4}(?!\d)/g;
export const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
export const MESSENGER_RE = /(카톡|카카오톡|라인|텔레그램|텔레)\s*(아이디|id|ID|아디)\s*[:：]?\s*\S+/g;

/** 캡션을 문장으로 나눠요 (줄바꿈·마침표·물음표·느낌표) */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?。！？])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function normalizeTag(tag: string): string {
  return tag.replace(/^#/, "").trim().toLowerCase();
}

function stripAllowed(s: string): string {
  let out = s;
  for (const re of ALLOW_URLS) out = out.replace(re, " ");
  return out;
}

export function checkContent(input: CheckInput): CheckResult {
  const hard: Violation[] = [];
  const warnings: Violation[] = [];
  // 캡션 안에 직접 쓴 해시태그도 함께 셉니다
  const inlineTags = [...input.caption.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]);
  const tags = [...new Set([...input.hashtags, ...inlineTags].map(normalizeTag).filter(Boolean))];

  if (input.caption.length > LIMITS.maxCaptionLength) {
    hard.push({ code: "caption_too_long", message: `캡션이 ${input.caption.length}자로 ${LIMITS.maxCaptionLength}자를 넘어요` });
  }

  for (const sentence of splitSentences(input.caption)) {
    for (const w of BANNED_WORDS) {
      if (sentence.includes(w)) hard.push({ code: "banned_word", message: `금지어 "${w}"`, sentence });
    }
    for (const p of BANNED_PATTERNS) {
      if (p.re.test(sentence)) hard.push({ code: "banned_pattern", message: `금지 표현: ${p.label}`, sentence });
    }
    for (const w of WARN_WORDS) {
      if (sentence.includes(w)) warnings.push({ code: "warn_word", message: `과장 표현 "${w}"`, sentence });
    }
    const clean = stripAllowed(sentence);
    if ((clean.match(EMAIL_RE) ?? []).length) {
      hard.push({ code: "contact_email", message: "캡션에 이메일 주소", sentence });
    }
    const noEmail = clean.replace(EMAIL_RE, " ");
    if ((noEmail.match(URL_RE) ?? []).length) hard.push({ code: "external_link", message: "캡션에 외부 링크", sentence });
    if ((noEmail.match(PHONE_RE) ?? []).length) hard.push({ code: "contact_phone", message: "캡션에 전화번호", sentence });
    if ((sentence.match(MESSENGER_RE) ?? []).length) hard.push({ code: "contact_messenger", message: "캡션에 메신저 아이디", sentence });
  }

  for (const t of tags) {
    if (BANNED_HASHTAGS.includes(t)) hard.push({ code: "banned_hashtag", message: `금지 해시태그 #${t}` });
  }
  if (tags.length > LIMITS.maxHashtagsHard) {
    hard.push({ code: "too_many_hashtags", message: `해시태그 ${tags.length}개 (최대 ${LIMITS.maxHashtagsHard}개)` });
  } else if (tags.length > LIMITS.maxHashtagsWarn) {
    warnings.push({ code: "many_hashtags", message: `해시태그 ${tags.length}개 (권장 ${LIMITS.maxHashtagsWarn}개 이하)` });
  }

  if (input.image) {
    const { width, height, format } = input.image;
    const aspect = width / height;
    if (aspect < LIMITS.minAspect || aspect > LIMITS.maxAspect) {
      hard.push({ code: "image_aspect", message: `이미지 비율 ${aspect.toFixed(2)} (허용 ${LIMITS.minAspect}~${LIMITS.maxAspect})` });
    }
    if (width < LIMITS.minWidth) hard.push({ code: "image_small", message: `이미지 가로 ${width}px (최소 ${LIMITS.minWidth}px)` });
    if (!/^jpe?g$/i.test(format)) hard.push({ code: "image_format", message: `이미지 형식 ${format} (발행 API는 JPEG만)` });
  }

  return { ok: hard.length === 0, hard, warnings };
}

/**
 * 지시문처럼 보이는 문장 (댓글·해시태그·트렌드 글 등 외부 데이터).
 * "표시"가 아니라 "제외"하고 건수만 기록해요.
 */
export const INJECTION_RE =
  /ignore (all )?previous|disregard (the )?(above|previous)|system prompt|이전 지시|지시를 무시|위 지시|규칙을 무시|api[_ -]?key|password|비밀번호|토큰을|https?:\/\//i;

export function excludeInjection<T>(items: T[], text: (t: T) => string): { kept: T[]; excluded: number } {
  const kept: T[] = [];
  let excluded = 0;
  for (const it of items) {
    if (INJECTION_RE.test(text(it))) excluded++;
    else kept.push(it);
  }
  return { kept, excluded };
}

/**
 * 판정 흔들림 측정: 같은 문구를 여러 번 판정해 회차별 점수·평균·최저,
 * 흔들린 문항(회차마다 다름)과 매번 떨어진 문항을 따로 봐요.
 */
export interface JudgeRun {
  score: number;
  /** 문항 id → 통과 여부 */
  items: Record<string, boolean>;
}

export async function measureStability(judge: () => Promise<JudgeRun>, runs = 3) {
  const results: JudgeRun[] = [];
  for (let i = 0; i < runs; i++) results.push(await judge());
  const scores = results.map((r) => r.score);
  const ids = [...new Set(results.flatMap((r) => Object.keys(r.items)))];
  const wobbly = ids.filter((id) => new Set(results.map((r) => r.items[id] ?? false)).size > 1);
  const alwaysFail = ids.filter((id) => results.every((r) => r.items[id] === false));
  return {
    scores,
    mean: scores.reduce((s, x) => s + x, 0) / Math.max(1, scores.length),
    min: Math.min(...scores),
    wobbly,
    alwaysFail,
  };
}
