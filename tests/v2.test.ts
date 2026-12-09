import { describe, expect, it } from "vitest";
import { benchmarkCandidates, hashtagCandidates, selectHits, type HitPost } from "@/lib/hits";
import { classifyTopic } from "@/lib/formulas/topics";
import { extractFormulas, type Formula } from "@/lib/formulas";
import { pickHashtagsWithinLimit, type HashtagPost } from "@/lib/hashtags";
import { ruleContentPlan, typeQuota, type PlanContext } from "@/lib/monthly/plan";
import { applyStyle, ruleDraft } from "@/lib/monthly/draft";
import { parseClosedDays, splitList, type StoreProfile } from "@/lib/profile/types";
import { MockStore, DEMO_ACCOUNT_ID, resetMockDb } from "@/lib/store/mock";
import { createDrafts, ensureLatestMonthlyReport, lastCompletedMonth, replan } from "@/lib/monthly";
import type { Benchmark, Post } from "@/lib/types";

const post = (id: string, likes: number, comments = 0, caption = "오늘의 메뉴", type: Post["contentType"] = "reels"): Post => ({
  id,
  ownerUsername: "x",
  caption,
  timestamp: "2026-11-20T10:00:00.000Z",
  contentType: type,
  likeCount: likes,
  commentsCount: comments,
  viewCount: null,
  permalink: `https://www.instagram.com/p/${id}/`,
});
const bench = (username: string): Benchmark => ({ id: username, category: "cafe", username, name: null, note: null, status: "active", statusMessage: null });

describe("잘된 게시물 고르기", () => {
  it("그 계정 평소(중앙값)의 3배 이상이 엄격 기준, 한 계정은 3개까지", () => {
    const posts = [...Array.from({ length: 7 }, (_, i) => post(`a${i}`, 100)), post("h1", 500), post("h2", 450), post("h3", 400), post("h4", 380)];
    const cands = benchmarkCandidates([{ benchmark: bench("acc"), snapshots: [{ date: "2026-11-30", followersCount: 2000, mediaCount: 10 }], posts }], "cafe");
    const strict = cands.filter((c) => c.strict).map((c) => c.id);
    expect(strict).toEqual(expect.arrayContaining(["h1", "h2", "h3", "h4"]));
    const picked = selectHits(cands, { min: 1 });
    expect(picked).toHaveLength(3);
    expect(picked[0].id).toBe("h1");
    expect(picked[0].per100).toBeCloseTo(25);
  });
  it("엄격 기준이 모자라면 평소의 1.5배까지 넓힌다", () => {
    const posts = [post("a1", 100), post("a2", 100), post("a3", 100), post("m1", 180)];
    const cands = benchmarkCandidates([{ benchmark: bench("acc"), snapshots: [], posts }], "cafe");
    expect(selectHits(cands, { min: 5 }).map((h) => h.id)).toEqual(["m1"]);
  });
  it("해시태그 게시물은 같은 해시태그 안 상위 20%, 좋아요 숨긴 게시물은 뺀다", () => {
    const tagPost = (id: string, likes: number | null): HashtagPost => ({
      id,
      sourceId: "s",
      category: "cafe",
      tag: "카페신메뉴",
      caption: "새로 나왔어요",
      contentType: "reels",
      likeCount: likes,
      commentsCount: 0,
      permalink: "https://x",
      timestamp: "2026-11-20T10:00:00.000Z",
    });
    const list = [tagPost("t1", 900), ...Array.from({ length: 8 }, (_, i) => tagPost(`n${i}`, 100)), tagPost("hidden", null)];
    const c = hashtagCandidates(list);
    expect(c.find((x) => x.id === "hidden")).toBeUndefined();
    expect(c.filter((x) => x.strict).map((x) => x.id)).toEqual(["t1"]);
    expect(c.find((x) => x.id === "t1")!.per100).toBeNull();
  });
});

