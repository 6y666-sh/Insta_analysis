import { checkContent, normalizeTag, type CheckResult, type ImageSpec } from "./checks";
import type { ScoredPost } from "./score";
import type { EditField, EditReasonChoice, EditRecord, PlanPost, RevisionRule } from "./types";

/**
 * 9단계 승인 카드.
 * 무엇을 = title·action / 왜 = summary·evidence / 되돌릴 수 있나 = 카드 종류(kind)로 결정 / 승인·수정·보류.
 * 수정은 카드 종류별로 고정된 항목만, "필드 / 전 / 후 / 사유"로 기록해요.
 */

export type CardKind = "IG-PUBLISH";
export type CardStatus = "pending" | "approved" | "held" | "rejected" | "published" | "failed";

/** 카드 종류별 정책: 되돌릴 수 있는지, 고칠 수 있는 항목 */
export const CARD_KINDS: Record<CardKind, { label: string; reversible: boolean; editable: EditField[] }> = {
  // 인스타 발행은 지워도 이미 본 사람이 있어서 "되돌릴 수 없음"으로 봐요
  "IG-PUBLISH": { label: "인스타 게시물 예약 발행", reversible: false, editable: ["caption", "hashtags", "time", "image"] },
};

export const REASON_CHOICES: EditReasonChoice[] = ["사실 오류", "톤", "광고 같음", "해시태그", "시간", "이미지", "기타"];

export interface PublishPayload {
  media_type: "IMAGE" | "REELS" | "CAROUSEL";
  caption: string;
  hashtags: string[];
  /** 예약 시각 ISO (KST 입력을 UTC로 저장) */
  scheduled_at: string;
  image_url: string | null;
  /** 카드뉴스 각 장 주소 (2~10장). 비면 image_url 한 장 */
  image_urls?: string[] | null;
  image: ImageSpec | null;
  video_url: string | null;
}

export interface ApprovalCard {
  id: string;
  kind: CardKind;
  status: CardStatus;
  title: string;
  summary: string;
  evidence: { source: PlanPost["source"]; pattern_id: string | null; basis: string; score: number; band: string; score_reasons: string[] };
  action: { type: "publish"; post: PublishPayload };
  planned_steps: string[];
  warnings: string[];
  editable_fields: EditField[];
  reversible: boolean;
  /** 발행 버튼에 보여 줄 예상 결과 */
  expected_state: { text: string; at: string };
  edits: EditRecord[];
  decision: { value: "approve" | "hold" | "reject"; by: string; at: string; note: string } | null;
  check: CheckResult;
  plan: PlanPost;
  created_at: string;
  result?: { media_id?: string; error?: string; at: string; dry_run?: boolean };
}

const KST_OFFSET = 9 * 3600000;
export function kstToIso(date: string, time: string): string {
  return new Date(Date.parse(`${date}T${time}:00Z`) - KST_OFFSET).toISOString();
}
export function isoToKst(iso: string): { date: string; time: string } {
  const d = new Date(Date.parse(iso) + KST_OFFSET).toISOString();
  return { date: d.slice(0, 10), time: d.slice(11, 16) };
}

function mediaType(type: PlanPost["type"]): PublishPayload["media_type"] {
  return type === "reels" ? "REELS" : type === "carousel" ? "CAROUSEL" : "IMAGE";
}

function expected(post: PublishPayload): ApprovalCard["expected_state"] {
  const { date, time } = isoToKst(post.scheduled_at);
  const kind = post.media_type === "REELS" ? "릴스" : post.media_type === "CAROUSEL" ? "카드뉴스" : "사진";
  return { text: `${date} ${time}(KST)에 ${kind} 1개가 해시태그 ${post.hashtags.length}개와 함께 공개 게시돼요. 게시 후에는 되돌릴 수 없어요.`, at: post.scheduled_at };
}

export interface DraftInput {
  caption: string;
  hashtags: string[];
  image_url?: string | null;
  image?: ImageSpec | null;
  video_url?: string | null;
}

/**
 * 기획 항목 + 초안 → 승인 카드.
 * 결정적 검사 하드 위반이 있으면 카드를 만들지 않고 blocked로 돌려줘요 (사람에게 가지 않음).
 */
export function makeCard(scored: ScoredPost, draft: DraftInput, now = new Date()): { card: ApprovalCard } | { blocked: CheckResult } {
  const p = scored.post;
  const hashtags = [...new Set(draft.hashtags.map(normalizeTag).filter(Boolean))];
  const check = checkContent({ caption: draft.caption, hashtags, image: draft.image ?? null });
  if (!check.ok) return { blocked: check };
  const post: PublishPayload = {
    media_type: mediaType(p.type),
    caption: draft.caption,
    hashtags,
    scheduled_at: kstToIso(p.date, p.time),
    image_url: draft.image_url ?? null,
    image: draft.image ?? null,
    video_url: draft.video_url ?? null,
  };
  const policy = CARD_KINDS["IG-PUBLISH"];
  return {
    card: {
      id: `card-${p.date}-${p.time.replace(":", "")}-${Math.abs(hash(p.topic)) % 100000}`,
      kind: "IG-PUBLISH",
      status: "pending",
      title: `${p.date} ${p.time} ${p.topic}`,
      summary: p.basis,
      evidence: { source: p.source, pattern_id: p.pattern_id, basis: p.basis, score: scored.score, band: scored.band, score_reasons: scored.reasons },
      action: { type: "publish", post },
      planned_steps: ["승인", "예약 시각에 스케줄러가 최종 검사", "인스타 발행 API 호출", "24·72시간 뒤 반응 재수집"],
      warnings: [...check.warnings.map((w) => w.message), ...mediaWarnings(post)],
      editable_fields: policy.editable,
      reversible: policy.reversible,
      expected_state: expected(post),
      edits: [],
      decision: null,
      check,
      plan: p,
      created_at: now.toISOString(),
    },
  };
}

