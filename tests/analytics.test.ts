import { describe, expect, it } from "vitest";
import { bestHashtags, contentTypeStats, extractHashtags, followerChange, hashtagStats, topPosts, weeklyPostCounts } from "@/lib/analytics";
import type { Post } from "@/lib/types";

const post = (o: Partial<Post>): Post => ({
  id: Math.random().toString(36),
  ownerUsername: "a",
  caption: "",
  timestamp: "2026-12-08T03:00:00Z",
  contentType: "photo",
  likeCount: 0,
  commentsCount: 0,
  viewCount: null,
  permalink: "",
  ...o,
});

describe("분석", () => {
  it("해시태그 추출: 한글·중복·대소문자", () => {
    expect(extractHashtags("신메뉴 #딸기라떼 #Cafe #cafe #망원동_카페")).toEqual(["딸기라떼", "cafe", "망원동_카페"]);
  });

  it("인기 게시물은 팔로워 대비 참여율 순", () => {
    const posts = [post({ ownerUsername: "big", likeCount: 100 }), post({ ownerUsername: "small", likeCount: 50 })];
    const top = topPosts(posts, { big: 10000, small: 1000 }, 10);
    expect(top[0].ownerUsername).toBe("small");
    expect(top[0].engagementRate).toBeCloseTo(0.05);
  });

  it("콘텐츠 유형별 평균", () => {
    const posts = [post({ contentType: "reels", likeCount: 90, commentsCount: 10 }), post({ contentType: "photo", likeCount: 10 })];
    const stats = contentTypeStats(posts, { a: 1000 });
    expect(stats.find((s) => s.contentType === "reels")!.avgEngagementRate).toBeCloseTo(0.1);
    expect(stats.find((s) => s.contentType === "carousel")!.avgEngagementRate).toBeNull();
    expect(stats.find((s) => s.contentType === "photo")!.share).toBe(0.5);
  });

  it("반응 좋은 태그는 2회 이상 쓰인 것만", () => {
    const posts = [post({ caption: "#a #b", likeCount: 10 }), post({ caption: "#a", likeCount: 30 }), post({ caption: "#c", likeCount: 999 })];
    const best = bestHashtags(hashtagStats(posts, { a: 100 }));
    expect(best.map((t) => t.tag)).toEqual(["a"]);
  });

  it("주간 업로드 수", () => {
    const posts = [post({ timestamp: "2026-11-30T01:00:00Z" }), post({ timestamp: "2026-12-01T01:00:00Z" }), post({ timestamp: "2026-11-24T01:00:00Z" })];
    expect(weeklyPostCounts(posts, "2026-12-07", 2)).toEqual([
      { weekStart: "2026-11-23", count: 1 },
      { weekStart: "2026-11-30", count: 2 },
    ]);
  });

  it("팔로워 증감", () => {
    const snaps = [
      { date: "2026-12-01", followersCount: 100, mediaCount: 1 },
      { date: "2026-12-05", followersCount: 120, mediaCount: 1 },
      { date: "2026-12-09", followersCount: 150, mediaCount: 1 },
    ];
    expect(followerChange(snaps, "2026-12-01", "2026-12-06")).toEqual({ start: 100, end: 120, delta: 20 });
    expect(followerChange(snaps, "2027-01-01", "2027-01-02").delta).toBeNull();
  });
});
