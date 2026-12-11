import { describe, expect, it } from "vitest";
import { colorVars, hexToHsv, hsvToHex, normalizeHex } from "@/lib/design/color";
import { buildDesign } from "@/lib/design";

describe("완성본 색", () => {
  it("색 코드 정리", () => {
    expect(normalizeHex("bc632b")).toBe("#BC632B");
    expect(normalizeHex(" #bc632b ")).toBe("#BC632B");
    expect(normalizeHex("#bc63")).toBeUndefined();
    expect(normalizeHex("red")).toBeUndefined();
  });
  it("팔레트 HSV ↔ HEX 왕복", () => {
    for (const hex of ["#BC632B", "#2F6DB5", "#111111", "#FFFFFF", "#E58FA8"]) expect(hsvToHex(...hexToHsv(hex)!)).toBe(hex);
  });
  it("고른 색으로 띠·연한 배경·글자색", () => {
    const v = colorVars("#bc632b")!;
    expect(v["--accent"]).toBe("#BC632B");
    expect(v["--on"]).toBe("#FFFFFF");
    expect(v["--bg"]).toMatch(/^#F/); // 아주 연하게
    expect(colorVars("#F7E36B")!["--on"]).not.toBe("#FFFFFF"); // 밝은 노랑 띠 위엔 짙은 글자
    expect(colorVars(undefined)).toBeUndefined();
  });
  it("가게 정보 색이 완성본에 들어감", () => {
    const d = buildDesign({ recId: "2026-12-14-1", kindId: "p_newclose", storeName: "달무리", photoIds: [], color: "#2F6DB5" });
    expect(d.color).toBe("#2F6DB5");
    expect(buildDesign({ recId: "2026-12-14-1", kindId: "p_newclose", storeName: "달무리", photoIds: [] }).color).toBeUndefined();
  });
});
