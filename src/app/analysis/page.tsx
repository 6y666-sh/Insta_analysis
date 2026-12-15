import Link from "next/link";
import { requireAccount } from "@/lib/guard";
import { loadAccountData } from "@/lib/data";
import { bestHashtags, contentTypeStats, hashtagStats, rankPosts, weeklyPostCounts, type TopPostMode, average } from "@/lib/analytics";
import { formatKstDateTime, weekStartOf } from "@/lib/dates";
import { colorFor, POPULAR_COLORS } from "@/lib/colors";
import { loadPopularShops } from "@/lib/benchmarks";
import { num, pct } from "@/lib/format";
import { CATEGORY_LABEL, CONTENT_TYPE_LABEL, type ContentType } from "@/lib/types";
import { Card, Dot, Empty, PageTitle } from "@/components/ui";
import { LineChart, type LineSeries } from "@/components/LineChart";
import { HBars } from "@/components/HBars";
import { PostThumb } from "@/components/PostThumb";
import { analyzeAccount } from "@/lib/accountAnalysis";
import { signed } from "@/lib/format";
import { BenchmarkBoard } from "@/components/BenchmarkBoard";
import { inBand, loadBoard, parseBand, parsePostBand, POST_BANDS, type FollowerBand } from "@/lib/benchmarks/board";
import { isMockMode } from "@/lib/config";
import type { Category } from "@/lib/types";
import { getStore } from "@/lib/store";
import { agoText, refreshBenchmarks, refreshCompetitors } from "@/lib/refresh";

export const dynamic = "force-dynamic";
/** "지금 모으기"가 추천 가게 10여 곳을 한 번에 불러오므로 넉넉히 */
export const maxDuration = 300;

