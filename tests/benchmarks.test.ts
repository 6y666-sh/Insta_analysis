import { describe, expect, it } from "vitest";
import { computeMyStats, computePatterns, rankByPostHits } from "@/lib/benchmarks/patterns";
import { ruleStrategy } from "@/lib/benchmarks/strategy";
import { getOrCreateStrategy, loadBenchmarkPatterns } from "@/lib/benchmarks";
import { DEMO_ACCOUNT_ID, MockStore, resetMockDb } from "@/lib/store/mock";
import type { Benchmark, MyPost, Post } from "@/lib/types";

const bm = (username: string): Benchmark => ({ id: username, category: "cafe", username, name: null, note: null, status: "active", statusMessage: null });
const post = (o: Partial<Post>): Post => ({
  id: Math.random().toString(36),
  ownerUsername: "a",
  caption: "",
  timestamp: "2026-12-04T10:00:00Z", // 금 19시 KST
  contentType: "photo",
  likeCount: 10,
  commentsCount: 0,
  viewCount: null,
  permalink: "",
  ...o,
});

describe("업종별 패턴", () => {
  const snaps = [{ date: "2026-11-10", followersCount: 900, mediaCount: 1 }, { date: "2026-12-09", followersCount: 1000, mediaCount: 1 }];
  const reels = Array.from({ length: 4 }, () => post({ contentType: "reels", likeCount: 80, caption: "신메뉴 드셔 보셨나요?\n저장해 두세요 #딸기라떼 #망원동카페" }));
  const photos = Array.from({ length: 4 }, () => post({ contentType: "photo", likeCount: 10, caption: "오늘의 커피\n#딸기라떼 #망원동카페", timestamp: "2026-12-01T00:00:00Z" }));
  const p = computePatterns([{ benchmark: bm("a"), snapshots: snaps, posts: [...reels, ...photos] }], 28);

  it("빈도·유형·성장률", () => {
    expect(p.postsPerWeek).toBeCloseTo(2);
    expect(p.bestType).toBe("reels");
    expect(p.accounts[0].followerGrowthPct).toBeCloseTo(11.11, 1);
  });

  it("상위 게시물의 첫 줄 방식과 행동 유도", () => {
    expect(p.bestHook).toBe("question");
    expect(p.ctaShareTop).toBe(1);
    expect(p.ctaShareAll).toBe(0.5);
  });

  it("동네 이름 태그는 뺀다", () => {
    expect(p.topTags.map((t) => t.tag)).toEqual(["딸기라떼"]);
  });

  it("시간대", () => {
    expect(p.bestSlots[0].label).toBe("금요일 저녁");
  });

  it("규칙 기반 전략: 빈도·유형 차이를 짚는다", () => {
    const mine: MyPost[] = [{ ...post({ ownerUsername: "me" }), reach: 1, views: 1, saved: 0, shares: 0 }];
    const me = computeMyStats(mine, 500, 28);
    const s = ruleStrategy(p, me, "cafe", "2026-12-07");
    expect(s.strategies.map((x) => x.title).join(" ")).toContain("릴스");
    expect(s.strategies.length).toBeGreaterThanOrEqual(3);
    expect(s.weeklyPlan.length).toBeGreaterThanOrEqual(2);
    expect(s.weeklyPlan.map((x) => x.day)).toContain("금요일");
    expect(s.weeklyPlan[0].day).toBe("화요일"); // 요일 순서대로
  });
});

describe("목업 모드", () => {
  it("업종별 예시 계정은 가상 계정임이 드러난다", async () => {
    resetMockDb();
    const list = await new MockStore().listBenchmarks();
    expect(list).toHaveLength(12);
    for (const b of list) {
      expect(b.username).toMatch(/^example_/);
      expect(b.name).toContain("가상");
    }
  });

  it("전략은 주 1회 만들어 저장한다", async () => {
    resetMockDb();
    const store = new MockStore();
    const account = (await store.getAccount(DEMO_ACCOUNT_ID))!;
    expect(await getOrCreateStrategy(account, "nail", { create: false })).toBeNull();
    const s = await getOrCreateStrategy(account, "nail", { create: true });
    expect(s?.category).toBe("nail");
    expect(await getOrCreateStrategy(account, "nail", { create: false })).toEqual(s);
    expect((await loadBenchmarkPatterns("beauty")).accounts).toHaveLength(4);
  });
});

describe("게시물 반응 순위", () => {
  const snaps = (f: number) => [{ date: "2026-12-09", followersCount: f, mediaCount: 1 }];
  const posts = (owner: string, likes: number[]) => likes.map((l) => post({ ownerUsername: owner, likeCount: l }));

  it("팔로워가 적어도 게시물이 터진 계정이 위로 온다", () => {
    const ranks = rankByPostHits([
      { benchmark: bm("big"), snapshots: snaps(100000), posts: posts("big", [500, 520, 480, 510]) },
      { benchmark: bm("small"), snapshots: snaps(800), posts: posts("small", [20, 25, 3000, 22]) },
    ]);
    expect(ranks.map((r) => r.benchmark.username)).toEqual(["small", "big"]);
    expect(ranks[0].bestPost?.reactions).toBe(3000);
    expect(ranks[0].hitPosts).toBe(1);
    expect(ranks[0].bestVsUsual).toBeCloseTo(3000 / 23.5);
    expect(ranks[1].hitPosts).toBe(0);
  });

  it("게시물이 없거나 너무 적으면 배수를 계산하지 않는다", () => {
    const ranks = rankByPostHits([
      { benchmark: bm("none"), snapshots: snaps(10), posts: [] },
      { benchmark: bm("few"), snapshots: snaps(10), posts: posts("few", [100, 5]) },
    ]);
    expect(ranks.map((r) => r.benchmark.username)).toEqual(["few"]);
    expect(ranks[0].bestVsUsual).toBeNull();
    expect(ranks[0].hitPosts).toBe(0);
  });
});
