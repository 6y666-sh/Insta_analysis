import { describe, expect, it } from "vitest";
import { bestHashtags, contentTypeStats, extractHashtags, followerChange, hashtagStats, rankPosts, topPosts, weeklyPostCounts } from "@/lib/analytics";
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

describe("rankPosts: 인기 게시물 두 가지 기준", () => {
  // 큰 계정: 평소 1000 안팎, 작은 계정: 평소 50인데 한 글이 300
  const posts = [
    post({ id: "b1", ownerUsername: "big", likeCount: 1000 }),
    post({ id: "b2", ownerUsername: "big", likeCount: 1100 }),
    post({ id: "b3", ownerUsername: "big", likeCount: 900 }),
    post({ id: "s1", ownerUsername: "small", likeCount: 30 }),
    post({ id: "s2", ownerUsername: "small", likeCount: 30 }),
    post({ id: "s3", ownerUsername: "small", likeCount: 300 }),
    post({ id: "t1", ownerUsername: "tiny", likeCount: 500 }),
  ];
  const followers = { big: 100000, small: 2000, tiny: 500 };

  it("많이 반응한 글: 좋아요+댓글 합계 순이라 큰 계정이 앞에", () => {
    const top = rankPosts(posts, followers, "reach", 3);
    expect(top.map((p) => p.id)).toEqual(["b2", "b1", "b3"]);
  });

  it("평소보다 잘된 글: 계정 평균 대비 배수 순, 글이 3개 미만인 계정은 빠짐", () => {
    const top = rankPosts(posts, followers, "lift", 10);
    expect(top[0].id).toBe("s3");
    expect(top[0].lift).toBeCloseTo(300 / 120);
    expect(top.some((p) => p.ownerUsername === "tiny")).toBe(false);
  });
});
