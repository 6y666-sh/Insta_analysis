import { addDays, kstDate } from "../dates";

/** YYYY-MM 기준 달 계산 (모두 한국 시간) */
export function monthOf(date: Date): string {
  return kstDate(date).slice(0, 7);
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

/** 지금 기준 지난달 — 월간 리포트가 다루는 달 */
export function lastCompletedMonth(now: Date): string {
  return shiftMonth(monthOf(now), -1);
}

export function firstDay(month: string): string {
  return `${month}-01`;
}

export function lastDay(month: string): string {
  return addDays(firstDay(shiftMonth(month, 1)), -1);
}

export function daysOf(month: string): string[] {
  const out: string[] = [];
  for (let d = firstDay(month); d <= lastDay(month); d = addDays(d, 1)) out.push(d);
  return out;
}

export function inMonth(iso: string, month: string): boolean {
  return kstDate(new Date(iso)).slice(0, 7) === month;
}

export function monthLabel(month: string): string {
  return `${Number(month.slice(5, 7))}월`;
}

export function isValidMonth(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

const DOW = ["일", "월", "화", "수", "목", "금", "토"];

export function dowOf(day: string): string {
  return DOW[new Date(`${day}T00:00:00Z`).getUTCDay()];
}

/** "12/5(금)" */
export function shortDay(day: string): string {
  return `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}(${dowOf(day)})`;
}
