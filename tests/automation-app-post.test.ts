import { describe, expect, it } from "vitest";
import { makeAppCard, appCardId } from "@/lib/automation/app-post";

const now = new Date("2026-12-12T03:00:00Z"); // KST 12:00
const base = {
  recId: "2026-12-14-r1",
  date: "2026-12-14",
  time: "19:00",
  format: "carousel" as const,
  topic: "신메뉴 소개",
  caption: "따뜻한 라떼 새로 나왔어요.",
  hashtags: ["#카페", "라떼"],
  imageUrls: ["https://x/1.jpg", "https://x/2.jpg"],
  images: [{ width: 1080, height: 1350 }, { width: 1080, height: 1350 }],
  by: "owner",
};

describe("앱에서 예약 올리기", () => {
  it("승인된 카드로 만들고 예약 시각을 KST로 넣어요", () => {
    const r = makeAppCard(base, now);
    if ("error" in r) throw new Error(r.error);
    expect(r.card.id).toBe(appCardId(base.recId));
    expect(r.card.status).toBe("approved");
    expect(r.card.action.post.media_type).toBe("CAROUSEL");
    expect(r.card.action.post.image_urls).toHaveLength(2);
    expect(r.card.action.post.scheduled_at).toBe("2026-12-14T10:00:00.000Z");
    expect(r.card.action.post.hashtags).toEqual(["카페", "라떼"]);
  });
  it("한 장이면 사진으로", () => {
    const r = makeAppCard({ ...base, imageUrls: ["https://x/1.jpg"], images: [base.images[0]] }, now);
    expect("card" in r && r.card.action.post.media_type).toBe("IMAGE");
  });
  it("빈칸·지난 시각·릴스·세로 표지는 막아요", () => {
    expect(makeAppCard({ ...base, caption: "라떼 [가격]원" }, now)).toHaveProperty("error");
    expect(makeAppCard({ ...base, date: "2026-12-11" }, now)).toHaveProperty("error");
    expect(makeAppCard({ ...base, format: "reels" }, now)).toHaveProperty("error");
    expect(makeAppCard({ ...base, images: [{ width: 1080, height: 1920 }, base.images[1]] }, now)).toHaveProperty("error");
  });
});
