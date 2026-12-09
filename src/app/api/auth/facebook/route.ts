import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { isMockMode } from "@/lib/config";
import { loginUrl } from "@/lib/instagram/oauth";

/** Facebook 로그인 시작 — CSRF 방지용 state를 쿠키에 저장 */
export async function GET(req: Request) {
  if (isMockMode()) return NextResponse.redirect(new URL("/", req.url));
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(loginUrl(state));
  res.cookies.set("ia_oauth_state", state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: "/" });
  return res;
}
