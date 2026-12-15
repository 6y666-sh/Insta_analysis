import Link from "next/link";
import { getPlan } from "@/lib/billing";
import { UpgradeNotice } from "@/components/billing/UpgradeNotice";
import { requireAccount } from "@/lib/guard";
import { getStore } from "@/lib/store";
import { ensureLatestMonthlyReport } from "@/lib/monthly";
import { monthLabel } from "@/lib/monthly/months";
import { Card, Empty, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function MonthlyListPage() {
  const account = await requireAccount();
  if (!(await getPlan(account.id)).plan.monthlyReport)
    return (
      <div className="space-y-4">
        <PageTitle title="월간 리포트" desc="매달 1일 아침에 지난달 분석과 다음 달 올릴 게시물 목록이 올라와요." />
        <UpgradeNotice title="월간 리포트는 프로 요금제부터 쓸 수 있어요" desc="지난달 분석, 경쟁 가게 비교, 다음 달 게시물 12개 제안과 초안까지 매달 자동으로 만들어 드려요." />
      </div>
    );
  await ensureLatestMonthlyReport(account);
  const reports = await getStore().listMonthlyReports(account.id);

  return (
    <div className="space-y-4">
      <PageTitle title="월간 리포트" desc="매달 1일 아침에 지난달 분석과 다음 달 올릴 게시물 목록이 올라와요." />
      <Card>
        {reports.length === 0 ? (
          <Empty>아직 리포트가 없어요.</Empty>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {reports.map((r, i) => (
              <li key={r.month}>
                <Link href={`/monthly/${r.month}`} className="block py-3">
                  <div className="flex items-center gap-2 text-xs text-neutral-500">
                    {r.month.slice(0, 4)}년 {monthLabel(r.month)}
                    {i === 0 && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">최신</span>}
                  </div>
                  <div className="mt-0.5 text-base font-bold text-neutral-900">{r.headline}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Link href="/reports" className="block text-center text-sm text-neutral-500 underline">
        주간 리포트 보기
      </Link>
    </div>
  );
}
