import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAccount } from "@/lib/session";
import { BillingError, completeCardRegistration } from "@/lib/billing";
import { TossError } from "@/lib/billing/toss";
import { appRedirectUrl } from "@/lib/config";

/** 토스 카드 등록 성공 후 돌아오는 주소: ?plan=pro&customerKey=...&authKey=... */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const back = (key: "ok" | "error", msg: string) => NextResponse.redirect(appRedirectUrl(`/pricing?${key}=${encodeURIComponent(msg)}`, req.url));
  const account = await getCurrentAccount();
  if (!account) return NextResponse.redirect(appRedirectUrl("/", req.url));
  const authKey = q.get("authKey");
  const customerKey = q.get("customerKey");
  if (!authKey || !customerKey) return back("error", "카드 등록 정보가 없어요. 다시 시도해 주세요.");
  try {
    return back("ok", await completeCardRegistration(account, { authKey, customerKey, plan: q.get("plan") ?? "" }));
  } catch (e) {
    if (e instanceof BillingError || e instanceof TossError) return back("error", e.message);
    console.error("카드 등록 처리 실패", e);
    return back("error", "카드 등록 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.");
  }
}
