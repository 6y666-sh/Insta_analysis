import { randomBytes } from "node:crypto";
import { isMockMode } from "../config";
import { hmac } from "../crypto";
import { logEvent } from "../ops/log";
import { getStore } from "../store";
import type { Account } from "../types";
import {
  MAX_CHARGE_FAILS,
  MIN_CHARGE,
  PLANS,
  addOneMonth,
  effectivePlanId,
  isPurchasable,
  planRank,
  upgradeAmount,
  usageMonth,
  type PaidPlanId,
  type PaymentKind,
  type Plan,
  type Subscription,
} from "./plans";
import { TossError, chargeBilling, issueBillingKey } from "./toss";

export * from "./plans";

/** 사장님에게 보여 줄 수 있는 결제·요금제 오류 */
export class BillingError extends Error {}

/** 요금제 한도에 걸렸을 때. 화면에서 "요금제 올리기" 링크를 같이 보여 줘요 */
export class PlanLimitError extends BillingError {}

/**
 * 토스 고객 키: 계정마다 고정, 밖에서 짐작할 수 없게 서명값으로 만들어요.
 * 카드 등록이 끝나고 돌아올 때 이 값이 맞는지 확인해 다른 사람 카드가 붙지 않게 해요.
 */
export function customerKeyFor(accountId: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    if (isMockMode()) return `ck_demo_${accountId}`.slice(0, 50);
    throw new Error("환경 변수 SESSION_SECRET이(가) 설정되지 않았습니다.");
  }
  return `ck_${hmac(secret, `toss-customer:${accountId}`).slice(0, 40)}`;
}

export async function getPlan(accountId: string, now = new Date()): Promise<{ plan: Plan; sub: Subscription | null }> {
  const sub = await getStore().getSubscription(accountId);
  return { plan: PLANS[effectivePlanId(sub, now)], sub };
}

// ── 사용량 ───────────────────────────────────────────────────

export async function contentUsage(accountId: string, now = new Date()): Promise<{ used: number; limit: number }> {
  const [{ plan }, used] = await Promise.all([getPlan(accountId, now), getStore().getUsage(accountId, usageMonth(now), "content")]);
  return { used, limit: plan.contentPerMonth };
}

/** 콘텐츠 1개 만들기 전에 불러요. 한도를 넘으면 PlanLimitError */
export async function consumeContentCredit(accountId: string, now = new Date()): Promise<void> {
  const { used, limit } = await contentUsage(accountId, now);
  if (used >= limit) throw new PlanLimitError(`이번 달 콘텐츠 ${limit}개를 다 만들었어요. 요금제를 올리면 더 만들 수 있어요.`);
  await getStore().addUsage(accountId, usageMonth(now), "content", 1);
}

export async function requireFeature(accountId: string, feature: "monthlyReport" | "schedulePost"): Promise<void> {
  const { plan } = await getPlan(accountId);
  if (plan[feature]) return;
  throw new PlanLimitError(feature === "monthlyReport" ? "월간 리포트는 프로 요금제부터 쓸 수 있어요." : "인스타 예약 게시는 프로 요금제부터 쓸 수 있어요.");
}

export async function competitorLimit(accountId: string): Promise<number> {
  return (await getPlan(accountId)).plan.competitors;
}

// ── 결제 ─────────────────────────────────────────────────────

function newOrderId(kind: PaymentKind): string {
  // 토스 주문번호: 영문·숫자·-·_ 6~64자
  return `ip-${kind}-${Date.now().toString(36)}-${randomBytes(5).toString("hex")}`;
}

/** 결제 기록을 남기면서 빌링키로 결제. 실패하면 이유를 돌려줘요 (던지지 않음) */
async function charge(sub: Subscription, plan: PaidPlanId, amount: number, kind: PaymentKind, now: Date): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!sub.billingKey) return { ok: false, reason: "등록된 카드가 없어요." };
  const store = getStore();
  const orderId = newOrderId(kind);
  const base = { orderId, accountId: sub.accountId, plan, kind, amount, paymentKey: null, failReason: null, createdAt: now.toISOString(), approvedAt: null };
  await store.savePayment({ ...base, status: "pending" });
  try {
    const r = await chargeBilling({ billingKey: sub.billingKey, customerKey: sub.customerKey, amount, orderId, orderName: `인스타파일럿 ${PLANS[plan].name} ${kind === "upgrade" ? "요금제 변경 차액" : "월 구독"}` });
    await store.savePayment({ ...base, status: "done", paymentKey: r.paymentKey, approvedAt: r.approvedAt });
    logEvent("billing", "결제 끝", { ok: true, order_id: orderId, plan, kind, amount });
    return { ok: true };
  } catch (e) {
    const reason = e instanceof TossError ? e.message : "결제 중 문제가 생겼어요.";
    if (!(e instanceof TossError)) console.error("결제 오류", sub.accountId, e);
    logEvent("billing", `결제 실패: ${reason}`, { ok: false, order_id: orderId, plan, kind, amount }, "warn");
    await store.savePayment({ ...base, status: "failed", failReason: reason });
    return { ok: false, reason };
  }
}

