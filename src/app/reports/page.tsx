import Link from "next/link";
import { requireAccount } from "@/lib/guard";
import { ensureLatestReport } from "@/lib/report";
import { getStore } from "@/lib/store";
import { formatWeekRange } from "@/lib/dates";
import { Card, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const account = await requireAccount();
  await ensureLatestReport(account);
  const reports = await getStore().listReports(account.id);

  return (
    <div className="space-y-4">
      <PageTitle title="주간 리포트" desc="매주 월요일 아침에 지난주 리포트가 올라와요. 지난 리포트도 계속 보관돼요." />
      <Card>
        <ul className="divide-y divide-neutral-100">
          {reports.map((r, i) => (
            <li key={r.weekStart}>
              <Link href={`/reports/${r.weekStart}`} className="block py-3">
                <div className="flex items-center gap-2 text-xs text-neutral-500">
                  {formatWeekRange(r.weekStart)}
                  {i === 0 && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">최신</span>}
                </div>
                <div className="mt-0.5 text-sm font-medium text-neutral-900">{r.headline}</div>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
