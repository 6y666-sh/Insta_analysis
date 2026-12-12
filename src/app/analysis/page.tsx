import Link from "next/link";
import { requireAccount } from "@/lib/guard";
import { loadAccountData } from "@/lib/data";
import { bestHashtags, contentTypeStats, hashtagStats, topPosts, weeklyPostCounts, average } from "@/lib/analytics";
import { formatKstDateTime, weekStartOf } from "@/lib/dates";
import { colorFor, POPULAR_COLORS } from "@/lib/colors";
import { loadPopularShops } from "@/lib/benchmarks";
import { num, pct } from "@/lib/format";
import { CATEGORY_LABEL, CONTENT_TYPE_LABEL, type ContentType } from "@/lib/types";
import { Card, Dot, Empty, PageTitle } from "@/components/ui";
import { LineChart, type LineSeries } from "@/components/LineChart";
import { HBars } from "@/components/HBars";

export const dynamic = "force-dynamic";

export default async function AnalysisPage() {
  const account = await requireAccount();
  const [data, popular] = await Promise.all([loadAccountData(account, 30), loadPopularShops(account.category, 3)]);

  if (data.competitors.length === 0 && popular.length === 0) {
    return (
      <>
        <PageTitle title="경쟁 비교" />
        <Card>
          <Empty>
            아직 등록한 경쟁 가게가 없어요.{" "}
            <Link href="/settings" className="text-brand-700 underline">
              등록하러 가기
            </Link>
          </Empty>
        </Card>
      </>
    );
  }

  // 내 가게 = 색 슬롯 0, 경쟁 가게 = 등록 순서대로 1~3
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

  // 3. 인기 게시물 TOP 10 (경쟁 가게 + 업종 인기 가게, 최근 30일)
  const compPosts = data.competitors.flatMap((c) => c.posts);
  const popularPosts = popular.flatMap((s) => s.posts);
  const top = topPosts([...compPosts, ...popularPosts], followersByOwner, 10);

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
      <PageTitle title="경쟁 비교" desc={`최근 30일 · 경쟁 가게와 ${CATEGORY_LABEL[account.category]} 업종 인기 가게가 공개한 지표 기준`} />
      {data.competitors.length === 0 && (
        <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
          아직 등록한 경쟁 가게가 없어서 업종 인기 가게와만 비교하고 있어요.{" "}
          <Link href="/settings" className="underline">
            경쟁 가게 등록하기
          </Link>
        </p>
      )}
      {popular.length > 0 && (
        <p className="text-xs text-neutral-500">
          (인기) 표시는 {CATEGORY_LABEL[account.category]} 업종 인기 가게 중 최근 30일 평균 참여율이 높은 {popular.length}곳이에요.
        </p>
      )}
      <Link href="/benchmarks" className="block rounded-xl bg-white px-4 py-3 text-sm text-neutral-800 ring-1 ring-neutral-200">
        🏆 동네 밖, 업종별 잘된 계정과도 비교해 보기 →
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

      <Card title="인기 게시물 TOP 10" subtitle="팔로워 대비 참여율(좋아요+댓글) 순 · 눌러서 우리 가게 버전을 만들어 보세요">
        {top.length === 0 ? (
          <Empty>최근 30일 게시물이 없어요.</Empty>
        ) : (
          <ol className="space-y-3">
            {top.map((p, i) => (
              <li key={p.id} className="flex gap-3">
                <span className="w-5 shrink-0 text-right text-sm font-bold text-neutral-400">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                    <Dot color={colorByOwner[p.ownerUsername]} />
                    <span className="truncate">{labelByOwner[p.ownerUsername]}</span>
                    <span>· {CONTENT_TYPE_LABEL[p.contentType]}</span>
                    <span>· {formatKstDateTime(p.timestamp)}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-sm text-neutral-800">{p.caption.split("\n")[0]}</p>
                  <div className="mt-0.5 flex gap-3 text-xs text-neutral-600">
                    <span className="font-semibold text-neutral-900">참여율 {pct(p.engagementRate)}</span>
                    <span>좋아요 {num(p.likeCount)}</span>
                    <span>댓글 {num(p.commentsCount)}</span>
                    <a href={p.permalink} target="_blank" rel="noreferrer" className="ml-auto text-neutral-500">
                      보기
                    </a>
                  </div>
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

      <Card title="해시태그 분석" subtitle="경쟁 가게 · 업종 인기 가게 최근 30일">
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
              <th className="pb-2 text-right font-medium">경쟁 가게</th>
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