describe("공식 뽑기", () => {
  it("주제 분류", () => {
    expect(classifyTopic("크리스마스 케이크 예약 받아요")).toBe("event");
    expect(classifyTopic("겨울 한정 딸기 라떼가 나왔어요")).toBe("new");
    expect(classifyTopic("라떼아트 만드는 과정 영상")).toBe("process");
    expect(classifyTopic("집에서 소금빵 데우는 법")).toBe("info");
    expect(classifyTopic("창가 자리 햇살")).toBe("mood");
    expect(classifyTopic("오늘의 아메리카노 #카페이벤트")).toBe("showcase");
  });
  it("주제 × 형식으로 묶고, 근거 2개 이하는 약한 공식으로 뒤에", () => {
    const hit = (id: string, caption: string, lift: number, type: Post["contentType"] = "reels"): HitPost => ({
      id, source: "benchmark", category: "cafe", ownerLabel: "@a", contentType: type, caption, timestamp: "2026-11-20T10:00:00.000Z",
      permalink: "https://x", reactions: 100, lift, per100: 5, strict: true,
    });
    const f = extractFormulas(
      [hit("1", "신메뉴 나왔어요", 4), hit("2", "새로 나왔어요", 3), hit("3", "시즌 한정 출시", 3.5), hit("4", "만드는 과정", 9, "carousel")],
      "cafe",
    );
    expect(f[0].id).toBe("new-reels");
    expect(f[0].evidenceCount).toBe(3);
    expect(f[0].weak).toBe(false);
    expect(f[1]).toMatchObject({ id: "process-carousel", weak: true });
    expect(f[0].refs[0].lift).toBe(4);
  });
});

describe("해시태그 7일 30개 한도", () => {
  it("이미 쓴 태그는 그대로, 새 태그는 남은 한도만큼", () => {
    const used = Array.from({ length: 28 }, (_, i) => `u${i}`);
    const r = pickHashtagsWithinLimit(["u1", "new1", "new2", "new3"], used);
    expect(r.run).toEqual(["u1", "new1", "new2"]);
    expect(r.skipped).toEqual(["new3"]);
  });
});

const profile = (over: Partial<StoreProfile> = {}): StoreProfile => ({
  storeName: "달무리",
  area: "망원동",
  menus: [{ name: "소금빵", price: "3,800원" }, { name: "아인슈페너", price: "" }],
  tone: "friendly",
  emoji: "many",
  canShoot: { kitchen: true, customers: true, ownerFace: false, video: true },
  shootsPerMonth: 4,
  bannedWords: [],
  updatedAt: "",
  ...over,
});
const formula = (topic: Formula["topic"], contentType: Formula["contentType"], over: Partial<Formula> = {}): Formula => ({
  id: `${topic}-${contentType}`, category: "cafe", topic, contentType, name: `${topic} 공식`, summary: "", goal: "새 손님 끌기", hook: "plain",
  steps: ["0~2초: {메뉴} 가까이", "2~6초: 손", "6~10초: 완성"], bestDow: "금", bestHour: 19, evidenceCount: 4, avgLift: 3, weak: false,
  refs: [{ label: "@a · 첫 줄", permalink: "https://x", caption: "원문", contentType, lift: 3, liftText: "평소의 3.0배" }], ...over,
});
const ctx = (over: Partial<PlanContext> = {}): PlanContext => ({
  category: "cafe",
  planMonth: "2026-12",
  storeName: "달무리",
  profile: profile(),
  input: null,
  formulas: [formula("new", "reels"), formula("process", "reels"), formula("info", "carousel"), formula("people", "photo"), formula("mood", "reels")],
  fallbackHour: null,
  preferredDows: [],
  ...over,
});

