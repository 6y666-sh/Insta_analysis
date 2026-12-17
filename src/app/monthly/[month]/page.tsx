import Link from "next/link";
import { getPlan } from "@/lib/billing";
import { UpgradeNotice } from "@/components/billing/UpgradeNotice";
import { notFound } from "next/navigation";
import { requireAccount } from "@/lib/guard";
import { getStore } from "@/lib/store";
import { colorFor } from "@/lib/colors";
import { formatKstDateTime } from "@/lib/dates";
import { CONTENT_TYPE_LABEL } from "@/lib/types";
import { isValidMonth, lastCompletedMonth, monthLabel, shortDay } from "@/lib/monthly/months";
import { ensureLatestMonthlyReport } from "@/lib/monthly";
import { refsOf, type HitCard, type MonthlyPostCard } from "@/lib/monthly/types";
import { fillMenu, type Formula } from "@/lib/formulas";
import { TOPICS } from "@/lib/formulas/topics";
import type { ContentType } from "@/lib/types";
import { regenerateMonthlyReportAction, saveMonthlyInputAction } from "@/app/actions";
import { Card, PageTitle } from "@/components/ui";
import { HBars } from "@/components/HBars";
import { TypeTile } from "@/components/monthly/TypeTile";
import { FollowerChart } from "@/components/monthly/FollowerChart";
import { DraftView } from "@/components/monthly/DraftView";
import { DraftAllButton, DraftButton } from "@/components/monthly/DraftButtons";

export const dynamic = "force-dynamic";

const n = (v: number | null | undefined, unit = "") => (v === null || v === undefined ? "-" : `${Math.round(v).toLocaleString("ko-KR")}${unit}`);

function Change({ now, prev, unit, digits = 0 }: { now: number | null; prev: number | null; unit: string; digits?: number }) {
  if (now === null || prev === null) return <span className="text-neutral-400">지난달 기록 없음</span>;
  const d = now - prev;
  const txt = `${Math.abs(d).toLocaleString("ko-KR", { maximumFractionDigits: digits })}${unit}`;
  if (Math.abs(d) < 10 ** -digits) return <span className="text-neutral-500">지난달과 같아요</span>;
  return <span className={d > 0 ? "text-emerald-700" : "text-red-600"}>{d > 0 ? `▲ ${txt}` : `▼ ${txt}`}</span>;
}

function Kpi({ label, value, change }: { label: string; value: string; change: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-neutral-50 p-3">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="mt-0.5 text-2xl font-extrabold tracking-tight text-neutral-900">{value}</div>
      <div className="mt-0.5 text-xs font-semibold">{change}</div>
    </div>
  );
}

function PostCard({ p, rank }: { p: MonthlyPostCard; rank: string }) {
  return (
    <div className={`flex flex-col overflow-hidden rounded-xl border ${p.isMine ? "border-neutral-200" : "border-orange-300"}`}>
      <TypeTile type={p.contentType} size="lg" badge={rank} />
      <div className="flex flex-1 flex-col gap-0.5 p-2.5">
        <div className="truncate text-[11px] text-neutral-500">
          {p.isMine ? "우리 가게" : p.ownerName} · {formatKstDateTime(p.timestamp)}
        </div>
        <div className="line-clamp-2 text-sm font-semibold text-neutral-900">{p.title}</div>
        <div className="text-xl font-extrabold text-neutral-900">
          {p.big}
          <span className="ml-1 text-xs font-medium text-neutral-500">{p.bigLabel}</span>
        </div>
        {p.note && <div className="text-xs text-neutral-500">{p.note}</div>}
        <a href={p.permalink} target="_blank" rel="noreferrer" className="mt-auto pt-1.5 text-sm font-medium text-brand-700">
          인스타에서 보기 ↗
        </a>
        {p.competitorId && (
          <Link href={`/inspire/${encodeURIComponent(p.competitorId)}/${encodeURIComponent(p.id)}`} className="text-xs text-neutral-500 underline">
            우리 가게 버전 만들기
          </Link>
        )}
      </div>
    </div>
  );
}

