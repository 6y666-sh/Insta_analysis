import Link from "next/link";
import { requireAccount } from "@/lib/guard";
import { getOrCreateStrategy, loadBenchmarkPatterns, loadMyStats, BENCHMARK_DAYS } from "@/lib/benchmarks";
import { HOOK_NAME } from "@/lib/benchmarks/strategy";
import { HIT_MULTIPLIER } from "@/lib/benchmarks/patterns";
import { isMockMode } from "@/lib/config";
import { num, pct } from "@/lib/format";
import { CATEGORY_LABEL, CONTENT_TYPE_LABEL, type Category, type ContentType } from "@/lib/types";
import { Card, Empty, PageTitle, Stat } from "@/components/ui";
import { StrategyPanel } from "@/components/StrategyPanel";

export const dynamic = "force-dynamic";

const CATEGORIES: Category[] = ["cafe", "nail", "beauty"];

export default async function BenchmarksPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const account = await requireAccount();
  const { c } = await searchParams;
  const category: Category = CATEGORIES.includes(c as Category) ? (c as Category) : account.category;

  const [patterns, me, strategy] = await Promise.all([
    loadBenchmarkPatterns(category),
    loadMyStats(account),
    getOrCreateStrategy(account, category, { create: false }),
  ]);
  const types: ContentType[] = ["photo", "reels", "carousel"];
  const bestHook = patterns.bestHook ? patterns.hooks.find((h) => h.style === patterns.bestHook) : null;

  return (
    <div className="space-y-4">
      <PageTitle title="업종별 잘된 계정" desc={`운영자가 고른 ${CATEGORY_LABEL[category]} 계정들의 최근 ${BENCHMARK_DAYS}일 공개 지표로 공통 패턴을 찾았어요.`} />

      <nav className="flex gap-2">
        {CATEGORIES.map((cat) => (
          <Link
            key={cat}
            href={`/benchmarks?c=${cat}`}
            className={`rounded-full px-3 py-1.5 text-sm ${cat === category ? "bg-neutral-900 font-semibold text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200"}`}
          >
            {cat === "beauty" ? "뷰티" : CATEGORY_LABEL[cat]}
          </Link>
        ))}
      </nav>

      {isMockMode() && (
        <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
          체험 모드의 추천 계정은 모두 <b>가상 계정</b>이에요. 실제 서비스에서는 운영자가 업종별로 직접 고른 계정이 들어가요.
        </p>
      )}

      {patterns.accounts.length === 0 ? (
        <Card>
          <Empty>아직 이 업종의 추천 계정이 준비되지 않았어요.</Empty>
        </Card>
      ) : (
        <>
          <Card title="이번 주 전략" subtitle="잘된 계정 패턴 vs 사장님 계정">
            <StrategyPanel key={category} category={category} initial={strategy} />
          </Card>

          <Card title="잘된 계정들의 공통점">
            <div className="grid grid-cols-2 gap-3">
              <Stat label="주 평균 업로드" value={`${patterns.postsPerWeek.toFixed(1)}회`} sub={`사장님 ${me.postsPerWeek.toFixed(1)}회`} />
              <Stat
                label="가장 반응 좋은 유형"
                value={patterns.bestType ? CONTENT_TYPE_LABEL[patterns.bestType] : "-"}
                sub={patterns.bestType ? `평균 참여율 ${pct(patterns.typeStats.find((t) => t.contentType === patterns.bestType)?.avgEngagementRate)}` : undefined}
              />
              <Stat label="잘 되는 첫 줄" value={bestHook ? HOOK_NAME[bestHook.style] : "-"} sub={bestHook ? `상위 게시물의 ${pct(bestHook.topShare, 0)}` : undefined} />
              <Stat label="행동 유도 문구" value={pct(patterns.ctaShareTop, 0)} sub={`상위 게시물 기준 · 사장님 ${pct(me.ctaShare, 0)}`} />
            </div>

            <h3 className="mb-2 mt-4 text-sm font-semibold text-neutral-800">반응 좋은 시간대</h3>
            {patterns.bestSlots.length === 0 ? (
              <Empty>시간대를 비교할 만큼 게시물이 쌓이지 않았어요.</Empty>
            ) : (
              <ol className="space-y-1 text-sm">
                {patterns.bestSlots.map((s, i) => (
                  <li key={s.label} className="flex justify-between rounded-lg bg-neutral-50 px-3 py-2">
                    <span>
                      {i + 1}. {s.label}
                    </span>
                    <span className="text-neutral-600">
                      참여율 {pct(s.avgRate)} · {s.posts}개
                    </span>
                  </li>
                ))}
              </ol>
            )}

            <h3 className="mb-2 mt-4 text-sm font-semibold text-neutral-800">반응 좋은 해시태그</h3>
            <div className="flex flex-wrap gap-1.5">
              {patterns.topTags.map((t) => (
                <span key={t.tag} className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs text-neutral-800">
                  #{t.tag} <span className="text-neutral-500">{pct(t.avgEngagementRate)}</span>
                </span>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-neutral-500">동네 이름이 들어간 태그는 빼고 보여 드려요.</p>
          </Card>

          <Card title="유형별 비교" subtitle="평균 참여율 · 게시 비중">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-neutral-500">
                  <th className="pb-2 font-medium">유형</th>
                  <th className="pb-2 text-right font-medium">잘된 계정</th>
                  <th className="pb-2 text-right font-medium">내 가게</th>
                </tr>
              </thead>
              <tbody>
                {types.map((t) => {
                  const b = patterns.typeStats.find((s) => s.contentType === t)!;
                  const m = me.typeStats.find((s) => s.contentType === t);
                  return (
                    <tr key={t} className="border-t border-neutral-100">
                      <td className="py-2 font-medium text-neutral-800">{CONTENT_TYPE_LABEL[t]}</td>
                      <td className="py-2 text-right">
                        <div className="font-semibold">{pct(b.avgEngagementRate)}</div>
                        <div className="text-[11px] text-neutral-500">비중 {pct(b.share, 0)}</div>
                      </td>
                      <td className="py-2 text-right">
                        <div className="font-semibold">{pct(m?.avgEngagementRate)}</div>
                        <div className="text-[11px] text-neutral-500">비중 {pct(m?.share, 0)}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          <Card title="인기 게시물 TOP 5" subtitle="팔로워 대비 참여율 순">
            <ol className="space-y-3">
              {patterns.topPosts.map((p, i) => (
                <li key={p.id} className="flex gap-3">
                  <span className="w-4 shrink-0 text-right text-sm font-bold text-neutral-400">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-neutral-500">
                      @{p.ownerUsername} · {CONTENT_TYPE_LABEL[p.contentType]}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-sm text-neutral-800">{p.caption.split("\n")[0]}</p>
                    <div className="mt-0.5 flex gap-3 text-xs text-neutral-600">
                      <span className="font-semibold text-neutral-900">참여율 {pct(p.engagementRate)}</span>
                      <span>좋아요 {num(p.likeCount)}</span>
                      {!isMockMode() && (
                        <a href={p.permalink} target="_blank" rel="noreferrer" className="ml-auto text-blue-700">
                          보기
                        </a>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          <Card title="게시물이 잘 터진 계정" subtitle={`최근 ${BENCHMARK_DAYS}일 가장 잘 된 게시물의 반응(좋아요+댓글) 순`}>
            {patterns.postHits.length === 0 ? (
              <Empty>아직 비교할 게시물이 모이지 않았어요.</Empty>
            ) : (
              <ol className="space-y-3">
                {patterns.postHits.map((r, i) => (
                  <li key={r.benchmark.id} className="flex gap-3">
                    <span className="w-4 shrink-0 text-right text-sm font-bold text-neutral-400">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-neutral-900">{r.benchmark.name ?? r.benchmark.username}</span>
                        <span className="shrink-0 text-xs text-neutral-500">팔로워 {num(r.followers)}</span>
                      </div>
                      {r.bestPost && (
                        <p className="mt-0.5 line-clamp-1 text-xs text-neutral-600">
                          {CONTENT_TYPE_LABEL[r.bestPost.contentType]} · {r.bestPost.caption.split("\n")[0] || "(캡션 없음)"}
                        </p>
                      )}
                      <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-neutral-700">
                        <span className="font-semibold text-neutral-900">최고 반응 {num(r.bestPost?.reactions)}</span>
                        {r.bestVsUsual !== null && <span>평소의 {r.bestVsUsual.toFixed(1)}배</span>}
                        <span>터진 게시물 {r.hitPosts}개</span>
                        {r.bestPost?.viewCount != null && <span>조회 {num(r.bestPost.viewCount)}</span>}
                        {!isMockMode() && r.bestPost && (
                          <a href={r.bestPost.permalink} target="_blank" rel="noreferrer" className="ml-auto text-blue-700">
                            보기
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-2 text-[11px] text-neutral-500">
              터진 게시물은 그 계정 평소 반응(중앙값)의 {HIT_MULTIPLIER}배 이상 받은 게시물이에요. 가게 규모보다 게시물 자체가 잘 된 계정을 찾을 때 보세요.
            </p>
          </Card>

          <Card title={`추천 계정 ${patterns.accounts.length}곳`} subtitle="운영자가 고른 계정이에요">
            <ul className="divide-y divide-neutral-100">
              {patterns.accounts.map((a) => (
                <li key={a.benchmark.id} className="py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-neutral-900">{a.benchmark.name ?? a.benchmark.username}</div>
                      <div className="text-xs text-neutral-500">@{a.benchmark.username}</div>
                    </div>
                    {!isMockMode() && (
                      <a href={`https://www.instagram.com/${a.benchmark.username}/`} target="_blank" rel="noreferrer" className="shrink-0 text-xs text-blue-700">
                        인스타 보기
                      </a>
                    )}
                  </div>
                  {a.benchmark.note && <p className="mt-1 text-xs text-neutral-600">{a.benchmark.note}</p>}
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-neutral-700">
                    <span>팔로워 {num(a.followers)}</span>
                    {a.followerGrowthPct !== null && <span>30일 {a.followerGrowthPct >= 0 ? "+" : ""}{a.followerGrowthPct.toFixed(1)}%</span>}
                    <span>주 {a.postsPerWeek.toFixed(1)}회</span>
                    <span>참여율 {pct(a.avgRate)}</span>
                    {a.topType && <span>주로 {CONTENT_TYPE_LABEL[a.topType]}</span>}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