describe("공식 + 가게 정보로 한 달 계획", () => {
  it("신메뉴·행사는 꼭 넣고, 행사는 앞쪽에. 쉬는 날은 피한다", () => {
    const plan = ruleContentPlan(ctx({ input: { month: "2026-12", newMenus: ["뱅쇼 라떼"], events: ["케이크 예약"], closedDays: [25], updatedAt: "" } }));
    expect(plan).toHaveLength(12);
    expect(plan.some((p) => p.topic === "뱅쇼 라떼 첫 공개" && p.menu === "뱅쇼 라떼")).toBe(true);
    const ev = plan.findIndex((p) => p.topic === "케이크 예약 안내");
    expect(ev).toBeGreaterThanOrEqual(0);
    expect(ev).toBeLessThan(4);
    expect(plan.some((p) => p.date === "2026-12-25")).toBe(false);
    expect(new Set(plan.map((p) => p.date)).size).toBe(12);
    expect(plan[0].steps?.[0]).not.toContain("{메뉴}");
  });
  it("입력하지 않은 행사는 지어내지 않는다", () => {
    const plan = ruleContentPlan(ctx({ formulas: [...ctx().formulas, formula("event", "carousel", { avgLift: 9 })] }));
    expect(plan.some((p) => p.formulaId?.startsWith("event"))).toBe(false);
  });
  it("영상을 못 찍으면 릴스 없이, 손님을 못 찍으면 손님 공식 없이", () => {
    const plan = ruleContentPlan(ctx({ profile: profile({ canShoot: { kitchen: true, customers: false, ownerFace: false, video: false } }) }));
    expect(plan.filter((p) => p.contentType === "reels")).toHaveLength(0);
    expect(plan.some((p) => p.formulaId?.startsWith("people"))).toBe(false);
    expect(plan).toHaveLength(12);
  });
  it("형식 비율: 릴스 6 · 넘겨 보는 사진 4 · 사진 1장 2", () => {
    expect(typeQuota(true)).toEqual({ reels: 6, carousel: 4, photo: 2 });
    const plan = ruleContentPlan(ctx());
    expect(plan.filter((p) => p.contentType === "reels")).toHaveLength(6);
  });
});

describe("사장님 설정 반영", () => {
  it("쓰면 안 되는 말·이모지", () => {
    expect(applyStyle("최고의 맛 ✨", profile({ bannedWords: ["최고의 "], emoji: "few" }))).toBe("맛");
  });
  it("입력한 가격은 쓰고, 없으면 [가격]", () => {
    const base = { id: "p1", date: "2026-12-05", time: "19:00", contentType: "photo" as const, goal: "방문 늘리기", reason: "", formulaId: "showcase-photo" };
    const dctx = { category: "cafe" as const, storeName: "달무리", myTags: [], myFirstLines: [], profile: profile() };
    expect(ruleDraft({ ...base, topic: "오늘의 소금빵", menu: "소금빵" }, dctx).caption).toContain("3,800원");
    expect(ruleDraft({ ...base, topic: "오늘의 아인슈페너", menu: "아인슈페너" }, dctx).caption).toContain("[가격]");
    expect(ruleDraft({ ...base, topic: "오늘의 소금빵", menu: "소금빵" }, dctx).hashtags).toEqual(expect.arrayContaining(["소금빵", "망원동카페"]));
  });
  it("입력 정리", () => {
    expect(splitList("뱅쇼 라떼, 밤 소금빵\n뱅쇼 라떼")).toEqual(["뱅쇼 라떼", "밤 소금빵"]);
    expect(parseClosedDays("25, 12/31, 40, 25일")).toEqual([25, 31]);
  });
});

describe("목업 모드 v2 흐름", () => {
  it("업종 잘된 게시물 → 공식 → 계획, 이번 달 정보를 넣으면 다시 짜고 그대로인 초안은 남긴다", async () => {
    resetMockDb();
    const store = new MockStore();
    const account = (await store.getAccount(DEMO_ACCOUNT_ID))!;
    await ensureLatestMonthlyReport(account);
    const month = lastCompletedMonth(new Date());
    const r1 = (await store.getMonthlyReport(account.id, month))!;
    expect(r1.data.hits!.length).toBeGreaterThan(0);
    expect(r1.data.hits!.some((h) => h.source === "hashtag")).toBe(true);
    expect(r1.data.formulas!.length).toBeGreaterThan(0);
    expect(r1.data.plan.every((p) => p.formulaId)).toBe(true);
    expect(r1.data.usedProfile).toBe(true);

    await createDrafts(account, month);
    await store.saveMonthlyInput(account.id, { month: r1.data.planMonth, newMenus: ["뱅쇼 라떼"], events: [], closedDays: [], updatedAt: "" });
    await replan(account, month);
    const r2 = (await store.getMonthlyReport(account.id, month))!;
    expect(r2.data.plan.some((p) => p.topic === "뱅쇼 라떼 첫 공개")).toBe(true);
    expect(r2.data.usedInput?.newMenus).toEqual(["뱅쇼 라떼"]);
    expect(Object.keys(r2.data.drafts).length).toBeLessThan(12);
  });
});
