import { NextResponse } from "next/server";
import { checkHealth } from "@/lib/ops/health";

export const dynamic = "force-dynamic";

/** 상태 확인 (Uptime Kuma 가 1분마다 불러요). 누구나 볼 수 있어서 정상 여부만 알려 주고, 이유는 로그에만 남겨요 */
export async function GET() {
  const ok = await checkHealth();
  return NextResponse.json({ status: ok ? "ok" : "unavailable" }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
