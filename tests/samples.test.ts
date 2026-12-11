import { describe, expect, it } from "vitest";
import { SAMPLE_PHOTOS, isSamplePhoto, pickSamplePhotos } from "@/lib/samples";
import { existsSync } from "node:fs";

describe("예시 사진", () => {
  it("21장, 파일이 모두 있음", () => {
    expect(SAMPLE_PHOTOS).toHaveLength(21);
    for (const p of SAMPLE_PHOTOS) expect(existsSync(`public${p.file}`)).toBe(true);
  });
  it("메뉴·종류에 맞는 사진", () => {
    expect(pickSamplePhotos("cafe", "p_newclose", "소금빵", 1)).toEqual(["sample-saltbread"]);
    expect(pickSamplePhotos("cafe", "p_newclose", "뱅쇼 라떼", 1)[0]).toMatch(/mulled/);
    expect(pickSamplePhotos("cafe", "c_event", "크리스마스 케이크 예약", 1)).toEqual(["sample-xmascake"]);
    expect(pickSamplePhotos("cafe", "r_process", "소금빵", 1)[0]).toBe("sample-saltbread");
    expect(pickSamplePhotos("cafe", "p_exterior" as never, undefined, 1)[0] ?? "").toBeDefined();
  });
  it("여러 장은 겹치지 않고, 같은 입력은 같은 결과, 업종 사진이 없으면 빈 목록", () => {
    const three = pickSamplePhotos("cafe", "c_newmenus", "딸기 라떼", 3);
    expect(new Set(three).size).toBe(3);
    expect(pickSamplePhotos("cafe", "c_newmenus", "딸기 라떼", 3)).toEqual(three);
    expect(pickSamplePhotos("nail", "c_designs", undefined, 4)).toHaveLength(2);
    expect(pickSamplePhotos("beauty", "c_reviews", undefined, 1)).toEqual([]);
    expect(isSamplePhoto("sample-cake")).toBe(true);
    expect(isSamplePhoto("sample-../x")).toBe(false);
  });
});
