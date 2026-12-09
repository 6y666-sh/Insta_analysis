import type { Post } from "../types";
import { average, engagementRate, extractHashtags } from "../analytics";
import { kstParts } from "../dates";
import type { HookStyle, PostFeatures } from "./types";

const CTA_RE = /(DM|디엠|예약|저장|댓글|태그|공유|방문|링크|문의)/i;
// 이모지 범위(대략): 기호·그림 문자
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

export function timeSlot(hour: number): string {
  if (hour < 11) return "아침";
  if (hour < 14) return "점심";
  if (hour < 17) return "오후";
  if (hour < 21) return "저녁";
  return "밤";
}

export function firstLineOf(caption: string): string {
  return (
    caption
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith("#")) ?? ""
  );
}

export function hookStyleOf(firstLine: string): HookStyle {
  if (/[?？]|나요|까요|세요\?/.test(firstLine)) return "question";
  if (/이벤트|할인|증정|무료|쿠폰|\d+%/.test(firstLine)) return "event";
  if (/한정|품절|마감|선착순|오늘만|이번 주만/.test(firstLine)) return "limited";
  if (/신메뉴|신상|새로|NEW|출시|오픈/i.test(firstLine)) return "new";
  if (EMOJI_RE.test(firstLine)) return "emoji";
  return "plain";
}

/** 인기 게시물 하나를 같은 가게의 다른 게시물과 비교해 특징을 뽑습니다 */
export function extractFeatures(post: Post, sameAccountPosts: Post[], followers: number): PostFeatures {
  const { dow, hour } = kstParts(post.timestamp);
  const firstLine = firstLineOf(post.caption);
  const rate = engagementRate(post, followers);
  const others = sameAccountPosts.filter((p) => p.id !== post.id);
  const avg = average(others.map((p) => engagementRate(p, followers)));
  const total = post.likeCount + post.commentsCount;
  return {
    contentType: post.contentType,
    dow,
    hour,
    timeSlot: timeSlot(hour),
    firstLine,
    hookStyle: hookStyleOf(firstLine),
    captionLength: post.caption.replace(/#[^\s#]+/g, "").trim().length,
    hashtags: extractHashtags(post.caption),
    hasCallToAction: CTA_RE.test(post.caption),
    engagementRate: rate,
    accountAvgRate: avg,
    liftVsAccount: avg && avg > 0 ? rate / avg : null,
    likes: post.likeCount,
    comments: post.commentsCount,
    commentShare: total > 0 ? post.commentsCount / total : 0,
  };
}
