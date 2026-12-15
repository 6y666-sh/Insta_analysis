import type { ReactNode } from "react";
import Link from "next/link";
import { analyzeAccount, type GroupStat } from "@/lib/accountAnalysis";
import { formatKstDateTime } from "@/lib/dates";
import { num, pct, signed } from "@/lib/format";
import { CONTENT_TYPE_LABEL, type DailySnapshot, type Post } from "@/lib/types";
import { Card, Empty, Stat } from "@/components/ui";
import { LineChart } from "@/components/LineChart";
import { HBars } from "@/components/HBars";
import { PostThumb } from "@/components/PostThumb";

const per100Text = (v: number | null | undefined) => (v === null || v === undefined ? "-" : `${v.toFixed(1)}명`);
const timesText = (v: number | null | undefined) => (v === null || v === undefined ? "-" : `${Math.round(v).toLocaleString("ko-KR")}회`);
const countText = (v: number | null | undefined, unit: string) => (v === null || v === undefined ? "-" : `${Math.round(v).toLocaleString("ko-KR")}${unit}`);

function groupBars(stats: GroupStat[], color: string, bestLabel: string | null) {
  return stats.map((s) => ({
    label: s.label === bestLabel ? `${s.label} ⭐` : s.label,
    value: s.per100 ?? 0,
    display: s.count ? `100명 중 ${per100Text(s.per100)}` : "안 올림",
    color: s.label === bestLabel ? color : "#c8cdd3",
    note: `${s.count}개`,
  }));
}

export interface AccountDetailProps {
  name: string;
  username: string;
  profilePictureUrl: string | null;
  color: string;
  statusMessage: string | null;
  posts: Post[];
  snapshots: DailySnapshot[];
  followers: number;
  me: { posts: Post[]; snapshots: DailySnapshot[]; followers: number };
  /** 분석할 계정이면 그 id: 잘된 게시물에 "우리 버전 만들기" 링크를 붙입니다 */
  competitorId?: string | null;
  backHref: string;
  backLabel: string;
  /** 머리 아래에 붙는 칸 (추천 가게의 소개·"분석할 계정에 넣기" 버튼 등) */
  extra?: ReactNode;
  /** "숫자 갱신: 12분 전" */
  updatedText?: string;
}

