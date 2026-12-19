import { NextResponse } from "next/server";
import { isMockMode } from "@/lib/config";
import { collectHashtags } from "@/lib/collect";
import { withJobLog } from "@/lib/ops/job";
import { isAuthorizedCron } from "../auth";

export const maxDuration = 300;

/** 매주 화요일 새벽 4시(KST): 업종 해시태그 인기 게시물 수집. HASHTAG_COLLECT_ENABLED=true일 때만 실제로 검색합니다 */
export const GET = withJobLog("collect-hashtags", async (req) => {
  if (!isAuthorizedCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (isMockMode()) return NextResponse.json({ skipped: "mock mode" });
  return NextResponse.json(await collectHashtags());
});
