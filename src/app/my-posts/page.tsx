import { requireAccount } from "@/lib/guard";
import { loadAccountData } from "@/lib/data";
import { myPerformanceSummary } from "@/lib/analytics";
import { formatKstDateTime } from "@/lib/dates";
import { num } from "@/lib/format";
import { CONTENT_TYPE_LABEL } from "@/lib/types";
import { Card, Empty, PageTitle, Stat } from "@/components/ui";
import { LineChart } from "@/components/LineChart";
import { colorFor } from "@/lib/colors";

export const dynamic = "force-dynamic";

export default async function MyPostsPage() {
  const account = await requireAccount();
  const data = await loadAccountData(account, 30);
  const posts = [...data.me.posts].sort((a, b) => (b.reach ?? 0) - (a.reach ?? 0));
  const summary = myPerformanceSummary(posts);

  return (
    <div className="space-y-4">
      <PageTitle title="내 게시물 성과" desc="최근 30일 · 내 계정 인사이트(도달·조회·저장·공유)" />

      <div className="grid grid-cols-2 gap-3">
        <Stat label="평균 도달" value={num(summary.avgReach && Math.round(summary.avgReach))} sub={`게시물 ${summary.posts}개`} />
        <Stat label="평균 조회" value={num(summary.avgViews && Math.round(summary.avgViews))} />
        <Stat label="평균 저장" value={num(summary.avgSaved && Math.round(summary.avgSaved))} />
        <Stat label="평균 공유" value={num(summary.avgShares && Math.round(summary.avgShares))} />
      </div>

      <Card title="내 팔로워 추이">
        <LineChart
          series={[{ name: "팔로워", color: colorFor(0), points: data.me.snapshots.map((s) => ({ x: s.date, y: s.followersCount, detail: `${num(s.followersCount)}명` })) }]}
          yFormat="count"
          ariaLabel="내 팔로워 수 추이"
        />
      </Card>

      <Card title="게시물별 성과" subtitle="도달이 높은 순 — 실제로 많이 퍼진 게시물">
        {posts.length === 0 ? (
          <Empty>최근 30일 게시물이 없어요.</Empty>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {posts.map((p) => (
              <li key={p.id} className="py-3">
                <div className="text-xs text-neutral-500">
                  {CONTENT_TYPE_LABEL[p.contentType]} · {formatKstDateTime(p.timestamp)}
                </div>
                <p className="mt-0.5 line-clamp-2 text-sm text-neutral-800">{p.caption.split("\n")[0]}</p>
                <dl className="mt-1.5 grid grid-cols-4 gap-1 text-center text-xs">
                  {[
                    ["도달", p.reach],
                    ["조회", p.views],
                    ["저장", p.saved],
                    ["공유", p.shares],
                  ].map(([label, v]) => (
                    <div key={label as string} className="rounded-lg bg-neutral-50 py-1.5">
                      <dt className="text-neutral-500">{label}</dt>
                      <dd className="font-semibold text-neutral-900">{num(v as number | null)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
