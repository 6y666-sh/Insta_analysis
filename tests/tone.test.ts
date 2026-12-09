import { describe, expect, it } from "vitest";
import { ruleDraft, ctaFor } from "@/lib/monthly/draft";
import { TONES, TONE_IDS, normalizeProfile, normalizeTone, styleChanged, type StoreProfile } from "@/lib/profile/types";
import type { ContentPlanItem } from "@/lib/monthly/types";

const profile = (over: Partial<StoreProfile> = {}): StoreProfile => ({
  storeName: "달무리",
  area: "망원동",
  menus: [{ name: "소금빵", price: "3,800원" }],
  tone: "warm",
  emoji: "many",
  canShoot: { kitchen: true, customers: true, ownerFace: false, video: true },
  shootsPerMonth: 4,
  bannedWords: [],
  updatedAt: "",
  ...over,
});
const item = (formulaId: string, contentType: ContentPlanItem["contentType"] = "photo"): ContentPlanItem => ({
  id: "p1", date: "2026-12-05", time: "19:00", contentType, topic: "소금빵 신메뉴", menu: "소금빵", goal: "방문 늘리기", reason: "", formulaId,
  steps: contentType === "reels" ? ["0~2초: {메뉴} 가까이", "2~6초: 손", "6~10초: 완성"] : undefined,
});
const ctx = (tone: StoreProfile["tone"]) => ({ category: "cafe" as const, storeName: "달무리", myTags: [], myFirstLines: [], profile: profile({ tone }) });
const TOPICS = ["new", "event", "process", "info", "people", "mood", "showcase", "none"];

describe("말투 6가지", () => {
  it("말투마다 업종별 예시 문장이 있다", () => {
    expect(TONE_IDS).toHaveLength(6);
    for (const t of TONE_IDS) for (const c of ["cafe", "nail", "beauty"] as const) expect(TONES[t].samples[c].length).toBeGreaterThan(5);
  });
  it("예전 값은 옮기고 모르는 값은 다정한으로", () => {
    expect(normalizeTone("friendly")).toBe("warm");
    expect(normalizeTone("polite")).toBe("polite");
    expect(normalizeTone("??")).toBe("warm");
    expect(normalizeProfile(profile({ tone: "friendly" as never })).tone).toBe("warm");
  });
  it("같은 게시물도 말투마다 첫 줄이 다르다", () => {
    for (const topic of TOPICS) {
      const lines = TONE_IDS.map((t) => ruleDraft(item(`${topic}-photo`), ctx(t)).firstLine);
      expect(new Set(lines).size, topic).toBeGreaterThanOrEqual(5);
    }
  });
  it("반말 친구톤은 캡션·자막 모두 반말, 정중한은 합니다체 마무리", () => {
    const casual = ruleDraft(item("process-reels", "reels"), ctx("casual"));
    expect(casual.caption).not.toMatch(/요[.!]?$|주세요|습니다/m);
    expect(casual.reelScript?.at(-1)?.subtitle).toBe(ctaFor("방문 늘리기", "banmal"));
    const polite = ruleDraft(item("new-photo"), ctx("polite"));
    expect(polite.caption).toContain("선보입니다");
    expect(polite.caption).toContain("맞이하겠습니다");
  });
  it("정보형은 가격을 첫 줄에", () => {
    expect(ruleDraft(item("showcase-photo"), ctx("info")).firstLine).toBe("소금빵 · 3,800원");
  });
  it("말투·이모지·금지어·내 글이 바뀌면 초안을 새로", () => {
    expect(styleChanged(profile(), profile({ tone: "playful" }))).toBe(true);
    expect(styleChanged(profile(), profile({ toneSample: "오늘도 문 열었어요" }))).toBe(true);
    expect(styleChanged(profile({ tone: "friendly" as never }), profile({ tone: "warm" }))).toBe(false);
    expect(styleChanged(profile(), profile({ area: "연남동" }))).toBe(false);
    expect(styleChanged(null, profile())).toBe(false);
  });
});
