import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_ACCOUNT_ID, MockStore, resetMockDb } from "@/lib/store/mock";
import {
  PLANS,
  PlanLimitError,
  addOneMonth,
  cancelSubscription,
  changePlan,
  chargeDue,
  completeCardRegistration,
  consumeContentCredit,
  customerKeyFor,
  effectivePlanId,
  getPlan,
  resumeSubscription,
  upgradeAmount,
  usageMonth,
  type Subscription,
} from "@/lib/billing";
import type { Account } from "@/lib/types";

const store = new MockStore();
let account: Account;

const register = (plan: string, now: Date) => completeCardRegistration(account, { authKey: "a", customerKey: customerKeyFor(account.id), plan }, now);

beforeEach(async () => {
  resetMockDb();
  delete process.env.TOSS_CLIENT_KEY;
  delete process.env.TOSS_SECRET_KEY;
  account = (await store.getAccount(DEMO_ACCOUNT_ID))!;
});

describe("날짜·금액 계산", () => {
  it("한 달 뒤는 그 달 말일을 넘지 않는다", () => {
    expect(addOneMonth("2026-01-31T01:00:00.000Z")).toBe("2026-02-28T01:00:00.000Z");
    expect(addOneMonth("2026-12-15T06:00:00.000Z")).toBe("2027-01-15T06:00:00.000Z");
  });
  it("올리기 차액은 남은 기간만큼, 10원 단위 내림", () => {
    const start = "2026-12-01T00:00:00.000Z";
    const end = "2026-12-31T00:00:00.000Z";
    expect(upgradeAmount(9900, 19900, start, end, new Date(start))).toBe(10000);
    expect(upgradeAmount(9900, 19900, start, end, new Date("2026-12-16T00:00:00.000Z"))).toBe(5000);
    expect(upgradeAmount(9900, 19900, start, end, new Date(end))).toBe(0);
  });
  it("사용량 달은 KST 기준", () => {
    expect(usageMonth(new Date("2026-11-30T16:00:00Z"))).toBe("2026-12");
  });
  it("해지 예약은 기간 끝까지만 유료", () => {
    const sub = { plan: "pro", status: "active", cancelAtPeriodEnd: true, currentPeriodEnd: "2026-12-31T00:00:00.000Z" } as Subscription;
    expect(effectivePlanId(sub, new Date("2026-12-30T00:00:00Z"))).toBe("pro");
    expect(effectivePlanId(sub, new Date("2026-12-31T00:00:00Z"))).toBe("free");
    expect(effectivePlanId({ ...sub, status: "expired" }, new Date("2026-12-01T00:00:00Z"))).toBe("free");
  });
});

describe("구독 흐름 (체험 모드 결제)", () => {
  const now = new Date("2026-12-15T01:00:00Z");

  it("카드 등록 → 첫 결제 → 한 달 뒤 자동결제", async () => {
    await register("basic", now);
    let { plan, sub } = await getPlan(account.id, now);
    expect(plan.id).toBe("basic");
    expect(sub?.nextChargeAt).toBe("2027-01-15T01:00:00.000Z");
    expect((await store.listPayments(account.id, 10)).map((p) => [p.kind, p.amount, p.status])).toEqual([["first", 9900, "done"]]);

    expect(await chargeDue(new Date("2027-01-14T00:00:00Z"))).toEqual({ charged: 0, failed: 0, ended: 0 });
    expect(await chargeDue(new Date("2027-01-15T01:00:00Z"))).toEqual({ charged: 1, failed: 0, ended: 0 });
    ({ sub } = await getPlan(account.id, now));
    expect(sub?.currentPeriodStart).toBe("2027-01-15T01:00:00.000Z");
    expect(sub?.nextChargeAt).toBe("2027-02-15T01:00:00.000Z");
  });

  it("다른 계정의 고객 키로는 등록 안 됨", async () => {
    await expect(completeCardRegistration(account, { authKey: "a", customerKey: "ck_someone", plan: "pro" }, now)).rejects.toThrow("맞지 않아요");
  });

  it("준비 중 요금제는 결제 불가", async () => {
    await expect(register("agency", now)).rejects.toThrow("고를 수 없는");
  });

  it("올리기는 차액 결제 후 바로, 내리기는 다음 결제일부터", async () => {
    await register("basic", now);
    await changePlan(account.id, "pro", new Date("2026-12-30T13:00:00Z"));
    expect((await getPlan(account.id, now)).plan.id).toBe("pro");
    const pays = await store.listPayments(account.id, 10);
    expect(pays.find((p) => p.kind === "upgrade")?.amount).toBeGreaterThan(0);

    await changePlan(account.id, "basic", new Date("2026-12-31T00:00:00Z"));
    expect((await getPlan(account.id, now)).plan.id).toBe("pro");
    await chargeDue(new Date("2027-01-15T02:00:00Z"));
    const { plan, sub } = await getPlan(account.id, new Date("2027-01-16T00:00:00Z"));
    expect(plan.id).toBe("basic");
    expect(sub?.pendingPlan).toBeNull();
    expect((await store.listPayments(account.id, 1))[0].amount).toBe(PLANS.basic.price);
  });

  it("해지 예약 → 기간 끝에 결제 없이 종료, 해지 취소도 가능", async () => {
    await register("pro", now);
    await cancelSubscription(account.id, now);
    await resumeSubscription(account.id, now);
    await cancelSubscription(account.id, now);
    expect(await chargeDue(new Date("2027-01-15T02:00:00Z"))).toEqual({ charged: 0, failed: 0, ended: 1 });
    expect((await getPlan(account.id, new Date("2027-01-15T02:00:00Z"))).plan.id).toBe("free");
    expect(await store.listPayments(account.id, 10)).toHaveLength(1);
  });

  it("결제 실패 3번이면 무료로", async () => {
    await register("pro", now);
    const sub = (await store.getSubscription(account.id))!;
    await store.saveSubscription({ ...sub, billingKey: "mock_bk_fail" });
    let t = new Date("2027-01-15T02:00:00Z");
    expect((await chargeDue(t)).failed).toBe(1);
    expect((await getPlan(account.id, t)).plan.id).toBe("pro"); // 다시 시도하는 동안은 그대로
    t = new Date(t.getTime() + 86400_000);
    expect((await chargeDue(t)).failed).toBe(1);
    t = new Date(t.getTime() + 86400_000);
    expect((await chargeDue(t)).ended).toBe(1);
    expect((await getPlan(account.id, t)).plan.id).toBe("free");
  });
});

describe("요금제 한도", () => {
  it("무료는 이번 달 콘텐츠 3개까지", async () => {
    const now = new Date("2026-12-15T01:00:00Z");
    for (let i = 0; i < PLANS.free.contentPerMonth; i++) await consumeContentCredit(account.id, now);
    await expect(consumeContentCredit(account.id, now)).rejects.toBeInstanceOf(PlanLimitError);
    // 다음 달엔 다시
    await expect(consumeContentCredit(account.id, new Date("2027-01-02T01:00:00Z"))).resolves.toBeUndefined();
  });
});
