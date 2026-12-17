import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safeNext";

describe("safeNext", () => {
  it("우리 사이트 경로는 그대로", () => {
    expect(safeNext("/pricing?pick=basic")).toBe("/pricing?pick=basic");
  });
  it("다른 사이트나 빈 값은 막아요", () => {
    for (const v of ["https://evil.com", "//evil.com", "/\\evil.com", "", null, undefined]) expect(safeNext(v)).toBeNull();
  });
});
