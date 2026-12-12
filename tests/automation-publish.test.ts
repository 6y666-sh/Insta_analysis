import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { promises as fs, readFileSync, readdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyEdit, decide, EditError, makeCard, promoteRepeatedEdits, type ApprovalCard } from "@/lib/automation/approval";
import { scorePlanPost } from "@/lib/automation/score";
import { buildInsights } from "@/lib/automation/metrics";
import { automationStore, clearStop, stopReason, writeStop } from "@/lib/automation/storage";
import { runPublishScheduler } from "@/lib/automation/scheduler";
import { PublishError, captionWithTags, type Publisher } from "@/lib/automation/publish/publisher";
import { runWeeklyAutomation } from "@/lib/automation/pipeline";
import { getStore } from "@/lib/store";
import { DEMO_ACCOUNT_ID } from "@/lib/store/mock";
import type { EditRecord, PlanPost } from "@/lib/automation/types";

const tmp = path.join(os.tmpdir(), `auto-${process.pid}-${Date.now()}`);
process.env.AUTOMATION_DATA_DIR = tmp;
afterAll(() => fs.rm(tmp, { recursive: true, force: true }));
beforeEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

const insights = buildInsights({ posts: [], now: new Date("2026-12-12T00:00:00Z") });
const plan: PlanPost = { date: "2026-12-14", time: "20:30", type: "photo", topic: "딸기라떼", hashtags: ["라떼"], source: "verified", pattern_id: null, basis: "best_type photo" };
const NOW = new Date("2026-12-12T00:00:00Z");

function card(over: Partial<Parameters<typeof makeCard>[1]> = {}): ApprovalCard {
  const r = makeCard(scorePlanPost(plan, insights), { caption: "겨울 딸기라떼 나왔어요", hashtags: ["#라떼"], image_url: "https://cdn.example/a.jpg", image: { width: 1080, height: 1350, format: "jpeg" }, ...over }, NOW);
  if (!("card" in r)) throw new Error("blocked");
  return r.card;
}

describe("승인 카드", () => {
  it("무엇을·왜·되돌릴 수 있나·예상 결과를 담아요", () => {
    const c = card();
    expect(c.kind).toBe("IG-PUBLISH");
    expect(c.reversible).toBe(false);
    expect(c.editable_fields).toEqual(["caption", "hashtags", "time", "image"]);
    expect(c.action.post.scheduled_at).toBe("2026-12-14T11:30:00.000Z");
    expect(c.expected_state.text).toContain("2026-12-14 20:30");
  });
  it("하드 위반이면 카드를 만들지 않아요", () => {
    const r = makeCard(scorePlanPost(plan, insights), { caption: "문의 010-1234-5678", hashtags: [] }, NOW);
    expect("blocked" in r).toBe(true);
  });
  it("수정은 필드/전/후/사유로 기록하고 다시 검사해요", () => {
    const c = applyEdit(card(), "caption", "딸기라떼 시즌 시작! 연락은 010-2222-3333", { choice: "톤", memo: "질문형" }, NOW);
    expect(c.edits[0]).toMatchObject({ field: "caption", before: "겨울 딸기라떼 나왔어요", reason: { choice: "톤" } });
    expect(c.check.ok).toBe(false);
    expect(() => decide(c, "approve", { by: "주인", confirmed: true, ackWarnings: true })).toThrow(EditError);
    const t = applyEdit(card(), "time", "2026-12-15 08:00", { choice: "시간", memo: "" }, NOW);
    expect(t.action.post.scheduled_at).toBe("2026-12-14T23:00:00.000Z");
    expect(() => applyEdit(card(), "time", "내일 아침", { choice: "시간", memo: "" })).toThrow(EditError);
  });
  it("되돌릴 수 없는 발행은 예상 결과를 확인해야 승인돼요", () => {
    expect(() => decide(card(), "approve", { by: "주인" })).toThrow(/되돌릴 수 없는/);
    expect(decide(card(), "approve", { by: "주인", confirmed: true }).status).toBe("approved");
    expect(decide(card(), "hold", { by: "주인" }).status).toBe("held");
  });
  it("이미지가 없으면 승인할 수 없어요", () => {
    const c = card({ image_url: null, image: null });
    expect(c.warnings.join()).toContain("이미지 주소");
    expect(() => decide(c, "approve", { by: "주인", confirmed: true, ackWarnings: true })).toThrow(/이미지/);
  });
  it("같은 수정이 3번 반복될 때만 규칙으로 올려요", () => {
    const e = (choice: EditRecord["reason"]["choice"]): EditRecord => ({ field: "caption", before: "a", after: "b", reason: { choice, memo: "" }, at: "", post_id: "x" });
    expect(promoteRepeatedEdits([e("톤"), e("톤"), e("광고 같음")])).toEqual([]);
    expect(promoteRepeatedEdits([e("톤"), e("톤"), e("톤")])[0]).toMatchObject({ field: "caption", reason: "톤", count: 3 });
  });
});

