import { describe, expect, it } from "vitest";
import { checkCopy, longestCommonSubstring, normalizeForCompare } from "@/lib/inspire/similarity";
import { extractFeatures, hookStyleOf } from "@/lib/inspire/features";
import { eulReul, ruleInspire } from "@/lib/inspire/rules";
import { generateInspiration } from "@/lib/inspire/generate";
import { loadInspireContext } from "@/lib/inspire";
import { DEMO_ACCOUNT_ID, MockStore, resetMockDb } from "@/lib/store/mock";
import type { Post } from "@/lib/types";

const post = (o: Partial<Post>): Post => ({
  id: "p",
  ownerUsername: "shop",
  caption: "",
  timestamp: "2026-12-04T03:00:00Z", // 금 12시 KST
  contentType: "reels",
  likeCount: 0,
  commentsCount: 0,
  viewCount: null,
  permalink: "",
  ...o,
});

describe("베끼기 방지", () => {
  const original = "12월 한 달간 스탬프 2배 이벤트! 친구와 함께 오시면 쿠키 증정 🍪\n\n#카페이벤트 #망원동카페";

  it("해시태그·이모지·공백을 빼고 비교", () => {
    expect(normalizeForCompare("안녕 하세요! 🍪 #태그")).toBe("안녕하세요");
  });

  it("원문을 거의 그대로 쓰면 잡아낸다", () => {
    const r = checkCopy(original, "12월 한 달 동안 스탬프 2배 이벤트! 친구와 함께 오시면 쿠키 증정해요");
    expect(r.tooSimilar).toBe(true);
    expect(r.overlap).not.toBeNull();
  });

  it("패턴만 따온 새 문장은 통과", () => {
    const r = checkCopy(original, "이번 주에 대표 메뉴 찾아 주시면 작은 선물을 드려요 🎁\n사장님이 직접 고른 재료로 준비했어요.");
    expect(r.tooSimilar).toBe(false);
  });

  it("공통 부분 문자열", () => {
    expect(longestCommonSubstring("abcdef", "zcdez")).toBe("cde");
  });
});

describe("게시물 특징", () => {
  it("첫 줄 방식", () => {
    expect(hookStyleOf("딸기라떼 드셔 보셨나요?")).toBe("question");
    expect(hookStyleOf("첫 방문 20% 할인")).toBe("event");
    expect(hookStyleOf("오후 2시면 품절돼요")).toBe("limited");
    expect(hookStyleOf("겨울 신메뉴 출시")).toBe("new");
  });

  it("같은 가게 평균 대비 몇 배인지", () => {
    const target = post({ id: "t", likeCount: 90, commentsCount: 10, caption: "신메뉴 나왔어요 DM 주세요\n#a #b" });
    const others = [post({ id: "o1", likeCount: 20 }), post({ id: "o2", likeCount: 30 })];
    const f = extractFeatures(target, [target, ...others], 1000);
    expect(f.engagementRate).toBeCloseTo(0.1);
    expect(f.liftVsAccount).toBeCloseTo(4);
    expect(f.dow).toBe("금");
    expect(f.hour).toBe(12);
    expect(f.hasCallToAction).toBe(true);
    expect(f.hashtags).toEqual(["a", "b"]);
  });

  it("을/를", () => {
    expect(eulReul("대표 메뉴")).toBe("대표 메뉴를");
    expect(eulReul("대표 시술")).toBe("대표 시술을");
  });

  it("규칙 기반 아이디어는 동네 이름 태그를 그대로 쓰지 않는다", () => {
    const f = extractFeatures(post({ caption: "x\n#망원동카페 #딸기라떼 #카페추천" }), [], 1000);
    const r = ruleInspire(f, "옆가게", "cafe", ["우리카페"]);
    expect(r.idea.hashtags).not.toContain("망원동카페");
    expect(r.idea.hashtags).toContain("우리카페");
    expect(r.idea.shotList.length).toBeGreaterThanOrEqual(3);
  });
});

describe("목업 모드 전체 흐름", () => {
  it("등록된 경쟁 가게의 인기 게시물로 결과를 만든다", async () => {
    resetMockDb();
    const store = new MockStore();
    const account = (await store.getAccount(DEMO_ACCOUNT_ID))!;
    const [c] = await store.listCompetitors(account.id);
    const [p] = await store.getCompetitorPosts(c.id, "2000-01-01");
    const ctx = (await loadInspireContext(account, c.id, p.id))!;
    expect(ctx).not.toBeNull();
    const r = await generateInspiration(ctx.input);
    expect(r.source).toBe("rule");
    expect(r.factors.length).toBeGreaterThanOrEqual(3);
    expect(r.copyCheck.passed).toBe(true);
  });

  it("남의 경쟁 가게 ID로는 열 수 없다", async () => {
    resetMockDb();
    const account = (await new MockStore().getAccount(DEMO_ACCOUNT_ID))!;
    expect(await loadInspireContext(account, "없는가게", "x")).toBeNull();
  });
});
