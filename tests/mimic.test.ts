import { describe, expect, it } from "vitest";
import { analyzeToneSample, describeHabits, mimicStyle } from "@/lib/profile/mimic";
import { isMineTone, mimicSampleOf, type StoreProfile } from "@/lib/profile/types";
import { applyStyle } from "@/lib/monthly/draft";

const SAMPLE = "오늘도 문 열었어용~☕ 비 오는 날엔 역시 따뜻한 라떼죠ㅎㅎ\n새로 들어온 원두 넘 고소해요!! 꼭 드셔보세용~";
const CAPTION = "소금빵 새로 나왔어요, 꼭 보여 드리고 싶었어요 :) 🥐\n버터 향이 진짜 고소해요.\n가격: 3,800원\n이번 주에 가볍게 들러 주세요!";
const profile = (over: Partial<StoreProfile>): StoreProfile => ({
  storeName: "달무리", area: "망원동", menus: [], tone: "warm", emoji: "many",
  canShoot: { kitchen: true, customers: true, ownerFace: true, video: true }, shootsPerMonth: 4, bannedWords: [], updatedAt: "", ...over,
});

describe("내 말투 따라 하기", () => {
  it("평소 글 → 습관 읽기", () => {
    const h = analyzeToneSample(SAMPLE)!;
    expect(h).toMatchObject({ register: "yo", yong: true, tilde: true, laugh: "ㅎㅎ", doubleBang: true, emojiRate: "some", baseTone: "warm" });
    expect(describeHabits(h)).toEqual(["해요체(~용 말끝)", '물결 "~"', '"ㅎㅎ"', '느낌표 두 개 "!!"', "이모지 가끔(☕)"]);
    expect(analyzeToneSample("오늘 소금빵 진짜 잘 나왔다 ㅋㅋ 빨리 와서 먹어. 늦으면 없어!")).toMatchObject({ register: "banmal", laugh: "ㅋㅋ", emojiRate: "none", baseTone: "casual" });
    expect(analyzeToneSample("오늘도 정성껏 준비했습니다. 방문해 주셔서 감사합니다.")).toMatchObject({ register: "formal", baseTone: "polite" });
    expect(analyzeToneSample("짧아요")).toBeNull();
  });
  it("규칙 캡션을 습관대로 (내용·가격 줄은 그대로)", () => {
    const out = mimicStyle(CAPTION, analyzeToneSample(SAMPLE)!);
    expect(out).toBe("소금빵 새로 나왔어요, 꼭 보여 드리고 싶었어용~🥐\n버터 향이 진짜 고소해요!!ㅎㅎ\n가격: 3,800원\n이번 주에 가볍게 들러 주세용~");
    // 두 번 거쳐도 같음 (AI 글에 다시 적용해도 겹치지 않게)
    expect(mimicStyle(out, analyzeToneSample(SAMPLE)!)).toBe(out);
  });
  it("이모지를 안 쓰는 사장님이면 이모지를 빼요", () => {
    const h = analyzeToneSample("오늘도 문 열었어요. 비 오는 날엔 따뜻한 라떼 어떠세요?")!;
    expect(mimicStyle(CAPTION, h)).not.toMatch(/🥐/);
  });
  it("가게 정보: 내 말투일 때만 적용, 예전 평소 글은 내 말투로", () => {
    expect(applyStyle(CAPTION, profile({ toneMode: "mine", toneSample: SAMPLE }))).toContain("들러 주세용~");
    expect(applyStyle(CAPTION, profile({ toneMode: "preset", toneSample: SAMPLE }))).toBe(CAPTION);
    expect(isMineTone(profile({ toneSample: SAMPLE }))).toBe(true);
    expect(mimicSampleOf(profile({ toneMode: "preset", toneSample: SAMPLE }))).toBeNull();
  });
});
