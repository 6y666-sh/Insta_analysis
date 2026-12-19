import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { runWeeklyAutomation } from "@/lib/automation/pipeline";
import { withJobLog } from "@/lib/ops/job";
import { isAuthorizedCron } from "../auth";

export const maxDuration = 300;

/** 매주: 분석 → 인사이트 → 기획(70/20/10) → 초안 → 검사 → 승인 카드. 발행은 하지 않아요 */
export const GET = withJobLog("automation-plan", async (req) => {
  if (!isAuthorizedCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const store = getStore();
  const accountId = process.env.AUTOMATION_ACCOUNT_ID || (await store.listAccountIds())[0];
  const account = accountId ? await store.getAccount(accountId) : null;
  if (!account) return NextResponse.json({ skipped: "연결된 계정 없음" });
  const n = Number(process.env.AUTOMATION_POSTS_PER_WEEK ?? 3);
  return NextResponse.json(await runWeeklyAutomation(account, { nPosts: Number.isFinite(n) && n > 0 ? n : 3 }));
});
