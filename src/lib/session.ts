import { cookies } from "next/headers";
import { isMockMode, requireEnv } from "./config";
import { hmac, safeEqual } from "./crypto";
import { getStore } from "./store";
import { DEMO_ACCOUNT_ID } from "./store/mock";
import type { Account } from "./types";

const COOKIE = "ia_session";

function sign(accountId: string): string {
  return `${accountId}.${hmac(requireEnv("SESSION_SECRET"), accountId)}`;
}

function verify(value: string): string | null {
  const i = value.lastIndexOf(".");
  if (i < 0) return null;
  const id = value.slice(0, i);
  return safeEqual(value, sign(id)) ? id : null;
}

/** 목업 모드에서는 항상 데모 가게로 로그인된 상태입니다 */
export async function getCurrentAccount(): Promise<Account | null> {
  if (isMockMode()) return getStore().getAccount(DEMO_ACCOUNT_ID);
  const raw = (await cookies()).get(COOKIE)?.value;
  const id = raw ? verify(raw) : null;
  return id ? getStore().getAccount(id) : null;
}

export async function setSession(accountId: string) {
  (await cookies()).set(COOKIE, sign(accountId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}
