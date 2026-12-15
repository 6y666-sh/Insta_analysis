export function Landing({ error }: { error?: string }) {
  return (
    <div className="space-y-5 pt-6">
      <div>
        <p className="text-sm font-medium text-brand-700">인스타파일럿 · 카페 · 네일 · 뷰티 사장님을 위한</p>
        <h1 className="mt-1 text-2xl font-bold leading-snug text-neutral-900">
          옆 가게 인스타, 이제
          <br />
          매주 자동으로 비교하세요
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-neutral-600">
          분석하고 싶은 계정을 10곳까지 넣으면 게시물 빈도, 인기 게시물, 해시태그, 팔로워 추이를 매일 모아 비교해 드려요. 월요일마다 리포트와 &ldquo;다음 주에 뭘
          올릴지&rdquo; AI 제안 3개가 올라옵니다.
        </p>
      </div>
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <a
        href="/api/auth/facebook"
        className="block rounded-xl bg-[#1877f2] px-4 py-3.5 text-center text-base font-semibold text-white shadow-sm"
      >
        Facebook으로 인스타 계정 연결하기
      </a>
      <div className="rounded-2xl border border-neutral-200 bg-white p-4 text-sm text-neutral-600">
        <p className="font-semibold text-neutral-900">연결 전에 확인해 주세요</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>인스타 계정이 비즈니스 또는 크리에이터 계정이어야 해요.</li>
          <li>그 인스타 계정이 Facebook 페이지와 연결돼 있어야 해요.</li>
          <li>지금은 베타 기간이라 초대받은 테스터 계정만 연결할 수 있어요.</li>
        </ul>
      </div>
      <p className="text-xs leading-relaxed text-neutral-500">
        공식 Instagram API로 경쟁 가게가 공개한 지표만 봅니다. 개인 계정 추적이나 스크래핑은 하지 않아요.
      </p>
    </div>
  );
}