function HitCardView({ h }: { h: HitCard }) {
  return (
    <a href={h.permalink} target="_blank" rel="noreferrer" className="flex flex-col overflow-hidden rounded-xl border border-neutral-200 hover:border-brand-400">
      <TypeTile type={h.contentType} size="lg" badge={h.source === "hashtag" ? "#" : undefined} />
      <div className="flex flex-1 flex-col gap-0.5 p-2.5">
        <div className="truncate text-[11px] text-neutral-500">{h.ownerLabel}</div>
        <div className="line-clamp-2 text-sm font-semibold text-neutral-900">{h.title}</div>
        <div className="text-lg font-extrabold leading-tight text-brand-700">{h.liftText}</div>
        <div className="text-xs text-neutral-500">
          좋아요·댓글 {h.reactions.toLocaleString("ko-KR")}개{h.per100 !== null ? ` · 팔로워 100명 중 ${h.per100}명` : ""}
        </div>
        <div className="mt-auto pt-1 text-[11px] text-neutral-500">{h.topicLabel}</div>
        <span className="text-sm font-medium text-brand-700">인스타에서 보기 ↗</span>
      </div>
    </a>
  );
}

function FormulaCardView({ f, uses }: { f: Formula; uses: number }) {
  return (
    <div className="min-w-0 rounded-xl border border-neutral-200 p-3">
      <div className="flex gap-3">
        <TypeTile type={f.contentType} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="text-base font-extrabold leading-snug text-neutral-900">{f.name}</div>
          <div className="mt-0.5 flex flex-wrap gap-1 text-[11px]">
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-700">{TOPICS[f.topic].label}</span>
            {f.evidenceCount > 0 ? (
              <span className="rounded-full bg-brand-50 px-2 py-0.5 font-semibold text-brand-700">
                근거 {f.evidenceCount}개 · 평소의 {f.avgLift.toFixed(1)}배
              </span>
            ) : (
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-500">기본 공식</span>
            )}
            {f.weak && f.evidenceCount > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">근거 적음</span>}
            {uses > 0 && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800">이번 달 {uses}개에 씀</span>}
          </div>
        </div>
      </div>
      <p className="mt-2 text-sm text-neutral-700">{f.summary}</p>
      <ol className="mt-2 space-y-1">
        {f.steps.map((s, i) => (
          <li key={i} className="flex gap-2 text-sm text-neutral-800">
            <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ig text-[11px] font-bold text-white">{i + 1}</span>
            <span className="min-w-0">{fillMenu(s, "○○")}</span>
          </li>
        ))}
      </ol>
      {f.refs.length > 0 && (
        <ul className="mt-2 space-y-1">
          {f.refs.slice(0, 2).map((r, i) => (
            <li key={i} className="min-w-0">
              <a href={r.permalink} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 rounded-lg bg-neutral-50 p-1.5 text-xs hover:bg-brand-50">
                <TypeTile type={r.contentType} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-neutral-900">{r.label}</span>
                  <span className="block font-bold text-brand-700">{r.liftText} ↗</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const typeCount = (plan: { contentType: ContentType }[], t: ContentType) => plan.filter((p) => p.contentType === t).length;

export default async function MonthlyReportPage({ params, searchParams }: { params: Promise<{ month: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { month } = await params;
  const { saved } = await searchParams;
  if (!isValidMonth(month)) notFound();
  const account = await requireAccount();
  if (!(await getPlan(account.id)).plan.monthlyReport)
    return (
      <div className="space-y-4">
        <PageTitle title="월간 리포트" desc="매달 1일 아침에 지난달 분석과 다음 달 올릴 게시물 목록이 올라와요." />
        <UpgradeNotice title="월간 리포트는 프로 요금제부터 쓸 수 있어요" desc="지난달 분석, 경쟁 가게 비교, 다음 달 게시물 12개 제안과 초안까지 매달 자동으로 만들어 드려요." />
      </div>
    );
  if (month === lastCompletedMonth(new Date())) await ensureLatestMonthlyReport(account);
  const report = await getStore().getMonthlyReport(account.id, month);
  if (!report) notFound();
  const d = report.data;
  const s = d.summary;
  const remaining = d.plan.filter((p) => !d.drafts[p.id]).length;
  const growthTotal = d.growthEvents.reduce((a, e) => a + e.gain, 0);
  const profile = await getStore().getStoreProfile(account.id);
  const storeName = profile?.storeName || account.name || account.username;

  return (
    <div className="space-y-4">
      {/* 1. 이번 달 게시물 한눈에 */}
      <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200">
        <div className="text-xs text-neutral-500">
          {storeName} · {d.planMonth.slice(0, 4)}년 {monthLabel(d.planMonth)}
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-neutral-900">
              {monthLabel(d.planMonth)} 게시물 {d.plan.length}개
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              {d.hitsTotal ? `같은 업종 잘된 게시물 ${d.hitsTotal}개에서 뽑은 공식으로 만들었어요` : "업종 공식으로 만들었어요"}
            </p>
          </div>
          <div className="rounded-2xl bg-brand-600 px-4 py-2 text-white">
            <span className="text-3xl font-extrabold">{remaining === 0 ? "완성" : `${d.plan.length - remaining}/${d.plan.length}`}</span>
            <span className="ml-1 text-sm font-semibold">초안</span>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <Kpi label="릴스" value={`${typeCount(d.plan, "reels")}개`} change={<span className="text-neutral-500">새 손님 모으기</span>} />
          <Kpi label="카드뉴스" value={`${typeCount(d.plan, "carousel")}개`} change={<span className="text-neutral-500">저장 늘리기</span>} />
          <Kpi label="사진 1장" value={`${typeCount(d.plan, "photo")}개`} change={<span className="text-neutral-500">댓글 늘리기</span>} />
        </div>
        {saved === "profile" && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">가게 정보를 저장하고 게시물 계획을 우리 가게에 맞게 다시 짰어요.</p>}
        {d.usedProfile === false && (
          <Link href="/onboarding" className="mt-3 block rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900">
            가게 정보를 5분만 넣어 주시면 우리 가게 메뉴·말투로 다시 만들어 드려요 →
          </Link>
        )}
      </section>

      {/* 2. 이번 달 정보 (매달 1일 입력) */}
      <Card title={`${monthLabel(d.planMonth)} 정보`} subtitle="없으면 비워 두세요. 저장하면 게시물 계획을 다시 짜요 (그대로인 게시물의 초안은 남아요).">
        <form action={saveMonthlyInputAction} className="space-y-2">
          <input type="hidden" name="month" value={month} />
          <label className="block text-xs text-neutral-500">
            신메뉴·시즌 메뉴 (쉼표로 나눠서, 3개까지)
            <input name="newMenus" defaultValue={d.usedInput?.newMenus.join(", ") ?? ""} placeholder="예: 뱅쇼 라떼, 밤 소금빵" className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-2.5 text-[15px]" maxLength={100} />
          </label>
          <label className="block text-xs text-neutral-500">
            행사·예약 (2개까지)
            <input name="events" defaultValue={d.usedInput?.events.join(", ") ?? ""} placeholder="예: 크리스마스 케이크 예약" className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-2.5 text-[15px]" maxLength={100} />
          </label>
          <label className="block text-xs text-neutral-500">
            쉬는 날 (날짜만)
            <input name="closedDays" defaultValue={d.usedInput?.closedDays.join(", ") ?? ""} placeholder="예: 25, 31" className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-2.5 text-[15px]" maxLength={60} />
          </label>
          <button type="submit" className="w-full rounded-xl bg-ig py-3 text-sm font-semibold text-white">
            저장하고 계획 다시 짜기
          </button>
        </form>
      </Card>

      {/* 3. 같은 업종 잘된 게시물 → 공식 */}
      {d.hits && d.hits.length > 0 && (
        <Card title="요즘 같은 업종에서 잘된 게시물" subtitle="계정 규모에 비해 반응이 컸던 게시물이에요. 카드를 누르면 인스타에서 바로 봐요.">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {d.hits.map((h) => (
              <HitCardView key={h.id} h={h} />
            ))}
          </div>
          <p className="mt-2 text-[11px] text-neutral-500">평소의 몇 배 = 그 계정(해시태그는 같은 해시태그) 게시물의 보통 좋아요·댓글과 비교한 값</p>
        </Card>
      )}

      {d.formulas && d.formulas.length > 0 && (
        <Card title="이번 달 쓰는 공식" subtitle="잘된 게시물들의 공통 구성이에요. 문장이 아니라 순서라서 그대로 따라 해도 베끼기가 아니에요.">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {d.formulas.map((f) => (
              <FormulaCardView key={f.id} f={f} uses={d.plan.filter((p) => p.formulaId === f.id).length} />
            ))}
          </div>
        </Card>
      )}

      {/* 4. 다음 달 게시물 → 초안 만들기 */}
      <section className="rounded-2xl border-2 border-brand-600 bg-white p-4 shadow-sm">
        <h2 className="text-xl font-extrabold text-neutral-900">{monthLabel(d.planMonth)}에 올릴 게시물 {d.plan.length}개</h2>
        <p className="mt-0.5 text-xs text-neutral-500">
          위 공식에 우리 가게 정보를 넣어 {d.planSource === "ai" ? "AI가" : "기본 규칙으로"} 짰어요. 하나씩 또는 한 번에 실제 게시물(캡션·해시태그·릴스 대본·촬영 목록)로 만들 수 있어요.
        </p>
        <div className="mt-3">
          <DraftAllButton month={month} remaining={remaining} />
        </div>
        <ol className="mt-4 space-y-3">
          {d.plan.map((p) => {
            const draft = d.drafts[p.id];
            return (
              <li key={p.id} className="rounded-xl border border-neutral-200 p-3">
                <div className="flex gap-3">
                  <TypeTile type={p.contentType} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-brand-700">
                      {shortDay(p.date)} {p.time}
                    </div>
                    <div className="text-base font-bold text-neutral-900">{p.topic}</div>
                    <div className="mt-0.5 flex flex-wrap gap-1 text-[11px]">
                      <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-700">{CONTENT_TYPE_LABEL[p.contentType]}</span>
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">목적: {p.goal}</span>
                      {p.formulaName && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-brand-700">공식: {p.formulaName}</span>}
                      {draft && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800">게시물 완성</span>}
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-sm text-neutral-700">왜? {p.reason}</p>
                {refsOf(p).map((r, i) => (
                  <a key={i} href={r.permalink} target="_blank" rel="noreferrer" className="mt-1 block truncate text-xs text-brand-700">
                    근거 게시물: {r.label}
                    {r.liftText ? ` (${r.liftText})` : ""} ↗
                  </a>
                ))}
                {draft && <DraftView draft={draft} />}
                <DraftButton month={month} itemId={p.id} made={!!draft} />
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-[11px] text-neutral-500">
          근거 게시물은 구성만 참고하고 문장은 새로 써요. 입력하지 않은 가격·혜택은 [가격]처럼 빈칸으로 남기니 직접 채워 주세요.
        </p>
      </section>

      {/* 5. 지난달 우리 가게 확인 */}
      <h2 className="pt-2 text-lg font-extrabold text-neutral-900">지난달 우리 가게 확인</h2>
      {/* 5-1. 지난달 우리 가게 성과 */}
      <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200">
        <div className="text-xs text-neutral-500">
          {account.name ?? account.username} · {month.slice(0, 4)}년 {monthLabel(month)} 성과
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-2xl font-extrabold tracking-tight text-neutral-900">{d.headline}</h3>
            <p className="mt-1 text-sm text-neutral-600">{d.subline}</p>
          </div>
          {s.followerDelta !== null && (
            <div className="rounded-2xl bg-brand-600 px-4 py-2 text-white">
              <span className="text-3xl font-extrabold">{s.followerDelta >= 0 ? `+${n(s.followerDelta)}` : n(s.followerDelta)}</span>
              <span className="ml-1 text-sm font-semibold">팔로워</span>
            </div>
          )}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Kpi label="올린 게시물" value={`${s.posts}개`} change={<Change now={s.posts} prev={s.prevPosts} unit="개" />} />
          <Kpi label="게시물 1개당 본 사람" value={n(s.avgReach, "명")} change={<Change now={s.avgReach} prev={s.prevAvgReach} unit="명" />} />
          <Kpi label="저장 수" value={n(s.saved, "번")} change={<Change now={s.saved} prev={s.prevSaved} unit="번" />} />
          <Kpi
            label="팔로워 100명 중 반응"
            value={s.reactionsPer100 === null ? "-" : `${s.reactionsPer100}명`}
            change={<Change now={s.reactionsPer100} prev={s.prevReactionsPer100} unit="명" digits={1} />}
          />
        </div>
        <p className="mt-2 text-[11px] text-neutral-500">반응 = 좋아요나 댓글을 단 사람 · 저장 = 나중에 다시 보려고 담아 둔 횟수</p>
      </section>

      {/* 2. 팔로워가 늘어난 이유 */}
      <Card
        title="팔로워가 늘어난 이유"
        subtitle={
          d.growthEvents.length
            ? `늘어난 팔로워 중 ${growthTotal.toLocaleString("ko-KR")}명이 아래 게시물을 올린 다음 날 늘었어요`
            : "이번 달은 팔로워가 크게 뛴 날이 없었어요"
        }
      >
        <FollowerChart series={d.followerSeries} events={d.growthEvents} />
        {d.growthEvents.length > 0 && (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {d.growthEvents.map((e, i) => (
              <li key={e.postId} className="min-w-0">
                <a href={e.permalink} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-3 rounded-xl border border-neutral-200 p-2 hover:border-brand-400">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
                  <TypeTile type={e.contentType} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-extrabold text-brand-700">+{e.gain}명</span>
                    <span className="block truncate text-sm font-medium text-neutral-900">{e.title}</span>
                    <span className="block text-xs text-neutral-500">
                      {shortDay(e.date)} {CONTENT_TYPE_LABEL[e.contentType]} · 인스타에서 보기 ↗
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* 3. 경쟁 가게 비교 */}
      <Card title="경쟁 가게와 비교" subtitle="팔로워가 많이 늘어난 순서예요. 경쟁 가게는 누구나 볼 수 있는 숫자로 계산했어요.">
        <HBars
          bars={d.rows.map((r) => ({
            label: `${r.isMe ? "⭐ " : ""}${r.name}`,
            value: Math.max(0, r.growthRate ?? 0),
            display: r.growthRate === null ? "-" : `${(r.growthRate * 100).toFixed(1)}% (${r.followerDelta! >= 0 ? "+" : ""}${n(r.followerDelta)}명)`,
            color: colorFor(r.colorSlot),
          }))}
        />
        <div className="-mx-1 mt-4 overflow-x-auto">
          <table className="w-full min-w-[320px] text-sm">
            <thead>
              <tr className="text-left text-xs text-neutral-500">
                <th className="px-1 pb-2 font-medium">가게</th>
                <th className="px-1 pb-2 text-right font-medium whitespace-nowrap">게시물</th>
                <th className="px-1 pb-2 text-right font-medium whitespace-nowrap">그중 릴스</th>
                <th className="px-1 pb-2 text-right font-medium whitespace-nowrap">100명 중 반응</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.username} className={`border-t border-neutral-100 ${r.isMe ? "bg-brand-50/60 font-semibold" : ""}`}>
                  <td className="px-1 py-2">{r.isMe ? `${r.name} (우리)` : r.name}</td>
                  <td className="px-1 py-2 text-right">{r.posts}개</td>
                  <td className="px-1 py-2 text-right">{r.reels}개</td>
                  <td className="px-1 py-2 text-right">{r.reactionsPer100 === null ? "-" : `${r.reactionsPer100}명`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* 4. 잘된 게시물 */}
      <Card title="지난달 우리 가게에서 잘된 게시물" subtitle="카드를 눌러 인스타그램에서 바로 볼 수 있어요. 주황 테두리는 경쟁 가게예요.">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {d.myTopPosts.map((p, i) => (
            <PostCard key={p.id} p={p} rank={`${i + 1}위`} />
          ))}
          {d.competitorTopPosts.map((p) => (
            <PostCard key={p.id} p={p} rank="경쟁" />
          ))}
        </div>
      </Card>

      {/* 5. 형식·시간대 */}
      <Card title="어떤 게시물을 많이 봤을까요?" subtitle="게시물 1개당 평균 몇 명이 봤는지">
        <div className="grid gap-5 sm:grid-cols-2">
          <HBars bars={d.myTypes.map((t) => ({ label: `${t.label} (${t.count}개)`, value: t.value ?? 0, display: n(t.value, "명"), color: "#c13584" }))} />
          <HBars bars={d.mySlots.map((t) => ({ label: `${t.label} (${t.count}개)`, value: t.value ?? 0, display: n(t.value, "명"), color: "#f47230" }))} />
        </div>
        {d.findings.length > 0 && (
          <ul className="mt-4 space-y-1.5">
            {d.findings.map((f, i) => (
              <li key={i} className="rounded-lg bg-neutral-50 p-2.5 text-sm text-neutral-800">
                {f}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <form action={regenerateMonthlyReportAction} className="text-center">
        <input type="hidden" name="month" value={month} />
        <button type="submit" className="text-xs text-neutral-400 underline">
          최신 데이터로 처음부터 다시 만들기 (만든 초안은 지워져요)
        </button>
      </form>
      <p className="text-center text-[11px] text-neutral-400">{formatKstDateTime(report.generatedAt)} 생성</p>
    </div>
  );
}
