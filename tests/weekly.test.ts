import { describe, expect, it } from "vitest";
import { KINDS, KIND_IDS, classifyKind, kindAllowed, kindsOf } from "@/lib/kinds";
import { TEMPLATES } from "@/lib/design/templates";
import { formatsFor, kindTrends, pickWeekly, swapPick, recToPlanItem, type PickContext } from "@/lib/weekly";
import { buildDesign, blanksOf, coverTitle, ruleRevise, switchTemplate } from "@/lib/design";
import { ruleDraft } from "@/lib/monthly/draft";
import type { HitPost } from "@/lib/hits";
import type { StoreProfile } from "@/lib/profile/types";
import { MockStore, DEMO_ACCOUNT_ID, resetMockDb } from "@/lib/store/mock";
import { ensureWeeklyPlan, swapWeeklyRec } from "@/lib/weekly";

const hit = (caption: string, contentType: HitPost["contentType"], lift: number, daysAgo = 2): HitPost => ({
  id: `${caption}-${lift}`, source: "benchmark", category: "cafe", ownerLabel: "@a", contentType, caption,
  timestamp: new Date(Date.parse("2026-12-14T00:00:00Z") - daysAgo * 86400000).toISOString(), permalink: `https://x/${caption}`, reactions: 100, lift, per100: null, strict: true,
});
const profile = (over: Partial<StoreProfile> = {}): StoreProfile => ({
  storeName: "달무리", area: "망원동", menus: [{ name: "소금빵", price: "3,800원" }, { name: "아인슈페너", price: "6,000원" }],
  tone: "warm", emoji: "many", canShoot: { kitchen: true, customers: true, ownerFace: true, video: true }, shootsPerMonth: 4, bannedWords: [], updatedAt: "", ...over,
});
const NOW = new Date("2026-12-14T03:00:00Z");
const ctx = (over: Partial<PickContext> = {}): PickContext => {
  const hits = [hit("소금빵 굽는 과정", "reels", 4), hit("소금빵 굽는 과정 2", "reels", 3.5), hit("라떼 맛있게 먹는 팁", "carousel", 3), hit("오늘의 케이크", "photo", 2.5), hit("오늘의 라떼", "photo", 2)];
  const { trends } = kindTrends(hits, "cafe", NOW);
  return { weekStart: "2026-12-14", category: "cafe", trends, hits, recentKinds: [], olderKinds: [], profile: profile(), input: null, usedInputs: [], ...over };
};

describe("콘텐츠 종류 23가지", () => {
  it("형식별 9·8·6개, 장 구성은 템플릿에 있는 것만", () => {
    expect(KIND_IDS).toHaveLength(23);
    expect([kindsOf("reels").length, kindsOf("carousel").length, kindsOf("photo").length]).toEqual([9, 8, 6]);
    for (const id of KIND_IDS) for (const t of KINDS[id].slides) expect(TEMPLATES[t]).toBeTruthy();
  });
  it("캡션 → 종류", () => {
    expect(classifyKind("반죽부터 굽는 과정", "reels", "cafe")).toBe("r_process");
    expect(classifyKind("겨울 한정 딸기 라떼", "photo", "cafe")).toBe("p_season");
    expect(classifyKind("비포 애프터", "reels", "cafe")).not.toBe("r_beforeafter"); // 카페에는 없는 종류
    expect(classifyKind("비포 애프터", "reels", "nail")).toBe("r_beforeafter");
  });
  it("찍을 수 없는 것이 필요한 종류는 뺌", () => {
    expect(kindAllowed(KINDS.r_owner, "cafe", profile({ canShoot: { kitchen: true, customers: true, ownerFace: false, video: true } }).canShoot)).toBe(false);
  });
});

describe("매주 추천", () => {
  it("3개 = 릴스·넘겨 보는 사진·사진 1장, 종류는 모두 다르고 뜨는 종류 우선", () => {
    const recs = pickWeekly(ctx());
    expect(recs.map((r) => r.format)).toEqual(["reels", "carousel", "photo"]);
    expect(new Set(recs.map((r) => r.kindId)).size).toBe(3);
    expect(recs[0].kindId).toBe("r_process");
    expect(recs[0].slot).toBe("trend");
    expect(recs[2].slot).toBe("try");
  });
  it("최근 2주 추천한 종류는 다시 안 나옴", () => {
    const recs = pickWeekly(ctx({ recentKinds: ["r_process", "c_tips", "p_today"] }));
    expect(recs.map((r) => r.kindId)).not.toContain("r_process");
    expect(recs.map((r) => r.kindId)).not.toContain("c_tips");
  });
  it("영상을 못 찍으면 릴스 없이", () => {
    const recs = pickWeekly(ctx({ profile: profile({ canShoot: { kitchen: true, customers: false, ownerFace: false, video: false } }) }));
    expect(recs.some((r) => r.format === "reels")).toBe(false);
    expect(formatsFor(3, false)).toEqual(["carousel", "photo", "carousel"]);
  });
  it("입력한 행사가 있으면 행사 안내를 넣고, 다음 주엔 다시 안 넣음", () => {
    const recs = pickWeekly(ctx({ input: { month: "2026-12", newMenus: [], events: ["크리스마스 케이크 예약"], closedDays: [], updatedAt: "" } }));
    const ev = recs.find((r) => r.kindId === "c_event");
    expect(ev?.slot).toBe("input");
    expect(ev?.input).toBe("크리스마스 케이크 예약");
    const next = pickWeekly(ctx({ weekStart: "2026-12-21", input: { month: "2026-12", newMenus: [], events: ["크리스마스 케이크 예약"], closedDays: [], updatedAt: "" }, usedInputs: ["크리스마스 케이크 예약"] }));
    expect(next.some((r) => r.slot === "input")).toBe(false);
  });
  it("주당 5개도 종류가 겹치지 않음", () => {
    const recs = pickWeekly(ctx({ perWeek: 5 }));
    expect(recs).toHaveLength(5);
    expect(new Set(recs.map((r) => r.kindId)).size).toBe(5);
  });
  it("다른 걸로 바꾸기: 같은 형식, 이번 주에 없는 종류", () => {
    const c = ctx();
    const recs = pickWeekly(c);
    const plan = { weekStart: c.weekStart, createdAt: "", trendWindowDays: 7, trends: c.trends, recs, story: { title: "", how: "" } };
    const next = swapPick(plan, recs[1].id, c)!;
    expect(next.format).toBe("carousel");
    expect(recs.map((r) => r.kindId)).not.toContain(next.kindId);
  });
});