/** 발행할 사진·영상 주소가 비었으면 승인 전에 넣어야 해요 */
export function mediaWarnings(post: PublishPayload): string[] {
  if (post.media_type === "REELS" && !post.video_url) return ["릴스 영상 주소가 비었어요. 승인 전에 넣어 주세요"];
  if (post.media_type !== "REELS" && !post.image_url) return ["이미지 주소가 비었어요. 승인 전에 넣어 주세요"];
  return [];
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

function fieldValue(card: ApprovalCard, field: EditField): string {
  const post = card.action.post;
  if (field === "caption") return post.caption;
  if (field === "hashtags") return post.hashtags.join(" ");
  if (field === "time") {
    const k = isoToKst(post.scheduled_at);
    return `${k.date} ${k.time}`;
  }
  return (post.media_type === "REELS" ? post.video_url : post.image_url) ?? "";
}

export class EditError extends Error {}

/**
 * 카드 고치기: 고정 항목만, 사유(선택지 + 짧은 메모) 필수.
 * 고친 뒤 결정적 검사를 다시 돌려요 (사람이 고친 글도 검사).
 */
export function applyEdit(
  card: ApprovalCard,
  field: EditField,
  after: string,
  reason: { choice: EditReasonChoice; memo: string },
  now = new Date(),
): ApprovalCard {
  if (card.status !== "pending" && card.status !== "held") throw new EditError("승인 전 카드만 고칠 수 있어요");
  if (!card.editable_fields.includes(field)) throw new EditError(`${field}는 이 카드에서 고칠 수 없어요`);
  if (!REASON_CHOICES.includes(reason.choice)) throw new EditError("수정 사유를 골라 주세요");
  const before = fieldValue(card, field);
  if (before === after.trim()) throw new EditError("바뀐 내용이 없어요");
  const post = { ...card.action.post };
  if (field === "caption") post.caption = after;
  if (field === "hashtags") post.hashtags = [...new Set(after.split(/[\s,]+/).map(normalizeTag).filter(Boolean))];
  if (field === "time") {
    const m = after.trim().match(/^(\d{4}-\d{2}-\d{2})\s+([01]\d|2[0-3]):([0-5]\d)$/);
    if (!m) throw new EditError("시간은 YYYY-MM-DD HH:MM 형식으로 넣어 주세요");
    post.scheduled_at = kstToIso(m[1], `${m[2]}:${m[3]}`);
  }
  if (field === "image") {
    if (post.media_type === "REELS") post.video_url = after.trim() || null;
    else post.image_url = after.trim() || null;
  }
  const check = checkContent({ caption: post.caption, hashtags: post.hashtags, image: post.image });
  const edit: EditRecord = { field, before, after: fieldValue({ ...card, action: { ...card.action, post } }, field), reason, at: now.toISOString(), post_id: card.id };
  return {
    ...card,
    action: { ...card.action, post },
    check,
    warnings: [...check.hard.map((h) => `[정지] ${h.message}`), ...check.warnings.map((w) => w.message), ...mediaWarnings(post)],
    expected_state: expected(post),
    edits: [...card.edits, edit],
  };
}

export interface DecideOptions {
  by: string;
  note?: string;
  /** 발행 승인은 예상 결과를 본 뒤 한 번 더 확인해야 해요 */
  confirmed?: boolean;
  /** 경고가 있으면 확인했다는 표시가 필요해요 (경고가 승인을 막을지는 아직 정하지 않음) */
  ackWarnings?: boolean;
}

export function decide(card: ApprovalCard, value: "approve" | "hold" | "reject", opts: DecideOptions, now = new Date()): ApprovalCard {
  if (card.status !== "pending" && card.status !== "held") throw new EditError("이미 처리된 카드예요");
  if (value === "approve") {
    if (!card.check.ok) throw new EditError("결정적 검사 하드 위반이 있어 승인할 수 없어요");
    if (mediaWarnings(card.action.post).length) throw new EditError(mediaWarnings(card.action.post)[0]);
    if (!card.reversible && !opts.confirmed) throw new EditError(`되돌릴 수 없는 작업이에요. 예상 결과를 확인해 주세요: ${card.expected_state.text}`);
    if (card.warnings.length && !opts.ackWarnings) throw new EditError("경고를 확인했다고 표시해 주세요");
  }
  const status: CardStatus = value === "approve" ? "approved" : value === "hold" ? "held" : "rejected";
  return { ...card, status, decision: { value, by: opts.by, at: now.toISOString(), note: opts.note ?? "" } };
}

/**
 * 반복된 수정만 규칙으로 올려요 (전부 넣지 않음).
 * 같은 항목·같은 사유가 minCount번 이상이면 기획 프롬프트의 revision_log로 들어가요.
 */
export function promoteRepeatedEdits(edits: EditRecord[], minCount = 3): RevisionRule[] {
  const groups = new Map<string, EditRecord[]>();
  for (const e of edits) {
    const key = `${e.field}|${e.reason.choice}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups.values()]
    .filter((g) => g.length >= minCount)
    .map((g) => {
      const last = g[g.length - 1];
      return { field: last.field, reason: last.reason.choice, count: g.length, example: { before: last.before.slice(0, 200), after: last.after.slice(0, 200), memo: last.reason.memo } };
    })
    .sort((a, b) => b.count - a.count);
}
