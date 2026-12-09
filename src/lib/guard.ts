import { redirect } from "next/navigation";
import { getCurrentAccount } from "./session";
import type { Account } from "./types";

/** 로그인(인스타 연결)이 필요한 화면에서 사용 */
export async function requireAccount(): Promise<Account> {
  const account = await getCurrentAccount();
  if (!account) redirect("/");
  return account;
}
