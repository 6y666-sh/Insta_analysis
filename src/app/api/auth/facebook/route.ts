import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { appRedirectUrl, isMockMode } from "@/lib/config";
import { loginUrl } from "@/lib/instagram/oauth";
import { safeNext } from "@/lib/safeNext";

/** Facebook 로그인 시작 — CSRF 방지용 state를 쿠키에 저장 */
export async function GET(req: Request) {
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  if (isMockMode()) return NextResponse.redirect(appRedirectUrl(next ?? "/", req.url));
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(loginUrl(state));
  const cookie = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, maxAge: 600, path: "/" };
  res.cookies.set("ia_oauth_state", state, cookie);
  // 로그인 뒤 돌아갈 화면 (예: 플랜을 고르고 왔으면 요금제 화면)
  if (next) res.cookies.set("ia_after_login", next, cookie);
  else res.cookies.delete("ia_after_login");
  return res;
}
