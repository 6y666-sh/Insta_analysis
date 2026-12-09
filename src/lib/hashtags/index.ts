import type { Category, ContentType } from "../types";

/**
 * 업종 해시태그 인기 게시물 (Instagram Hashtag Search API).
 * - Meta 앱 심사에서 "Instagram Public Content Access" 기능 승인이 필요해서 기본은 꺼 둡니다.
 *   HASHTAG_COLLECT_ENABLED=true 로 켭니다.
 * - IG 계정 1개당 7일 동안 서로 다른 해시태그 30개까지만 검색할 수 있습니다.
 * - 결과에는 올린 계정 아이디·팔로워 수·조회수가 없습니다. 광고·스토리는 나오지 않습니다.
 */
export const HASHTAG_WEEKLY_LIMIT = 30;

export function isHashtagCollectEnabled(): boolean {
  return process.env.HASHTAG_COLLECT_ENABLED === "true";
}

export interface HashtagSource {
  id: string;
  category: Category;
  /** # 없이 */
  tag: string;
  active: boolean;
}

export interface HashtagPost {
  id: string; // media id
  sourceId: string;
  category: Category;
  tag: string;
  caption: string;
  contentType: ContentType;
  /** 좋아요 수를 숨긴 게시물은 null */
  likeCount: number | null;
  commentsCount: number;
  permalink: string;
  timestamp: string;
}

/**
 * 이번에 검색할 해시태그 고르기.
 * 최근 7일 안에 이미 검색한 태그는 한도를 더 쓰지 않으니 그대로 넣고,
 * 새 태그는 남은 한도만큼만 넣습니다.
 */
export function pickHashtagsWithinLimit(sources: string[], usedInWindow: string[], limit = HASHTAG_WEEKLY_LIMIT): { run: string[]; skipped: string[] } {
  const used = new Set(usedInWindow);
  let room = Math.max(0, limit - used.size);
  const run: string[] = [];
  const skipped: string[] = [];
  for (const tag of [...new Set(sources)]) {
    if (used.has(tag)) run.push(tag);
    else if (room > 0) {
      run.push(tag);
      room--;
    } else skipped.push(tag);
  }
  return { run, skipped };
}
