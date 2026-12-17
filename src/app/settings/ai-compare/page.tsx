import Link from "next/link";
import { requireAccount } from "@/lib/guard";
import { REVISE_SAMPLE } from "@/lib/ai/compare";
import { PageTitle } from "@/components/ui";
import { AiCompare } from "@/components/AiCompare";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export default async function AiComparePage() {
  await requireAccount();
  return (
    <div className="space-y-4">
      <Link href="/settings" className="text-sm text-brand-700 underline">
        ← 설정
      </Link>
      <PageTitle title="AI 모델 비교" desc="같은 입력으로 Haiku와 Sonnet 결과를 나란히 보고, 기능별 모델을 고를 때 참고해요." />
      <AiCompare reviseSample={REVISE_SAMPLE} />
    </div>
  );
}
