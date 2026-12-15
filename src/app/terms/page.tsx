import Link from "next/link";
import { Card, PageTitle } from "@/components/ui";
import { PLANS, PAID_PLANS, won } from "@/lib/billing/plans";

export default function TermsPage() {
  return (
    <div className="space-y-4">
      <PageTitle title="이용약관" desc="베타 서비스 기준 초안입니다. 정식 출시(실결제) 전 법률 검토가 필요합니다." />
      <Card>
        <div className="space-y-3 text-sm leading-relaxed text-neutral-700">
          <p>
            <b>서비스.</b> 인스타파일럿은 사장님이 연결한 인스타그램 비즈니스 계정과 공식 Instagram API로 받을 수 있는 공개 지표를 바탕으로 분석·게시물 기획·콘텐츠
            제작·예약 게시를 돕는 서비스입니다. AI가 만든 제안과 글은 참고용이며, 게시 전 내용 확인 책임은 사장님에게 있습니다.
          </p>
          <p>
            <b>요금제.</b> 무료 요금제와 월 구독 유료 요금제(
            {PAID_PLANS.filter((id) => !PLANS[id].comingSoon)
              .map((id) => `${PLANS[id].name} ${won(PLANS[id].price)}`)
              .join(", ")}
            , 부가세 포함)가 있습니다. 요금제별 이용 한도는 <Link href="/pricing">요금제 화면</Link>에 표시된 내용을 따릅니다.
          </p>
          <p>
            <b>자동결제.</b> 유료 요금제를 시작하면 등록한 카드로 첫 달 요금이 바로 결제되고, 이후 매달 같은 날 자동으로 결제됩니다. 결제에 실패하면 하루에 한 번씩
            다시 시도하며, 3번 실패하면 무료 요금제로 바뀝니다.
          </p>
          <p>
            <b>요금제 변경.</b> 올리면 바로 적용되고 남은 기간만큼의 차액이 결제됩니다. 내리면 다음 결제일부터 적용됩니다.
          </p>
          <p>
            <b>해지.</b> 요금제 화면에서 언제든 해지할 수 있으며, 이미 결제한 기간이 끝날 때까지 이용할 수 있습니다. 환불은 <Link href="/refund">환불 정책</Link>을
            따릅니다.
          </p>
          <p>
            <b>이용 제한.</b> 다른 사람의 계정을 무단으로 연결하거나, 서비스를 이용해 남의 콘텐츠를 그대로 베끼거나, Instagram 약관을 어기는 행위를 하면 이용이
            제한될 수 있습니다.
          </p>
          <p className="text-xs text-neutral-500">사업자 정보(상호, 대표자, 사업자등록번호, 통신판매업 신고번호, 주소, 연락처)는 정식 출시 전에 표시합니다.</p>
        </div>
      </Card>
    </div>
  );
}
