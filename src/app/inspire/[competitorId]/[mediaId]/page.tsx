import { notFound } from "next/navigation";
import Link from "next/link";
import { requireAccount } from "@/lib/guard";
import { loadInspireContext } from "@/lib/inspire";
import { formatKstDateTime } from "@/lib/dates";
import { num, pct } from "@/lib/format";
import { CONTENT_TYPE_LABEL } from "@/lib/types";
import { Card, PageTitle } from "@/components/ui";
import { InspireRunner } from "@/components/InspireRunner";

export const dynamic = "force-dynamic";

export default async function InspirePage({ params }: { params: Promise<{ competitorId: string; mediaId: string }> }) {
  const { competitorId, mediaId } = await params;
  const account = await requireAccount();
  const ctx = await loadInspireContext(account, decodeURIComponent(competitorId), decodeURIComponent(mediaId));
  if (!ctx) notFound();
  const { post, features, competitor } = ctx;

  return (
    <div className="space-y-4">
      <Link href="/analysis" className="text-sm text-neutral-500">
        ← 계정 분석으로
      </Link>
      <PageTitle title="비슷한 콘텐츠 만들기" desc="잘 된 이유(패턴)만 가져와서 우리 가게 게시물로 새로 만들어요. 사진과 문장은 베끼지 않아요." />

      <Card title={competitor.name ?? competitor.username} subtitle={`@${competitor.username} · ${CONTENT_TYPE_LABEL[post.contentType]} · ${formatKstDateTime(post.timestamp)}`}>
        <p className="line-clamp-4 whitespace-pre-line text-sm text-neutral-800">{post.caption}</p>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-600">
          <span className="font-semibold text-neutral-900">참여율 {pct(features.engagementRate)}</span>
          {features.liftVsAccount && <span>이 가게 평소의 {features.liftVsAccount.toFixed(1)}배</span>}
          <span>좋아요 {num(post.likeCount)}</span>
          <span>댓글 {num(post.commentsCount)}</span>
          <a href={post.permalink} target="_blank" rel="noreferrer" className="ml-auto text-brand-700">
            인스타에서 보기
          </a>
        </div>
      </Card>

      <InspireRunner competitorId={competitor.id} mediaId={post.id} />
    </div>
  );
}
