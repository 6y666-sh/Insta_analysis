import Link from "next/link";
import type { AccountAnalysis } from "@/lib/accountAnalysis";
import { FOLLOWER_BANDS, inBand, type BoardRow, type FollowerBand } from "@/lib/benchmarks/board";
import { num } from "@/lib/format";
import { CATEGORY_LABEL, CONTENT_TYPE_LABEL, type Category } from "@/lib/types";
import { collectBenchmarksNowAction } from "@/app/actions";
import { Card, Empty } from "./ui";
import { agoText } from "@/lib/refresh";

const CATEGORIES: Category[] = ["cafe", "nail", "beauty"];
const short = (c: Category) => (c === "beauty" ? "뷰티" : CATEGORY_LABEL[c]);

const cols: { title: string; value: (a: AccountAnalysis) => number | null; text: (a: AccountAnalysis) => string }[] = [
  { title: "주당 업로드", value: (a) => a.postsPerWeek, text: (a) => `${a.postsPerWeek.toFixed(1)}회` },
  { title: "100명 중 반응", value: (a) => a.per100, text: (a) => (a.per100 === null ? "-" : `${a.per100.toFixed(1)}명`) },
  { title: "평균 좋아요", value: (a) => a.avgLikes, text: (a) => (a.avgLikes === null ? "-" : `${Math.round(a.avgLikes).toLocaleString("ko-KR")}개`) },
  { title: "릴스 평균 조회", value: (a) => a.avgReelViews, text: (a) => (a.avgReelViews === null ? "-" : `${Math.round(a.avgReelViews).toLocaleString("ko-KR")}회`) },
];

