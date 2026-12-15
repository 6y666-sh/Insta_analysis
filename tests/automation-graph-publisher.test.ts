import { afterEach, describe, expect, it, vi } from "vitest";
import { makeGraphPublisher } from "@/lib/automation/publish/publisher";
import type { PublishPayload } from "@/lib/automation/approval";

const post = { media_type: "IMAGE", caption: "테스트", hashtags: ["카페"], image_url: "https://example.com/a.jpg", scheduled_at: new Date().toISOString() } as unknown as PublishPayload;

describe("Graph 발행 (사진)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("컨테이너가 FINISHED가 된 뒤에만 media_publish를 불러요", async () => {
    vi.stubEnv("MOCK_MODE", "false");
    vi.stubEnv("PUBLISH_ENABLED", "true");
    vi.useFakeTimers();
    const calls: string[] = [];
    let polls = 0;
    const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "POST" && url.endsWith("/media")) { calls.push("create"); return new Response(JSON.stringify({ id: "c1" })); }
      if (init?.method === "POST" && url.endsWith("/media_publish")) { calls.push("publish"); return new Response(JSON.stringify({ id: "m1" })); }
      polls++;
      calls.push(`status${polls}`);
      return new Response(JSON.stringify({ status_code: polls < 2 ? "IN_PROGRESS" : "FINISHED" }));
    }) as typeof fetch;
    const p = makeGraphPublisher(fetchImpl)({ igUserId: "ig1", accessToken: "t" }, post);
    await vi.runAllTimersAsync();
    const r = await p;
    vi.useRealTimers();
    expect(r).toEqual({ media_id: "m1", dry_run: false });
    expect(calls).toEqual(["create", "status1", "status2", "publish"]);
  });
});

describe("Graph 발행 (카드뉴스)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("장마다 컨테이너 → CAROUSEL 컨테이너 → media_publish 순서로 불러요", async () => {
    vi.stubEnv("MOCK_MODE", "false");
    vi.stubEnv("PUBLISH_ENABLED", "true");
    vi.useFakeTimers();
    const posts: Record<string, string>[] = [];
    let n = 0;
    const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "POST") {
        const body = Object.fromEntries(new URLSearchParams(String(init.body)));
        posts.push(body);
        return new Response(JSON.stringify({ id: url.endsWith("/media_publish") ? "m9" : `c${++n}` }));
      }
      return new Response(JSON.stringify({ status_code: "FINISHED" }));
    }) as typeof fetch;
    const carousel = { ...post, media_type: "CAROUSEL", image_urls: ["https://example.com/1.jpg", "https://example.com/2.jpg"] } as PublishPayload;
    const p = makeGraphPublisher(fetchImpl)({ igUserId: "ig1", accessToken: "t" }, carousel);
    await vi.runAllTimersAsync();
    const r = await p;
    vi.useRealTimers();
    expect(r).toEqual({ media_id: "m9", dry_run: false });
    expect(posts.map((b) => b.is_carousel_item ?? b.media_type ?? "publish")).toEqual(["true", "true", "CAROUSEL", "publish"]);
    expect(posts[2].children).toBe("c1,c2");
    expect(posts[0].caption).toBeUndefined();
    expect(posts[2].caption).toContain("테스트");
  });
});
