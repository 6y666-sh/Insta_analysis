import type { Category, ContentType, MyPost, Post, Profile } from "../types";
import type { HashtagPost } from "../hashtags";
import { graphVersion } from "../config";

/**
 * Instagram API with Facebook Login (Graph API) 클라이언트.
 * 공식 API만 사용합니다. 개인 계정 추적·스크래핑은 하지 않습니다.
 */

export class GraphError extends Error {
  constructor(
    message: string,
    public code: number | null,
    public subcode: number | null,
  ) {
    super(message);
  }
}

const BASE = "https://graph.facebook.com";

export async function graphGet<T>(path: string, params: Record<string, string>, fetchImpl: typeof fetch = fetch): Promise<T> {
  const url = new URL(`${BASE}/${graphVersion()}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetchImpl(url, { cache: "no-store" });
  const body = (await res.json()) as { error?: { message: string; code?: number; error_subcode?: number } } & T;
  if (!res.ok || body.error) {
    const e = body.error;
    throw new GraphError(e?.message ?? `Graph API ${res.status}`, e?.code ?? null, e?.error_subcode ?? null);
  }
  return body;
}

interface RawMedia {
  id: string;
  caption?: string;
  like_count?: number;
  comments_count?: number;
  media_type?: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  media_product_type?: "FEED" | "REELS" | "STORY" | "AD";
  permalink?: string;
  timestamp: string;
  view_count?: number;
}

export function toContentType(m: Pick<RawMedia, "media_type" | "media_product_type">): ContentType {
  if (m.media_product_type === "REELS" || m.media_type === "VIDEO") return "reels";
  if (m.media_type === "CAROUSEL_ALBUM") return "carousel";
  return "photo";
}

function toPost(m: RawMedia, owner: string): Post {
  return {
    id: m.id,
    ownerUsername: owner,
    caption: m.caption ?? "",
    timestamp: new Date(m.timestamp).toISOString(),
    contentType: toContentType(m),
    likeCount: m.like_count ?? 0,
    commentsCount: m.comments_count ?? 0,
    viewCount: m.view_count ?? null,
    permalink: m.permalink ?? `https://www.instagram.com/${owner}/`,
  };
}

const MEDIA_FIELDS = "id,caption,like_count,comments_count,media_type,media_product_type,permalink,timestamp";

/** 사람이 읽을 수 있는 등록 실패 사유 */
export function discoveryErrorMessage(e: unknown): string {
  if (e instanceof GraphError) {
    // 110/2207013 등: 대상이 비즈니스·크리에이터 계정이 아니거나 아이디가 없음
    if (e.code === 110 || e.subcode === 2207013 || /cannot be found|not.*business/i.test(e.message)) {
      return "이 계정은 비교할 수 없어요. 비즈니스·크리에이터 계정인지, 아이디가 맞는지 확인해 주세요.";
    }
    if (e.code === 4 || e.code === 17 || e.code === 32 || e.code === 613) {
      return "인스타그램 호출 한도에 걸렸어요. 잠시 후 다시 시도해 주세요.";
    }
    if (e.code === 190) return "인스타 연결이 만료됐어요. 다시 연결해 주세요.";
  }
  return "인스타그램에서 정보를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.";
}

/**
 * Business Discovery: 내 IG 비즈니스 계정 토큰으로 다른 비즈니스·크리에이터 계정의 공개 지표 조회.
 * view_count는 계정·버전에 따라 거절될 수 있어, 실패하면 빼고 한 번 더 요청합니다.
 */
export async function businessDiscovery(
  myIgUserId: string,
  accessToken: string,
  username: string,
  mediaLimit = 30,
  fetchImpl: typeof fetch = fetch,
): Promise<{ profile: Profile; posts: Post[] }> {
  const run = async (mediaFields: string) => {
    const fields = `business_discovery.username(${username}){id,username,name,profile_picture_url,followers_count,media_count,media.limit(${mediaLimit}){${mediaFields}}}`;
    return graphGet<{
      business_discovery: {
        id: string;
        username: string;
        name?: string;
        profile_picture_url?: string;
        followers_count?: number;
        media_count?: number;
        media?: { data: RawMedia[] };
      };
    }>(myIgUserId, { fields, access_token: accessToken }, fetchImpl);
  };

  let body;
  try {
    body = await run(`${MEDIA_FIELDS},view_count`);
  } catch (e) {
    if (e instanceof GraphError && e.code === 100) body = await run(MEDIA_FIELDS);
    else throw e;
  }
  const bd = body.business_discovery;
  return {
    profile: {
      igUserId: bd.id,
      username: bd.username,
      name: bd.name ?? null,
      profilePictureUrl: bd.profile_picture_url ?? null,
      followersCount: bd.followers_count ?? 0,
      mediaCount: bd.media_count ?? 0,
    },
    posts: (bd.media?.data ?? []).map((m) => toPost(m, bd.username)),
  };
}