describe("예약 발행 스케줄러 + 멈춤 파일", () => {
  const target = { igUserId: "1", accessToken: "t" };
  const okPub: Publisher = async () => ({ media_id: "m1", dry_run: true });

  it("승인되고 시각이 지난 항목만 발행해요", async () => {
    await automationStore.saveCard(decide(card(), "approve", { by: "주인", confirmed: true }));
    await automationStore.saveCard({ ...card(), id: "pending-one" });
    const before = await runPublishScheduler({ publisher: okPub, target, now: new Date("2026-12-14T11:00:00Z") });
    expect(before.published).toBe(0);
    const r = await runPublishScheduler({ publisher: okPub, target, now: new Date("2026-12-14T11:31:00Z") });
    expect(r.published).toBe(1);
    const cards = await automationStore.listCards();
    expect(cards.find((c) => c.status === "published")?.result?.media_id).toBe("m1");
    expect(cards.find((c) => c.id === "pending-one")?.status).toBe("pending");
    expect((await automationStore.publishedTags())["m1"]).toEqual({ pattern_id: null, source: "verified" });
  });

  it("멈춤 파일이 있으면 아무것도 발행하지 않아요", async () => {
    await automationStore.saveCard(decide(card(), "approve", { by: "주인", confirmed: true }));
    await writeStop("테스트");
    const r = await runPublishScheduler({ publisher: okPub, target, now: new Date("2026-12-15T00:00:00Z") });
    expect(r.stopped).toBe(true);
    expect(r.published).toBe(0);
    await clearStop();
    expect(await stopReason()).toBeNull();
  });

  it("같은 실패가 3번 반복되면 멈춤 파일을 만들어요", async () => {
    for (let i = 0; i < 4; i++) await automationStore.saveCard({ ...decide(card(), "approve", { by: "주인", confirmed: true }), id: `c${i}` });
    const bad: Publisher = async () => {
      throw new PublishError("토큰 만료", "graph_190");
    };
    const r = await runPublishScheduler({ publisher: bad, target, now: new Date("2026-12-15T00:00:00Z") });
    expect(r.stopped).toBe(true);
    expect(await stopReason()).toContain("graph_190");
    expect((await automationStore.listCards()).filter((c) => c.status === "failed")).toHaveLength(3);
  });

  it("발행 직전 최종 검사에서 하드 위반이면 발행하지 않고 멈춰요", async () => {
    const c = decide(card(), "approve", { by: "주인", confirmed: true });
    await automationStore.saveCard({ ...c, action: { ...c.action, post: { ...c.action.post, caption: "주문은 shop.example.com" } } });
    let called = 0;
    const r = await runPublishScheduler({ publisher: async () => (called++, { media_id: "x", dry_run: true }), target, now: new Date("2026-12-15T00:00:00Z") });
    expect(called).toBe(0);
    expect(r.stopped).toBe(true);
  });

  it("실행마다 폴더와 JSON 한 줄 기록을 남겨요", async () => {
    const r = await runPublishScheduler({ publisher: okPub, target, now: new Date("2026-12-15T00:00:00Z") });
    const lines = readFileSync(path.join(tmp, "runs", r.id, "log.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(lines[0]).toMatchObject({ step: "publish", code: "skip" });
    expect(readFileSync(path.join(tmp, "runs", r.id, "report.md"), "utf8")).toContain("멈춘 이유: 없음");
  });

  it("해시태그는 캡션 뒤에 한 번만 붙여요", () => {
    expect(captionWithTags({ ...card().action.post, caption: "라떼 #라떼", hashtags: ["라떼", "카페"] })).toBe("라떼 #라떼\n\n#카페");
  });
});

describe("발행 API는 AI 도구에서 빠져 있어요", () => {
  it("publisher를 import하는 파일은 스케줄러·cron 경로뿐", () => {
    const root = path.resolve(import.meta.dirname, "../src");
    const importers: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const full = path.join(d, f);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/.test(f) && /publish\/publisher/.test(readFileSync(full, "utf8"))) importers.push(path.relative(root, full).replace(/\\/g, "/"));
      }
    };
    walk(root);
    expect(importers.sort()).toEqual(["app/api/cron/publish/route.ts", "lib/automation/scheduler.ts"]);
  });
});

describe("주간 자동화 (목업 모드)", () => {
  it("분석 → 기획 → 승인 카드까지 만들고, 회차별로 저장해요", async () => {
    const account = (await getStore().getAccount(DEMO_ACCOUNT_ID))!;
    const now = new Date("2026-12-12T03:00:00Z");
    const r = await runWeeklyAutomation(account, { now, nPosts: 3 });
    expect(r.week).toBe("2026-12-14");
    expect(r.cards + r.counts.bad + r.counts.skip).toBeGreaterThan(0);
    const cards = await automationStore.listCards();
    for (const c of cards) {
      expect(c.status).toBe("pending");
      expect(c.check.ok).toBe(true);
    }
    const r2 = await runWeeklyAutomation(account, { now, nPosts: 3 });
    expect(r2.round).toBe(2);
    expect((await automationStore.getState()).nextTurn).toBe("trend"); // 두 번 돌아서 다시 trend 차례
    expect(await automationStore.latestInsights()).not.toBeNull();
  });
});
