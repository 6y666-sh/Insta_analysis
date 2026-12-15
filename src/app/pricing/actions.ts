"use server";

import { redirect } from "next/navigation";
import { getCurrentAccount } from "@/lib/session";
import { BillingError, cancelSubscription, changePlan, resumeSubscription, simulateCardRegistration } from "@/lib/billing";
import { TossError, tossMode } from "@/lib/billing/toss";

async function run(fn: (accountId: string) => Promise<string>): Promise<never> {
  const account = await getCurrentAccount();
  if (!account) redirect("/");
  let to: string;
  try {
    to = `/pricing?ok=${encodeURIComponent(await fn(account.id))}`;
  } catch (e) {
    if (!(e instanceof BillingError || e instanceof TossError)) console.error(e);
    to = `/pricing?error=${encodeURIComponent(e instanceof BillingError || e instanceof TossError ? e.message : "문제가 생겼어요. 잠시 후 다시 시도해 주세요.")}`;
  }
  redirect(to);
}

export async function changePlanAction(form: FormData) {
  await run((id) => changePlan(id, String(form.get("plan"))));
}

export async function cancelAction() {
  await run((id) => cancelSubscription(id));
}

export async function resumeAction() {
  await run((id) => resumeSubscription(id));
}

/** 체험 모드(토스 키 없음): 결제창 없이 바로 시작 */
export async function simulateSubscribeAction(form: FormData) {
  const account = await getCurrentAccount();
  if (!account) redirect("/");
  if (tossMode() !== "simulated") redirect("/pricing");
  await run(() => simulateCardRegistration(account, String(form.get("plan"))));
}
