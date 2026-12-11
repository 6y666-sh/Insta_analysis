import Link from "next/link";
import { Landing } from "@/components/Landing";
import { Card, Stat } from "@/components/ui";
import { getCurrentAccount } from "@/lib/session";
import { ensureLatestReport } from "@/lib/report";
import { loadAccountData } from "@/lib/data";
import { followerChange } from "@/lib/analytics";
import { addDays, formatWeekRange, kstDate, weekStartOf, inWeek } from "@/lib/dates";
import { num, signed } from "@/lib/format";
import { CONTENT_TYPE_LABEL } from "@/lib/types";
import { getStore } from "@/lib/store";
import { lastCompletedMonth } from "@/lib/monthly/months";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  state: "로그인 요청이 만료됐어요. 다시 시도해 주세요.",
  denied: "Facebook 로그인을 취소하셨어요.",
  no_instagram: "Facebook 페이지에 연결된 인스타 비즈니스 계정을 찾지 못했어요. 인스타를 비즈니스 계정으로 바꾸고 페이지와 연결해 주세요.",
  failed: "인스타 연결에 실패했어요. 잠시 후 다시 시도해 주세요.",
};

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const account = await getCurrentAccount();
  if (!account) return <Landing error={error ? (ERRORS[error] ?? ERRORS.failed) : undefined} />;

  const [report, data, profile] = await Promise.all([ensureLatestReport(account), loadAccountData(account, 14), getStore().getStoreProfile(account.id)]);
  const today = kstDate(new Date());
  const thisWeek = weekStartOf(new Date());
  const myChange = followerChange(data.me.snapshots, addDays(today, -7), today);
  const myWeekPosts = data.me.posts.filter((p) => inWeek(p.timestamp, thisWeek)).length;
  const compWeekAvg = data.competitors.length
    ? data.competitors.reduce((s, c) => s + c.posts.filter((p) => inWeek(p.timestamp, thisWeek)).length, 0) / data.competitors.length
    : null;
  const expiresInDays = account.tokenExpiresAt ? Math.floor((new Date(account.tokenExpiresAt).getTime() - Date.now()) / 86400000) : null;

  return (
    <div className="space-y-4">
      <header>
        <p className="text-sm text-neutral-500">@{account.username}</p>
        <h1 className="text-xl font-bold text-neutral-900">{account.name ?? account.username} 사장님, 안녕하세요</h1>
      </header>

      {expiresInDays !== null && expiresInDays <= 7 && (
        <a href="/api/auth/facebook" className="block rounded-xl bg-red-50 p-3 text-sm text-red-700">
          인스타 연결이 {expiresInDays <= 0 ? "만료됐어요" : `${expiresInDays}일 뒤 만료돼요`}. 눌러서 다시 연결해 주세요. 연결이 끊기면 매일 수집이 멈춰요.
        </a>
      )}

      <Link href={profile ? "/week" : "/onboarding"} className="block rounded-2xl bg-blue-600 p-4 text-white shadow-sm">
        <div className="text-xs opacity-90">같은 업종에서 요즘 잘되는 종류로 · 사진만 올리면 완성</div>
        <div className="mt-0.5 text-xl font-extrabold">{profile ? "이번 주 게시물 만들기 →" : "가게 정보 5분 입력하고 게시물 받기 →"}</div>
      </Link>
      {profile && (
        <Link href={`/monthly/${lastCompletedMonth(new Date())}`} className="block text-right text-sm text-blue-700">
          한 달 계획 보기 →
        </Link>
      )}

      <Card
        title="이번 주 리포트"
        subtitle={`${formatWeekRange(report.weekStart)} · 매주 월요일 아침 갱신`}
        action={
          <Link href={`/reports/${report.weekStart}`} className="text-sm font-medium text-blue-700">
            자세히
          </Link>
        }
      >
        <p className="text-[15px] font-semibold leading-snug text-neutral-900">{report.data.headline}</p>
        <div className="mt-3 space-y-2">
          <p className="text-xs font-medium text-neutral-500">다음 주에 이렇게 올려 보세요</p>
          {report.data.suggestions.map((s, i) => (
            <div key={i} className="rounded-xl bg-neutral-50 p-3">
              <div className="text-sm font-semibold text-neutral-900">
                {i + 1}. {s.title}
              </div>
              <div className="mt-0.5 text-xs text-neutral-500">
                {CONTENT_TYPE_LABEL[s.contentType]} · {s.postingTime}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Stat label="내 팔로워" value={num(data.me.followers)} sub={`지난 7일 ${signed(myChange.delta)}`} />
        <Stat
          label="이번 주 업로드"
          value={`${myWeekPosts}회`}
          sub={compWeekAvg !== null ? `경쟁 가게 평균 ${compWeekAvg.toFixed(1)}회` : "경쟁 가게를 등록해 주세요"}
        />
      </div>

      <Link href="/benchmarks" className="block rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
        <div className="text-sm font-semibold text-neutral-900">🏆 업종별 잘된 계정 보기</div>
        <p className="mt-1 text-xs text-neutral-600">같은 업종에서 잘된 계정들의 공통점과, 이번 주에 따라 할 전략을 알려 드려요.</p>
      </Link>

      {data.competitors.length === 0 ? (
        <Card title="경쟁 가게를 등록해 주세요">
          <p className="text-sm text-neutral-600">비교하고 싶은 동네 가게 인스타 아이디를 3곳까지 넣을 수 있어요.</p>
          <Link href="/settings" className="mt-3 block rounded-xl bg-neutral-900 py-3 text-center text-sm font-semibold text-white">
            경쟁 가게 등록하기
          </Link>
        </Card>
      ) : (
        <Link href="/analysis" className="block rounded-2xl bg-neutral-900 p-4 text-center text-sm font-semibold text-white">
          경쟁 가게 {data.competitors.length}곳과 자세히 비교하기 →
        </Link>
      )}
    </div>
  );
}
