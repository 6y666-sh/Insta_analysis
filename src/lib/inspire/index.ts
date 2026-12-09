import type { Account, Competitor, Post } from "../types";
import { getStore } from "../store";
import { latestFollowers, extractHashtags } from "../analytics";
import { addDays, kstDate } from "../dates";
import { extractFeatures, firstLineOf } from "./features";
import type { InspireInput } from "./generate";
import type { PostFeatures } from "./types";

export interface InspireContext {
  competitor: Competitor;
  post: Post;
  features: PostFeatures;
  input: InspireInput;
}

const LOOKBACK_DAYS = 90;

/** 내 계정에 등록된 경쟁 가게의 게시물인지 확인하고, 분석에 필요한 재료를 모읍니다 */
export async function loadInspireContext(account: Account, competitorId: string, mediaId: string): Promise<InspireContext | null> {
  const store = getStore();
  const competitor = (await store.listCompetitors(account.id)).find((c) => c.id === competitorId);
  if (!competitor) return null;

  const now = new Date();
  const sinceIso = new Date(now.getTime() - LOOKBACK_DAYS * 86400000).toISOString();
  const sinceDay = addDays(kstDate(now), -LOOKBACK_DAYS);
  const [posts, snapshots, myPosts] = await Promise.all([
    store.getCompetitorPosts(competitorId, sinceIso),
    store.getCompetitorSnapshots(competitorId, sinceDay),
    store.getMyPosts(account.id, sinceIso),
  ]);
  const post = posts.find((p) => p.id === mediaId);
  if (!post) return null;

  const features = extractFeatures(post, posts, latestFollowers(snapshots));
  const tagCount = new Map<string, number>();
  for (const p of myPosts) for (const t of extractHashtags(p.caption)) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
  const myTags = [...tagCount.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 8);

  return {
    competitor,
    post,
    features,
    input: {
      post,
      ownerLabel: competitor.name ?? competitor.username,
      features,
      category: account.category,
      myStoreName: account.name ?? account.username,
      myRecentFirstLines: myPosts.slice(0, 5).map((p) => firstLineOf(p.caption)).filter(Boolean),
      myTags,
    },
  };
}
