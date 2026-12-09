import { PageTitle, Card } from "@/components/ui";

export default async function DataDeletionPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  return (
    <div className="space-y-4">
      <PageTitle title="데이터 삭제 안내" />
      <Card>
        <div className="space-y-3 text-sm leading-relaxed text-neutral-700">
          {code && <p className="rounded-xl bg-green-50 p-3 text-green-800">삭제 요청이 처리됐어요. 확인 코드: {code}</p>}
          <p>저장된 데이터를 지우는 방법은 두 가지입니다.</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>앱의 설정 → &ldquo;연결 해제 및 데이터 삭제&rdquo;를 누르면 즉시 모두 삭제됩니다.</li>
            <li>Facebook 설정 → 앱 및 웹사이트에서 이 앱을 삭제하면, Facebook이 보내는 삭제 요청을 받아 자동으로 모두 삭제합니다.</li>
          </ol>
        </div>
      </Card>
    </div>
  );
}