/** 내 계정 프로필 */
export async function fetchMyProfile(igUserId: string, accessToken: string): Promise<Profile> {
  const p = await graphGet<{ id: string; username: string; name?: string; profile_picture_url?: string; followers_count?: number; media_count?: number }>(
    igUserId,
    { fields: "id,username,name,profile_picture_url,followers_count,media_count", access_token: accessToken },
  );
  return {
    igUserId: p.id,
    username: p.username,
    name: p.name ?? null,
    profilePictureUrl: p.profile_picture_url ?? null,
    followersCount: p.followers_count ?? 0,
    mediaCount: p.media_count ?? 0,
  };
}

/** 게시물 인사이트: 도달·조회·저장·공유. 게시물 유형에 따라 일부 지표가 없으면 null */
async function fetchMediaInsights(mediaId: string, accessToken: string) {
  const out: { reach: number | null; views: number | null; saved: number | null; shares: number | null } = {
    reach: null,
    views: null,
    saved: null,
    shares: null,
  };
  try {
    const res = await graphGet<{ data: { name: string; values: { value: number }[] }[] }>(`${mediaId}/insights`, {
      metric: "reach,views,saved,shares",
      access_token: accessToken,
    });
    for (const m of res.data) {
      if (m.name in out) out[m.name as keyof typeof out] = m.values?.[0]?.value ?? null;
    }
  } catch {
    // 지표 일부가 지원되지 않는 게시물(오래된 게시물 등)은 비워 둡니다
  }
  return out;
}

/** 내 최근 게시물 + 인사이트 */
export async function fetchMyPosts(igUserId: string, username: string, accessToken: string, limit = 25): Promise<MyPost[]> {
  const res = await graphGet<{ data: RawMedia[] }>(`${igUserId}/media`, { fields: MEDIA_FIELDS, limit: String(limit), access_token: accessToken });
  const posts: MyPost[] = [];
  for (const m of res.data) {
    posts.push({ ...toPost(m, username), ...(await fetchMediaInsights(m.id, accessToken)) });
  }
  return posts;
}

/** 해시태그 이름 → 해시태그 id. 이 호출이 7일 30개 한도에 잡힙니다 */
export async function hashtagSearch(igUserId: string, accessToken: string, tag: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const res = await graphGet<{ data: { id: string }[] }>("ig_hashtag_search", { user_id: igUserId, q: tag, access_token: accessToken }, fetchImpl);
  return res.data[0]?.id ?? null;
}

interface RawHashtagMedia {
  id: string;
  caption?: string;
  like_count?: number;
  comments_count?: number;
  media_type?: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  permalink?: string;
  timestamp: string;
}

/** 해시태그 인기 게시물 (한 번에 최대 50개). 아이디·팔로워 수는 API가 주지 않습니다 */
export async function hashtagTopMedia(
  hashtagId: string,
  igUserId: string,
  accessToken: string,
  meta: { sourceId: string; category: Category; tag: string },
  fetchImpl: typeof fetch = fetch,
): Promise<HashtagPost[]> {
  const res = await graphGet<{ data: RawHashtagMedia[] }>(
    `${hashtagId}/top_media`,
    { user_id: igUserId, fields: "id,caption,like_count,comments_count,media_type,permalink,timestamp", limit: "50", access_token: accessToken },
    fetchImpl,
  );
  return res.data.map((m) => ({
    id: m.id,
    sourceId: meta.sourceId,
    category: meta.category,
    tag: meta.tag,
    caption: m.caption ?? "",
    contentType: toContentType(m),
    likeCount: m.like_count ?? null,
    commentsCount: m.comments_count ?? 0,
    permalink: m.permalink ?? `https://www.instagram.com/explore/tags/${encodeURIComponent(meta.tag)}/`,
    timestamp: new Date(m.timestamp).toISOString(),
  }));
}
