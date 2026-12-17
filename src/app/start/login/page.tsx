import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PLANS, isPurchasable } from "@/lib/billing";
import { getCurrentAccount } from "@/lib/session";
import { PILOT_ART } from "@/lib/pilotArt";
import { PilotScreen } from "@/components/welcome/PilotScreen";
import { LOGIN_ERRORS as ERRORS } from "@/lib/loginErrors";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "로그인 · 인스타 파일럿" };


export default async function StartLoginPage({ searchParams }: { searchParams: Promise<{ plan?: string; error?: string }> }) {
  const { plan, error } = await searchParams;
  if (await getCurrentAccount()) redirect("/");

  const paid = isPurchasable(plan) ? PLANS[plan] : null;
  // 유료 플랜을 골랐으면 로그인 뒤 요금제 화면으로 바로 보내요
  const loginHref = paid ? `/api/auth/facebook?next=${encodeURIComponent(`/pricing?pick=${paid.id}`)}` : "/api/auth/facebook";
  const message = error ? (ERRORS[error] ?? ERRORS.failed) : null;

  return (
    <PilotScreen>
      <div className="flex flex-1 flex-col px-6 pb-8 pt-10">
        <img src={PILOT_ART.fly.src} alt="비행기를 탄 병아리" className="mx-auto w-[78%] max-w-[300px]" />
        <img src={PILOT_ART.logo.src} alt="인스타 파일럿" className="mx-auto mt-3 w-[72%] max-w-[290px]" />
        <p className="mt-3 text-center text-sm text-neutral-600">
          카페 · 네일 · 뷰티 사장님을 위한 인스타 도우미
          {paid && (
            <>
              <br />
              <b className="text-brand-700">
                {paid.name} 플랜({paid.price.toLocaleString("ko-KR")}원/월)
              </b>
              은 연결 뒤 카드를 등록하면 시작돼요.
            </>
          )}
        </p>

        {message && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{message}</p>}

        <a href={loginHref} className="pl-round mt-6 block w-full rounded-2xl bg-[#1877f2] py-4 text-center text-lg text-white shadow-md">
          Facebook으로 인스타 연결하기
        </a>

        <div className="mt-4 rounded-2xl bg-white/80 p-4 text-[13px] text-neutral-600">
          <p className="font-semibold text-neutral-900">연결 전에 확인해 주세요</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            <li>인스타 계정이 비즈니스 또는 크리에이터 계정이어야 해요.</li>
            <li>그 인스타 계정이 Facebook 페이지와 연결돼 있어야 해요.</li>
            <li>지금은 베타 기간이라 초대받은 테스터 계정만 연결할 수 있어요.</li>
          </ul>
        </div>

        <p className="mt-4 text-center text-[11px] leading-relaxed text-neutral-500">
          공식 Instagram API로 공개된 지표만 봐요. 개인 계정 추적이나 스크래핑은 하지 않아요.
          <br />
          <Link href="/privacy">개인정보처리방침</Link> · <Link href="/terms">이용약관</Link>
        </p>
        <div className="mt-auto flex justify-center gap-4 pt-6 text-xs text-neutral-500">
          <Link href="/start/plan">← 플랜 다시 고르기</Link>
          <Link href="/welcome?replay=1">튜토리얼 다시 보기</Link>
        </div>
      </div>
    </PilotScreen>
  );
}
