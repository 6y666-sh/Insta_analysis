import { NextResponse } from "next/server";
import { isMockMode } from "@/lib/config";
import { collectBenchmarks, collectForAccount } from "@/lib/collect";
import { getStore } from "@/lib/store";
import { withJobLog } from "@/lib/ops/job";
import { isAuthorizedCron } from "../auth";

export const maxDuration = 300;

/** 매일 새벽 3시(KST): 계정별 경쟁 가게·내 인사이트 수집 + 업종별 추천 계정 수집 */
export const GET = withJobLog("collect", async (req) => {
  if (!isAuthorizedCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (isMockMode()) return NextResponse.json({ skipped: "mock mode" });
  const results: Record<string, { ok: number; failed: number }> = {};
  for (const id of await getStore().listAccountIds()) {
    try {
      results[id] = await collectForAccount(id);
    } catch (e) {
      console.error("수집 실패", id, e);
      results[id] = { ok: 0, failed: -1 };
    }
  }
  const benchmarks = await collectBenchmarks().catch((e) => {
    console.error("추천 계정 수집 실패", e);
    return { ok: 0, failed: -1 };
  });
  return NextResponse.json({ accounts: Object.keys(results).length, results, benchmarks });
});