/**
 * 카드 등록이 끝나고 돌아왔을 때: 빌링키 발급 → (새 구독이면) 첫 달 결제.
 * plan이 "card"면 카드만 바꿔요.
 */
export async function completeCardRegistration(account: Account, input: { authKey: string; customerKey: string; plan: string }, now = new Date()): Promise<string> {
  if (input.customerKey !== customerKeyFor(account.id)) throw new BillingError("카드 등록 정보가 이 계정과 맞지 않아요. 다시 시도해 주세요.");
  const store = getStore();
  const existing = await store.getSubscription(account.id);
  const live = existing && effectivePlanId(existing, now) !== "free";

  if (input.plan === "card") {
    if (!existing) throw new BillingError("구독 중일 때만 카드를 바꿀 수 있어요.");
    const { billingKey, cardLabel } = await issueBillingKey(input.authKey, input.customerKey);
    await store.saveSubscription({ ...existing, billingKey, cardLabel, updatedAt: now.toISOString() });
    // 결제 실패로 멈춰 있던 구독이면 새 카드로 바로 다시 결제해 봐요
    if (existing.status === "past_due") {
      await chargeDue(now, [{ ...existing, billingKey, cardLabel, nextChargeAt: now.toISOString() }]);
      const after = await store.getSubscription(account.id);
      return after?.status === "active" ? "카드를 바꾸고 밀린 요금을 결제했어요." : "카드를 바꿨지만 결제가 또 실패했어요. 카드 상태를 확인해 주세요.";
    }
    return "결제 카드를 바꿨어요.";
  }

  if (!isPurchasable(input.plan)) throw new BillingError("고를 수 없는 요금제예요.");
  if (live) throw new BillingError("이미 구독 중이에요. 요금제 바꾸기를 써 주세요.");
  const plan = input.plan;
  const { billingKey, cardLabel } = await issueBillingKey(input.authKey, input.customerKey);
  const end = addOneMonth(now.toISOString());
  const sub: Subscription = {
    accountId: account.id,
    plan,
    status: "active",
    customerKey: input.customerKey,
    billingKey,
    cardLabel,
    currentPeriodStart: now.toISOString(),
    currentPeriodEnd: end,
    nextChargeAt: end,
    cancelAtPeriodEnd: false,
    pendingPlan: null,
    failCount: 0,
    updatedAt: now.toISOString(),
  };
  const r = await charge(sub, plan, PLANS[plan].price, "first", now);
  if (!r.ok) {
    // 첫 결제가 안 되면 구독을 만들지 않아요 (카드만 남겨 두면 헷갈려서 이전 상태 유지)
    throw new BillingError(`첫 결제가 안 됐어요: ${r.reason}`);
  }
  await store.saveSubscription(sub);
  return `${PLANS[plan].name} 요금제를 시작했어요. 다음 결제일은 ${kstDay(end)}이에요.`;
}

/** 요금제 바꾸기: 올리면 남은 기간 차액을 바로 결제하고 바로 적용, 내리면 다음 결제일부터 */
export async function changePlan(accountId: string, target: string, now = new Date()): Promise<string> {
  if (!isPurchasable(target)) throw new BillingError("고를 수 없는 요금제예요.");
  const store = getStore();
  const sub = await store.getSubscription(accountId);
  if (!sub || effectivePlanId(sub, now) === "free") throw new BillingError("구독 중이 아니에요. 요금제를 골라 카드를 등록해 주세요.");
  if (sub.status === "past_due") throw new BillingError("밀린 결제가 있어요. 카드를 바꾸거나 결제가 된 뒤에 바꿀 수 있어요.");

  if (target === sub.plan) {
    await store.saveSubscription({ ...sub, pendingPlan: null, cancelAtPeriodEnd: false, updatedAt: now.toISOString() });
    return `${PLANS[target].name} 요금제를 그대로 써요.`;
  }
  if (planRank(target) < planRank(sub.plan)) {
    await store.saveSubscription({ ...sub, pendingPlan: target, cancelAtPeriodEnd: false, updatedAt: now.toISOString() });
    return `${kstDay(sub.currentPeriodEnd)} 결제부터 ${PLANS[target].name} 요금제로 바뀌어요 (월 ${PLANS[target].price.toLocaleString("ko-KR")}원). 그때까지는 지금 요금제를 그대로 써요.`;
  }
  const amount = upgradeAmount(PLANS[sub.plan].price, PLANS[target].price, sub.currentPeriodStart, sub.currentPeriodEnd, now);
  if (amount >= MIN_CHARGE) {
    const r = await charge(sub, target, amount, "upgrade", now);
    if (!r.ok) throw new BillingError(`차액 결제가 안 됐어요: ${r.reason}`);
  }
  await store.saveSubscription({ ...sub, plan: target, pendingPlan: null, cancelAtPeriodEnd: false, updatedAt: now.toISOString() });
  return `${PLANS[target].name} 요금제로 올렸어요${amount >= MIN_CHARGE ? ` (남은 기간 차액 ${amount.toLocaleString("ko-KR")}원 결제)` : ""}. 다음 결제일부터 ${PLANS[target].price.toLocaleString("ko-KR")}원이에요.`;
}

