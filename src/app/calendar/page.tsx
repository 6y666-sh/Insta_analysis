import Link from "next/link";
import { requireAccount } from "@/lib/guard";
import { getStore } from "@/lib/store";
import { datedRecs, monthGrid, plansForMonth } from "@/lib/weekly";
import { KINDS } from "@/lib/kinds";
import { buildDesign } from "@/lib/design";
import { addDays, kstDate } from "@/lib/dates";
import { CalendarView, type CalendarItem } from "@/components/calendar/CalendarView";
import { isMockMode } from "@/lib/config";
import { pickSamplePhotos } from "@/lib/samples";

export const dynamic = "force-dynamic";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function shiftMonth(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ m?: string; d?: string }> }) {
  const sp = await searchParams;
  const account = await requireAccount();
  const store = getStore();
  const now = new Date();
  const today = kstDate(now);
  const sel = sp.d && DAY_RE.test(sp.d) ? sp.d : null;
  const month = sp.m && MONTH_RE.test(sp.m) ? sp.m : (sel ?? today).slice(0, 7);
  const grid = monthGrid(month);

  const [{ plans, aheadUntil }, profile] = await Promise.all([plansForMonth(account, month, now), store.getStoreProfile(account.id)]);
  const months = [...new Set(grid.map((d) => d.slice(0, 7)))];
  const inputs = await Promise.all(months.map((m) => store.getMonthlyInput(account.id, m)));
  const closed = inputs.flatMap((inp, i) => (inp?.closedDays ?? []).map((d) => `${months[i]}-${String(d).padStart(2, "0")}`));

  const recs = plans.flatMap((p) => datedRecs(p).map((r) => ({ r, plan: p }))).filter(({ r }) => r.date >= grid[0] && r.date <= grid[grid.length - 1]);
  const designs = await Promise.all(recs.map(({ r }) => store.getDesign(account.id, r.id)));
  const storeName = profile?.storeName || account.name || account.username;

  const items: CalendarItem[] = await Promise.all(
    recs.map(async ({ r, plan }, i) => {
      const k = KINDS[r.kindId];
      const design = designs[i];
      // 아직 안 만든 게시물은 메뉴·종류에 맞는 예시 사진으로 미리보기 ("예시 사진" 표시)
      const samples = design ? [] : pickSamplePhotos(account.category, r.kindId, r.menu ?? r.input, k.photos);
      const view =
        design ??
        buildDesign({
          recId: r.id,
          kindId: r.kindId,
          menu: r.menu ?? r.input,
          draft: r.draft,
          profile,
          input: await store.getMonthlyInput(account.id, r.date.slice(0, 7)),
          storeName,
          photoIds: samples,
          theme: profile?.theme,
          color: profile?.color,
          now,
        });
      return {
        id: r.id,
        date: r.date,
        time: r.time,
        format: r.format,
        kindLabel: k.label,
        kindExample: k.example,
        photosNeeded: k.photos,
        slot: r.slot,
        subject: r.menu ?? r.input ?? null,
        reason: r.reason,
        refs: r.refs.map((x) => ({ label: x.label, permalink: x.permalink, liftText: x.liftText ?? null })),
        caption: r.draft?.caption ?? "",
        hashtags: r.draft?.hashtags ?? [],
        shotList: r.draft?.shotList ?? [],
        reelScript: r.draft?.reelScript ?? null,
        done: !!design,
        sample: samples.length > 0,
        ahead: !!plan.ahead,
        theme: view.theme,
        color: view.color,
        slides: view.slides,
      };
    }),
  );

  const [, mm] = month.split("-").map(Number);
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900">{mm}월 콘텐츠 달력</h1>
        <p className="mt-1 text-sm text-neutral-600">날짜를 누르면 그날 올릴 게시물이 나와요. 매주 월요일에 업종 분석으로 고른 추천이 채워져요.</p>
      </header>
      {!profile && (
        <Link href="/onboarding" className="block rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          가게 정보를 넣으면 메뉴·가격·말투가 들어간 게시물로 바뀌어요. 5분이면 끝나요 →
        </Link>
      )}
      <CalendarView
        month={month}
        prevMonth={shiftMonth(month, -1)}
        nextMonth={shiftMonth(month, 1)}
        today={today}
        grid={grid}
        closed={closed}
        items={items}
        initialSel={sel ?? (today.startsWith(month) ? today : null)}
        aheadUntil={addDays(aheadUntil, 6)}
        local={isMockMode()}
      />
      <div className="flex justify-between text-sm">
        <Link href="/week" className="text-brand-700">
          이번 주 뜨는 종류 보기 →
        </Link>
        <Link href="/monthly" className="text-neutral-500">
          지난달 성과 →
        </Link>
      </div>
    </div>
  );
}
