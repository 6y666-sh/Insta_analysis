import { NextResponse } from "next/server";
import { publishDueNow } from "@/lib/automation/scheduler";
import { withJobLog } from "@/lib/ops/job";
import { isAuthorizedCron } from "../auth";

export const maxDuration = 300;

/**
 * 예약 발행 스케줄러 (외부에서 10~30분마다 호출할 때).
 * 앱 서버가 켜져 있으면 자동 예약 타이머(instrumentation)가 1분마다 같은 일을 해요.
 * 승인된 카드만, 예약 시각이 지난 것만 발행해요. 멈춤 파일이 있으면 아무것도 하지 않아요.
 * 발행 계정은 AUTOMATION_ACCOUNT_ID (비우면 첫 연결 계정)
 */
export const GET = withJobLog("publish", async (req) => {
  if (!isAuthorizedCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await publishDueNow());
});