/** 계정 하나 상세 분석 화면 — 분석할 계정과 업종별 잘된 가게가 함께 씁니다 */
export function AccountDetailView(props: AccountDetailProps) {
  const now = new Date();
  const { color } = props;
  const c = { username: props.username, name: props.name, profilePictureUrl: props.profilePictureUrl };
  const a = analyzeAccount({ posts: props.posts, snapshots: props.snapshots, followers: props.followers, now });
  const me = analyzeAccount({ posts: props.me.posts, snapshots: props.me.snapshots, followers: props.me.followers, now });
  const detail = { snapshots: props.snapshots };

  // 한눈에 보기: 숫자로 확인된 것만 문장으로
  const points: string[] = [];
  if (a.postsAnalyzed > 0) {
    const t = [...a.types].filter((x) => x.count >= 2 && x.avgEngagementRate !== null).sort((x, y) => (y.avgEngagementRate ?? 0) - (x.avgEngagementRate ?? 0))[0];
    if (t) points.push(`${CONTENT_TYPE_LABEL[t.contentType]}가 가장 반응이 좋아요 (팔로워 100명 중 ${per100Text((t.avgEngagementRate ?? 0) * 100)}).`);
    if (a.bestWeekday && a.bestTimeSlot) points.push(`${a.bestWeekday.label}요일, ${a.bestTimeSlot.label.split(" ")[0]}에 올린 게시물 반응이 가장 좋았어요.`);
    points.push(`일주일에 ${a.postsPerWeek.toFixed(1)}번 올려요${me.postsAnalyzed ? ` (나는 ${me.postsPerWeek.toFixed(1)}번)` : ""}.`);
    if (a.avgHashtags !== null) points.push(`게시물마다 해시태그를 평균 ${a.avgHashtags.toFixed(1)}개 써요.`);
  }

  const followerSeries = detail.snapshots.length
    ? [{ name: c.name, color, points: detail.snapshots.map((s) => ({ x: s.date, y: s.followersCount, detail: `${num(s.followersCount)}명` })) }]
    : [];

  return (
    <div className="space-y-4">
      <Link href={props.backHref} className="text-sm text-neutral-500">
        ← {props.backLabel}
      </Link>

      <header className="flex items-center gap-3">
        {c.profilePictureUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.profilePictureUrl} alt="" referrerPolicy="no-referrer" className="h-14 w-14 rounded-full object-cover" style={{ boxShadow: `0 0 0 2px ${color}` }} />
        ) : (
          <div className="flex h-14 w-14 items-center justify-center rounded-full text-xl font-bold text-white" style={{ background: color }}>
            {c.name.slice(0, 1)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold text-neutral-900">{c.name}</h1>
          <a href={`https://www.instagram.com/${c.username}/`} target="_blank" rel="noreferrer" className="text-sm text-neutral-500">
            @{c.username} ↗
          </a>
        </div>
      </header>
      {props.statusMessage && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{props.statusMessage}</p>}
      {props.extra}

      {a.postsAnalyzed === 0 ? (
        <Card>
          <Empty>아직 모은 게시물이 없어요. 새벽 3시 수집 후 다시 확인해 주세요.</Empty>
        </Card>
      ) : (
        <>
          <p className="text-xs text-neutral-500">
            최근 게시물 {a.postsAnalyzed}개 분석 · {a.periodFrom && formatKstDateTime(a.periodFrom)} ~ {a.periodTo && formatKstDateTime(a.periodTo)}
            {props.updatedText ? ` · ${props.updatedText}` : ""}
          </p>

          {points.length > 0 && (
            <Card title="한눈에 보기">
              <ul className="space-y-1.5 text-sm text-neutral-800">
                {points.map((p) => (
                  <li key={p} className="flex gap-2">
                    <span style={{ color }}>●</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Stat label="팔로워" value={`${num(a.followers)}명`} sub={a.followerDelta30 !== null ? `30일 ${signed(a.followerDelta30)}명` : "등록한 날부터 쌓여요"} />
            <Stat label="주당 업로드" value={`${a.postsPerWeek.toFixed(1)}회`} sub={`나 ${me.postsPerWeek.toFixed(1)}회`} />
            <Stat label="팔로워 100명 중 반응" value={per100Text(a.per100)} sub={`나 ${per100Text(me.per100)}`} />
            <Stat label="평균 좋아요 · 댓글" value={countText(a.avgLikes, "개")} sub={`댓글 ${countText(a.avgComments, "개")}`} />
            <Stat label="릴스 평균 조회수" value={timesText(a.avgReelViews)} sub={a.avgReelViews === null ? "조회수를 받은 릴스가 없어요" : `나 ${timesText(me.avgReelViews)}`} />
            <Stat label="주로 올리는 형식" value={a.mainType ? CONTENT_TYPE_LABEL[a.mainType] : "-"} sub={a.mainType ? `전체의 ${pct(a.types.find((t) => t.contentType === a.mainType)?.share, 0)}` : undefined} />
          </div>

          <Card title="잘된 게시물" subtitle="팔로워 100명 중 반응이 많은 순 · 누르면 인스타그램에서 열려요">
            <ul className="grid grid-cols-2 gap-3">
              {a.topPosts.map((p, i) => (
                <li key={p.id} className="min-w-0">
                  <a href={p.permalink} target="_blank" rel="noreferrer" className="block">
                    <div className="relative">
                      <PostThumb imageUrl={p.imageUrl} contentType={p.contentType} />
                      <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: color }}>
                        {i + 1}
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-bold text-neutral-900">100명 중 {per100Text(p.per100)}</div>
                    <div className="text-[11px] text-neutral-600">
                      ♥ {num(p.likeCount)}개 · 💬 {num(p.commentsCount)}개{p.viewCount !== null ? ` · ▶ ${num(p.viewCount)}회` : ""}
                    </div>
                    <div className="text-[11px] text-neutral-500">{formatKstDateTime(p.timestamp)}</div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-neutral-700">{p.caption.split("\n")[0]}</p>
                  </a>
                  {props.competitorId && (
                    <Link
                      href={`/inspire/${encodeURIComponent(props.competitorId)}/${encodeURIComponent(p.id)}`}
                      className="mt-1 inline-block rounded-lg bg-brand-50 px-2 py-1 text-[11px] font-medium text-brand-700"
                    >
                      ✨ 우리 버전 만들기
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </Card>

          <Card title="팔로워 변화" subtitle="등록한 날부터 매일 새벽 3시에 기록해요 (그 전 기록은 인스타그램이 주지 않아요)">
            {detail.snapshots.length < 2 ? (
              <Empty>기록이 이틀 이상 쌓이면 그래프가 보여요.</Empty>
            ) : (
              <LineChart series={followerSeries} yFormat="count" ariaLabel={`${c.username} 팔로워 수 변화`} />
            )}
          </Card>

          <Card title="형식별 반응" subtitle="팔로워 100명 중 반응한 사람 수 (평균)">
            <HBars
              bars={a.types.map((t) => ({
                label: CONTENT_TYPE_LABEL[t.contentType],
                value: (t.avgEngagementRate ?? 0) * 100,
                display: t.count ? `100명 중 ${per100Text((t.avgEngagementRate ?? 0) * 100)}` : "안 올림",
                color,
                note: `${t.count}개 · 전체의 ${pct(t.share, 0)}`,
              }))}
            />
          </Card>

          <Card title="요일별 반응" subtitle="⭐ = 2개 이상 올린 요일 중 반응이 가장 좋은 요일">
            <HBars bars={groupBars(a.weekdays, color, a.bestWeekday?.label ?? null).map((b) => ({ ...b, label: b.label.replace(/^(.)/, "$1요일") }))} />
          </Card>

          <Card title="시간대별 반응" subtitle="한국 시간 기준 · ⭐ = 반응이 가장 좋은 시간대">
            <HBars bars={groupBars(a.timeSlots, color, a.bestTimeSlot?.label ?? null)} />
          </Card>

          <Card title="글 길이별 반응" subtitle={`해시태그 빼고 평균 ${countText(a.avgCaptionLength, "자")} · 해시태그 평균 ${a.avgHashtags?.toFixed(1) ?? "-"}개`}>
            <HBars bars={groupBars(a.captions, color, null)} />
          </Card>

          <Card title="자주 쓰는 해시태그" subtitle="쓴 횟수와 그 태그를 쓴 게시물의 평균 반응">
            {a.frequentTags.length === 0 ? (
              <Empty>해시태그를 쓰지 않아요.</Empty>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {a.frequentTags.map((t) => (
                  <span key={t.tag} className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs text-neutral-800">
                    #{t.tag} <span className="text-neutral-500">{t.uses}회 · 100명 중 {per100Text(t.avgEngagementRate * 100)}</span>
                  </span>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
