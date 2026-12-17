/**
 * 요금제와 구독 계산 (DB·토스 호출 없는 순수 함수만 — 테스트하기 쉽게).
 * 가격은 부가세 포함, 월 구독.
 */

export type PlanId = "free" | "basic" | "pro" | "agency";
export type PaidPlanId = Exclude<PlanId, "free">;

export interface Plan {
  id: PlanId;
  name: string;
  price: number;
  /** 분석할 계정(경쟁 가게) 수 */
  competitors: number;
  /** 한 달에 만들 수 있는 콘텐츠 수 (완성본 만들기 + 비슷한 콘텐츠 만들기) */
  contentPerMonth: number;
  /** 월간 리포트 + 다음 달 게시물 초안 */
  monthlyReport: boolean;
  /** 인스타 예약 게시 */
  schedulePost: boolean;
  /** 여러 가게 관리 (아직 기능 없음) */
  stores: number;
  /** 아직 결제할 수 없는 요금제 */
  comingSoon?: boolean;
  tagline: string;
}

export const PLANS: Record<PlanId, Plan> = {
  free: { id: "free", name: "무료", price: 0, competitors: 1, contentPerMonth: 3, monthlyReport: false, schedulePost: false, stores: 1, tagline: "먼저 써 보기" },
  basic: { id: "basic", name: "베이직", price: 9900, competitors: 3, contentPerMonth: 20, monthlyReport: false, schedulePost: false, stores: 1, tagline: "일주일에 몇 번 올리는 가게" },
  pro: { id: "pro", name: "프로", price: 19900, competitors: 10, contentPerMonth: 60, monthlyReport: true, schedulePost: true, stores: 1, tagline: "매일 올리고 자동으로 예약까지" },
  agency: { id: "agency", name: "대행사", price: 49000, competitors: 10, contentPerMonth: 60, monthlyReport: true, schedulePost: true, stores: 5, comingSoon: true, tagline: "가게 여러 곳 관리 (준비 중)" },
};

export const PLAN_ORDER: PlanId[] = ["free", "basic", "pro", "agency"];
export const PAID_PLANS: PaidPlanId[] = ["basic", "pro", "agency"];

export function isPaidPlan(x: unknown): x is PaidPlanId {
  return typeof x === "string" && (PAID_PLANS as string[]).includes(x);
}
/** 지금 결제할 수 있는 요금제인지 */
export function isPurchasable(x: unknown): x is PaidPlanId {
  return isPaidPlan(x) && !PLANS[x].comingSoon;
}
export const planRank = (id: PlanId) => PLAN_ORDER.indexOf(id);

/** 결제 실패하면 하루에 한 번씩, 이 횟수까지 실패하면 무료로 내려요 */
export const MAX_CHARGE_FAILS = 3;

export type SubscriptionStatus = "active" | "past_due" | "canceled" | "expired";

export interface Subscription {
  accountId: string;
  plan: PaidPlanId;
  status: SubscriptionStatus;
  customerKey: string;
  /** 저장소 밖에서는 평문. Supabase에는 암호화해서 넣어요 */
  billingKey: string | null;
  cardLabel: string | null;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  nextChargeAt: string;
  cancelAtPeriodEnd: boolean;
  pendingPlan: PaidPlanId | null;
  failCount: number;
  updatedAt: string;
}

export type PaymentKind = "first" | "renewal" | "upgrade";

export interface Payment {
  orderId: string;
  accountId: string;
  plan: PaidPlanId;
  kind: PaymentKind;
  amount: number;
  status: "pending" | "done" | "failed";
  paymentKey: string | null;
  failReason: string | null;
  createdAt: string;
  approvedAt: string | null;
}

/** 지금 쓸 수 있는 요금제 */
export function effectivePlanId(sub: Subscription | null, now: Date): PlanId {
  if (!sub) return "free";
  if (sub.status === "past_due") return sub.plan; // 다시 결제 시도하는 동안은 그대로 써요
  if (sub.status !== "active") return "free";
  return now.getTime() < new Date(sub.currentPeriodEnd).getTime() || !sub.cancelAtPeriodEnd ? sub.plan : "free";
}

/** 한 달 뒤 같은 날 (1월 31일 → 2월 28/29일처럼 그 달 말일로 맞춤) */
export function addOneMonth(iso: string): string {
  const d = new Date(iso);
  const day = d.getUTCDate();
  const next = new Date(d);
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, last));
  return next.toISOString();
}

/** 요금제 올리기: 남은 기간만큼 차액을 받아요 (10원 단위 내림) */
export function upgradeAmount(fromPrice: number, toPrice: number, periodStart: string, periodEnd: string, now: Date): number {
  const start = new Date(periodStart).getTime();
  const end = new Date(periodEnd).getTime();
  const total = Math.max(1, end - start);
  const remaining = Math.min(total, Math.max(0, end - now.getTime()));
  return Math.max(0, Math.floor(((toPrice - fromPrice) * remaining) / total / 10) * 10);
}

/** 토스 최소 결제 금액보다 작으면 차액 없이 바로 올려 줘요 */
export const MIN_CHARGE = 100;

/** 사용량을 세는 달 (KST 기준 YYYY-MM) */
export function usageMonth(now: Date): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 7);
}

export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
