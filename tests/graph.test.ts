import { describe, expect, it, vi } from "vitest";
import { businessDiscovery, discoveryErrorMessage, GraphError, toContentType } from "@/lib/instagram/graph";
import { normalizeUsername } from "@/lib/collect";

describe("Instagram Graph", () => {
  it("유형 변환", () => {
    expect(toContentType({ media_type: "VIDEO", media_product_type: "REELS" })).toBe("reels");
    expect(toContentType({ media_type: "CAROUSEL_ALBUM" })).toBe("carousel");
    expect(toContentType({ media_type: "IMAGE" })).toBe("photo");
  });

  it("view_count가 거절되면 빼고 다시 요청", async () => {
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
    expect(calls).toHaveLength(2);
    expect(res.profile.followersCount).toBe(500);
    expect(res.posts[0]).toMatchObject({ id: "m1", contentType: "photo", likeCount: 5, viewCount: null });
  });

  it("비즈니스 계정이 아니면 안내 문구", () => {
    expect(discoveryErrorMessage(new GraphError("x", 110, 2207013))).toContain("비교할 수 없어요");
  });

  it("아이디 정리", () => {
    expect(normalizeUsername(" @Cafe.Lab ")).toBe("cafe.lab");
    expect(normalizeUsername("https://www.instagram.com/cafe_lab/?hl=ko")).toBe("cafe_lab");
    expect(() => normalizeUsername("카페")).toThrow();
  });
});
