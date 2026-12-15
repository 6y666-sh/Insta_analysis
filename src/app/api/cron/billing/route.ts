import { NextResponse } from "next/server";
import { chargeDue } from "@/lib/billing";
import { isAuthorizedCron } from "../auth";

export const maxDuration = 300;

/** 매일 오전 10시(KST): 결제일이 된 구독 자동결제 (실패하면 다음 날 다시) */
export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await chargeDue(new Date()));
}
