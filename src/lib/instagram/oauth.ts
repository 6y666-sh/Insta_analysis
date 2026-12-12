import { appUrl, graphVersion, requireEnv } from "../config";
import { graphGet } from "./graph";

/**
 * 기획안의 MVP 권한. 심사 전에는 앱에 테스터로 등록된 계정만 로그인할 수 있습니다.
 * business_management: 비즈니스 포트폴리오가 가진 페이지는 이 권한이 없으면 me/accounts에 나오지 않습니다.
 */
/** instagram_content_publish: 승인한 카드를 스케줄러가 발행할 때 필요 (개발 모드에서는 앱 역할 계정만, 공개 전 심사 필요) */
export const SCOPES = ["instagram_basic", "instagram_manage_insights", "pages_show_list", "pages_read_engagement", "business_management", "instagram_content_publish"];

export function redirectUri(): string {
  return `${appUrl()}/api/auth/facebook/callback`;
}

export function loginUrl(state: string): string {
  const url = new URL(`https://www.facebook.com/${graphVersion()}/dialog/oauth`);
  url.searchParams.set("client_id", requireEnv("META_APP_ID"));
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("state", state);
  url.searchParams.set("scope", SCOPES.join(","));
  url.searchParams.set("response_type", "code");
  return url.toString();
}

/** code → 단기 토큰 → 장기 토큰(약 60일) */
export async function exchangeCode(code: string): Promise<{ accessToken: string; expiresAt: string | null }> {
  const short = await graphGet<{ access_token: string }>("oauth/access_token", {
    client_id: requireEnv("META_APP_ID"),
    client_secret: requireEnv("META_APP_SECRET"),
    redirect_uri: redirectUri(),
    code,
  });
  const long = await graphGet<{ access_token: string; expires_in?: number }>("oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: requireEnv("META_APP_ID"),
    client_secret: requireEnv("META_APP_SECRET"),
    fb_exchange_token: short.access_token,
  });
  return {
    accessToken: long.access_token,
    expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000).toISOString() : null,
  };
}

export async function fetchFacebookUserId(accessToken: string): Promise<string> {
  const me = await graphGet<{ id: string }>("me", { fields: "id", access_token: accessToken });
  return me.id;
}

export interface LinkedInstagram {
  pageId: string;
  igUserId: string;
  username: string;
  name: string | null;
  profilePictureUrl: string | null;
}

/** 사장님 Facebook 페이지 중 인스타 비즈니스 계정이 연결된 첫 페이지를 찾습니다 */
export async function findInstagramAccount(accessToken: string): Promise<LinkedInstagram | null> {
  const res = await graphGet<{
    data: { id: string; instagram_business_account?: { id: string; username: string; name?: string; profile_picture_url?: string } }[];
  }>("me/accounts", { fields: "id,name,instagram_business_account{id,username,name,profile_picture_url}", access_token: accessToken });
  const page = res.data.find((p) => p.instagram_business_account);
  if (!page?.instagram_business_account) return null;
  const ig = page.instagram_business_account;
  return { pageId: page.id, igUserId: ig.id, username: ig.username, name: ig.name ?? null, profilePictureUrl: ig.profile_picture_url ?? null };
}
