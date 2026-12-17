import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PLANS, PLAN_ORDER, won } from "@/lib/billing";
import { getCurrentAccount } from "@/lib/session";
import { PILOT_ART } from "@/lib/pilotArt";
import { PilotScreen } from "@/components/welcome/PilotScreen";
import { PlanPicker, type PlanCard } from "@/components/welcome/PlanPicker";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "플랜 선택 · 인스타 파일럿" };

export default async function StartPlanPage() {
  if (await getCurrentAccount()) redirect("/pricing");

  const plans: PlanCard[] = PLAN_ORDER.filter((id) => !PLANS[id].comingSoon).map((id) => {
    const p = PLANS[id];
    return {
      id,
      name: p.name,
      price: won(p.price),
      tagline: p.tagline,
      recommended: id === "basic",
      features: [
        `경쟁 가게 ${p.competitors}곳 분석`,
        `콘텐츠 월 ${p.contentPerMonth}개 만들기`,
        p.monthlyReport ? "월간 리포트" : "주간 리포트",
        ...(p.schedulePost ? ["인스타 예약 게시"] : []),
      ],
    };
  });

  return (
    <PilotScreen>
      <div className="flex flex-1 flex-col px-5 pb-8 pt-8">
        <h1 className="pl-round text-center text-[25px] leading-snug text-neutral-900">
          나에게 맞는 플랜을
          <br />
          선택하세요 ✈️
        </h1>
        <img src={PILOT_ART.notice.src} alt="" className="mx-auto mt-3 -mb-3 w-24" />
        <PlanPicker plans={plans} />
        <p className="mt-3 text-center text-xs text-neutral-500">유료 플랜은 인스타 연결 뒤 카드를 등록하면 시작돼요. 언제든 해지할 수 있어요.</p>
        <Link href="/welcome?replay=1" className="mt-4 text-center text-xs text-neutral-400 underline">
          튜토리얼 다시 보기
        </Link>
      </div>
    </PilotScreen>
  );
}
