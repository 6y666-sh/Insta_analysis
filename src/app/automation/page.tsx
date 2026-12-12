import { isMockMode } from "@/lib/config";
import { requireAccount } from "@/lib/guard";
import { loadAccountData } from "@/lib/data";
import { kstDate } from "@/lib/dates";
import { CONTENT_TYPE_LABEL } from "@/lib/types";
import { Card, Empty, PageTitle, Stat } from "@/components/ui";
import { HBars } from "@/components/HBars";
import { colorFor } from "@/lib/colors";
import { REASON_CHOICES, isoToKst, type ApprovalCard } from "@/lib/automation/approval";
import { enrich, fromMyPosts, hashtagStats, pivotWeekdayHour } from "@/lib/automation/metrics";
import { checkCumulative, countSources } from "@/lib/automation/plan";
import { SCORE_BANDS } from "@/lib/automation/score";
import { automationStore, listRuns, stopReason } from "@/lib/automation/storage";
import { loadExternalInsights } from "@/lib/automation/external";
import Link from "next/link";
import { clearStopAction, decideCardAction, editCardAction, runPlanAction } from "./actions";

export const dynamic = "force-dynamic";

const DAYS = ["월", "화", "수", "목", "금", "토", "일"];
const HOURS = Array.from({ length: 12 }, (_, i) => `${String(i * 2).padStart(2, "0")}-${String(i * 2 + 2).padStart(2, "0")}`);
const STATUS_LABEL: Record<string, string> = { running: "진행 중", promoted: "승격", stopped: "종료" };
const SOURCE_LABEL: Record<string, string> = { verified: "검증", trend: "트렌드", internal: "내부 탐색", exploration: "재시도" };
const pct = (x: number | null | undefined) => (x == null ? "-" : `${(x * 100).toFixed(1)}%`);

