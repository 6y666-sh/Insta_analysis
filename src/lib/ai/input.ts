import type { AccountData } from "../data";
import type { Category, ContentType } from "../types";
import { bestHashtags, contentTypeStats, extractHashtags, hashtagStats, topPosts, type ContentTypeStat, type HashtagStat } from "../analytics";
import { kstParts } from "../dates";

/** AI 제안(또는 규칙 기반 제안)에 넣는 지난 4주 요약 */
export interface SuggestionInput {
  category: Category;
  myUsername: string;
  myPostsPerWeek: number;
  competitorPostsPerWeek: number;
  myTypeStats: ContentTypeStat[];
  competitorTypeStats: ContentTypeStat[];
  competitorTopPosts: { owner: string; contentType: ContentType; when: string; caption: string; engagementRatePct: number; likes: number; comments: number }[];
  competitorBestTags: HashtagStat[];
  myTags: string[];
  myTopPosts: { contentType: ContentType; caption: string; reach: number | null; saved: number | null }[];
}

export function buildSuggestionInput(data: AccountData, weeks = 4): SuggestionInput {
  const compPosts = data.competitors.flatMap((c) => c.posts);
  const top = topPosts(compPosts, data.followersByOwner, 10);
  const myTags = new Set(data.me.posts.flatMap((p) => extractHashtags(p.caption)));
  return {
    category: data.account.category,
    myUsername: data.account.username,
    myPostsPerWeek: data.me.posts.length / weeks,
    competitorPostsPerWeek: data.competitors.length ? compPosts.length / weeks / data.competitors.length : 0,
    myTypeStats: contentTypeStats(data.me.posts, data.followersByOwner),
    competitorTypeStats: contentTypeStats(compPosts, data.followersByOwner),
    competitorTopPosts: top.map((p) => {
      const { dow, hour } = kstParts(p.timestamp);
      return {
        owner: p.ownerUsername,
        contentType: p.contentType,
        when: `${dow}요일 ${hour}시`,
        caption: p.caption.slice(0, 300),
        engagementRatePct: Math.round(p.engagementRate * 1000) / 10,
        likes: p.likeCount,
        comments: p.commentsCount,
      };
    }),
    competitorBestTags: bestHashtags(hashtagStats(compPosts, data.followersByOwner), 15),
    myTags: [...myTags],
    myTopPosts: [...data.me.posts]
      .sort((a, b) => (b.reach ?? 0) - (a.reach ?? 0))
      .slice(0, 5)
      .map((p) => ({ contentType: p.contentType, caption: p.caption.slice(0, 200), reach: p.reach, saved: p.saved })),
  };
}
