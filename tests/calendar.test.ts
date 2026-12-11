import { describe, expect, it } from "vitest";
import { MockStore, DEMO_ACCOUNT_ID, resetMockDb } from "@/lib/store/mock";
import { datedRecs, ensureWeeklyPlan, findWeeklyRec, monthGrid, monthWeekStarts, moveWeeklyRec, plansForMonth, scheduleRecs, swapWeeklyRec, type WeeklyRec } from "@/lib/weekly";

const rec = (id: string, format: WeeklyRec["format"]): WeeklyRec => ({ id, kindId: "r_process", format, slot: "trend", reason: "", refs: [] });
const NOW = new Date("2026-12-11T01:00:00Z"); // 12월 11일(금) 오전 10시 KST

describe("달력 날짜", () => {
  it("2026년 12월 칸: 11/29(일)부터 1/2(토)까지, 주는 월요일 시작", () => {
    const g = monthGrid("2026-12");
    expect(g[0]).toBe("2026-11-29");
    expect(g.at(-1)).toBe("2027-01-02");
    expect(g.length).toBe(35);
    expect(monthWeekStarts("2026-12")).toEqual(["2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
  });
  it("형식별 요일: 카드뉴스 화 12시, 릴스 금 19시, 사진 1장 일 11시, 쉬는 날은 피함", () => {
    const out = scheduleRecs([rec("a", "reels"), rec("b", "carousel"), rec("c", "photo")], "2026-12-21");
    expect(out.map((r) => [r.date, r.time])).toEqual([
      ["2026-12-25", "19:00"],
      ["2026-12-22", "12:00"],
      ["2026-12-27", "11:00"],
    ]);
    const closed = scheduleRecs([rec("a", "reels")], "2026-12-21", new Set(["2026-12-25"]));
    expect(closed[0].date).toBe("2026-12-23");
    // 같은 형식 두 개는 다른 날로
    const two = scheduleRecs([rec("a", "reels"), rec("b", "reels")], "2026-12-21");
    expect(new Set(two.map((r) => r.date)).size).toBe(2);
  });
});

describe("체험 모드 달력 흐름", () => {
  it("한 달 계획 미리 잡기 → 겹치지 않는 날짜 → 옮기기 → 바꿔도 날짜 유지", async () => {
    resetMockDb();
    const store = new MockStore();
    const account = (await store.getAccount(DEMO_ACCOUNT_ID))!;
    await store.saveMonthlyInput(account.id, { month: "2026-12", newMenus: [], events: [], closedDays: [25], updatedAt: "" });
    const { plans } = await plansForMonth(account, "2026-12", NOW);
    // 이번 주(12/7)부터 1/2까지: 12/7, 12/14, 12/21, 12/28 네 주
    expect(plans.map((p) => p.weekStart)).toEqual(["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
    expect(plans[0].ahead).toBeUndefined();
    expect(plans.slice(1).every((p) => p.ahead)).toBe(true);
    const all = plans.flatMap(datedRecs);
    expect(all.every((r) => r.draft?.caption)).toBe(true);
    expect(new Set(all.map((r) => r.date)).size).toBe(all.length);
    expect(all.some((r) => r.date === "2026-12-25")).toBe(false);
    // 이웃한 두 주는 종류가 겹치지 않음
    for (let i = 1; i < plans.length; i++) {
      const prev = new Set(plans[i - 1].recs.map((r) => r.kindId));
      expect(plans[i].recs.some((r) => prev.has(r.kindId))).toBe(false);
    }

    const target = plans[1].recs[0];
    expect(await moveWeeklyRec(account, target.id, "2026-12-25", NOW)).toEqual({ ok: false, error: "쉬는 날로는 옮길 수 없어요." });
    expect((await moveWeeklyRec(account, target.id, all[1].date, NOW)).ok).toBe(false);
    expect((await moveWeeklyRec(account, target.id, "2026-12-01", NOW)).ok).toBe(false);
    const free = ["2026-12-16", "2026-12-17", "2026-12-19"].find((d) => !all.some((r) => r.date === d))!;
    expect(await moveWeeklyRec(account, target.id, free, NOW)).toEqual({ ok: true });
    const swapped = await swapWeeklyRec(account, plans[1].weekStart, target.id);
    expect(swapped!.recs[0].date).toBe(free);
    expect(swapped!.ahead).toBe(true);

    // 그 주가 오면: 종류·날짜는 그대로, 미리 잡은 표시만 사라짐
    const later = await ensureWeeklyPlan(account, new Date("2026-12-14T01:00:00Z"));
    expect(later.ahead).toBeUndefined();
    expect(later.recs.map((r) => [r.kindId, r.date])).toEqual(swapped!.recs.map((r) => [r.kindId, r.date]));
  });
});

describe("체험 모드: 다른 서버가 받아 메모리가 비어도", () => {
  it("같은 추천을 다시 만들어 찾고, 바꾼 추천도 되살림", async () => {
    resetMockDb();
    const store = new MockStore();
    const account = (await store.getAccount(DEMO_ACCOUNT_ID))!;
    const { plans } = await plansForMonth(account, "2026-12", NOW);
    const later = plans[2].recs[1];
    const swapped = (await swapWeeklyRec(account, plans[1].weekStart, plans[1].recs[0].id))!.recs[0];

    resetMockDb(); // 새 서버
    const again = await findWeeklyRec(account, later.id, NOW);
    expect(again?.rec.kindId).toBe(later.kindId);
    expect(again?.rec.date).toBe(later.date);

    resetMockDb();
    const back = await findWeeklyRec(account, swapped.id, NOW);
    expect(back?.rec.kindId).toBe(swapped.kindId);
    expect(back?.rec.format).toBe(swapped.format);
    expect(back?.rec.draft?.caption).toBeTruthy();
    expect(await findWeeklyRec(account, "2026-12-14-9", NOW)).toBeNull();
  });
});
