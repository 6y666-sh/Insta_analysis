const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Date → KST 기준 YYYY-MM-DD */
export function kstDate(date: Date): string {
  return new Date(date.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** YYYY-MM-DD(KST)의 자정 → UTC Date */
export function kstMidnight(day: string): Date {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() - KST_OFFSET_MS);
}

export function addDays(day: string, n: number): string {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + n * DAY_MS).toISOString().slice(0, 10);
}

/** 해당 날짜가 속한 주의 월요일 (KST) */
export function weekStartOf(date: Date): string {
  const day = kstDate(date);
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0=일
  const diff = dow === 0 ? -6 : 1 - dow;
  return addDays(day, diff);
}

/** 지금 기준 "지난주" 월요일 — 월요일 리포트가 다루는 주 */
export function lastCompletedWeekStart(now: Date): string {
  return addDays(weekStartOf(now), -7);
}

/** 게시 시각이 [weekStart, weekStart+7일) 안인지 (KST) */
export function inWeek(iso: string, weekStart: string): boolean {
  const t = new Date(iso).getTime();
  return t >= kstMidnight(weekStart).getTime() && t < kstMidnight(addDays(weekStart, 7)).getTime();
}

const DOW = ["일", "월", "화", "수", "목", "금", "토"];

export function kstParts(iso: string): { dow: string; hour: number } {
  const d = new Date(new Date(iso).getTime() + KST_OFFSET_MS);
  return { dow: DOW[d.getUTCDay()], hour: d.getUTCHours() };
}

export function formatWeekRange(weekStart: string): string {
  const fmt = (day: string) => {
    const [, m, d] = day.split("-").map(Number);
    return `${m}월 ${d}일`;
  };
  return `${fmt(weekStart)} ~ ${fmt(addDays(weekStart, 6))}`;
}

export function formatKstDateTime(iso: string): string {
  const d = new Date(new Date(iso).getTime() + KST_OFFSET_MS);
  const { dow, hour } = kstParts(iso);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${dow}) ${hour}시`;
}
