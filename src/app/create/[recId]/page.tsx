import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAccount } from "@/lib/guard";
import { getStore } from "@/lib/store";
import { KINDS } from "@/lib/kinds";
import { datedRecs, findWeeklyRec } from "@/lib/weekly";
import { isMockMode } from "@/lib/config";
import { CONTENT_TYPE_LABEL } from "@/lib/types";
import { Editor } from "@/components/design/Editor";
import { automationStore } from "@/lib/automation/storage";
import { appCardId, scheduleView } from "@/lib/automation/app-post";

export const dynamic = "force-dynamic";

export default async function CreatePage({ params }: { params: Promise<{ recId: string }> }) {
  const { recId } = await params;
  const account = await requireAccount();
  const store = getStore();
  const found = await findWeeklyRec(account, recId);
  if (!found) notFound();
  const { plan, rec } = found;
  const kind = KINDS[rec.kindId];
  const design = await store.getDesign(account.id, recId);
  const d = rec.draft;
  const dated = datedRecs(plan).find((r) => r.id === recId);
  const date = dated?.date ?? plan.weekStart;
  const schedule = scheduleView(await automationStore.getCard(appCardId(recId)));

  return (
    <div className="space-y-4">
      <Link href={`/calendar?m=${date.slice(0, 7)}&d=${date}`} className="text-sm text-neutral-500">
        ← 달력으로
      </Link>
      <header>
        <p className="text-sm text-neutral-500">
          {CONTENT_TYPE_LABEL[rec.format]} · {kind.example}
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900">
          {kind.label}
          {rec.menu || rec.input ? <span className="font-semibold text-neutral-500"> · {rec.menu ?? rec.input}</span> : null}
        </h1>
      </header>
      <Editor
        recId={rec.id}
        kindLabel={kind.label}
        formatLabel={CONTENT_TYPE_LABEL[rec.format]}
        photosNeeded={kind.photos}
        shotList={d?.shotList ?? []}
        caption={d?.caption ?? ""}
        hashtags={d?.hashtags ?? []}
        reelScript={d?.reelScript ?? null}
        initial={design}
        local={isMockMode()}
        format={rec.format}
        date={date}
        time={dated?.time ?? "12:00"}
        schedule={schedule}
      />
    </div>
  );
}
