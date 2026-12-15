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
  media_url?: string;
  thumbnail_url?: string;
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
    imageUrl: imageUrlOf(m),
  };
}

/** 썸네일로 쓸 이미지 주소: 영상은 thumbnail_url, 사진·카드뉴스는 media_url. 저작권 음원 영상 등은 비어 있을 수 있어요 */
function imageUrlOf(m: RawMedia): string | null {
  if (m.media_type === "VIDEO") return m.thumbnail_url ?? null;
  return m.media_url ?? null;
}

const MEDIA_FIELDS = "id,caption,like_count,comments_count,media_type,media_product_type,permalink,timestamp";

/** 사람이 읽을 수 있는 등록 실패 사유 */
export function discoveryErrorMessage(e: unknown): string {
  if (e instanceof GraphError) {
    // 110/2207013 등: 대상이 비즈니스·크리에이터 계정이 아니거나 아이디가 없음
    if (e.code === 110 || e.subcode === 2207013 || /cannot be found|not.*business/i.test(e.message)) {
      return "이 계정은 분석할 수 없어요. 비즈니스·크리에이터 계정인지, 아이디가 맞는지 확인해 주세요.";
    }
    if (e.code === 4 || e.code === 17 || e.code === 32 || e.code === 613) {
      return "인스타그램 호출 한도에 걸렸어요. 잠시 후 다시 시도해 주세요.";
    }
    if (e.code === 190) return "인스타 연결이 만료됐어요. 다시 연결해 주세요.";
  }
  return "인스타그램에서 정보를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.";
}

/**
 * Business Discovery에서 게시물마다 추가로 요청해 보는 필드.
 * 계정·버전에 따라 일부가 거절(코드 100)될 수 있어, 거절되면 뒤에서부터 하나씩 빼고 다시 요청합니다.
 * 한 번 통과한 조합은 기억해 두고 다음 호출부터 바로 씁니다.
 */
const OPTIONAL_DISCOVERY_FIELDS = ["media_url", "view_count", "thumbnail_url"];
let acceptedOptionalFields: string[] | null = null;

/** 테스트용: 기억해 둔 필드 조합 지우기 */
export function resetDiscoveryFieldCache() {
  acceptedOptionalFields = null;
}

/** 한 페이지에 요청할 게시물 수 (너무 크면 "데이터가 너무 많다"며 거절될 수 있어 나눠서 가져옵니다) */
const DISCOVERY_PAGE_SIZE = 50;

interface RawDiscovery {
  business_discovery: {
    id: string;
    username: string;
    name?: string;
    profile_picture_url?: string;
    followers_count?: number;
    media_count?: number;
    media?: { data: RawMedia[]; paging?: { cursors?: { after?: string } } };
  };
}

/**
 * Business Discovery: 내 IG 비즈니스 계정 토큰으로 다른 비즈니스·크리에이터 계정의 공개 지표 조회.
 * maxPosts만큼 최근 게시물을 페이지를 넘겨 가며 가져옵니다 (처음 등록할 때 100개, 매일 수집은 30개).
 */
export async function businessDiscovery(
  myIgUserId: string,
  accessToken: string,
  username: string,
  maxPosts = 30,
  fetchImpl: typeof fetch = fetch,
): Promise<{ profile: Profile; posts: Post[] }> {
  const request = (mediaFields: string, limit: number, after: string | null) => {
    const media = `media.limit(${limit})${after ? `.after(${after})` : ""}{${mediaFields}}`;
    const fields = `business_discovery.username(${username}){id,username,name,profile_picture_url,followers_count,media_count,${media}}`;
    return graphGet<RawDiscovery>(myIgUserId, { fields, access_token: accessToken }, fetchImpl);
  };

  // 첫 페이지: 추가 필드가 거절되면 하나씩 빼며 다시 시도
  let optional = acceptedOptionalFields ?? OPTIONAL_DISCOVERY_FIELDS;
  const firstLimit = Math.min(maxPosts, DISCOVERY_PAGE_SIZE);
  let body: RawDiscovery;
  for (;;) {
    try {
      body = await request([MEDIA_FIELDS, ...optional].join(","), firstLimit, null);
      acceptedOptionalFields = optional;
      break;
    } catch (e) {
      if (e instanceof GraphError && e.code === 100 && optional.length > 0) {
        optional = optional.slice(0, -1);
        continue;
      }
      throw e;
    }
  }
  const mediaFields = [MEDIA_FIELDS, ...optional].join(",");

  const bd = body.business_discovery;
  const raw: RawMedia[] = [...(bd.media?.data ?? [])];
  let after = bd.media?.paging?.cursors?.after ?? null;
  while (raw.length < maxPosts && after && (bd.media?.data?.length ?? 0) > 0) {
    const page = await request(mediaFields, Math.min(maxPosts - raw.length, DISCOVERY_PAGE_SIZE), after);
    const data = page.business_discovery.media?.data ?? [];
    if (data.length === 0) break;
    raw.push(...data);
    const next = page.business_discovery.media?.paging?.cursors?.after ?? null;
    if (next === after) break;
    after = next;
  }

  return {
    profile: {
      igUserId: bd.id,
      username: bd.username,
      name: bd.name ?? null,
      profilePictureUrl: bd.profile_picture_url ?? null,
      followersCount: bd.followers_count ?? 0,
      mediaCount: bd.media_count ?? 0,
    },
    posts: raw.slice(0, maxPosts).map((m) => toPost(m, bd.username)),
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
