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