export default async function AutomationPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const account = await requireAccount();
  const data = await loadAccountData(account, 7 * 12);
  const followers = data.me.followers;
  const rows = enrich(fromMyPosts(data.me.posts, () => followers, await automationStore.publishedTags()));
  const heat = pivotWeekdayHour(rows);
  const maxHeat = Math.max(0, ...Object.values(heat).flatMap((r) => Object.values(r).map((c) => c.median)));
  const tags = hashtagStats(rows, 5).slice(0, 12);
  const [insights, cards, stop, runs, state, ext] = await Promise.all([
    automationStore.latestInsights(),
    automationStore.listCards(),
    stopReason(),
    listRuns(5),
    automationStore.getState(),
    loadExternalInsights(account),
  ]);
  const pending = cards.filter((c) => c.status === "pending" || c.status === "held");
  const scheduled = cards.filter((c) => c.status === "approved" || c.status === "published" || c.status === "failed").slice(-10).reverse();
  const cum = checkCumulative(state.weekCounts.map((w) => w.counts as ReturnType<typeof countSources>));
  const publishLive = process.env.PUBLISH_ENABLED?.trim().toLowerCase() === "true" && !isMockMode();
  const autoOn = !process.env.VERCEL && (process.env.AUTO_PUBLISH ?? "").trim().toLowerCase() !== "false";
  const nextAt = cards.filter((c) => c.status === "approved").map((c) => c.action.post.scheduled_at).sort()[0];

  return (
    <div className="space-y-4">
      <PageTitle title="콘텐츠 자동화" desc="분석 → 기획(70/20/10) → 검사 → 승인 → 예약 발행. 발행은 승인한 것만 스케줄러가 해요." />
      {msg && <p className="rounded-xl bg-neutral-900 px-3 py-2 text-sm text-white">{msg}</p>}

      {stop && (
        <Card title="⛔ 멈춤 상태" subtitle="같은 실패가 반복되거나 하드 위반이 나와 멈췄어요. 원인을 확인하고 직접 풀어 주세요.">
          <pre className="mb-3 whitespace-pre-wrap rounded-lg bg-red-50 p-2 text-xs text-red-800">{stop}</pre>
          <form action={clearStopAction} className="flex items-center gap-2 text-sm">
            <label className="flex items-center gap-1">
              <input type="checkbox" name="checked" /> 원인을 확인했어요
            </label>
            <button className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs text-white">멈춤 풀기</button>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Stat label="기준 반응률 (도달 기준)" value={pct(insights?.baseline_median_er)} sub="(좋아요+댓글+저장+공유)/도달 중앙값" />
        <Stat label="최근 4주" value={pct(insights?.verified.er_recent4w)} sub={insights?.verified.trend_shift.note ?? "아직 분석 전"} />
        <Stat label="발행 모드" value={publishLive ? "실제 발행" : "연습(dry run)"} sub={publishLive ? "PUBLISH_ENABLED=true" : "실제 발행은 설정에서 켜요"} />
        <Stat
          label="자동 예약 발행"
          value={autoOn ? "켜짐" : "꺼짐"}
          sub={autoOn ? (nextAt ? `다음 ${isoToKst(nextAt).date.slice(5)} ${isoToKst(nextAt).time}(KST)` : "1분마다 예약 시각 확인") : process.env.VERCEL ? "Vercel에선 꺼져 있어요 (PC에서 앱을 켜 두세요)" : "AUTO_PUBLISH=false"}
        />
        <Stat label="최근 4주 비율" value={cum.verifiedShare == null ? "판단 보류" : `검증 ${Math.round(cum.verifiedShare * 100)}%`} sub={`목표 70/20/10 · 다음 탐색: ${state.nextTurn === "trend" ? "트렌드" : "내부"}`} />
      </div>

      <form action={runPlanAction}>
        <button className="w-full rounded-xl bg-neutral-900 py-3 text-sm font-semibold text-white" disabled={!!stop}>
          다음 주 기획 만들기 (승인 카드까지)
        </button>
      </form>

      <Card title={`승인 대기 (${pending.length})`} subtitle={SCORE_BANDS.map((b) => `${b.min}점↑ ${b.label}`).join(" · ")}>
        {pending.length === 0 ? <Empty>승인할 카드가 없어요.</Empty> : <ul className="space-y-4">{pending.map((c) => <ApprovalItem key={c.id} card={c} />)}</ul>}
      </Card>

      <Card title="경쟁 가게 · 인기 가게 분석" subtitle={`최근 ${ext.window_days}일 · 남의 계정은 도달을 볼 수 없어서 "그 계정 평소 대비 몇 배 반응"으로 비교해요`}>
        {ext.accounts.length === 0 ? (
          <Empty>
            분석할 계정이 없어요. <Link href="/settings" className="underline">설정</Link>에서 경쟁 가게를 등록하거나, 업종 인기 가게 목록(benchmarks)을 넣어 주세요.
          </Empty>
        ) : (
          <div className="space-y-4">
            <table className="w-full text-left text-xs">
              <thead className="text-neutral-500">
                <tr>
                  <th>계정</th>
                  <th>구분</th>
                  <th>팔로워</th>
                  <th>주당</th>
                  <th>100명당 반응</th>
                  <th>잘되는 형식</th>
                </tr>
              </thead>
              <tbody>
                {ext.accounts.map((a) => (
                  <tr key={`${a.kind}-${a.username}`} className="border-t border-neutral-100">
                    <td className="py-1">@{a.username}</td>
                    <td>{a.kind === "competitor" ? "경쟁" : "인기"}</td>
                    <td>{a.followers?.toLocaleString() ?? "-"}</td>
                    <td>{a.posts_per_week}개</td>
                    <td>{a.per100 ?? "-"}</td>
                    <td>{a.analyzed ? (a.best_type ? CONTENT_TYPE_LABEL[a.best_type] : "-") : "수집 전"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {ext.type_rel.length > 0 && (
              <HBars bars={ext.type_rel.map((t) => ({ label: CONTENT_TYPE_LABEL[t.type], value: t.rel_median, display: `평소의 ${t.rel_median.toFixed(2)}배 · ${t.count}개`, color: colorFor(1) }))} />
            )}
            <p className="text-xs text-neutral-600">
              반응 좋은 시간대: {ext.best_hours.map((h) => `${Number(h.slice(0, 2))}~${Number(h.slice(3))}시`).join(", ") || "-"}
              <br />
              반응 좋은 해시태그: {ext.top_hashtags.map((t) => `#${t}`).join(" ") || "-"}
            </p>
            {ext.hits.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-semibold text-neutral-800">평소의 2배 이상 터진 게시물</div>
                <ul className="space-y-1 text-xs">
                  {ext.hits.map((h) => (
                    <li key={h.permalink}>
                      <a href={h.permalink} target="_blank" rel="noreferrer" className="underline">
                        @{h.username}
                      </a>{" "}
                      · {CONTENT_TYPE_LABEL[h.type]} · {h.weekday} {Number(h.hour.slice(0, 2))}시 · <b>{h.rel}배</b> — {h.first_line}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Card>

      <Card title="요일 × 시간대 반응률" subtitle="최근 12주 · 도달 100 이상 게시물 · 중앙값 (진할수록 높음)">
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0.5 text-center text-[10px]">
            <thead>
              <tr>
                <th />
                {HOURS.map((h) => (
                  <th key={h} className="font-normal text-neutral-500">
                    {Number(h.slice(0, 2))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAYS.map((d) => (
                <tr key={d}>
                  <th className="pr-1 font-normal text-neutral-500">{d}</th>
                  {HOURS.map((h) => {
                    const c = heat[d]?.[h];
                    const a = c && maxHeat > 0 ? 0.12 + 0.88 * (c.median / maxHeat) : 0;
                    return (
                      <td key={h} title={c ? `${d} ${h}시 ${pct(c.median)} (${c.count}개)` : `${d} ${h}시 게시물 없음`} className="h-6 rounded" style={{ background: c ? `rgba(109, 40, 217, ${a})` : "#f5f5f5", color: a > 0.6 ? "white" : "#404040" }}>
                        {c ? (c.median * 100).toFixed(0) : ""}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="해시태그별 반응률" subtitle="5번 이상 쓴 태그만 · 중앙값">
        {tags.length === 0 ? (
          <Empty>5번 이상 쓴 해시태그가 아직 없어요.</Empty>
        ) : (
          <HBars bars={tags.map((t) => ({ label: `#${t.tag}`, value: t.median, display: `${pct(t.median)} · ${t.count}회`, color: colorFor(0) }))} />
        )}
      </Card>

      <Card title="탐색 패턴 상태" subtitle="같은 주 검증 게시물 중앙값 = 1.0 · 5회 중 3회 1.2 초과 + 중앙값 1.1↑ 승격 / 중앙값 0.8↓ 종료">
        {!insights?.exploration.length ? (
          <Empty>아직 탐색 게시물이 없어요.</Empty>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="text-neutral-500">
              <tr>
                <th>id</th>
                <th>출처</th>
                <th>횟수</th>
                <th>rel_median</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody>
              {insights.exploration.map((e) => (
                <tr key={e.id} className="border-t border-neutral-100">
                  <td className="py-1">{e.id}</td>
                  <td>{e.source === "trend" ? "트렌드" : "내부"}</td>
                  <td>{e.posts}</td>
                  <td>{e.rel_median?.toFixed(2) ?? "-"}</td>
                  <td>{STATUS_LABEL[e.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="예약·발행 기록">
        {scheduled.length === 0 ? (
          <Empty>아직 승인한 게시물이 없어요.</Empty>
        ) : (
          <ul className="divide-y divide-neutral-100 text-sm">
            {scheduled.map((c) => (
              <li key={c.id} className="py-2">
                <div className="text-xs text-neutral-500">
                  {c.status === "approved" ? "예약됨" : c.status === "published" ? (c.result?.dry_run ? "발행(연습)" : "발행됨") : "실패"} · {isoToKst(c.action.post.scheduled_at).date} {isoToKst(c.action.post.scheduled_at).time}
                </div>
                <div>{c.title}</div>
                {c.result?.error && <div className="text-xs text-red-600">{c.result.error}</div>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="최근 실행 기록" subtitle="실행마다 폴더 · 단계마다 한 줄">
        {runs.length === 0 ? (
          <Empty>아직 실행 기록이 없어요.</Empty>
        ) : (
          <ul className="space-y-3 text-xs">
            {runs.map((r) => (
              <li key={r.id}>
                <div className="font-medium text-neutral-800">{r.id}</div>
                <ul className="mt-1 space-y-0.5 text-neutral-600">
                  {r.lines.map((l, i) => (
                    <li key={i}>
                      <span className={l.code === "bad" || l.code === "stop" ? "text-red-600" : l.code === "warn" ? "text-amber-700" : ""}>[{l.step}] {l.code}</span> {l.reasons.join(" / ")}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-center text-[11px] text-neutral-400">기준일 {kstDate(new Date())} · 인사이트 {insights?.generated_at ?? "없음"}</p>
    </div>
  );
}

function ApprovalItem({ card }: { card: ApprovalCard }) {
  const when = isoToKst(card.action.post.scheduled_at);
  return (
    <li className="rounded-xl border border-neutral-200 p-3">
      <div className="text-xs text-neutral-500">
        {CONTENT_TYPE_LABEL[card.plan.type]} · {SOURCE_LABEL[card.evidence.source]} · {card.evidence.score}점 {card.status === "held" ? "· 보류 중" : ""}
      </div>
      <div className="mt-0.5 font-semibold text-neutral-900">{card.plan.topic}</div>
      <p className="mt-1 text-xs text-neutral-600">왜: {card.summary}</p>
      <p className="mt-1 text-xs text-neutral-600">되돌릴 수 있나: {card.reversible ? "예" : "아니요 (게시 후 되돌릴 수 없음)"}</p>
      <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-neutral-50 p-2 text-xs text-neutral-800">{card.action.post.caption}</pre>
      <p className="mt-1 text-xs text-neutral-600">{card.action.post.hashtags.map((t) => `#${t}`).join(" ")}</p>
      {card.warnings.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-amber-700">
          {card.warnings.map((w) => (
            <li key={w}>⚠ {w}</li>
          ))}
        </ul>
      )}
      {card.edits.length > 0 && (
        <details className="mt-2 text-xs text-neutral-600">
          <summary>수정 기록 {card.edits.length}건</summary>
          <ul className="mt-1 space-y-1">
            {card.edits.map((e, i) => (
              <li key={i}>
                [{e.field}] {e.reason.choice}
                {e.reason.memo ? ` (${e.reason.memo})` : ""}: “{e.before.slice(0, 40)}” → “{e.after.slice(0, 40)}”
              </li>
            ))}
          </ul>
        </details>
      )}

      <details className="mt-3 text-xs">
        <summary className="cursor-pointer text-neutral-700">고치기</summary>
        <form action={editCardAction} className="mt-2 space-y-2">
          <input type="hidden" name="id" value={card.id} />
          <select name="field" className="w-full rounded-lg border border-neutral-300 p-1.5" defaultValue="caption">
            <option value="caption">문구</option>
            <option value="hashtags">해시태그 (띄어쓰기로 구분)</option>
            <option value="time">시간 (YYYY-MM-DD HH:MM)</option>
            <option value="image">{card.plan.type === "reels" ? "영상 주소" : "이미지 주소"}</option>
          </select>
          <textarea name="after" rows={3} className="w-full rounded-lg border border-neutral-300 p-1.5" placeholder={`예) ${when.date} ${when.time}`} />
          <select name="choice" className="w-full rounded-lg border border-neutral-300 p-1.5" defaultValue="">
            <option value="" disabled>
              고친 이유
            </option>
            {REASON_CHOICES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <input name="memo" className="w-full rounded-lg border border-neutral-300 p-1.5" placeholder="짧은 메모 (선택)" />
          <button className="rounded-lg border border-neutral-300 px-3 py-1.5">고친 내용 저장</button>
        </form>
      </details>

      <form action={decideCardAction} className="mt-3 space-y-2 text-xs">
        <input type="hidden" name="id" value={card.id} />
        <p className="rounded-lg bg-amber-50 p-2 text-amber-900">예상 결과: {card.expected_state.text}</p>
        <label className="flex items-center gap-1">
          <input type="checkbox" name="confirmed" /> 예상 결과를 확인했어요
        </label>
        {card.warnings.length > 0 && (
          <label className="flex items-center gap-1">
            <input type="checkbox" name="ack" /> 경고를 확인했어요
          </label>
        )}
        <label className="flex items-center gap-2">
          <span className="shrink-0 text-neutral-600">올릴 시각</span>
          <input type="datetime-local" name="when" defaultValue={`${when.date}T${when.time}`} className="w-full rounded-lg border border-neutral-300 p-1.5" />
        </label>
        <p className="text-[11px] text-neutral-500">승인하면 이 시각(한국 시간)에 앱이 자동으로 올려요. 앱 서버가 켜져 있어야 해요.</p>
        <div className="flex gap-2">
          <button name="value" value="approve" className="flex-1 rounded-lg bg-neutral-900 py-2 text-white">
            예약 승인
          </button>
          <button name="value" value="approve_now" className="flex-1 rounded-lg bg-blue-600 py-2 text-white">
            지금 올리기
          </button>
          <button name="value" value="hold" className="flex-1 rounded-lg border border-neutral-300 py-2">
            보류
          </button>
          <button name="value" value="reject" className="flex-1 rounded-lg border border-neutral-300 py-2 text-red-600">
            거절
          </button>
        </div>
      </form>
    </li>
  );
}
