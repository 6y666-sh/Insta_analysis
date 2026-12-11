import { notFound } from "next/navigation";
import { requireAccount } from "@/lib/guard";
import { loadCompetitorDetail } from "@/lib/data";
import { colorFor } from "@/lib/colors";
import { AccountDetailView } from "@/components/AccountDetailView";
import { getStore } from "@/lib/store";
import { agoText, refreshCompetitors } from "@/lib/refresh";

export const dynamic = "force-dynamic";

export default async function AccountDetailPage({ params }: { params: Promise<{ competitorId: string }> }) {
  const { competitorId } = await params;
  const account = await requireAccount();
  const id = decodeURIComponent(competitorId);
  const mine = (await getStore().listCompetitors(account.id)).find((c) => c.id === id);
  if (mine) await refreshCompetitors(account, [mine]);
  const detail = await loadCompetitorDetail(account, id);
  if (!detail) notFound();
  const c = detail.competitor;
  return (
    <AccountDetailView
      name={c.name ?? c.username}
      username={c.username}
      profilePictureUrl={c.profilePictureUrl}
      color={colorFor(c.colorSlot)}
      statusMessage={c.status === "unavailable" ? c.statusMessage : null}
      posts={detail.posts}
      snapshots={detail.snapshots}
      followers={detail.followers}
      me={detail.me}
      competitorId={c.id}
      backHref="/analysis"
      backLabel="계정 분석으로"
      updatedText={`숫자 갱신: ${agoText(c.refreshedAt)} (1시간마다)`}
    />
  );
}
