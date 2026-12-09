import { PageTitle, Card } from "@/components/ui";

export default function PrivacyPage() {
  return (
    <div className="space-y-4">
      <PageTitle title="개인정보처리방침" desc="베타 서비스 기준 초안입니다. 정식 출시 전 법률 검토가 필요합니다." />
      <Card>
        <div className="space-y-3 text-sm leading-relaxed text-neutral-700">
          <p>
            <b>수집하는 정보.</b> Facebook 로그인으로 연결한 사장님 본인 인스타그램 비즈니스 계정의 아이디·이름·프로필 사진·팔로워 수·게시물과 게시물
            인사이트(도달·조회·저장·공유), 그리고 사장님이 등록한 경쟁 가게(비즈니스·크리에이터 계정)의 공개 지표(팔로워 수, 게시물 수, 게시물별 좋아요·댓글
            수, 캡션, 게시 시각)를 수집합니다.
          </p>
          <p>
            <b>수집하지 않는 정보.</b> 개인(일반) 계정, 팔로워 명단, 스토리, 다른 가게의 비공개 지표는 수집하지 않으며, 로그인 스크래핑을 하지 않습니다.
          </p>
          <p>
            <b>이용 목적.</b> 경쟁 가게 비교 화면, 주간 리포트, 다음 주 게시물 제안을 만드는 데만 씁니다. 제안을 만들 때 요약된 지표와 캡션이 AI(Anthropic
            Claude)로 전송될 수 있습니다.
          </p>
          <p>
            <b>보관과 삭제.</b> 연결을 해제하면 저장된 모든 데이터를 즉시 삭제합니다. 접근 토큰은 암호화해 보관합니다.
          </p>
        </div>
      </Card>
    </div>
  );
}
