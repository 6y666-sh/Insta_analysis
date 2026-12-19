import { NextResponse } from "next/server";
import { isMockMode } from "@/lib/config";
import { getStore } from "@/lib/store";
import { generateMonthlyReport, lastCompletedMonth } from "@/lib/monthly";
import { withJobLog } from "@/lib/ops/job";
import { isAuthorizedCron } from "../auth";
import { getPlan } from "@/lib/billing";

export const maxDuration = 300;

/** 매달 1일 오전 9시(KST): 지난달 분석 + 다음 달 제안 콘텐츠 목록 생성. 게시물 초안은 마케터가 버튼을 누를 때 만듭니다 */
export const GET = withJobLog("monthly-report", async (req) => {
  if (!isAuthorizedCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (isMockMode()) return NextResponse.json({ skipped: "mock mode" });
  const store = getStore();
  const month = lastCompletedMonth(new Date());
  let done = 0;
  for (const id of await store.listAccountIds()) {
    const account = await store.getAccount(id);
    if (!account) continue;
    // 월간 리포트는 프로 요금제부터 (AI 비용)
    if (!(await getPlan(account.id)).plan.monthlyReport) continue;
    try {
      await generateMonthlyReport(account, month);
      done++;
    } catch (e) {
      console.error("월간 리포트 생성 실패", id, e);
    }
  }
  return NextResponse.json({ month, done });
});
