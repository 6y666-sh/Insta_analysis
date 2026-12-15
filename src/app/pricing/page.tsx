import Link from "next/link";
import { requireAccount } from "@/lib/guard";
import { getStore } from "@/lib/store";
import { MAX_CHARGE_FAILS, PLANS, PLAN_ORDER, contentUsage, customerKeyFor, effectivePlanId, getPlan, kstDay, planRank, won, type PlanId } from "@/lib/billing";
import { isTestKey, tossClientKey, tossMode } from "@/lib/billing/toss";
import { Card, PageTitle } from "@/components/ui";
import { euroRo } from "@/lib/josa";
import { CardRegisterButton } from "@/components/billing/CardRegisterButton";
import { cancelAction, changePlanAction, resumeAction, simulateSubscribeAction } from "./actions";

export const dynamic = "force-dynamic";

const FEATURES: { label: string; value: (id: PlanId) => string }[] = [
  { label: "분석할 경쟁 가게", value: (id) => `${PLANS[id].competitors}곳` },
  { label: "콘텐츠 만들기", value: (id) => `월 ${PLANS[id].contentPerMonth}개` },
  { label: "월간 리포트", value: (id) => (PLANS[id].monthlyReport ? "O" : "-") },
  { label: "인스타 예약 게시", value: (id) => (PLANS[id].schedulePost ? "O" : "-") },
  { label: "관리할 가게", value: (id) => `${PLANS[id].stores}곳` },
];

const STATUS: Record<string, string> = { active: "이용 중", past_due: "결제 실패 · 다시 시도 중", canceled: "해지됨", expired: "결제 실패로 끝남" };

