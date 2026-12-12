import { checkContent } from "./checks";
import type { ApprovalCard } from "./approval";
import { PublishError, type Publisher, type PublishTarget } from "./publish/publisher";
import { automationStore, RunLog, stopReason, writeStop } from "./storage";

/**
 * 10단계 예약 발행 스케줄러. 승인된 항목만, 예약 시각이 지난 것만 발행해요.
 * - 멈춤 파일이 있으면 아무것도 하지 않아요 (사람이 지울 때까지)
 * - 발행 직전에 결정적 검사를 한 번 더 해요 (하드 위반이면 발행하지 않고 멈춤 파일)
 * - 같은 실패가 연달아 반복되면 멈춤 파일을 만들어요
 */
export const SAME_FAILURE_LIMIT = 3;

export interface SchedulerDeps {
  publisher: Publisher;
  target: PublishTarget | null;
  now?: Date;
}

/** 같은 서버에서 두 번 겹쳐 돌면 같은 카드를 두 번 올릴 수 있어서, 돌고 있으면 건너뛰어요 */
const lock = globalThis as { __publishRunning?: boolean };

export async function runPublishScheduler(deps: SchedulerDeps) {
  if (lock.__publishRunning) return { id: "", counts: { ok: 0, warn: 0, bad: 0, stop: 0, skip: 1 }, published: 0, stopped: false, busy: true };
  lock.__publishRunning = true;
  try {
    return await runOnce(deps);
  } finally {
    lock.__publishRunning = false;
  }
}

async function runOnce({ publisher, target, now = new Date() }: SchedulerDeps) {
  const run = new RunLog("publish", now);
  const stopped = await stopReason();
  if (stopped) {
    await run.log("guard", "stop", ["멈춤 파일이 있어 발행하지 않아요", stopped.split("\n")[1] ?? ""]);
    return { ...(await run.finish("멈춤 파일 있음")), published: 0, stopped: true };
  }
  if (!target) {
    await run.log("guard", "skip", ["연결된 인스타 계정 토큰이 없어요"]);
    return { ...(await run.finish()), published: 0, stopped: false };
  }

  const due = (await automationStore.listCards()).filter((c) => c.status === "approved" && Date.parse(c.action.post.scheduled_at) <= now.getTime());
  const state = await automationStore.getState();
  let published = 0;
  let stopBecause: string | undefined;

  for (const card of due) {
    // 최종 검사: 승인 뒤에 사전이 바뀌었을 수도 있어서 다시 봐요
    const check = checkContent({ caption: card.action.post.caption, hashtags: card.action.post.hashtags, image: card.action.post.image });
    if (!check.ok) {
      const reasons = check.hard.map((h) => h.message);
      await automationStore.saveCard({ ...card, status: "failed", check, result: { error: reasons.join(", "), at: now.toISOString() } });
      await run.log("postcheck", "bad", reasons);
      stopBecause = `발행 직전 하드 위반: ${reasons.join(", ")}`;
      await writeStop(stopBecause);
      break;
    }
    try {
      const r = await publisher(target, card.action.post);
      const next: ApprovalCard = { ...card, status: "published", result: { media_id: r.media_id, at: now.toISOString(), dry_run: r.dry_run } };
      await automationStore.saveCard(next);
      await automationStore.tagPublished(r.media_id, { pattern_id: card.plan.pattern_id, source: card.plan.source });
      await run.log("publish", "ok", [`${card.id} → ${r.media_id}${r.dry_run ? " (dry run)" : ""}`]);
      state.recentFailures = [];
      published++;
    } catch (e) {
      const code = e instanceof PublishError ? e.code : "unknown";
      const msg = e instanceof Error ? e.message : String(e);
      await automationStore.saveCard({ ...card, status: "failed", result: { error: msg, at: now.toISOString() } });
      state.recentFailures = [...state.recentFailures, { code, at: now.toISOString(), card: card.id }].slice(-10);
      await run.log("publish", "bad", [card.id, code, msg]);
      const tail = state.recentFailures.slice(-SAME_FAILURE_LIMIT);
      if (tail.length === SAME_FAILURE_LIMIT && tail.every((f) => f.code === code)) {
        stopBecause = `같은 발행 실패(${code})가 ${SAME_FAILURE_LIMIT}번 반복`;
        await writeStop(stopBecause);
        break;
      }
    }
  }
  await automationStore.saveState(state);
  if (!due.length) await run.log("publish", "skip", ["예약 시각이 된 승인 항목 없음"]);
  return { ...(await run.finish(stopBecause)), published, stopped: !!stopBecause };
}
