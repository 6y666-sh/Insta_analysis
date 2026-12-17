"use client";

import { useState } from "react";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    TossPayments?: (clientKey: string) => any;
  }
}

const SDK = "https://js.tosspayments.com/v2/standard";

function loadSdk(): Promise<void> {
  if (window.TossPayments) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SDK;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("결제창을 불러오지 못했어요."));
    document.head.appendChild(s);
  });
}

/** 토스 결제창으로 카드 등록(빌링 인증). 끝나면 /api/billing/success?plan=... 로 돌아와요 */
export function CardRegisterButton({ clientKey, customerKey, plan, label, className }: { clientKey: string; customerKey: string; plan: string; label: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    setBusy(true);
    setError(null);
    try {
      await loadSdk();
      const payment = window.TossPayments!(clientKey).payment({ customerKey });
      const origin = window.location.origin;
      await payment.requestBillingAuth({
        method: "CARD",
        successUrl: `${origin}/api/billing/success?plan=${encodeURIComponent(plan)}`,
        failUrl: `${origin}/pricing`,
      });
    } catch (e: any) {
      // 사용자가 결제창을 닫은 경우는 조용히
      if (e?.code !== "USER_CANCEL") setError(e?.message ?? "결제창을 열지 못했어요.");
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" onClick={onClick} disabled={busy} className={className}>
        {busy ? "결제창 여는 중…" : label}
      </button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