const btn = "w-full rounded-xl py-2.5 text-center text-sm font-semibold";

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; code?: string; message?: string }> }) {
  const q = await searchParams;
  const account = await requireAccount();
  const now = new Date();
  const [{ plan: current, sub }, usage, payments] = await Promise.all([getPlan(account.id, now), contentUsage(account.id, now), getStore().listPayments(account.id, 6)]);
  const mode = tossMode();
  const clientKey = tossClientKey();
  const customerKey = customerKeyFor(account.id);
  const subscribed = effectivePlanId(sub, now) !== "free" && !!sub;
  // 토스 결제창에서 실패·취소하면 ?code=...&message=... 로 돌아와요
  const error = q.error ?? (q.code && q.code !== "USER_CANCEL" && q.code !== "PAY_PROCESS_CANCELED" ? q.message ?? "카드 등록이 안 됐어요." : null);

  return (
    <div className="space-y-4">
      <PageTitle title="요금제" desc="한 달씩 자동으로 결제되고, 언제든 해지할 수 있어요. 가격은 부가세 포함이에요." />

      {q.ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{q.ok}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {mode === "toss" && isTestKey() && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">테스트 결제예요. 카드를 등록해도 실제로 돈이 나가지 않아요.</p>}
      {mode === "simulated" && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">체험 모드예요. 결제창 없이 바로 바뀌고, 돈이 나가지 않아요.</p>}
      {mode === "off" && <p className="rounded-xl bg-neutral-100 p-3 text-xs text-neutral-600">결제 준비 중이에요. 지금은 무료 요금제로 쓸 수 있어요.</p>}

      <Card title={`지금: ${current.name}${sub && subscribed ? ` · ${STATUS[sub.status]}` : ""}`}>
        <div className="space-y-1.5 text-sm text-neutral-700">
          <div className="flex justify-between">
            <span>이번 달 콘텐츠</span>
            <b>
              {usage.used} / {usage.limit}개
            </b>
          </div>
          <div className="h-1.5 rounded-full bg-neutral-100">
            <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${Math.min(100, (usage.used / Math.max(1, usage.limit)) * 100)}%` }} />
          </div>
          {sub && subscribed && (
            <>
              <div className="flex justify-between pt-2">
                <span>{sub.cancelAtPeriodEnd ? "이용 끝나는 날" : sub.status === "past_due" ? "다시 결제 시도" : "다음 결제일"}</span>
                <b>{kstDay(sub.cancelAtPeriodEnd ? sub.currentPeriodEnd : sub.nextChargeAt)}</b>
              </div>
              {sub.pendingPlan && (
                <p className="text-xs text-neutral-500">
                  {kstDay(sub.currentPeriodEnd)}부터 {PLANS[sub.pendingPlan].name} 요금제로 바뀌어요 (월 {won(PLANS[sub.pendingPlan].price)}).
                </p>
              )}
              <div className="flex justify-between">
                <span>결제 카드</span>
                <b>{sub.cardLabel ?? "등록된 카드"}</b>
              </div>
              {sub.status === "past_due" && <p className="text-xs text-red-600">결제가 안 됐어요. 카드를 바꾸면 바로 다시 결제해요. {MAX_CHARGE_FAILS - sub.failCount}번 더 실패하면 무료로 바뀌어요.</p>}
            </>
          )}
        </div>
        {sub && subscribed && (
          <div className="mt-3 flex gap-2">
            {mode === "toss" && clientKey && (
              <div className="flex-1">
                <CardRegisterButton clientKey={clientKey} customerKey={customerKey} plan="card" label="카드 바꾸기" className={`${btn} border border-neutral-300 text-neutral-700`} />
              </div>
            )}
            {sub.cancelAtPeriodEnd ? (
              <form action={resumeAction} className="flex-1">
                <button className={`${btn} border border-neutral-300 text-neutral-700`}>해지 취소</button>
              </form>
            ) : (
              <form action={cancelAction} className="flex-1">
                <button className={`${btn} border border-neutral-300 text-neutral-500`}>해지하기</button>
              </form>
            )}
          </div>
        )}
      </Card>

      {PLAN_ORDER.map((id) => {
        const p = PLANS[id];
        const isCurrent = id === current.id;
        return (
          <section key={id} className={`rounded-2xl border bg-white p-4 shadow-sm ${isCurrent ? "border-brand-500 ring-1 ring-brand-500" : "border-neutral-200"}`}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-extrabold text-neutral-900">
                {p.name}
                {isCurrent && <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 align-middle text-[11px] font-medium text-brand-700">지금 요금제</span>}
              </h2>
              <div className="text-right">
                <span className="text-xl font-extrabold text-neutral-900">{p.price ? won(p.price) : "0원"}</span>
                {p.price > 0 && <span className="text-xs text-neutral-500"> / 월</span>}
              </div>
            </div>
            <p className="text-xs text-neutral-500">{p.tagline}</p>
            <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-neutral-700">
              {FEATURES.map((f) => (
                <li key={f.label} className="flex justify-between gap-2">
                  <span className="text-neutral-500">{f.label}</span>
                  <b>{f.value(id)}</b>
                </li>
              ))}
            </ul>
            <div className="mt-3">{planButton(id)}</div>
          </section>
        );
      })}

      {payments.length > 0 && (
        <Card title="결제 기록">
          <ul className="divide-y divide-neutral-100 text-sm">
            {payments.map((p) => (
              <li key={p.orderId} className="flex items-center justify-between py-2">
                <div>
                  <div className="font-medium text-neutral-800">
                    {PLANS[p.plan].name} {p.kind === "upgrade" ? "변경 차액" : "월 구독"}
                  </div>
                  <div className="text-xs text-neutral-500">
                    {kstDay(p.createdAt)} · {p.status === "done" ? "결제 완료" : p.status === "failed" ? `실패: ${p.failReason ?? ""}` : "처리 중"}
                  </div>
                </div>
                <b className={p.status === "failed" ? "text-neutral-400 line-through" : "text-neutral-900"}>{won(p.amount)}</b>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-center text-[11px] text-neutral-400">
        <Link href="/terms">이용약관</Link> · <Link href="/refund">환불 정책</Link>
      </p>
    </div>
  );

  function planButton(id: PlanId) {
    const p = PLANS[id];
    if (p.comingSoon) return <div className={`${btn} bg-neutral-100 text-neutral-400`}>준비 중</div>;
    if (id === "free") {
      if (!subscribed) return null;
      return sub?.cancelAtPeriodEnd ? null : (
        <form action={cancelAction}>
          <button className={`${btn} border border-neutral-300 text-neutral-600`}>무료로 내리기 (해지)</button>
        </form>
      );
    }
    if (subscribed && sub) {
      if (id === sub.plan && !sub.pendingPlan && !sub.cancelAtPeriodEnd) return <div className={`${btn} bg-neutral-100 text-neutral-500`}>이용 중</div>;
      if (sub.status === "past_due") return <div className={`${btn} bg-neutral-100 text-neutral-400`}>밀린 결제 후 바꿀 수 있어요</div>;
      const up = planRank(id) > planRank(sub.plan);
      const label = id === sub.plan ? "이 요금제 계속 쓰기" : up ? `${euroRo(p.name)} 올리기 (바로 적용)` : `${euroRo(p.name)} 내리기 (다음 결제일부터)`;
      return (
        <form action={changePlanAction}>
          <input type="hidden" name="plan" value={id} />
          <button className={`${btn} ${up ? "bg-ig text-white" : "border border-neutral-300 text-neutral-700"}`}>{label}</button>
        </form>
      );
    }
    const label = `${p.name} 시작하기 · ${won(p.price)}/월`;
    if (mode === "toss" && clientKey) return <CardRegisterButton clientKey={clientKey} customerKey={customerKey} plan={id} label={label} className={`${btn} bg-ig text-white`} />;
    if (mode === "simulated")
      return (
        <form action={simulateSubscribeAction}>
          <input type="hidden" name="plan" value={id} />
          <button className={`${btn} bg-ig text-white`}>{label} (체험)</button>
        </form>
      );
    return <div className={`${btn} bg-neutral-100 text-neutral-400`}>결제 준비 중</div>;
  }
}
