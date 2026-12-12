import Link from "next/link";
import { requireAccount } from "@/lib/guard";
import { getStore } from "@/lib/store";
import { ensureWeeklyPlan } from "@/lib/weekly";
import { KINDS } from "@/lib/kinds";
import { CONTENT_TYPE_LABEL } from "@/lib/types";
import { formatWeekRange } from "@/lib/dates";
import { swapRecAction } from "@/app/create/actions";
import { buildDesign } from "@/lib/design";
import { pickSamplePhotos } from "@/lib/samples";
import { SlideView } from "@/components/design/SlideView";

export const dynamic = "force-dynamic";

const FORMAT_ICON = { reels: "🎬", carousel: "📚", photo: "📷" } as const;
const SLOT_LABEL = { trend: "이번 주 뜨는 종류", try: "새로 시도", input: "입력하신 내용" } as const;

export default async function WeekPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const account = await requireAccount();
  const store = getStore();
  const [plan, profile] = await Promise.all([ensureWeeklyPlan(account), store.getStoreProfile(account.id)]);
  const designs = await Promise.all(plan.recs.map((r) => store.getDesign(account.id, r.id)));
  const input = await store.getMonthlyInput(account.id, plan.weekStart.slice(0, 7));
  // 미리보기: 완성본이 있으면 그것, 없으면 메뉴·종류에 맞는 예시 사진으로
  const previews = plan.recs.map((r, i) => {
    if (designs[i]) return { design: designs[i]!, sample: false };
    const photoIds = pickSamplePhotos(account.category, r.kindId, r.menu ?? r.input, KINDS[r.kindId].photos);
    const design = buildDesign({ recId: r.id, kindId: r.kindId, menu: r.menu ?? r.input, draft: r.draft, profile, input, storeName: profile?.storeName || account.name || account.username, photoIds, theme: profile?.theme, color: profile?.color });
    return { design, sample: photoIds.length > 0 };
  });
  const maxScore = Math.max(1, ...plan.trends.map((t) => t.score));

  return (
    <div className="space-y-5">
      <header>
        <p className="text-sm text-neutral-500">{formatWeekRange(plan.weekStart)} · 매주 월요일 새로 나와요</p>
        <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900">이번 주 게시물 {plan.recs.length}개</h1>
        <p className="mt-1 text-sm text-neutral-600">같은 업종에서 요즘 잘되는 종류를 골랐어요. 사진만 올리면 바로 올릴 수 있는 이미지와 캡션이 완성돼요.</p>
      </header>

      {saved === "profile" && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">가게 정보를 저장했어요. 이번 주 추천도 우리 가게에 맞게 다시 골랐어요.</p>}

      {!profile && (
        <Link href="/onboarding" className="block rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          가게 정보를 넣으면 메뉴·가격·말투가 들어간 게시물로 바뀌어요. 5분이면 끝나요 →
        </Link>
      )}

      {plan.trends.length > 0 && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-bold text-neutral-900">이번 주 뜨는 종류</h2>
          <p className="text-xs text-neutral-500">같은 업종 잘된 게시물 기준 · 지난 {plan.trendWindowDays}일</p>
          <ol className="mt-3 space-y-2">
            {plan.trends.map((t, i) => (
              <li key={t.kindId} className="text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate">
                    <b className="mr-1 text-neutral-400">{i + 1}</b>
                    {FORMAT_ICON[KINDS[t.kindId].format]} {KINDS[t.kindId].label}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-xs text-neutral-500">
                    {t.count}개 · 평소의 {t.avgLift.toFixed(1)}배
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-neutral-100">
                  <div className="h-1.5 rounded-full bg-blue-500" style={{ width: `${Math.max(6, (t.score / maxScore) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="space-y-3">
        {plan.recs.map((r, i) => {
          const k = KINDS[r.kindId];
          const done = designs[i];
          return (
            <article key={r.id} className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="rounded-full bg-neutral-900 px-2 py-0.5 font-semibold text-white">
                  {FORMAT_ICON[r.format]} {CONTENT_TYPE_LABEL[r.format]}
                </span>
                <span className={`rounded-full px-2 py-0.5 font-semibold ${r.slot === "try" ? "bg-emerald-50 text-emerald-700" : r.slot === "input" ? "bg-amber-50 text-amber-800" : "bg-blue-50 text-blue-700"}`}>{SLOT_LABEL[r.slot]}</span>
                {done && <span className="rounded-full bg-emerald-600 px-2 py-0.5 font-semibold text-white">완성 ✓</span>}
              </div>
              <div className="mt-2 flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-bold text-neutral-900">
                    {k.label}
                    {r.menu ? <span className="font-medium text-neutral-500"> · {r.menu}</span> : r.input ? <span className="font-medium text-neutral-500"> · {r.input}</span> : null}
                  </h2>
                  <p className="text-sm text-neutral-600">{k.example}</p>
                </div>
                <Link href={`/create/${r.id}`} className="relative w-[26%] shrink-0 overflow-hidden rounded-lg shadow-sm" aria-label="미리보기">
                  <SlideView slide={previews[i].design.slides[0]} theme={previews[i].design.theme} color={previews[i].design.color} />
                  {previews[i].sample && <span className="absolute bottom-1 left-1 rounded-full bg-black/60 px-1.5 text-[9.5px] font-bold text-white">예시 사진</span>}
                </Link>
              </div>
              {r.draft && <p className="mt-2 rounded-lg bg-neutral-50 p-2 text-sm text-neutral-800">“{r.draft.firstLine}”</p>}
              <p className="mt-2 text-xs text-neutral-500">왜? {r.reason}</p>
              {r.refs.length > 0 && (
                <ul className="mt-1 space-y-0.5">
                  {r.refs.map((ref) => (
                    <li key={ref.permalink} className="truncate text-xs">
                      <a href={ref.permalink} target="_blank" rel="noreferrer" className="text-blue-700">
                        근거 게시물: {ref.label}
                        {ref.liftText ? ` (${ref.liftText})` : ""} ↗
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 flex gap-2">
                <Link href={`/create/${r.id}`} className="flex-1 rounded-xl bg-blue-600 px-3 py-2.5 text-center text-sm font-bold text-white">
                  {done ? "완성본 열어서 고치기" : k.photos ? `사진 올리고 만들기 (${k.photos}장)` : "바로 만들기"}
                </Link>
                {!done && (
                  <form action={swapRecAction}>
                    <input type="hidden" name="recId" value={r.id} />
                    <button className="h-full rounded-xl border border-neutral-300 px-3 text-sm text-neutral-700">다른 걸로</button>
                  </form>
                )}
              </div>
            </article>
          );
        })}
      </section>

      <Link href="/calendar" className="block text-right text-sm text-blue-700">
        한 달 달력으로 보기 →
      </Link>

      <section className="rounded-2xl border border-dashed border-neutral-300 bg-white p-4">
        <p className="text-xs font-semibold text-neutral-500">이번 주 스토리 아이디어</p>
        <h2 className="mt-1 text-base font-bold text-neutral-900">{plan.story.title}</h2>
        <p className="mt-1 text-sm text-neutral-600">{plan.story.how}</p>
      </section>
    </div>
  );
}
