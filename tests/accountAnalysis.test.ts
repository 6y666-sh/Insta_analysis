import { describe, expect, it } from "vitest";
import { analyzeAccount, captionBucketIndex, captionLength, timeSlotIndex, weekdayIndex } from "@/lib/accountAnalysis";
import type { Post } from "@/lib/types";

const NOW = new Date("2026-12-11T03:00:00Z"); // 12월 11일(금) 12시 KST

function post(id: string, kstIso: string, o: Partial<Post> = {}): Post {
  return {
    id,
    ownerUsername: "shop",
    caption: "",
    timestamp: new Date(kstIso + "+09:00").toISOString(),
    contentType: "photo",
    likeCount: 10,
    commentsCount: 0,
    viewCount: null,
    permalink: "https://www.instagram.com/p/x/",
    ...o,
  };
}

describe("계정 분석", () => {
  it("요일·시간대는 한국 시간 기준", () => {
    expect(weekdayIndex(new Date("2026-12-07T09:00:00+09:00").toISOString())).toBe(0); // 월
    expect(weekdayIndex(new Date("2026-12-13T23:30:00+09:00").toISOString())).toBe(6); // 일
    expect(timeSlotIndex(new Date("2026-12-07T08:00:00+09:00").toISOString())).toBe(0); // 아침
    expect(timeSlotIndex(new Date("2026-12-07T19:00:00+09:00").toISOString())).toBe(3); // 저녁
    expect(timeSlotIndex(new Date("2026-12-07T02:00:00+09:00").toISOString())).toBe(4); // 밤
  });

  it("캡션 길이는 해시태그를 빼고 셈", () => {
    expect(captionLength("딸기 라떼 출시 #카페 #딸기")).toBe(8);
    expect(captionBucketIndex("짧은 글")).toBe(0);
    expect(captionBucketIndex("가".repeat(120))).toBe(1);
    expect(captionBucketIndex("가".repeat(250))).toBe(2);
  });

  it("평균·100명 중 반응·잘된 게시물·가장 좋은 요일", () => {
    const posts = [
      post("a", "2026-12-07T09:00:00", { likeCount: 50, commentsCount: 10, contentType: "reels", viewCount: 3000, caption: "#a #b" }), // 월 아침, 6명
      post("b", "2026-11-30T09:00:00", { likeCount: 30, commentsCount: 10, contentType: "reels", viewCount: 1000, caption: "#a" }), // 월 아침, 4명
      post("c", "2026-12-09T19:00:00", { likeCount: 10 }), // 수 저녁, 1명
      post("d", "2026-12-02T19:00:00", { likeCount: 10 }), // 수 저녁, 1명
      post("e", "2026-10-01T12:00:00", { likeCount: 20 }), // 4주 밖
    ];
    const a = analyzeAccount({
      posts,
      snapshots: [
        { date: "2026-11-20", followersCount: 950, mediaCount: 10 },
        { date: "2026-12-11", followersCount: 1000, mediaCount: 14 },
      ],
      followers: 1000,
      now: NOW,
    });
    expect(a.postsAnalyzed).toBe(5);
    expect(a.postsPerWeek).toBe(1); // 최근 28일 4개
    expect(a.followerDelta30).toBe(50);
    expect(a.avgLikes).toBe(24);
    expect(a.per100).toBeCloseTo((6 + 4 + 1 + 1 + 2) / 5);
    expect(a.avgReelViews).toBe(2000);
    expect(a.topPosts[0].id).toBe("a");
    expect(a.topPosts[0].per100).toBeCloseTo(6);
    expect(a.bestWeekday?.label).toBe("월");
    expect(a.bestTimeSlot?.label).toBe("아침 6~11시");
    expect(a.frequentTags[0]).toMatchObject({ tag: "a", uses: 2 });
    expect(a.mainType).toBe("photo");
  });

  it("게시물이 없으면 비어 있는 값", () => {
    const a = analyzeAccount({ posts: [], snapshots: [], followers: 0, now: NOW });
    expect(a.postsAnalyzed).toBe(0);
    expect(a.per100).toBeNull();
    expect(a.bestWeekday).toBeNull();
    expect(a.followerDelta30).toBeNull();
    expect(a.topPosts).toEqual([]);
  });
});
