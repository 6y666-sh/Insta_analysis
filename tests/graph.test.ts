import { describe, expect, it, vi } from "vitest";
import { businessDiscovery, discoveryErrorMessage, GraphError, resetDiscoveryFieldCache, toContentType } from "@/lib/instagram/graph";
import { normalizeUsername } from "@/lib/collect";

describe("Instagram Graph", () => {
  it("유형 변환", () => {
    expect(toContentType({ media_type: "VIDEO", media_product_type: "REELS" })).toBe("reels");
    expect(toContentType({ media_type: "CAROUSEL_ALBUM" })).toBe("carousel");
    expect(toContentType({ media_type: "IMAGE" })).toBe("photo");
  });

  it("추가 필드가 거절되면 하나씩 빼고 다시 요청", async () => {
    resetDiscoveryFieldCache();
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: URL | RequestInfo) => {
      const fields = new URL(String(url)).searchParams.get("fields")!;
      calls.push(fields);
      if (fields.includes("view_count")) {
        return new Response(JSON.stringify({ error: { message: "nonexisting field", code: 100 } }), { status: 400 });
      }
      return new Response(
        JSON.stringify({
          business_discovery: {
            id: "1",
            username: "shop",
            followers_count: 500,
            media_count: 10,
            media: { data: [{ id: "m1", caption: "#a", like_count: 5, comments_count: 1, media_type: "IMAGE", timestamp: "2026-12-01T00:00:00+0000" }] },
          },
        }),
      );
    }) as unknown as typeof fetch;
    const res = await businessDiscovery("me", "token", "shop", 30, fetchImpl);
    // thumbnail_url 빼고 → view_count 빼고 → 성공
    expect(calls).toHaveLength(3);
    expect(calls[2]).toContain("media_url");
    expect(calls[2]).not.toContain("view_count");
    expect(res.profile.followersCount).toBe(500);
    expect(res.posts[0]).toMatchObject({ id: "m1", contentType: "photo", likeCount: 5, viewCount: null });
  });

  it("최근 게시물을 페이지를 넘겨 가며 maxPosts개까지 가져오고 썸네일 주소를 채움", async () => {
    resetDiscoveryFieldCache();
    const fieldsSeen: string[] = [];
    const media = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `m${from + i}`,
        like_count: 1,
        comments_count: 0,
        media_type: i % 2 ? "VIDEO" : "IMAGE",
        media_url: `https://cdn/m${from + i}.jpg`,
        thumbnail_url: `https://cdn/t${from + i}.jpg`,
        timestamp: "2026-12-01T00:00:00+0000",
      }));
    const fetchImpl = vi.fn(async (url: URL | RequestInfo) => {
      const fields = new URL(String(url)).searchParams.get("fields")!;
      fieldsSeen.push(fields);
      const limit = Number(fields.match(/media\.limit\((\d+)\)/)![1]);
      const after = fields.match(/\.after\(([^)]+)\)/)?.[1];
      const start = after ? Number(after) : 0;
      return new Response(
        JSON.stringify({
          business_discovery: {
            id: "1",
            username: "shop",
            followers_count: 500,
            media_count: 300,
            media: { data: media(start, limit), paging: { cursors: { after: String(start + limit) } } },
          },
        }),
      );
    }) as unknown as typeof fetch;
    const res = await businessDiscovery("me", "token", "shop", 100, fetchImpl);
    expect(fieldsSeen).toHaveLength(2);
    expect(fieldsSeen[0]).toContain("media.limit(50){");
    expect(fieldsSeen[1]).toContain("media.limit(50).after(50){");
    expect(res.posts).toHaveLength(100);
    expect(res.posts[0].imageUrl).toBe("https://cdn/m0.jpg");
    expect(res.posts[1].imageUrl).toBe("https://cdn/t1.jpg");
  });

  it("게시물이 maxPosts보다 적으면 거기서 멈춤", async () => {
    resetDiscoveryFieldCache();
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls++;
      return new Response(
        JSON.stringify({
          business_discovery: {
            id: "1",
            username: "shop",
            media: { data: calls === 1 ? [{ id: "a", media_type: "IMAGE", timestamp: "2026-12-01T00:00:00+0000" }] : [], paging: { cursors: { after: "x" } } },
          },
        }),
      );
    }) as unknown as typeof fetch;
    const res = await businessDiscovery("me", "token", "shop", 100, fetchImpl);
    expect(calls).toBe(2);
    expect(res.posts).toHaveLength(1);
  });

  it("비즈니스 계정이 아니면 안내 문구", () => {
    expect(discoveryErrorMessage(new GraphError("x", 110, 2207013))).toContain("분석할 수 없어요");
  });

  it("아이디 정리", () => {
    expect(normalizeUsername(" @Cafe.Lab ")).toBe("cafe.lab");
    expect(normalizeUsername("https://www.instagram.com/cafe_lab/?hl=ko")).toBe("cafe_lab");
    expect(() => normalizeUsername("카페")).toThrow();
  });
});
