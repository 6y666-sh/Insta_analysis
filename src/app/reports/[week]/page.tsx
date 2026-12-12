import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAccount } from "@/lib/guard";
import { getStore } from "@/lib/store";
import { formatKstDateTime, formatWeekRange } from "@/lib/dates";
import { num, pct, signed } from "@/lib/format";
import { colorFor } from "@/lib/colors";
import { CONTENT_TYPE_LABEL } from "@/lib/types";
import { Card, Dot, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function ReportPage({ params }: { params: Promise<{ week: string }> }) {
  const { week } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) notFound();
  const account = await requireAccount();
  const report = await getStore().getReport(account.id, week);
  if (!report) notFound();
  const d = report.data;
  const competitors = await getStore().listCompetitors(account.id);
  const bestCompetitorId = d.bestCompetitorPost ? competitors.find((c) => c.username === d.bestCompetitorPost!.ownerUsername)?.id : undefined;
  const colorByUser = Object.fromEntries(d.rows.map((r, i) => [r.username, colorFor(r.colorSlot ?? i)]));

  return (
    <div className="space-y-4">
      <PageTitle title={`${formatWeekRange(report.weekStart)} 리포트`} desc={`${formatKstDateTime(report.generatedAt)} 생성`} />

      <Card>
        <p className="text-[15px] font-semibold leading-snug text-neutral-900">{d.headline}</p>
      </Card>

      <Card title="가게별 한 주 요약">
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full min-w-[320px] text-sm">
            <thead>
              <tr className="text-left text-xs text-neutral-500">
                <th className="px-1 pb-2 font-medium">가게</th>
                <th className="px-1 pb-2 text-right font-medium whitespace-nowrap">업로드</th>
                <th className="px-1 pb-2 text-right font-medium whitespace-nowrap">팔로워</th>
                <th className="px-1 pb-2 text-right font-medium whitespace-nowrap">참여율</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.username} className={`border-t border-neutral-100 ${r.isMe ? "bg-brand-50/50" : ""}`}>
                  <td className="px-1 py-2">
                    <div className="flex items-center gap-1.5">
                      <Dot color={colorByUser[r.username]} />
                      <span className="truncate font-medium text-neutral-800">
                        {r.name ?? r.username}
                        {r.isMe && " (나)"}
                      </span>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-1 py-2 text-right">
                    {r.postsThisWeek}회<div className="whitespace-nowrap text-[11px] text-neutral-500">전주 {r.postsLastWeek}회</div>
                  </td>
                  <td className="px-1 py-2 text-right">
                    {signed(r.followerDelta)}
                    <div className="text-[11px] text-neutral-500">{num(r.followersEnd)}명</div>
                  </td>
                  <td className="px-1 py-2 text-right">{pct(r.avgEngagementRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {d.bestCompetitorPost && (
        <Card title="이번 주 가장 반응 좋았던 경쟁 게시물">
          <div className="text-xs text-neutral-500">
            @{d.bestCompetitorPost.ownerUsername} · {CONTENT_TYPE_LABEL[d.bestCompetitorPost.contentType]} · {formatKstDateTime(d.bestCompetitorPost.timestamp)}
          </div>
          <p className="mt-1 text-sm text-neutral-800">{d.bestCompetitorPost.caption.split("\n")[0]}</p>
          <div className="mt-1 flex gap-3 text-xs text-neutral-600">
            <span className="font-semibold text-neutral-900">참여율 {pct(d.bestCompetitorPost.engagementRate)}</span>
            <span>좋아요 {num(d.bestCompetitorPost.likeCount)}</span>
            <span>댓글 {num(d.bestCompetitorPost.commentsCount)}</span>
            <a href={d.bestCompetitorPost.permalink} target="_blank" rel="noreferrer" className="ml-auto text-brand-700">
              인스타에서 보기
            </a>
          </div>
          {bestCompetitorId && (
            <Link
              href={`/inspire/${encodeURIComponent(bestCompetitorId)}/${encodeURIComponent(d.bestCompetitorPost.id)}`}
              className="mt-3 block rounded-xl bg-brand-50 py-2.5 text-center text-sm font-medium text-brand-700"
            >
              ✨ 이걸 참고해 우리 가게 버전 만들기
            </Link>
          )}
        </Card>
      )}

      {d.myBestPost && (
        <Card title="내 게시물 중 가장 많이 퍼진 것">
          <p className="text-sm text-neutral-800">{d.myBestPost.caption.split("\n")[0]}</p>
          <div className="mt-1 flex gap-3 text-xs text-neutral-600">
            <span>도달 {num(d.myBestPost.reach)}</span>
            <span>저장 {num(d.myBestPost.saved)}</span>
            <span>공유 {num(d.myBestPost.shares)}</span>
          </div>
        </Card>
      )}

      <Card
        title="다음 주 이렇게 올려 보세요"
        subtitle={d.suggestionSource === "ai" ? "지난 4주 데이터를 보고 AI가 제안했어요" : "지난 4주 데이터를 바탕으로 한 기본 제안이에요"}
      >
        <ol className="space-y-3">
          {d.suggestions.map((s, i) => (
            <li key={i} className="rounded-xl bg-neutral-50 p-3">
              <div className="text-sm font-semibold text-neutral-900">
                {i + 1}. {s.title}
              </div>
              <div className="mt-0.5 text-xs text-neutral-500">
                {CONTENT_TYPE_LABEL[s.contentType]} · {s.postingTime}
              </div>
              <p className="mt-2 whitespace-pre-line rounded-lg bg-white p-2.5 text-sm text-neutral-800">
                {s.captionDraft}
                {"\n"}
                <span className="text-brand-700">{s.hashtags.map((t) => `#${t}`).join(" ")}</span>
              </p>
              <p className="mt-2 text-xs text-neutral-600">📸 {s.photoTip}</p>
              <p className="mt-1 text-xs text-neutral-500">근거: {s.reason}</p>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