/** 해지 예약: 이번 기간 끝까지 쓰고 다음 결제를 안 해요 */
export async function cancelSubscription(accountId: string, now = new Date()): Promise<string> {
  const store = getStore();
  const sub = await store.getSubscription(accountId);
  if (!sub || effectivePlanId(sub, now) === "free") throw new BillingError("구독 중이 아니에요.");
  if (sub.status === "past_due") {
    // 밀린 결제가 있으면 바로 끝내요 (더 결제 시도 안 함)
    await store.saveSubscription({ ...sub, status: "canceled", updatedAt: now.toISOString() });
    return "구독을 끝냈어요. 무료 요금제로 바뀌었어요.";
  }
  await store.saveSubscription({ ...sub, cancelAtPeriodEnd: true, pendingPlan: null, updatedAt: now.toISOString() });
  return `해지를 예약했어요. ${kstDay(sub.currentPeriodEnd)}까지 지금 요금제를 쓰고, 그 뒤엔 결제되지 않아요.`;
}

export async function resumeSubscription(accountId: string, now = new Date()): Promise<string> {
  const store = getStore();
  const sub = await store.getSubscription(accountId);
  if (!sub || sub.status !== "active" || !sub.cancelAtPeriodEnd || effectivePlanId(sub, now) === "free") throw new BillingError("되돌릴 해지 예약이 없어요.");
  await store.saveSubscription({ ...sub, cancelAtPeriodEnd: false, updatedAt: now.toISOString() });
  return "해지 예약을 취소했어요. 다음 결제일에 그대로 결제돼요.";
}

/**
 * 매일 크론: 결제일이 된 구독을 결제해요.
 * - 해지 예약 → 끝냄
 * - 성공 → 한 달 연장 (내리기 예약이 있으면 그 요금제로)
 * - 실패 → 하루 뒤 다시, MAX_CHARGE_FAILS번 실패하면 끝냄(무료)
 */
export async function chargeDue(now = new Date(), due?: Subscription[]): Promise<{ charged: number; failed: number; ended: number }> {
  const store = getStore();
  const list = due ?? (await store.listDueSubscriptions(now.toISOString()));
  const out = { charged: 0, failed: 0, ended: 0 };
  for (const sub of list) {
    const stamp = now.toISOString();
    if (sub.cancelAtPeriodEnd) {
      await store.saveSubscription({ ...sub, status: "canceled", updatedAt: stamp });
      out.ended++;
      continue;
    }
    const plan = sub.pendingPlan && isPurchasable(sub.pendingPlan) ? sub.pendingPlan : sub.plan;
    const r = await charge(sub, plan, PLANS[plan].price, "renewal", now);
    if (r.ok) {
      // 밀렸다가 결제되면 오늘부터 새 기간, 아니면 이전 기간이 끝난 날부터 이어서
      const start = sub.status === "past_due" ? stamp : sub.currentPeriodEnd;
      const end = addOneMonth(start);
      await store.saveSubscription({ ...sub, plan, status: "active", currentPeriodStart: start, currentPeriodEnd: end, nextChargeAt: end, pendingPlan: null, failCount: 0, updatedAt: stamp });
      out.charged++;
    } else {
      const failCount = sub.failCount + 1;
      const ended = failCount >= MAX_CHARGE_FAILS;
      await store.saveSubscription({ ...sub, status: ended ? "expired" : "past_due", failCount, nextChargeAt: new Date(now.getTime() + 86400_000).toISOString(), updatedAt: stamp });
      if (ended) out.ended++;
      else out.failed++;
    }
  }
  return out;
}

/** 체험 모드에서 결제창 없이 바로 구독 시작 (토스 키 없을 때) */
export async function simulateCardRegistration(account: Account, plan: string): Promise<string> {
  return completeCardRegistration(account, { authKey: "mock_auth", customerKey: customerKeyFor(account.id), plan });
}

export function kstDay(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}
