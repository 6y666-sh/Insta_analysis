import Link from "next/link";
import { Landing } from "@/components/Landing";
import { WelcomeFlow } from "@/components/welcome/WelcomeFlow";
import { LOGIN_ERRORS as ERRORS } from "@/lib/loginErrors";
import { Card, Stat } from "@/components/ui";
import { PILOT_ART } from "@/lib/pilotArt";
import { Icon } from "@/components/icons";
import { roundFont } from "@/lib/fonts";
import { getCurrentAccount } from "@/lib/session";
import { ensureLatestReport } from "@/lib/report";
import { loadAccountData } from "@/lib/data";
import { followerChange } from "@/lib/analytics";
import { addDays, formatWeekRange, kstDate, weekStartOf, inWeek } from "@/lib/dates";
import { num, signed } from "@/lib/format";
import { CONTENT_TYPE_LABEL } from "@/lib/types";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const account = await getCurrentAccount();
  // 로그인 전: 첫 시작 화면 → 튜토리얼 → 플랜 → 로그인
  if (!account) {
    // 휴대폰: 첫 시작 화면 → 튜토리얼 → 플랜 → 로그인 / 컴퓨터: 지금 소개 화면 그대로
    return (
      <>
        <div className="md:hidden">
          <WelcomeFlow loggedIn={false} replay={false} error={error} />
        </div>
        <div className="hidden md:block">
          <Landing error={error ? (ERRORS[error] ?? ERRORS.failed) : undefined} />
        </div>
      </>
    );
  }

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
      {/* 휴대폰: 병아리 인사 카드 + 메뉴 4칸 + 이번 주 요약 */}
      <div className={`${roundFont.variable} space-y-4 md:hidden`}>
        <header className="flex items-center justify-between">
          <img src={PILOT_ART.logo.src} alt="인스타 파일럿" className="h-7 w-auto" />
          <span className="text-xs text-neutral-500">@{account.username}</span>
        </header>

        <div className="relative min-h-[120px] overflow-hidden rounded-3xl bg-linear-to-br from-[#f4eaff] via-[#fdeef6] to-[#fff4e6] p-5">
          <p className="relative z-10 max-w-[62%] text-xl leading-snug text-neutral-900 font-[family-name:var(--font-round)] font-normal">
            {account.name ?? account.username} 사장님!
            <br />
            <span className="text-base text-neutral-700">오늘도 멋진 비행을 시작해요 ✨</span>
          </p>
          <img src={PILOT_ART.fly.src} alt="" className="pointer-events-none absolute right-2 top-1/2 w-32 -translate-y-1/2" />
          </div>

        <div className="grid grid-cols-2 gap-3">
          {[
            { href: profile ? "/week" : "/onboarding", icon: "bulb" as const, tone: "sun" as const, title: "이번 주 게시물", desc: profile ? "사진만 올리면 완성" : "가게 정보 5분 입력" },
            { href: "/calendar", icon: "calendar" as const, tone: "pink" as const, title: "콘텐츠 달력", desc: "한 달 일정과 예약" },
            { href: `/reports/${report.weekStart}`, icon: "chart" as const, tone: "pink" as const, title: "성과 리포트", desc: "매주 월요일 갱신" },
            { href: "/analysis", icon: "search" as const, tone: "pink" as const, title: "계정 분석", desc: data.competitors.length ? `넣은 계정 ${data.competitors.length}곳` : "비교할 가게 넣기" },
          ].map((t) => (
            <Link key={t.title} href={t.href} className="rounded-2xl border border-neutral-100 bg-white p-4 text-center shadow-sm">
              <Icon name={t.icon} tone={t.tone} className="mx-auto h-9 w-9" />
              <div className="mt-1.5 text-base text-neutral-900 font-[family-name:var(--font-round)] font-normal">{t.title}</div>
              <div className="mt-0.5 text-[11px] text-neutral-500">{t.desc}</div>
            </Link>
          ))}
        </div>

        <Card title="이번 주 요약">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs text-neutral-500">팔로워</div>
              <div className="text-xl font-extrabold text-neutral-900">{signed(myChange.delta)}</div>
              <div className="text-[11px] text-neutral-500">지금 {num(data.me.followers)}명 · 지난 7일</div>
            </div>
            <div>
              <div className="text-xs text-neutral-500">이번 주 업로드</div>
              <div className="text-xl font-extrabold text-neutral-900">{myWeekPosts}회</div>
              <div className="text-[11px] text-neutral-500">{compWeekAvg !== null ? `넣은 계정 평균 ${compWeekAvg.toFixed(1)}회` : "분석할 계정을 넣어 주세요"}</div>
            </div>
          </div>
        </Card>

      </div>

      {/* 컴퓨터: 지금 홈 그대로 */}
      <div className="hidden space-y-4 md:block">
        <header>
          <p className="text-sm text-neutral-500">@{account.username}</p>
          <h1 className="text-xl font-bold text-neutral-900">{account.name ?? account.username} 사장님, 안녕하세요</h1>
        </header>

        <Link href={profile ? "/week" : "/onboarding"} className="block rounded-2xl bg-brand-600 p-4 text-white shadow-sm">
          <div className="text-xs opacity-90">같은 업종에서 요즘 잘되는 종류로 · 사진만 올리면 완성</div>
          <div className="mt-0.5 text-xl font-extrabold">{profile ? "이번 주 게시물 만들기 →" : "가게 정보 5분 입력하고 게시물 받기 →"}</div>
        </Link>
        {profile && (
          <Link href="/calendar" className="block text-right text-sm text-brand-700">
            한 달 달력 보기 →
          </Link>
        )}

      </div>

      {expiresInDays !== null && expiresInDays <= 7 && (
        <a href="/api/auth/facebook" className="block rounded-xl bg-red-50 p-3 text-sm text-red-700">
          인스타 연결이 {expiresInDays <= 0 ? "만료됐어요" : `${expiresInDays}일 뒤 만료돼요`}. 눌러서 다시 연결해 주세요. 연결이 끊기면 매일 수집이 멈춰요.
        </a>
      )}

      <Card
        title="이번 주 리포트"
        subtitle={`${formatWeekRange(report.weekStart)} · 매주 월요일 아침 갱신`}
        action={
          <Link href={`/reports/${report.weekStart}`} className="text-sm font-medium text-brand-700">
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

      <div className="hidden grid-cols-2 gap-3 md:grid">
        <Stat label="내 팔로워" value={num(data.me.followers)} sub={`지난 7일 ${signed(myChange.delta)}`} />
        <Stat
          label="이번 주 업로드"
          value={`${myWeekPosts}회`}
          sub={compWeekAvg !== null ? `넣은 계정 평균 ${compWeekAvg.toFixed(1)}회` : "분석할 계정을 넣어 주세요"}
        />
      </div>

      <Link href="/benchmarks" className="block rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
        <div className="text-sm font-semibold text-neutral-900">🏆 업종별 잘된 계정 보기</div>
        <p className="mt-1 text-xs text-neutral-600">같은 업종에서 잘된 계정들의 공통점과, 이번 주에 따라 할 전략을 알려 드려요.</p>
      </Link>

      {data.competitors.length === 0 ? (
        <Card title="분석할 계정을 넣어 주세요">
          <p className="text-sm text-neutral-600">분석하고 싶은 인스타 아이디를 10곳까지 넣을 수 있어요. 넣자마자 최근 게시물 100개를 분석해 드려요.</p>
          <Link href="/settings" className="mt-3 block rounded-xl bg-ig py-3 text-center text-sm font-semibold text-white">
            분석할 계정 넣기
          </Link>
        </Card>
      ) : (
        <Link href="/analysis" className="block rounded-2xl bg-ig p-4 text-center text-sm font-semibold text-white">
          넣은 계정 {data.competitors.length}곳 분석 보기 →
        </Link>
      )}
    </div>
  );
}
