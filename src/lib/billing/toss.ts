import { isMockMode } from "../config";

/**
 * 토스페이먼츠 자동결제(빌링) API.
 * - 키(TOSS_CLIENT_KEY·TOSS_SECRET_KEY)가 있으면 진짜 토스를 불러요 (test_ 키면 돈이 안 나가는 테스트 결제).
 * - 키가 없고 체험 모드면 결제된 것처럼 흉내만 내요.
 * - 키가 없고 실제 모드면 결제를 막아요 (결제 준비 중).
 */

const API = "https://api.tosspayments.com/v1";

export type TossMode = "toss" | "simulated" | "off";

export function tossMode(): TossMode {
  if (process.env.TOSS_CLIENT_KEY && process.env.TOSS_SECRET_KEY) return "toss";
  return isMockMode() ? "simulated" : "off";
}

/** 테스트 키인지 (화면에 "테스트 결제" 표시용) */
export function isTestKey(): boolean {
  return (process.env.TOSS_CLIENT_KEY ?? "").startsWith("test_");
}

export function tossClientKey(): string | null {
  return process.env.TOSS_CLIENT_KEY || null;
}

export class TossError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, body: unknown, idempotencyKey?: string): Promise<T> {
  const secret = process.env.TOSS_SECRET_KEY ?? "";
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${secret}:`).toString("base64")}`,
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new TossError(String(data.code ?? res.status), String(data.message ?? "결제 서버 오류"));
  return data as T;
}

/** "신한 ••••1234" 같은 화면 표시용 카드 이름 (응답의 cardCompany·cardNumber, 없으면 card.number) */
export function cardLabel(r: { cardCompany?: string; cardNumber?: string; card?: { number?: string } }): string | null {
  const number = r.cardNumber ?? r.card?.number ?? "";
  const last4 = number.replace(/[^0-9*]/g, "").slice(-4).replace(/\*/g, "•");
  const company = r.cardCompany || "카드";
  return last4 ? `${company} ${last4}` : r.cardCompany || null;
}

/** 카드 등록 결과(authKey) → 빌링키 */
export async function issueBillingKey(authKey: string, customerKey: string): Promise<{ billingKey: string; cardLabel: string | null }> {
  if (tossMode() === "simulated") return { billingKey: `mock_bk_${customerKey}`, cardLabel: "체험 카드 1234" };
  if (tossMode() === "off") throw new TossError("NOT_READY", "결제 준비 중이에요.");
  const r = await call<{ billingKey: string; cardCompany?: string; cardNumber?: string; card?: { number?: string } }>("/billing/authorizations/issue", { authKey, customerKey });
  return { billingKey: r.billingKey, cardLabel: cardLabel(r) };
}

export interface ChargeInput {
  billingKey: string;
  customerKey: string;
  amount: number;
  orderId: string;
  orderName: string;
}

/** 빌링키로 결제 (매달 자동결제, 첫 결제, 올리기 차액) */
export async function chargeBilling(input: ChargeInput): Promise<{ paymentKey: string; approvedAt: string }> {
  if (tossMode() === "simulated") {
    // 체험 모드: 빌링키에 "fail"이 들어 있으면 실패를 흉내 내요 (테스트용)
    if (input.billingKey.includes("fail")) throw new TossError("REJECT_CARD_PAYMENT", "체험 모드 결제 실패");
    return { paymentKey: `mock_pay_${input.orderId}`, approvedAt: new Date().toISOString() };
  }
  if (tossMode() === "off") throw new TossError("NOT_READY", "결제 준비 중이에요.");
  const r = await call<{ paymentKey: string; approvedAt: string; status: string }>(
    `/billing/${encodeURIComponent(input.billingKey)}`,
    { customerKey: input.customerKey, amount: input.amount, orderId: input.orderId, orderName: input.orderName },
    input.orderId, // 같은 주문을 두 번 보내도 한 번만 결제돼요
  );
  if (r.status !== "DONE") throw new TossError(r.status, `결제가 완료되지 않았어요 (${r.status})`);
  return { paymentKey: r.paymentKey, approvedAt: r.approvedAt };
}
