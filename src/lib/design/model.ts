import { TEMPLATES, type TemplateId, type ThemeId } from "./templates";
import type { KindId } from "../kinds";

/** 체험 모드에서 휴대폰 브라우저에만 저장한 사진 번호 (서버에는 없음) */
export const LOCAL_PHOTO_PREFIX = "local-";
export const isLocalPhoto = (id: string) => id.startsWith(LOCAL_PHOTO_PREFIX) && /^local-[a-z0-9-]{8,64}$/.test(id);

/** 미리 넣어 둔 무료 예시 사진 (public/samples, 출처·라이선스는 public/samples/CREDITS.md) */
export const SAMPLE_PHOTO_PREFIX = "sample-";
export const SAMPLE_PHOTO_COUNT = 6;
export const isSamplePhoto = (id: string) => /^sample-(cafe|nail|beauty)-[1-6]$/.test(id);
export const samplePhotoUrl = (id: string) => `/samples/${id.slice(SAMPLE_PHOTO_PREFIX.length)}.jpg`;
/** 업종별 예시 사진 번호. seed(추천 id 등)에 따라 순서를 돌려서 게시물마다 다른 사진이 먼저 오게 해요 */
export function samplePhotosFor(category: "cafe" | "nail" | "beauty", seed = ""): string[] {
  const ids = Array.from({ length: SAMPLE_PHOTO_COUNT }, (_, i) => `${SAMPLE_PHOTO_PREFIX}${category}-${i + 1}`);
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const k = h % ids.length;
  return [...ids.slice(k), ...ids.slice(0, k)];
}

/** 사진 한 장의 자리: 보이는 위치(%)와 확대 배율 */
export interface PhotoPlacement {
  photoId: string;
  /** object-position 가로·세로 (0~100) */
  x: number;
  y: number;
  /** 1 = 꽉 채움, 최대 3 */
  zoom: number;
}

export interface Slide {
  id: string;
  template: TemplateId;
  texts: Record<string, string>;
  photos: (PhotoPlacement | null)[];
}

/** 완성본 = 그림 파일이 아니라 글·사진·위치 데이터. 언제든 다시 열어 고칠 수 있어요 */
export interface Design {
  recId: string;
  kindId: KindId;
  theme: ThemeId;
  /** 사장님이 고른 색 (#RRGGBB). 없으면 기본 색(theme) */
  color?: string;
  slides: Slide[];
  /** 이 게시물에 올린 사진들 (사진 바꾸기용) */
  photoIds: string[];
  /** 처음 만든 상태 (되돌리기용) */
  original: Slide[];
  createdAt: string;
  updatedAt: string;
}

/** 템플릿을 바꿀 때 같은 이름의 글과 사진은 그대로 옮깁니다 */
export function switchTemplate(slide: Slide, to: TemplateId): Slide {
  const def = TEMPLATES[to];
  const texts: Record<string, string> = {};
  for (const f of def.fields) texts[f.key] = slide.texts[f.key] ?? slide.texts.title ?? "";
  const photos = Array.from({ length: def.photoSlots }, (_, i) => slide.photos[i] ?? slide.photos.find(Boolean) ?? null);
  return { ...slide, template: to, texts, photos };
}

/** 빈칸([가격] 같은)이 남은 곳 */
export function blanksOf(design: Design): string[] {
  const out = new Set<string>();
  for (const s of design.slides) for (const v of Object.values(s.texts)) for (const m of v.matchAll(/\[[^\]]+\]/g)) out.add(m[0]);
  return [...out];
}

/** 짧게 / 가격 빼기 같은 간단한 고치기 (AI 키가 없을 때) */
export function ruleRevise(texts: Record<string, string>, instruction: string): Record<string, string> {
  const out = { ...texts };
  const short = /짧|줄여|간단/.test(instruction);
  const noPrice = /가격.*(빼|없)/.test(instruction);
  for (const [k, v] of Object.entries(out)) {
    let t = v;
    if (noPrice) t = t.replace(/(가격\s*)?[\d,]+\s*원|\[가격\]/g, "").replace(/\s*·\s*(?=·|$)/g, "").replace(/^\s*·\s*|\s*·\s*$/g, "").trim();
    if (short && k !== "items" && k !== "rows") {
      const first = t.split(/[.!?\n]/)[0].trim();
      t = first.length && first.length < t.length ? first : t;
    }
    out[k] = t;
  }
  return out;
}
