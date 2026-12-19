import { NextResponse } from "next/server";
import { isMockMode } from "@/lib/config";
import { getStore } from "@/lib/store";
import { ensureWeeklyPlan } from "@/lib/weekly";
import { withJobLog } from "@/lib/ops/job";
import { isAuthorizedCron } from "../auth";

export const maxDuration = 300;

/** 매주 월요일 새벽 6시(KST): 사장님마다 이번 주 추천 3개 + 초안 만들기 */
export const GET = withJobLog("weekly-plans", async (req) => {
  if (!isAuthorizedCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (isMockMode()) return NextResponse.json({ skipped: "mock mode" });
  const store = getStore();
  let done = 0;
  for (const id of await store.listAccountIds()) {
    const account = await store.getAccount(id);
    if (!account) continue;
    try {
      await ensureWeeklyPlan(account);
      done++;
    } catch (e) {
      console.error("이번 주 추천 만들기 실패", id, e);
    }
  }
  return NextResponse.json({ done });
});
