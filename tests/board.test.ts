import { describe, expect, it } from "vitest";
import { DEFAULT_BAND, inBand, loadBoard, loadBenchmarkDetail, parseBand } from "@/lib/benchmarks/board";
import { DEMO_ACCOUNT_ID, MockStore, resetMockDb } from "@/lib/store/mock";

describe("업종별 잘된 가게 + 인기 가게 숨기기", () => {
  it("팔로워 구간", () => {
    expect(DEFAULT_BAND).toBe("under50k");
    expect(inBand(49999, "under50k")).toBe(true);
    expect(inBand(50000, "under50k")).toBe(false);
    expect(inBand(10000, "under10k")).toBe(true);
    expect(inBand(10001, "under10k")).toBe(false);
    expect(inBand(10001, "10k-50k")).toBe(true);
    expect(inBand(120000, "over50k")).toBe(true);
    expect(inBand(120000, "all")).toBe(true);
  });

  it("수집 전(팔로워 모름)은 전체·기본 구간에서만 보임", () => {
    expect(inBand(null, "all")).toBe(true);
    expect(inBand(null, "under50k")).toBe(true);
    expect(inBand(null, "over50k")).toBe(false);
    expect(inBand(null, "under10k")).toBe(false);
  });

  it("이상한 값은 기본 구간으로", () => {
    expect(parseBand("zzz")).toBe("under50k");
    expect(parseBand(undefined)).toBe("under50k");
    expect(parseBand("over50k")).toBe("over50k");
  });

  it("업종 가게를 팔로워 많은 순으로, 수집 안 되는 가게는 빼고", async () => {
    resetMockDb();
    const store = new MockStore();
    const account = (await store.getAccount(DEMO_ACCOUNT_ID))!;
    const before = await loadBoard(account, "cafe");
    expect(before).toHaveLength(4);
    expect(before.every((r) => r.analysis !== null)).toBe(true);
    const f = before.map((r) => r.followers!);
    expect([...f].sort((a, b) => b - a)).toEqual(f);
    // 체험용 가게 중 하나는 5만 명 이상이라 기본 구간에서 숨겨짐
    expect(before.filter((r) => !inBand(r.followers, "under50k")).length).toBeGreaterThan(0);

    await store.setBenchmarkStatus(before[0].benchmark.id, "unavailable", "개인 계정");
    expect(await loadBoard(account, "cafe")).toHaveLength(3);
  });

  it("상세: 최근 게시물 최대 100개", async () => {
    resetMockDb();
    const [b] = await new MockStore().listBenchmarks("nail");
    const d = (await loadBenchmarkDetail(b.id))!;
    expect(d.benchmark.username).toBe(b.username);
    expect(d.posts.length).toBeGreaterThan(0);
    expect(d.posts.length).toBeLessThanOrEqual(100);
    expect(d.followers).toBeGreaterThan(0);
    expect(await loadBenchmarkDetail("없는-id")).toBeNull();
  });
});
