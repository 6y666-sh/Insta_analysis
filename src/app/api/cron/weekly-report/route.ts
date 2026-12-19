import { NextResponse } from "next/server";
import { isMockMode } from "@/lib/config";
import { getStore } from "@/lib/store";
import { generateWeeklyReport } from "@/lib/report";
import { lastCompletedWeekStart } from "@/lib/dates";
import { withJobLog } from "@/lib/ops/job";
import { isAuthorizedCron } from "../auth";

export const maxDuration = 300;

/** 매주 월요일 오전 7시(KST): 지난주 리포트 + AI 제안 생성 → 8시 전에 플랫폼에 올라감 */
export const GET = withJobLog("weekly-report", async (req) => {
  if (!isAuthorizedCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (isMockMode()) return NextResponse.json({ skipped: "mock mode" });
  const store = getStore();
  const weekStart = lastCompletedWeekStart(new Date());
  let done = 0;
  for (const id of await store.listAccountIds()) {
    const account = await store.getAccount(id);
    if (!account) continue;
    try {
      await generateWeeklyReport(account, weekStart);
      done++;
    } catch (e) {
      console.error("리포트 생성 실패", id, e);
    }
  }
  return NextResponse.json({ weekStart, done });
});