describe("완성본 만들기", () => {
  const draftFor = (kindId: keyof typeof KINDS) => {
    const rec = { id: "2026-12-14-1", kindId, format: KINDS[kindId].format, menu: "소금빵", slot: "trend" as const, reason: "", refs: [] };
    return ruleDraft(recToPlanItem(rec, "2026-12-14"), { category: "cafe", storeName: "달무리", myTags: [], myFirstLines: [], profile: profile() });
  };
  it("꿀팁: 표지 + 정보 3장 + 마무리, 사진은 올린 순서대로", () => {
    const d = buildDesign({ recId: "r", kindId: "c_tips", menu: "소금빵", draft: draftFor("c_tips"), profile: profile(), storeName: "달무리", photoIds: ["p1", "p2"] });
    expect(d.slides.map((s) => s.template)).toEqual(["A2", "A5", "A5", "A5", "A6"]);
    expect(d.slides[0].photos[0]?.photoId).toBe("p1");
    expect(d.slides[4].texts.store).toBe("달무리");
    expect(d.original).toEqual(d.slides);
  });
  it("가격은 입력값만, 후기는 지어내지 않음", () => {
    const b = buildDesign({ recId: "r", kindId: "p_newclose", menu: "아인슈페너", profile: profile(), storeName: "달무리", photoIds: [] });
    expect(b.slides[0].texts.price).toBe("6,000원");
    expect(b.slides[0].photos).toEqual([null]);
    const r = buildDesign({ recId: "r", kindId: "c_reviews", profile: profile(), storeName: "달무리", photoIds: [] });
    expect(r.slides[1].texts.body).toMatch(/^\[/);
    expect(blanksOf(r).length).toBeGreaterThan(0);
  });
  it("메뉴판은 입력한 메뉴로", () => {
    const d = buildDesign({ recId: "r", kindId: "c_menuboard", profile: profile(), storeName: "달무리", photoIds: ["p1"] });
    expect(d.slides[1].texts.items).toBe("소금빵|3,800원\n아인슈페너|6,000원");
  });
  it("템플릿 바꾸기는 글·사진을 옮김", () => {
    const d = buildDesign({ recId: "r", kindId: "p_today", menu: "소금빵", profile: profile(), storeName: "달무리", photoIds: ["p1"] });
    const s = switchTemplate(d.slides[0], "B2");
    expect(s.template).toBe("B2");
    expect(s.texts.price).toBe("3,800원");
    expect(s.photos[0]?.photoId).toBe("p1");
  });
  it("표지 제목·간단 고치기", () => {
    expect(coverTitle("소금빵 새로 나왔어요, 꼭 보여 드리고 싶었어요 :)", 22)).toBe("소금빵 새로 나왔어요");
    expect(ruleRevise({ body: "가격 3,800원 · 매일 아침 구워요" }, "가격 빼 줘").body).toBe("매일 아침 구워요");
    expect(ruleRevise({ body: "첫 문장. 두 번째 문장." }, "더 짧게").body).toBe("첫 문장");
  });
});

describe("체험 모드 전체 흐름", () => {
  it("이번 주 추천 만들기 → 저장 → 바꾸기", async () => {
    resetMockDb();
    const store = new MockStore();
    const account = (await store.getAccount(DEMO_ACCOUNT_ID))!;
    const plan = await ensureWeeklyPlan(account, NOW);
    expect(plan.recs.length).toBe(3);
    expect(plan.recs.every((r) => r.draft?.caption)).toBe(true);
    expect(await ensureWeeklyPlan(account, NOW)).toEqual(plan);
    const swapped = await swapWeeklyRec(account, plan.weekStart, plan.recs[1].id);
    expect(swapped!.recs[1].kindId).not.toBe(plan.recs[1].kindId);
    expect(swapped!.recs[1].format).toBe(plan.recs[1].format);
  });
});
