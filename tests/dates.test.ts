import { describe, expect, it } from "vitest";
import { addDays, inWeek, kstDate, lastCompletedWeekStart, weekStartOf } from "@/lib/dates";

describe("KST 날짜", () => {
  it("UTC 15시 이후는 KST 다음 날", () => {
    expect(kstDate(new Date("2026-12-08T14:59:00Z"))).toBe("2026-12-08");
    expect(kstDate(new Date("2026-12-08T15:00:00Z"))).toBe("2026-12-09");
  });

  it("주 시작은 월요일", () => {
    // 2026-12-09(수) KST
    expect(weekStartOf(new Date("2026-12-09T03:00:00Z"))).toBe("2026-12-07");
    // 일요일 밤 KST는 같은 주
    expect(weekStartOf(new Date("2026-12-13T14:00:00Z"))).toBe("2026-12-07");
    // 월요일 0시 KST(일요일 15시 UTC)는 새 주
    expect(weekStartOf(new Date("2026-12-13T15:00:00Z"))).toBe("2026-12-14");
  });

  it("월요일 리포트는 지난주를 다룬다", () => {
    expect(lastCompletedWeekStart(new Date("2026-12-14T00:00:00Z"))).toBe("2026-12-07");
  });

  it("inWeek는 KST 경계를 따른다", () => {
    expect(inWeek("2026-12-06T15:00:00Z", "2026-12-07")).toBe(true); // 월 0시 KST
    expect(inWeek("2026-12-06T14:59:00Z", "2026-12-07")).toBe(false);
    expect(inWeek("2026-12-13T14:59:00Z", "2026-12-07")).toBe(true); // 일 23:59 KST
  });

  it("addDays", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
