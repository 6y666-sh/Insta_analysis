import Link from "next/link";
import { requireAccount } from "@/lib/guard";
import { getStore } from "@/lib/store";
import { MAX_COMPETITORS, isMockMode } from "@/lib/config";
import { colorFor } from "@/lib/colors";
import { formatKstDateTime } from "@/lib/dates";
import { CATEGORY_LABEL, type Category } from "@/lib/types";
import { Card, Dot, PageTitle } from "@/components/ui";
import { AddCompetitorForm } from "@/components/AddCompetitorForm";
import { AiModelSettingsForm } from "@/components/AiModelSettingsForm";
import { canEditAiSettings, getAiModelSettings } from "@/lib/ai/models";
import { getAgentSettings } from "@/lib/ai/agents";
import { contentUsage, getPlan } from "@/lib/billing";
import { disconnectAction, removeCompetitorAction, updateCategoryAction } from "../actions";

import { SAMPLE_PHOTOS } from "@/lib/samples";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const account = await requireAccount();
  const [competitors, aiModels, aiAgents, { plan }, usage] = await Promise.all([getStore().listCompetitors(account.id), getAiModelSettings(), getAgentSettings(), getPlan(account.id), contentUsage(account.id)]);
  const maxCompetitors = Math.min(MAX_COMPETITORS, plan.competitors);

  return (
    <div className="space-y-4">
      <PageTitle title="설정" desc="분석할 계정 관리와 인스타 연결" />

      <Link href="/pricing" className="block rounded-2xl border border-neutral-200 bg-white p-4 text-sm shadow-sm">
        <div className="flex items-baseline justify-between">
          <span className="font-semibold text-neutral-900">요금제: {plan.name} →</span>
          <span className="text-xs text-neutral-500">
            이번 달 콘텐츠 {usage.used}/{usage.limit}개
          </span>
        </div>
        <div className="mt-0.5 text-xs text-neutral-500">요금제 바꾸기·카드·결제 기록·해지</div>
      </Link>

      <Link href="/automation" className="block rounded-2xl border border-neutral-200 bg-white p-4 text-sm shadow-sm">
        <div className="font-semibold text-neutral-900">콘텐츠 자동화 →</div>
        <div className="mt-0.5 text-xs text-neutral-500">기획·승인 카드·예약 발행·멈춤 상태를 한 화면에서 봐요</div>
      </Link>

      <Card title={`분석할 계정 (${competitors.length}/${maxCompetitors})`} subtitle="처음 넣을 때 최근 게시물 100개를 가져와 바로 분석하고, 매일 새벽 3시에 새 지표를 모아요. 팔로워 그래프는 넣은 날부터 쌓여요.">
        <ul className="mb-4 divide-y divide-neutral-100">
          {competitors.map((c) => (
            <li key={c.id} className="flex items-center gap-2 py-2.5">
              <Dot color={colorFor(c.colorSlot)} />
              <div className="min-w-0 flex-1">
                <Link href={`/analysis/${encodeURIComponent(c.id)}`} className="block truncate text-sm font-medium text-brand-700 underline">
                  {c.name ?? c.username}
                </Link>
                <div className="text-xs text-neutral-500">
                  @{c.username} · {formatKstDateTime(c.createdAt)} 등록
                </div>
                {c.status === "unavailable" && <div className="mt-0.5 text-xs text-red-600">{c.statusMessage}</div>}
              </div>
              <form action={removeCompetitorAction}>
                <input type="hidden" name="id" value={c.id} />
                <button className="rounded-lg border border-neutral-300 px-2.5 py-1 text-xs text-neutral-700">삭제</button>
              </form>
            </li>
          ))}
        </ul>
        <AddCompetitorForm disabled={competitors.length >= maxCompetitors} />
        {competitors.length >= maxCompetitors && maxCompetitors < MAX_COMPETITORS && (
          <p className="mt-2 text-xs text-brand-700">
            {plan.name} 요금제는 {plan.competitors}곳까지예요. <Link href="/pricing" className="underline">요금제 올리기 →</Link>
          </p>
        )}
        {isMockMode() && (
          <p className="mt-2 text-xs text-amber-700">체험 모드: 아무 아이디나 넣으면 예시 데이터가 만들어져요. personal_로 시작하는 아이디는 개인 계정으로 처리돼요.</p>
        )}
      </Card>

      <Card title="가게 정보" subtitle="메뉴·말투·찍을 수 있는 것. 게시물을 만들 때 써요.">
        <Link href="/onboarding" className="block rounded-xl bg-ig py-2.5 text-center text-sm font-semibold text-white">
          가게 정보 보기·고치기
        </Link>
      </Card>

      <Card title="업종" subtitle="AI 제안을 업종에 맞게 만들 때 써요">
        <form action={updateCategoryAction} className="flex gap-2">
          <select name="category" defaultValue={account.category} className="flex-1 rounded-xl border border-neutral-300 px-3 py-2.5 text-sm">
            {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
          <button className="rounded-xl bg-ig px-4 text-sm font-semibold text-white">저장</button>
        </form>
      </Card>

      <Card
        title="AI 모델"
        subtitle="기능마다 Haiku(싸고 빠름)와 Sonnet(더 꼼꼼함) 중 골라요. 서비스 전체에 적용돼요."
        action={
          <Link href="/settings/ai-compare" className="shrink-0 rounded-lg border border-neutral-300 px-2.5 py-1 text-xs text-neutral-700">
            결과 비교
          </Link>
        }
      >
        <AiModelSettingsForm settings={aiModels} agents={aiAgents} canEdit={canEditAiSettings(account)} />
      </Card>

      <Card title="인스타 연결">
        <p className="text-sm text-neutral-700">@{account.username} 계정이 연결돼 있어요.</p>
        {account.tokenExpiresAt && <p className="mt-1 text-xs text-neutral-500">연결 만료: {formatKstDateTime(account.tokenExpiresAt)}</p>}
        <div className="mt-3 flex gap-2">
          <a href="/api/auth/facebook" className="flex-1 rounded-xl border border-neutral-300 py-2.5 text-center text-sm text-neutral-800">
            다시 연결
          </a>
          <form action={disconnectAction} className="flex-1">
            <button className="w-full rounded-xl border border-red-200 py-2.5 text-sm text-red-600">연결 해제 및 데이터 삭제</button>
          </form>
        </div>
      </Card>
      <Link href="/welcome?replay=1" className="block md:hidden rounded-2xl border border-neutral-200 bg-white p-4 text-sm font-medium text-neutral-800">
        🐥 튜토리얼 다시 보기
      </Link>
      <p className="px-1 text-[11px] leading-relaxed text-neutral-400">
        예시 사진: Unsplash 무료 사진 ({SAMPLE_PHOTOS.map((x) => x.credit).filter((v, j, a) => a.indexOf(v) === j).join(", ")})
      </p>
    </div>
  );
}
