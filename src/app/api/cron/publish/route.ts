import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { runPublishScheduler } from "@/lib/automation/scheduler";
import { makeGraphPublisher } from "@/lib/automation/publish/publisher";
import { isAuthorizedCron } from "../auth";

export const maxDuration = 300;

/**
 * 예약 발행 스케줄러 (10~30분마다 호출 권장).
 * 승인된 카드만, 예약 시각이 지난 것만 발행해요. 멈춤 파일이 있으면 아무것도 하지 않아요.
 * 발행 계정은 AUTOMATION_ACCOUNT_ID (비우면 첫 연결 계정)
 */
export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const store = getStore();
  const accountId = process.env.AUTOMATION_ACCOUNT_ID || (await store.listAccountIds())[0];
  const account = accountId ? await store.getAccount(accountId) : null;
  const token = account ? await store.getAccessToken(account.id) : null;
  const result = await runPublishScheduler({
    publisher: makeGraphPublisher(),
    target: account && token ? { igUserId: account.igUserId, accessToken: token } : null,
  });
  return NextResponse.json(result);
}
