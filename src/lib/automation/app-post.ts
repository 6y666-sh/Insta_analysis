import { checkContent, normalizeTag, type ImageSpec } from "./checks";
import { CARD_KINDS, isoToKst, kstToIso, type ApprovalCard, type PublishPayload } from "./approval";
import { LIMITS } from "./rules";
import type { ContentType } from "../types";

/**
 * 앱(완성본 화면)에서 "예약 올리기" → 바로 승인된 카드.
 * 사장님이 화면에서 시각·글을 보고 "되돌릴 수 없음"을 확인했으니 승인 단계를 대신해요.
 * 실제 게시는 기존 스케줄러(/api/cron/publish)가 예약 시각이 지나면 해요.
 */

export const appCardId = (recId: string) => `app-${recId}`;

/** 캡션에 남은 빈칸: [가격], [날짜] 같은 것 */
export const BLANK_RE = /\[[^\]\n]{1,20}\]/g;

export interface AppPostInput {
  recId: string;
  date: string; // YYYY-MM-DD (KST)
  time: string; // HH:MM (KST)
  format: ContentType;
  topic: string;
  caption: string;
  hashtags: string[];
  imageUrls: string[];
  /** 각 장 크기 (모두 JPEG) */
  images: { width: number; height: number }[];
  by: string;
}

export function makeAppCard(input: AppPostInput, now = new Date()): { card: ApprovalCard } | { error: string } {
  if (input.format === "reels") return { error: "릴스는 영상이 있어야 올릴 수 있어요. 영상은 인스타 앱에서 직접 올려 주세요." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) return { error: "날짜와 시간을 다시 골라 주세요." };
  const scheduled_at = kstToIso(input.date, input.time);
  if (Number.isNaN(Date.parse(scheduled_at))) return { error: "날짜와 시간을 다시 골라 주세요." };
  if (Date.parse(scheduled_at) < now.getTime() - 5 * 60000) return { error: "이미 지난 시각이에요. 지금 이후로 골라 주세요." };
  if (Date.parse(scheduled_at) > now.getTime() + 60 * 86400000) return { error: "예약은 60일 안쪽으로만 걸 수 있어요." };

  const n = input.imageUrls.length;
  if (n < 1 || n !== input.images.length) return { error: "올릴 이미지가 없어요." };
  if (n > 10) return { error: "카드뉴스는 10장까지만 올릴 수 있어요. 장을 줄여 주세요." };
  for (const [i, im] of input.images.entries()) {
    const aspect = im.width / im.height;
    if (aspect < LIMITS.minAspect || aspect > LIMITS.maxAspect) return { error: `${i + 1}장의 비율이 인스타 게시물에 맞지 않아요 (세로로 긴 표지는 피드에 못 올려요).` };
  }

  const blanks = [...new Set(input.caption.match(BLANK_RE) ?? [])];
  if (blanks.length) return { error: `글에 채우지 않은 빈칸이 있어요: ${blanks.join(", ")}` };

  const hashtags = [...new Set(input.hashtags.map(normalizeTag).filter(Boolean))];
  const image: ImageSpec = { width: input.images[0].width, height: input.images[0].height, format: "jpeg" };
  const check = checkContent({ caption: input.caption, hashtags, image });
  if (!check.ok) return { error: `올릴 수 없는 내용이 있어요: ${check.hard.map((h) => h.message).join(", ")}` };

  const post: PublishPayload = {
    media_type: n > 1 ? "CAROUSEL" : "IMAGE",
    caption: input.caption,
    hashtags,
    scheduled_at,
    image_url: input.imageUrls[0],
    image_urls: n > 1 ? input.imageUrls : null,
    image,
    video_url: null,
  };
  const k = isoToKst(scheduled_at);
  const kind = n > 1 ? `카드뉴스 ${n}장` : "사진";
  const policy = CARD_KINDS["IG-PUBLISH"];
  return {
    card: {
      id: appCardId(input.recId),
      kind: "IG-PUBLISH",
      status: "approved",
      title: `${k.date} ${k.time} ${input.topic}`,
      summary: "앱 완성본 화면에서 직접 예약",
      evidence: { source: "verified", pattern_id: null, basis: "앱에서 직접 예약", score: 0, band: "app", score_reasons: [] },
      action: { type: "publish", post },
      planned_steps: ["예약 시각에 스케줄러가 최종 검사", "인스타 발행 API 호출", "24·72시간 뒤 반응 재수집"],
      warnings: check.warnings.map((w) => w.message),
      editable_fields: policy.editable,
      reversible: policy.reversible,
      expected_state: { text: `${k.date} ${k.time}(KST)에 ${kind}이 해시태그 ${hashtags.length}개와 함께 공개 게시돼요. 게시 후에는 되돌릴 수 없어요.`, at: scheduled_at },
      edits: [],
      decision: { value: "approve", by: input.by, at: now.toISOString(), note: "앱에서 예약" },
      check,
      plan: { date: input.date, time: input.time, type: input.format, topic: input.topic, hashtags, source: "verified", pattern_id: null, basis: "앱에서 직접 예약" },
      created_at: now.toISOString(),
    },
  };
}

/** 화면에 보여 줄 예약 상태 */
export interface AppSchedule {
  status: ApprovalCard["status"];
  date: string;
  time: string;
  mediaType: PublishPayload["media_type"];
  count: number;
  error: string | null;
  dryRun: boolean;
}

export function scheduleView(card: ApprovalCard | null): AppSchedule | null {
  if (!card) return null;
  const k = isoToKst(card.action.post.scheduled_at);
  return {
    status: card.status,
    date: k.date,
    time: k.time,
    mediaType: card.action.post.media_type,
    count: card.action.post.image_urls?.length || 1,
    error: card.result?.error ?? null,
    dryRun: !!card.result?.dry_run,
  };
}
