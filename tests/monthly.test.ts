import { describe, expect, it } from "vitest";
import { MockStore, DEMO_ACCOUNT_ID, resetMockDb } from "@/lib/store/mock";
import { createDrafts, ensureLatestMonthlyReport } from "@/lib/monthly";
import { findGrowthEvents } from "@/lib/monthly/analyze";
import { lastCompletedMonth, lastDay, shiftMonth } from "@/lib/monthly/months";
import { pickDates, typeSequence } from "@/lib/monthly/plan";
import { ruleDraft } from "@/lib/monthly/draft";
import type { ContentPlanItem } from "@/lib/monthly/types";
import type { Post } from "@/lib/types";

const post = (id: string, iso: string): Post => ({
  id,
  ownerUsername: "me",
  caption: `${id} 첫 줄\n#태그`,
  timestamp: iso,
  contentType: "reels",
  likeCount: 10,
  commentsCount: 1,
  viewCount: null,
  permalink: `https://www.instagram.com/p/${id}/`,
});

describe("달 계산", () => {
  it("지난달·다음 달·말일", () => {
    expect(lastCompletedMonth(new Date("2026-12-09T03:00:00Z"))).toBe("2026-11");
    expect(lastCompletedMonth(new Date("2026-01-01T01:00:00Z"))).toBe("2025-12"); // KST 1월 1일 10시
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(lastDay("2028-02")).toBe("2028-02-29");
  });
});

describe("팔로워를 늘린 게시물", () => {
  it("올린 다음 날 평소보다 크게 늘어난 게시물만 고른다", () => {
    const snaps = Array.from({ length: 30 }, (_, i) => {
      const day = `2026-11-${String(i + 1).padStart(2, "0")}`;
      // 평소 하루 +2, 14일 게시물 다음 날(15일) +40
      return { date: day, followersCount: 1000 + i * 2 + (i >= 14 ? 38 : 0) };
    });
    const posts = [post("big", "2026-11-14T10:00:00Z"), post("small", "2026-11-20T10:00:00Z")];
    const ev = findGrowthEvents(posts, snaps, "2026-11");
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ postId: "big", date: "2026-11-14", gain: 40 });
    expect(ev[0].permalink).toContain("/p/big/");
  });
});

describe("제안 목록", () => {
  it("날짜는 그 달 안에서 겹치지 않게 고르게", () => {
    const d = pickDates("2026-12", ["금"], 12);
    expect(d).toHaveLength(12);
    expect(new Set(d).size).toBe(12);
    expect(d.every((x) => x.startsWith("2026-12"))).toBe(true);
  });
  it("가장 잘 된 형식이 절반, 사진 1장은 적게", () => {
    const t = typeSequence("reels", 12);
    expect(t.filter((x) => x === "reels")).toHaveLength(6);
    expect(t.filter((x) => x === "photo").length).toBeLessThanOrEqual(2);
  });
});

describe("게시물 초안 (규칙 기반)", () => {
  const ctx = { category: "cafe" as const, storeName: "데모 카페", myTags: ["소금빵", "동네카페"], myFirstLines: [] };
  const item: ContentPlanItem = { id: "p1", date: "2026-12-05", time: "19:00", contentType: "reels", topic: "대표 메뉴 만드는 과정", goal: "새 손님 끌기", reason: "", ref: null };
  it("릴스는 대본과 촬영 목록이 있다", () => {
    const d = ruleDraft(item, ctx);
    expect(d.reelScript?.length).toBeGreaterThanOrEqual(4);
    expect(d.slides).toBeNull();
    expect(d.hashtags).toContain("소금빵");
    expect(d.caption.length).toBeGreaterThan(10);
  });
  it("넘겨 보는 사진은 장별 구성이 있다", () => {
    const d = ruleDraft({ ...item, contentType: "carousel" }, ctx);
    expect(d.slides?.length).toBe(5);
    expect(d.reelScript).toBeNull();
  });
  it("참고 게시물이 있으면 베끼기 검사를 한다", () => {
    const d = ruleDraft({ ...item, ref: { label: "경쟁", permalink: "https://x", caption: "완전히 다른 원문 문장입니다" } }, ctx);
    expect(d.copyNote).toContain("통과");
  });
});

describe("목업 모드 월간 리포트", () => {
  it("분석 + 제안 12개를 만들고, 제안으로 게시물을 만든다", async () => {
    resetMockDb();
    const store = new MockStore();
    const account = (await store.getAccount(DEMO_ACCOUNT_ID))!;
    await ensureLatestMonthlyReport(account);
    const month = lastCompletedMonth(new Date());
    const report = (await store.getMonthlyReport(account.id, month))!;
    expect(report.data.rows).toHaveLength(4);
    expect(report.data.plan).toHaveLength(12);
    expect(report.data.planSource).toBe("rule");
    expect(report.data.plan.every((p) => p.date.startsWith(shiftMonth(month, 1)))).toBe(true);
    expect(report.data.followerSeries.length).toBeGreaterThan(20);

    const one = await createDrafts(account, month, ["p1"]);
    expect(Object.keys(one)).toEqual(["p1"]);
    const all = await createDrafts(account, month);
    expect(Object.keys(all)).toHaveLength(12);
    expect((await store.getMonthlyReport(account.id, month))!.data.drafts.p12).toBeDefined();
  });
});