export default async function AnalysisPage({ searchParams }: { searchParams: Promise<{ bc?: string; band?: string; tp?: string; pb?: string }> }) {
  const account = await requireAccount();
  const sp = await searchParams;
  const boardCategory: Category = (["cafe", "nail", "beauty"] as const).find((c) => c === sp.bc) ?? account.category;
  const band = parseBand(sp.band);
  // 인기 게시물 칸: 탭(많이 반응한 글 / 평소보다 잘된 글) + 팔로워 구간
  const topMode: TopPostMode = sp.tp === "lift" ? "lift" : "reach";
  const postBand = parsePostBand(sp.pb);
  const topHref = (m: TopPostMode, b: FollowerBand) => `/analysis?bc=${boardCategory}&band=${band}&tp=${m}&pb=${b}#top-posts`;
  // 1시간 지난 가게는 지금 새로 가져와서 보여 줌 (실패하면 저장된 값)
  const store = getStore();
  const [myCompetitors, boardBenchmarks] = await Promise.all([store.listCompetitors(account.id), store.listBenchmarks(boardCategory)]);
  await Promise.all([refreshCompetitors(account, myCompetitors), refreshBenchmarks(account, boardBenchmarks)]);
  const [data, boardRows, popular] = await Promise.all([loadAccountData(account, 30), loadBoard(account, boardCategory), loadPopularShops(account.category, 3)]);
  const myAnalysis = analyzeAccount({ posts: data.me.posts, snapshots: data.me.snapshots, followers: data.me.followers, now: new Date() });
  const board = (
    <BenchmarkBoard
      rows={boardRows}
      me={myAnalysis}
      myLabel={`${account.name ?? account.username} (나)`}
      category={boardCategory}
      band={band}
      canCollect={!isMockMode()}
      keep={`&tp=${topMode}&pb=${postBand}`}
    />
  );

  if (data.competitors.length === 0) {
    return (
      <div className="space-y-4">
        <PageTitle title="계정 분석" desc="업종에서 잘된 가게들과 내 가게를 비교해 보세요" />
        {board}
        <Card>
          <Empty>
            직접 보고 싶은 계정이 있으면{" "}
            <Link href="/settings" className="text-brand-700 underline">
              분석할 계정으로 넣어 주세요
            </Link>
            . 10곳까지 넣을 수 있어요.
          </Empty>
        </Card>
      </div>
    );
  }

  // 내 가게 = 색 슬롯 0, 분석할 계정 = 등록 때 받은 슬롯 1~10
  const accounts = [
    { username: account.username, label: `${account.name ?? account.username} (나)`, color: colorFor(0), snapshots: data.me.snapshots, posts: data.me.posts },
    ...data.competitors.map((c) => ({
      username: c.competitor.username,
      label: c.competitor.name ?? c.competitor.username,
      color: colorFor(c.competitor.colorSlot),
      snapshots: c.snapshots,
      posts: c.posts,
    })),
    // 업종 인기 가게 (최근 30일 평균 참여율 상위 3곳)
    ...popular.map((s, i) => ({
      username: s.benchmark.username,
      label: `${s.benchmark.name ?? s.benchmark.username} (인기)`,
      color: POPULAR_COLORS[i % POPULAR_COLORS.length],
      snapshots: s.snapshots,
      posts: s.posts,
    })),
  ];
  const followersByOwner: Record<string, number> = { ...data.followersByOwner, ...Object.fromEntries(popular.map((s) => [s.benchmark.username, s.followers])) };
  const popularOwners = new Set(popular.map((s) => s.benchmark.username));
  const colorByOwner = Object.fromEntries(accounts.map((a) => [a.username, a.color]));
  const labelByOwner = Object.fromEntries(accounts.map((a) => [a.username, a.label]));
  const competitorIdByOwner = Object.fromEntries(data.competitors.map((c) => [c.competitor.username, c.competitor.id]));

  // 1. 팔로워 추이 — 규모가 다른 가게를 한 축에 놓기 위해 기간 첫날 대비 증감률(%)로 맞춤
  const followerSeries: LineSeries[] = accounts
    .filter((a) => a.snapshots.length > 0)
    .map((a) => {
      const base = a.snapshots[0].followersCount || 1;
      return {
        name: a.label,
        color: a.color,
        points: a.snapshots.map((s) => {
          const change = ((s.followersCount - base) / base) * 100;
          return { x: s.date, y: change, detail: `${num(s.followersCount)}명 (${change >= 0 ? "+" : ""}${change.toFixed(1)}%)` };
        }),
      };
    });

  // 2. 게시물 빈도 — 최근 4주 평균 주간 업로드 수
  const currentWeek = weekStartOf(new Date());
  const freq = accounts.map((a) => {
    const weeks = weeklyPostCounts(a.posts, currentWeek, 4);
    return { ...a, avg: average(weeks.map((w) => w.count)) ?? 0, weeks };
  });

  // 0. 한 표로 나란히 비교 (최근 30일 게시물 기준)
  const now = new Date();
  const compareRows = [
    { id: null as string | null, label: `${account.name ?? account.username} (나)`, color: colorFor(0), a: myAnalysis },
    ...data.competitors.map((c) => ({
      id: c.competitor.id,
      label: c.competitor.name ?? c.competitor.username,
      color: colorFor(c.competitor.colorSlot),
      a: analyzeAccount({ posts: c.posts, snapshots: c.snapshots, followers: c.followers, now }),
    })),
  ];
  const columns: { title: string; value: (a: (typeof compareRows)[number]["a"]) => number | null; text: (a: (typeof compareRows)[number]["a"]) => string }[] = [
    { title: "팔로워", value: (a) => a.followers, text: (a) => `${num(a.followers)}명` },
    { title: "30일 증감", value: (a) => a.followerDelta30, text: (a) => (a.followerDelta30 === null ? "-" : `${signed(a.followerDelta30)}명`) },
    { title: "주당 업로드", value: (a) => a.postsPerWeek, text: (a) => `${a.postsPerWeek.toFixed(1)}회` },
    { title: "100명 중 반응", value: (a) => a.per100, text: (a) => (a.per100 === null ? "-" : `${a.per100.toFixed(1)}명`) },
    { title: "평균 좋아요", value: (a) => a.avgLikes, text: (a) => (a.avgLikes === null ? "-" : `${Math.round(a.avgLikes).toLocaleString("ko-KR")}개`) },
    { title: "평균 댓글", value: (a) => a.avgComments, text: (a) => (a.avgComments === null ? "-" : `${Math.round(a.avgComments).toLocaleString("ko-KR")}개`) },
    { title: "릴스 평균 조회", value: (a) => a.avgReelViews, text: (a) => (a.avgReelViews === null ? "-" : `${Math.round(a.avgReelViews).toLocaleString("ko-KR")}회`) },
  ];
  const oldestRefresh = data.competitors.map((c) => c.competitor.refreshedAt ?? null).sort((a, b) => (a ?? "").localeCompare(b ?? ""))[0] ?? null;
  const bestOf = columns.map((col) => {
    const vals = compareRows.map((r) => col.value(r.a)).filter((v): v is number => v !== null);
    return vals.length >= 2 ? Math.max(...vals) : null;
  });

  // 3. 인기 게시물 TOP 10 (분석할 계정 + 업종 인기 가게, 최근 30일) — 팔로워 구간에 드는 계정의 글만
  const compPosts = data.competitors.flatMap((c) => c.posts);
  const popularPosts = popular.flatMap((s) => s.posts);
  const bandPosts = [...compPosts, ...popularPosts].filter((p) => inBand(followersByOwner[p.ownerUsername] ?? null, postBand));
  const postAccounts = [...data.competitors.map((c) => c.followers), ...popular.map((s) => s.followers)];
  const bandAccounts = postAccounts.filter((f) => inBand(f, postBand)).length;
  const top = rankPosts(bandPosts, followersByOwner, topMode, 10);

  // 4. 해시태그
  const tagStats = hashtagStats([...compPosts, ...popularPosts], followersByOwner);
  const frequentTags = tagStats.slice(0, 10);
  const goodTags = bestHashtags(tagStats, 10);

  // 5. 콘텐츠 유형 비교
  const compTypes = contentTypeStats(compPosts, followersByOwner);
  const popTypes = contentTypeStats(popularPosts, followersByOwner);
  const myTypes = contentTypeStats(data.me.posts, followersByOwner);
  const types: ContentType[] = ["photo", "reels", "carousel"];

  return (
    <div className="space-y-4">
      <PageTitle title="계정 분석" desc="최근 30일 · 넣은 계정과 업종 인기 가게가 공개한 지표 기준" />
      {popular.length > 0 && (
        <p className="text-xs text-neutral-500">
          (인기) 표시는 {CATEGORY_LABEL[account.category]} 업종 인기 가게 중 최근 30일 평균 참여율이 높은 {popular.length}곳이에요. 그래프·인기 게시물·태그에 함께 넣었어요.
        </p>
      )}

      <Card title="한 표로 비교" subtitle={`계정 이름을 누르면 자세한 분석이 열려요 · 👑 = 가장 높은 값 · 숫자는 화면을 열 때 1시간마다 새로 가져와요 (마지막 ${agoText(oldestRefresh)})`} action={<Link href="/settings" className="shrink-0 text-xs text-brand-700">계정 넣기·빼기</Link>}>
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs text-neutral-500">
                <th className="sticky left-0 bg-white pb-2 pr-2 font-medium">계정</th>
                {columns.map((col) => (
                  <th key={col.title} className="whitespace-nowrap pb-2 pl-3 text-right font-medium">
                    {col.title}
                  </th>
                ))}
                <th className="whitespace-nowrap pb-2 pl-3 text-right font-medium">주 형식</th>
              </tr>
            </thead>
            <tbody>
              {compareRows.map((row) => (
                <tr key={row.label} className="border-t border-neutral-100">
                  <td className="sticky left-0 max-w-[120px] bg-white py-2 pr-2">
                    <div className="flex items-center gap-1.5">
                      <Dot color={row.color} />
                      {row.id ? (
                        <Link href={`/analysis/${encodeURIComponent(row.id)}`} className="truncate font-medium text-brand-700 underline">
                          {row.label}
                        </Link>
                      ) : (
                        <span className="truncate font-medium text-neutral-900">{row.label}</span>
                      )}
                    </div>
                  </td>
                  {columns.map((col, i) => {
                    const v = col.value(row.a);
                    const isBest = v !== null && bestOf[i] !== null && v === bestOf[i];
                    return (
                      <td key={col.title} className={`whitespace-nowrap py-2 pl-3 text-right ${isBest ? "font-bold text-neutral-900" : "text-neutral-700"}`}>
                        {isBest && "👑 "}
                        {col.text(row.a)}
                      </td>
                    );
                  })}
                  <td className="whitespace-nowrap py-2 pl-3 text-right text-neutral-700">{row.a.mainType ? CONTENT_TYPE_LABEL[row.a.mainType] : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <ul className="grid grid-cols-2 gap-2">
        {data.competitors.map((c) => (
          <li key={c.competitor.id}>
            <Link href={`/analysis/${encodeURIComponent(c.competitor.id)}`} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-neutral-200">
              <Dot color={colorFor(c.competitor.colorSlot)} />
              <span className="min-w-0 flex-1 truncate text-neutral-800">{c.competitor.name ?? c.competitor.username}</span>
              <span className="text-neutral-400">자세히 →</span>
            </Link>
          </li>
        ))}
      </ul>

      {board}
      <Link href={`/benchmarks?c=${boardCategory}`} className="block rounded-xl bg-white px-4 py-3 text-sm text-neutral-800 ring-1 ring-neutral-200">
        💡 잘된 가게들의 공통점과 이번 주 전략 보기 →
      </Link>

      <Card title="팔로워 추이" subtitle="30일 전 대비 증감률. 그래프를 누르면 실제 팔로워 수가 보여요.">
        <LineChart series={followerSeries} yFormat="percentChange" ariaLabel="가게별 팔로워 증감률 추이" />
      </Card>

      <Card title="게시물 빈도" subtitle="지난 4주 평균, 주간 업로드 수">
        <HBars
          bars={freq.map((f) => ({
            label: f.label,
            value: f.avg,
            display: `주 ${f.avg.toFixed(1)}회`,
            color: f.color,
            note: f.weeks.map((w) => `${w.count}`).join(" → ") + " (주별)",
          }))}
        />
      </Card>

      <div id="top-posts" className="scroll-mt-4" />
      <Card
        title="인기 게시물 TOP 10"
        subtitle={
          topMode === "reach"
            ? "좋아요+댓글 합계 순 · 눌러서 우리 가게 버전을 만들어 보세요"
            : "그 계정의 최근 30일 평균 반응보다 몇 배 잘됐는지 순 · 글이 3개 이상인 계정만"
        }
      >
        <nav className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-neutral-100 p-1">
          {(
            [
              ["reach", "많이 반응한 글"],
              ["lift", "평소보다 잘된 글"],
            ] as const
          ).map(([m, label]) => (
            <Link
              key={m}
              href={topHref(m, postBand)}
              className={`rounded-lg py-1.5 text-center text-sm ${m === topMode ? "bg-white font-semibold text-neutral-900 shadow-sm" : "text-neutral-600"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="mb-1 text-xs font-medium text-neutral-600">팔로워 수</div>
        <nav className="mb-2 flex flex-wrap gap-1.5">
          {POST_BANDS.map((b) => (
            <Link
              key={b.key}
              href={topHref(topMode, b.key)}
              className={`rounded-full px-2.5 py-1 text-xs ${b.key === postBand ? "bg-amber-500 font-semibold text-white" : "bg-neutral-100 text-neutral-700"}`}
            >
              {b.label}
            </Link>
          ))}
        </nav>
        <p className="mb-3 text-xs text-neutral-500">
          계정 {postAccounts.length}곳 중 {bandAccounts}곳의 글을 보는 중 (넣은 계정 + 업종 인기 가게)
        </p>
        {top.length === 0 ? (
          <Empty>{bandAccounts === 0 ? "이 팔로워 구간에 드는 계정이 없어요." : topMode === "lift" ? "평소와 비교할 만큼 글이 쌓인 계정이 없어요." : "최근 30일 게시물이 없어요."}</Empty>
        ) : (
          <ol className="space-y-3">
            {top.map((p, i) => (
              <li key={p.id} className="flex gap-3">
                <span className="w-5 shrink-0 text-right text-sm font-bold text-neutral-400">{i + 1}</span>
                <a href={p.permalink} target="_blank" rel="noreferrer" className="w-16 shrink-0">
                  <PostThumb imageUrl={p.imageUrl} contentType={p.contentType} />
                </a>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                    <Dot color={colorByOwner[p.ownerUsername]} />
                    <span className="truncate">{labelByOwner[p.ownerUsername]}</span>
                    <span>· {CONTENT_TYPE_LABEL[p.contentType]}</span>
                    <span>· {formatKstDateTime(p.timestamp)}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-sm text-neutral-800">{p.caption.split("\n")[0]}</p>
                  <div className="mt-0.5 flex gap-3 text-xs text-neutral-600">
                    {topMode === "lift" && p.lift !== null && (
                      <span className="font-semibold text-neutral-900">평소의 {p.lift.toFixed(1)}배</span>
                    )}
                    {topMode === "reach" && <span className="font-semibold text-neutral-900">반응 {num(p.engagement)}</span>}
                    <span>좋아요 {num(p.likeCount)}</span>
                    <span>댓글 {num(p.commentsCount)}</span>
                    <a href={p.permalink} target="_blank" rel="noreferrer" className="ml-auto text-neutral-500">
                      보기
                    </a>
                  </div>
                  {topMode === "lift" && (
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      평소 평균 반응 {num(Math.round(p.ownerAvgEngagement))} → 이 글 {num(p.engagement)} · 팔로워 {num(followersByOwner[p.ownerUsername] ?? 0)}명
                    </p>
                  )}
                  {competitorIdByOwner[p.ownerUsername] ? (
                    <Link
                      href={`/inspire/${encodeURIComponent(competitorIdByOwner[p.ownerUsername])}/${encodeURIComponent(p.id)}`}
                      className="mt-1.5 inline-block rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700"
                    >
                      ✨ 이걸 참고해 우리 가게 버전 만들기
                    </Link>
                  ) : popularOwners.has(p.ownerUsername) ? (
                    <span className="mt-1.5 inline-block rounded-lg bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700">🏆 업종 인기 가게</span>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card title="해시태그 분석" subtitle="넣은 계정 · 업종 인기 가게 최근 30일">
        <div className="grid grid-cols-1 gap-4">
          <div>
            <h3 className="mb-2 text-sm font-semibold text-neutral-800">자주 쓰는 태그</h3>
            <div className="flex flex-wrap gap-1.5">
              {frequentTags.map((t) => (
                <span key={t.tag} className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs text-neutral-800">
                  #{t.tag} <span className="text-neutral-500">{t.uses}회</span>
                </span>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-neutral-800">반응 좋은 태그</h3>
            <p className="mb-2 text-xs text-neutral-500">2번 이상 쓰인 태그 중 평균 참여율이 높은 순이에요.</p>
            {goodTags.length === 0 ? (
              <Empty>아직 비교할 만큼 태그가 쌓이지 않았어요.</Empty>
            ) : (
              <HBars bars={goodTags.map((t) => ({ label: `#${t.tag}`, value: t.avgEngagementRate, display: pct(t.avgEngagementRate), color: "#c13584", note: `${t.uses}회 · ${t.accounts}곳 사용` }))} />
            )}
          </div>
        </div>
      </Card>

      <Card title="콘텐츠 유형 비교" subtitle="유형별 평균 참여율과 게시 비중">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-neutral-500">
              <th className="pb-2 font-medium">유형</th>
              <th className="pb-2 text-right font-medium">넣은 계정들</th>
              <th className="pb-2 text-right font-medium">인기 가게</th>
              <th className="pb-2 text-right font-medium">내 가게</th>
            </tr>
          </thead>
          <tbody>
            {types.map((t) => {
              const c = compTypes.find((s) => s.contentType === t)!;
              const m = myTypes.find((s) => s.contentType === t)!;
              const pp = popTypes.find((s) => s.contentType === t)!;
              return (
                <tr key={t} className="border-t border-neutral-100">
                  <td className="py-2 font-medium text-neutral-800">{CONTENT_TYPE_LABEL[t]}</td>
                  <td className="py-2 text-right">
                    <div className="font-semibold text-neutral-900">{pct(c.avgEngagementRate)}</div>
                    <div className="text-[11px] text-neutral-500">비중 {pct(c.share, 0)} · {c.count}개</div>
                  </td>
                  <td className="py-2 text-right">
                    <div className="font-semibold text-neutral-900">{pct(pp.avgEngagementRate)}</div>
                    <div className="text-[11px] text-neutral-500">비중 {pct(pp.share, 0)} · {pp.count}개</div>
                  </td>
                  <td className="py-2 text-right">
                    <div className="font-semibold text-neutral-900">{pct(m.avgEngagementRate)}</div>
                    <div className="text-[11px] text-neutral-500">비중 {pct(m.share, 0)} · {m.count}개</div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
