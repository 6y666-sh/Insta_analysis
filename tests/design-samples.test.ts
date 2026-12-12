import { describe, expect, it } from "vitest";
import { isSamplePhoto, samplePhotoUrl, samplePhotosFor } from "@/lib/design/model";

describe("무료 예시 사진", () => {
  it("업종별 6장을 seed에 따라 돌려서 줘요", () => {
    const a = samplePhotosFor("cafe", "rec-1");
    expect(a).toHaveLength(6);
    expect(new Set(a).size).toBe(6);
    expect(a.every((id) => id.startsWith("sample-cafe-"))).toBe(true);
    expect(samplePhotosFor("cafe", "rec-1")).toEqual(a);
  });
  it("예시 사진 번호만 인정하고 정적 파일 주소로 바꿔요", () => {
    expect(isSamplePhoto("sample-nail-3")).toBe(true);
    expect(isSamplePhoto("sample-nail-7")).toBe(false);
    expect(isSamplePhoto("sample-../x")).toBe(false);
    expect(samplePhotoUrl("sample-beauty-2")).toBe("/samples/beauty-2.jpg");
  });
});