/** 업종별 잘된 가게: 업종 탭 + 팔로워 구간 필터(인기 가게 숨기기) + 비교표 */
export function BenchmarkBoard({
  rows,
  me,
  myLabel,
  category,
  band,
  canCollect,
  keep = "",
}: {
  rows: BoardRow[];
  me: AccountAnalysis;
  myLabel: string;
  category: Category;
  band: FollowerBand;
  canCollect: boolean;
  /** 다른 칸의 선택(예: 인기 게시물 탭)을 유지할 쿼리 문자열, "&a=b" 꼴 */
  keep?: string;
}) {
  const shown = rows.filter((r) => inBand(r.followers, band));
  const hidden = rows.length - shown.length;
  const missing = rows.filter((r) => r.followers === null).length;
  const collected = shown.filter((r) => r.analysis);
  const best = cols.map((col) => {
    const vals = collected.map((r) => col.value(r.analysis!)).filter((v): v is number => v !== null);
    return vals.length >= 2 ? Math.max(...vals) : null;
  });
  const href = (c: Category, b: FollowerBand) => `/analysis?bc=${c}&band=${b}${keep}`;

  return (
    <Card title="🏆 업종별 잘된 가게" subtitle="운영자가 고른 계정들의 최근 30일 공개 지표 · 가게 이름을 누르면 자세한 분석이 열려요">
      <nav className="mb-3 flex gap-2">
        {CATEGORIES.map((c) => (
          <Link
            key={c}
            href={href(c, band)}
            className={`rounded-full px-3 py-1.5 text-sm ${c === category ? "bg-neutral-900 font-semibold text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200"}`}
          >
            {short(c)}
          </Link>
        ))}
      </nav>

      <div className="mb-1 text-xs font-medium text-neutral-600">팔로워 수 (인기 가게 숨기기)</div>
      <nav className="mb-2 flex flex-wrap gap-1.5">
        {FOLLOWER_BANDS.map((b) => (
          <Link
            key={b.key}
            href={href(category, b.key)}
            className={`rounded-full px-2.5 py-1 text-xs ${b.key === band ? "bg-amber-500 font-semibold text-white" : "bg-neutral-100 text-neutral-700"}`}
          >
            {b.label}
          </Link>
        ))}
      </nav>
      <p className="mb-3 text-xs text-neutral-500">
        {rows.length}곳 중 {shown.length}곳 보는 중{hidden > 0 ? ` · ${hidden}곳 숨김` : ""}
      </p>

      {missing > 0 && (
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-neutral-50 px-3 py-2 text-xs text-neutral-600">
          <span className="flex-1">{missing}곳은 아직 숫자를 못 가져왔어요. 인스타그램 호출 한도 때문에 한 번에 20곳까지만 가져와요.</span>
          {canCollect && (
            <form action={collectBenchmarksNowAction}>
              <input type="hidden" name="category" value={category} />
              <button className="shrink-0 rounded-lg bg-neutral-900 px-2.5 py-1.5 font-semibold text-white">지금 모으기</button>
            </form>
          )}
        </div>
      )}

      {shown.length === 0 ? (
        <Empty>이 구간에 맞는 가게가 없어요. 다른 구간을 골라 보세요.</Empty>
      ) : (
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="min-w-[560px] text-sm">
            <thead>
              <tr className="text-left text-xs text-neutral-500">
                <th className="sticky left-0 bg-white pb-2 pr-2 font-medium">가게</th>
                <th className="whitespace-nowrap pb-2 pl-3 text-right font-medium">팔로워</th>
                {cols.map((c) => (
                  <th key={c.title} className="whitespace-nowrap pb-2 pl-3 text-right font-medium">
                    {c.title}
                  </th>
                ))}
                <th className="whitespace-nowrap pb-2 pl-3 text-right font-medium">주 형식</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-neutral-100 bg-brand-50/50">
                <td className="sticky left-0 max-w-[130px] truncate bg-brand-50 py-2 pr-2 font-medium text-neutral-900">{myLabel}</td>
                <td className="whitespace-nowrap py-2 pl-3 text-right text-neutral-700">{num(me.followers)}명</td>
                {cols.map((c) => (
                  <td key={c.title} className="whitespace-nowrap py-2 pl-3 text-right text-neutral-700">
                    {c.text(me)}
                  </td>
                ))}
                <td className="whitespace-nowrap py-2 pl-3 text-right text-neutral-700">{me.mainType ? CONTENT_TYPE_LABEL[me.mainType] : "-"}</td>
              </tr>
              {shown.map((r) => (
                <tr key={r.benchmark.id} className="border-t border-neutral-100">
                  <td className="sticky left-0 max-w-[130px] bg-white py-2 pr-2">
                    <Link href={`/analysis/b/${encodeURIComponent(r.benchmark.id)}`} className="block truncate font-medium text-brand-700 underline">
                      {r.benchmark.name ?? r.benchmark.username}
                    </Link>
                    <div className="truncate text-[11px] text-neutral-500">
                      @{r.benchmark.username}
                      {r.benchmark.refreshedAt ? ` · ${agoText(r.benchmark.refreshedAt)}` : ""}
                    </div>
                  </td>
                  {r.analysis ? (
                    <>
                      <td className="whitespace-nowrap py-2 pl-3 text-right text-neutral-700">{num(r.followers)}명</td>
                      {cols.map((c, i) => {
                        const v = c.value(r.analysis!);
                        const isBest = v !== null && best[i] !== null && v === best[i];
                        return (
                          <td key={c.title} className={`whitespace-nowrap py-2 pl-3 text-right ${isBest ? "font-bold text-neutral-900" : "text-neutral-700"}`}>
                            {isBest && "👑 "}
                            {c.text(r.analysis!)}
                          </td>
                        );
                      })}
                      <td className="whitespace-nowrap py-2 pl-3 text-right text-neutral-700">{r.analysis.mainType ? CONTENT_TYPE_LABEL[r.analysis.mainType] : "-"}</td>
                    </>
                  ) : (
                    <td colSpan={cols.length + 2} className="py-2 pl-3 text-right text-xs text-neutral-400">
                      수집 전
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[11px] text-neutral-500">👑 = 보이는 가게 중 가장 높은 값 · 파란 줄은 내 가게예요 · 숫자는 화면을 열 때 1시간마다 새로 가져와요</p>
    </Card>
  );
}
