import { describe, expect, it, vi } from "vitest";
import { agoText, isStale, refreshTargets, type RefreshTarget } from "@/lib/refresh";
import { GraphError } from "@/lib/instagram/graph";
import type { Profile } from "@/lib/types";

const NOW = new Date("2026-12-11T06:00:00Z");
const profile = (u: string): Profile => ({ igUserId: "1", username: u, name: u, profilePictureUrl: null, followersCount: 100, mediaCount: 1 });

function target(key: string, refreshedAt: string | null, log: string[] = []): RefreshTarget {
  return {
    key,
    username: key,
    refreshedAt,
    firstTime: refreshedAt === null,
    save: async () => void log.push(`save:${key}`),
    markUnavailable: async (m) => void log.push(`unavailable:${key}:${m.slice(0, 4)}`),
    markActive: async () => void log.push(`active:${key}`),
    wasUnavailable: false,
  };
}

describe("화면 열 때 갱신", () => {
  it("1시간 지난 것만 오래된 것으로", () => {
    expect(isStale(null, NOW)).toBe(true);
    expect(isStale("2026-12-11T05:30:00Z", NOW)).toBe(false);
    expect(isStale("2026-12-11T05:00:00Z", NOW)).toBe(true);
  });

  it("오래된 가게만, 처음이면 100개 아니면 30개", async () => {
    const log: string[] = [];
    const discover = vi.fn(async (u: string, n: number) => {
      log.push(`get:${u}:${n}`);
      return { profile: profile(u), posts: [] };
    });
    const r = await refreshTargets([target("fresh", "2026-12-11T05:50:00Z", log), target("old", "2026-12-11T01:00:00Z", log), target("new", null, log)], discover, NOW);
    expect(r.refreshed.sort()).toEqual(["new", "old"]);
    expect(log).toContain("get:new:100");
    expect(log).toContain("get:old:30");
    expect(log.some((l) => l.includes("fresh"))).toBe(false);
  });

  it("동시에 최대 3곳, 화면당 최대 개수 제한", async () => {
    let running = 0;
    let peak = 0;
    const discover = async (u: string) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return { profile: profile(u), posts: [] };
    };
    const targets = Array.from({ length: 30 }, (_, i) => target(`t${i}`, null));
    const r = await refreshTargets(targets, discover, NOW, { max: 20 });
    expect(peak).toBe(3);
    expect(r.refreshed).toHaveLength(20);
  });

  it("호출 한도에 걸리면 멈추고 나머지는 다음에, 가게는 그대로", async () => {
    const log: string[] = [];
    const discover = async (u: string) => {
      if (u === "t1") throw new GraphError("limit", 4, null);
      return { profile: profile(u), posts: [] };
    };
    const targets = Array.from({ length: 6 }, (_, i) => target(`t${i}`, `2026-12-10T0${i}:00:00Z`, log));
    const r = await refreshTargets(targets, discover, NOW, { concurrency: 1 });
    expect(r.refreshed).toEqual(["t0"]);
    expect(r.deferred).toEqual(["t1", "t2", "t3", "t4", "t5"]);
    expect(log.some((l) => l.startsWith("unavailable"))).toBe(false);
  });

  it("비즈니스 계정이 아니면 분석 불가로, 시간 초과는 기존 값 유지", async () => {
    const log: string[] = [];
    const discover = async (u: string) => {
      if (u === "personal") throw new GraphError("not business", 110, 2207013);
      return new Promise<never>(() => {}); // 응답 없음
    };
    const r = await refreshTargets([target("personal", null, log), target("slow", null, log)], discover, NOW, { timeoutMs: 20 });
    expect(r.failed.sort()).toEqual(["personal", "slow"]);
    expect(log).toEqual(["unavailable:personal:이 계정"]);
  });

  it("몇 분 전 표시", () => {
    expect(agoText(null, NOW)).toBe("아직 안 가져옴");
    expect(agoText("2026-12-11T05:48:00Z", NOW)).toBe("12분 전");
    expect(agoText("2026-12-11T03:00:00Z", NOW)).toBe("3시간 전");
  });
});
