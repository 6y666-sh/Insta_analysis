import { graphVersion, isMockMode } from "../../config";
import type { PublishPayload } from "../approval";

/**
 * 인스타 발행 API (Content Publishing).
 * ⚠️ 이 파일은 스케줄러(scheduler.ts)만 불러요. AI 기획·생성 코드에는 절대 넣지 않아요 (테스트로 확인).
 * 실제 발행은 PUBLISH_ENABLED=true 이고 목업 모드가 아닐 때만. 그 외에는 dry run으로 기록만 남겨요.
 * 필요 권한: instagram_basic, instagram_content_publish (앱 심사 필요)
 */

export class PublishError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
  }
}

export interface PublishTarget {
  igUserId: string;
  accessToken: string;
}

export type Publisher = (target: PublishTarget, post: PublishPayload) => Promise<{ media_id: string; dry_run: boolean }>;

export function publishEnabled(): boolean {
  return process.env.PUBLISH_ENABLED?.trim().toLowerCase() === "true" && !isMockMode();
}

export function captionWithTags(post: PublishPayload): string {
  const inline = new Set([...post.caption.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1].toLowerCase()));
  const extra = post.hashtags.filter((t) => !inline.has(t)).map((t) => `#${t}`);
  return extra.length ? `${post.caption}\n\n${extra.join(" ")}` : post.caption;
}

async function graphPost(path: string, params: Record<string, string>, fetchImpl: typeof fetch) {
  const res = await fetchImpl(`https://graph.facebook.com/${graphVersion()}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const body = (await res.json()) as { id?: string; error?: { message: string; code?: number } };
  if (!res.ok || body.error || !body.id) throw new PublishError(body.error?.message ?? `Graph API ${res.status}`, `graph_${body.error?.code ?? res.status}`);
  return body.id;
}

async function waitFinished(containerId: string, token: string, fetchImpl: typeof fetch, tries = 20, delayMs = 3000) {
  for (let i = 0; i < tries; i++) {
    const url = new URL(`https://graph.facebook.com/${graphVersion()}/${containerId}`);
    url.searchParams.set("fields", "status_code");
    url.searchParams.set("access_token", token);
    const body = (await (await fetchImpl(url)).json()) as { status_code?: string };
    if (body.status_code === "FINISHED") return;
    if (body.status_code === "ERROR" || body.status_code === "EXPIRED") throw new PublishError(`미디어 처리 실패 (${body.status_code})`, "container_error");
    await new Promise((r) => setTimeout(r, delayMs));
  }
  throw new PublishError("미디어 처리가 오래 걸려요", "container_timeout");
}

export function makeGraphPublisher(fetchImpl: typeof fetch = fetch): Publisher {
  return async (target, post) => {
    if (!publishEnabled()) return { media_id: `dry-run-${Date.now()}`, dry_run: true };
    const caption = captionWithTags(post);
    let containerId: string;
    if (post.media_type === "REELS") {
      if (!post.video_url) throw new PublishError("릴스 영상 주소가 없어요", "no_media");
      containerId = await graphPost(`${target.igUserId}/media`, { media_type: "REELS", video_url: post.video_url, caption, access_token: target.accessToken }, fetchImpl);
      await waitFinished(containerId, target.accessToken, fetchImpl);
    } else if (post.media_type === "IMAGE") {
      if (!post.image_url) throw new PublishError("이미지 주소가 없어요", "no_media");
      containerId = await graphPost(`${target.igUserId}/media`, { image_url: post.image_url, caption, access_token: target.accessToken }, fetchImpl);
      // 사진도 컨테이너 처리가 끝나기 전에 게시하면 "Media ID is not available"(9007)이 나요
      await waitFinished(containerId, target.accessToken, fetchImpl, 10, 2000);
    } else {
      // 카드뉴스: 장마다 컨테이너(is_carousel_item) → 묶음 컨테이너(CAROUSEL) → 게시. 2~10장
      const urls = (post.image_urls?.length ? post.image_urls : post.image_url ? [post.image_url] : []).slice(0, 10);
      if (!urls.length) throw new PublishError("이미지 주소가 없어요", "no_media");
      if (urls.length === 1) {
        containerId = await graphPost(`${target.igUserId}/media`, { image_url: urls[0], caption, access_token: target.accessToken }, fetchImpl);
        await waitFinished(containerId, target.accessToken, fetchImpl, 10, 2000);
      } else {
        const children: string[] = [];
        for (const url of urls) {
          const child = await graphPost(`${target.igUserId}/media`, { image_url: url, is_carousel_item: "true", access_token: target.accessToken }, fetchImpl);
          await waitFinished(child, target.accessToken, fetchImpl, 10, 2000);
          children.push(child);
        }
        containerId = await graphPost(`${target.igUserId}/media`, { media_type: "CAROUSEL", children: children.join(","), caption, access_token: target.accessToken }, fetchImpl);
        await waitFinished(containerId, target.accessToken, fetchImpl, 10, 2000);
      }
    }
    const mediaId = await graphPost(`${target.igUserId}/media_publish`, { creation_id: containerId, access_token: target.accessToken }, fetchImpl);
    return { media_id: mediaId, dry_run: false };
  };
}
