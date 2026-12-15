import { describe, expect, it } from "vitest";
import { analyzeExternal } from "@/lib/automation/external";
import { buildInsights } from "@/lib/automation/metrics";
import { rulePlan } from "@/lib/automation/plan";
import { scorePlanPost } from "@/lib/automation/score";
import type { Post } from "@/lib/types";

const post = (i: number, o: Partial<Post> = {}): Post => ({
  id: `x${i}`, ownerUsername: "a", caption: "오늘의 라떼 #라떼 #망원동카페", contentType: "photo",
  // 20:00 KST
  timestamp: new Date(Date.UTC(2026, 10, 2, 11) + i * 86400000).toISOString(), likeCount: 50, commentsCount: 5, viewCount: null, permalink: `https://instagram.com/p/${i}`, ...o,
});

const inputs = [
  {
    username: "rival_cafe", kind: "competitor" as const, snapshots: [{ date: "2026-12-01", followersCount: 2000, mediaCount: 10 }],
    posts: [post(0), post(1), post(2), post(3, { contentType: "reels", likeCount: 300 }), post(4, { contentType: "reels", likeCount: 250 }), post(5, { contentType: "reels", likeCount: 200 })],
  },
  {
    username: "famous_cafe", kind: "benchmark" as const, snapshots: [{ date: "2026-12-01", followersCount: 50000, mediaCount: 300 }],
    posts: [post(10, { likeCount: 1000 }), post(11, { likeCount: 1100 }), post(12, { contentType: "reels", likeCount: 4000 }), post(13, { likeCount: 900 })],
  },
  { username: "empty", kind: "benchmark" as const, snapshots: [], posts: [] },
];

describe("경쟁 가게·인기 가게 분석", () => {
  const ext = analyzeExternal(inputs, 60);
  it("계정마다 평소 대비 몇 배인지로 비교해서 잘되는 형식을 찾아요", () => {
    expect(ext.best_type).toBe("reels");
    expect(ext.best_hours[0]).toBe("20-22");
    expect(ext.top_hashtags).toContain("라떼");
    expect(ext.accounts.find((a) => a.username === "rival_cafe")).toMatchObject({ kind: "competitor", best_type: "reels", analyzed: true });
    expect(ext.accounts.find((a) => a.username === "empty")?.analyzed).toBe(false);
  });
  it("평소의 2배 이상 반응은 잘된 게시물로 뽑아요", () => {
    expect(ext.hits[0]).toMatchObject({ username: "famous_cafe", type: "reels" });
    expect(ext.hits.every((h) => h.rel >= 2)).toBe(true);
  });
  it("내 게시물이 없으면 기획·점수가 외부 분석을 근거로 써요", () => {
    const insights = { ...buildInsights({ posts: [], now: new Date("2026-12-12T00:00:00Z") }), external: ext };
    const cal = rulePlan({ weekStart: "2026-12-14", nPosts: 3, insights, trends: { forExploration: [], forVerified: [] }, allowedHashtags: ext.top_hashtags, turn: "trend" });
    const verified = cal.posts.filter((p) => p.source === "verified");
    expect(verified[0].type).toBe("reels");
    expect(verified[0].time).toBe("20:30");
    expect(verified[0].basis).toContain("경쟁·인기 가게");
    expect(scorePlanPost(verified[0], insights).score).toBeGreaterThanOrEqual(8);
  });
});
