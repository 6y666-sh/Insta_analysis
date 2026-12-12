"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAccount } from "@/lib/session";
import { applyEdit, decide, EditError, REASON_CHOICES } from "@/lib/automation/approval";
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
  const value = String(form.get("value") ?? "") as "approve" | "hold" | "reject";
  const card = await automationStore.getCard(id);
  if (!card) back("카드를 찾지 못했어요.");
  let msg = value === "approve" ? "승인했어요. 예약 시각에 스케줄러가 발행해요." : value === "hold" ? "보류했어요." : "거절했어요.";
  try {
    await automationStore.saveCard(
      decide(card, value, { by, note: String(form.get("note") ?? ""), confirmed: form.get("confirmed") === "on", ackWarnings: form.get("ack") === "on" }),
    );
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
