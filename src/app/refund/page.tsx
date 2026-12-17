import { Card, PageTitle } from "@/components/ui";

export default function RefundPage() {
  return (
    <div className="space-y-4">
      <PageTitle title="환불 정책" desc="베타 서비스 기준 초안입니다. 정식 출시(실결제) 전 법률 검토가 필요합니다." />
      <Card>
        <div className="space-y-3 text-sm leading-relaxed text-neutral-700">
          <p>
            <b>7일 이내, 쓰지 않았다면 전액 환불.</b> 결제한 날부터 7일 안에 유료 기능(콘텐츠 만들기, 월간 리포트, 예약 게시 등)을 한 번도 쓰지 않았다면 전액
            환불해 드립니다.
          </p>
          <p>
            <b>쓰기 시작한 뒤에는.</b> 해지하면 다음 결제부터 청구되지 않고, 이미 결제한 기간이 끝날 때까지 그대로 쓸 수 있습니다. 남은 기간에 대한 부분 환불은
            하지 않습니다.
          </p>
          <p>
            <b>서비스 문제로 쓰지 못한 경우.</b> 서비스 장애로 3일 넘게 쓰지 못했다면 그 기간만큼 날짜로 계산해 환불하거나 이용 기간을 늘려 드립니다.
          </p>
          <p>
            <b>요금제 변경 차액.</b> 요금제를 올리며 낸 차액은 올린 날부터 7일 안에 올린 기능을 쓰지 않았다면 환불해 드립니다.
          </p>
          <p>
            <b>신청 방법.</b> 문의처로 연결한 인스타 아이디와 결제일을 보내 주시면 영업일 3일 안에 처리합니다. 카드 결제 취소는 카드사 사정에 따라 3~7영업일
            걸릴 수 있습니다.
          </p>
          <p className="text-xs text-neutral-500">문의처와 사업자 정보는 정식 출시 전에 표시합니다.</p>
        </div>
      </Card>
    </div>
  );
}
