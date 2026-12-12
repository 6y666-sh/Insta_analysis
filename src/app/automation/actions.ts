"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAccount } from "@/lib/session";
import { applyEdit, decide, EditError, isoToKst, REASON_CHOICES } from "@/lib/automation/approval";
import { publishDueNow } from "@/lib/automation/scheduler";
import { runWeeklyAutomation } from "@/lib/automation/pipeline";
import { automationStore, clearStop } from "@/lib/automation/storage";
import type { EditField, EditReasonChoice } from "@/lib/automation/types";

function back(msg: string): never {
  revalidatePath("/automation");
  redirect(`/automation?msg=${encodeURIComponent(msg)}`);
}

async function who(): Promise<string> {
  const account = await getCurrentAccount();
  if (!account) redirect("/");
  return account.username;
}

export async function runPlanAction() {
  const account = await getCurrentAccount();
  if (!account) redirect("/");
  const r = await runWeeklyAutomation(account);
  back(r.stopped ? "멈춤 상태라 실행하지 않았거나 실행 중 멈췄어요. 실행 기록을 확인해 주세요." : `${r.week} 주 승인 카드 ${r.cards}개를 만들었어요 (기획안 ${r.round}회차).`);
}

export async function editCardAction(form: FormData) {
  await who();
  const id = String(form.get("id") ?? "");
  const field = String(form.get("field") ?? "") as EditField;
  const choice = String(form.get("choice") ?? "") as EditReasonChoice;
  const card = await automationStore.getCard(id);
  if (!card) back("카드를 찾지 못했어요.");
  if (!REASON_CHOICES.includes(choice)) back("수정 사유를 골라 주세요.");
  let msg = "고쳤어요. 결정적 검사를 다시 했어요.";
  try {
    const next = applyEdit(card, field, String(form.get("after") ?? ""), { choice, memo: String(form.get("memo") ?? "").slice(0, 200) });
    await automationStore.saveCard(next);
    await automationStore.appendEdit(next.edits[next.edits.length - 1]);
  } catch (e) {
    if (!(e instanceof EditError)) throw e;
    msg = e.message;
  }
  back(msg);
}

export async function decideCardAction(form: FormData) {
  const by = await who();
  const id = String(form.get("id") ?? "");
  const raw = String(form.get("value") ?? "");
  const value = (raw === "approve_now" ? "approve" : raw) as "approve" | "hold" | "reject";
  let card = await automationStore.getCard(id);
  if (!card) back("카드를 찾지 못했어요.");
  let msg = value === "hold" ? "보류했어요." : "거절했어요.";
  try {
    if (value === "approve") {
      // 승인하면서 올릴 시각을 정해요: "지금 올리기"면 지금, 아니면 고른 시각(datetime-local, KST)
      const kstNow = isoToKst(new Date().toISOString());
      const picked = String(form.get("when") ?? "").trim().replace("T", " ");
      const when = raw === "approve_now" ? `${kstNow.date} ${kstNow.time}` : picked;
      const current = isoToKst(card.action.post.scheduled_at);
      if (when && when !== `${current.date} ${current.time}`) {
        card = applyEdit(card, "time", when, { choice: "시간", memo: raw === "approve_now" ? "승인하면서 지금 올리기" : "승인하면서 시각 지정" });
        await automationStore.appendEdit(card.edits[card.edits.length - 1]);
      }
    }
    const next = decide(card, value, { by, note: String(form.get("note") ?? ""), confirmed: form.get("confirmed") === "on", ackWarnings: form.get("ack") === "on" });
    await automationStore.saveCard(next);
    if (value === "approve") {
      const at = isoToKst(next.action.post.scheduled_at);
      if (Date.parse(next.action.post.scheduled_at) <= Date.now()) {
        // 시각이 이미 됐으면 기다리지 않고 바로 올려요
        const r = await publishDueNow();
        const after = await automationStore.getCard(next.id);
        msg =
          after?.status === "published"
            ? after.result?.dry_run
              ? "승인했고 연습 발행했어요 (PUBLISH_ENABLED가 true가 아니라 실제로는 올라가지 않았어요)."
              : "승인하고 바로 인스타에 올렸어요."
            : after?.status === "failed"
              ? `승인했지만 올리지 못했어요: ${after.result?.error ?? "알 수 없는 오류"}`
              : r.busy
                ? "승인했어요. 다른 발행이 진행 중이라 1분 안에 자동으로 올라가요."
                : "승인했어요. 곧 자동으로 올라가요.";
      } else {
        msg = `승인했어요. ${at.date} ${at.time}(KST)에 자동으로 올라가요. 그때 이 앱 서버가 켜져 있어야 해요.`;
      }
    }
  } catch (e) {
    if (!(e instanceof EditError)) throw e;
    msg = e.message;
  }
  back(msg);
}

/** 멈춤 파일 지우기: 사람이 원인을 확인한 뒤에만 */
export async function clearStopAction(form: FormData) {
  await who();
  if (form.get("checked") !== "on") back("원인을 확인했다고 체크해 주세요.");
  await clearStop();
  back("멈춤 파일을 지웠어요. 다음 실행부터 다시 동작해요.");
}
