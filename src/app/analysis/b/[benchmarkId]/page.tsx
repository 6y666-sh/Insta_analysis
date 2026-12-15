import { notFound } from "next/navigation";
import { requireAccount } from "@/lib/guard";
import { getStore } from "@/lib/store";
import { loadBenchmarkDetail } from "@/lib/benchmarks/board";
import { addDays, kstDate } from "@/lib/dates";
import { latestFollowers } from "@/lib/analytics";
import { MAX_COMPETITORS } from "@/lib/config";
import { competitorLimit } from "@/lib/billing";
import { CATEGORY_LABEL } from "@/lib/types";
import { AccountDetailView } from "@/components/AccountDetailView";
import { AddAccountButton } from "@/components/AddAccountButton";
import { agoText, refreshBenchmarks } from "@/lib/refresh";

export const dynamic = "force-dynamic";

/** 업종별 잘된 가게 하나의 상세 분석 */
export default async function BenchmarkDetailPage({ params }: { params: Promise<{ benchmarkId: string }> }) {
  const { benchmarkId } = await params;
  const account = await requireAccount();
  const now = new Date();
  const id = decodeURIComponent(benchmarkId);
  const target = (await getStore().listBenchmarks()).find((b) => b.id === id);
  if (target) await refreshBenchmarks(account, [target], now);
  const detail = await loadBenchmarkDetail(id, now);
  if (!detail) notFound();
  const b = detail.benchmark;
  const store = getStore();
  const [competitors, myPosts, mySnapshots] = await Promise.all([
    store.listCompetitors(account.id),
    store.getMyPosts(account.id, new Date(now.getTime() - 365 * 86400000).toISOString()),
    store.getMySnapshots(account.id, addDays(kstDate(now), -90)),
  ]);
  const added = competitors.some((c) => c.username === b.username.toLowerCase());

  return (
    <AccountDetailView
      name={b.name ?? b.username}
      username={b.username}
      profilePictureUrl={null}
      color="#f2a600"
      statusMessage={b.status === "unavailable" ? b.statusMessage : null}
      posts={detail.posts}
      snapshots={detail.snapshots}
      followers={detail.followers}
      me={{ posts: myPosts.slice(0, 100), snapshots: mySnapshots, followers: latestFollowers(mySnapshots) }}
      backHref={`/analysis?bc=${b.category}`}
      backLabel="계정 분석으로"
      updatedText={`숫자 갱신: ${agoText(b.refreshedAt)} (1시간마다)`}
      extra={
        <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs text-amber-900">
            🏆 {CATEGORY_LABEL[b.category]} 업종 잘된 가게{b.note ? ` · ${b.note}` : ""}
          </p>
          <AddAccountButton username={b.username} added={added} full={competitors.length >= Math.min(MAX_COMPETITORS, await competitorLimit(account.id))} />
        </div>
      }
    />
  );
}
