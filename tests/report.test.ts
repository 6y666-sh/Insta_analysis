import { describe, expect, it } from "vitest";
import { MockStore, DEMO_ACCOUNT_ID, resetMockDb } from "@/lib/store/mock";
import { loadAccountData } from "@/lib/data";
import { buildSuggestionInput } from "@/lib/ai/input";
import { ruleBasedSuggestions } from "@/lib/ai/rules";
import { ensureLatestReport } from "@/lib/report";
import { addCompetitor, UserFacingError } from "@/lib/collect";
import { completeCardRegistration, customerKeyFor } from "@/lib/billing";

describe("목업 모드 리포트", () => {
  it("데모 계정으로 지난 4주 리포트와 제안 3개를 만든다", async () => {
    resetMockDb();
    const store = new MockStore();
    const account = (await store.getAccount(DEMO_ACCOUNT_ID))!;
    const report = await ensureLatestReport(account);
    expect(report.data.rows).toHaveLength(4);
    expect(report.data.rows[0].isMe).toBe(true);
    expect(report.data.suggestions).toHaveLength(3);
    expect(report.data.suggestionSource).toBe("rule");
    expect((await store.listReports(account.id)).length).toBe(4);
  });

  it("규칙 기반 제안은 내가 안 쓴 경쟁 태그를 우선", async () => {
    resetMockDb();
    const account = (await new MockStore().getAccount(DEMO_ACCOUNT_ID))!;
    const input = buildSuggestionInput(await loadAccountData(account, 28));
    const s = ruleBasedSuggestions(input);
    expect(s).toHaveLength(3);
    for (const tag of s[0].hashtags) {
      if (input.competitorBestTags.some((t) => !input.myTags.includes(t.tag))) expect(input.myTags).not.toContain(tag);
    }
  });

  it("분석할 계정은 10곳까지, 개인 계정은 거절, 처음 넣을 때 게시물을 넉넉히 가져옴", async () => {
    resetMockDb();
    const account = (await new MockStore().getAccount(DEMO_ACCOUNT_ID))!;
    const store = new MockStore();
    // 무료 요금제는 1곳까지라 막혀요 (데모는 이미 3곳)
    await expect(addCompetitor(account, "shop_free")).rejects.toThrow("요금제");
    await completeCardRegistration(account, { authKey: "a", customerKey: customerKeyFor(account.id), plan: "pro" }); // 프로: 10곳
    const start = (await store.listCompetitors(account.id)).length; // 데모 3곳
    for (let i = start; i < 10; i++) await addCompetitor(account, `shop_${i}`);
    await expect(addCompetitor(account, "new_shop")).rejects.toThrow("10곳까지");
    const [first] = await store.listCompetitors(account.id);
    await store.removeCompetitor(account.id, first.id);
    await expect(addCompetitor(account, "personal_kim")).rejects.toThrow("분석할 수 없어요");
    const c = await addCompetitor(account, "@New_Shop");
    expect(c.username).toBe("new_shop");
    expect(c.colorSlot).toBe(first.colorSlot); // 빈 슬롯을 다시 씀
    expect((await store.getCompetitorSnapshots(c.id, "2000-01-01")).length).toBeGreaterThan(20);
    // 30일보다 오래된 게시물도 들어와 있어야 함 (최근 게시물 최대 100개)
    const posts = await store.getCompetitorPosts(c.id, "2000-01-01T00:00:00Z");
    expect(posts.length).toBeLessThanOrEqual(100);
    expect(posts.some((p) => Date.now() - new Date(p.timestamp).getTime() > 40 * 86400000)).toBe(true);
  });
});
