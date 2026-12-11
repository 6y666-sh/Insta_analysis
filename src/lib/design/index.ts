import { TEMPLATES, type TemplateId, type ThemeId } from "./templates";
import type { Design, Slide } from "./model";
export * from "./model";
import { KINDS, type KindId } from "../kinds";
import { TONES, normalizeTone, type MonthlyInput, type StoreProfile } from "../profile/types";
import { ctaFor } from "../monthly/draft";
import type { ContentDraft } from "../monthly/types";
import { cutText } from "../format";

export interface BuildInput {
  recId: string;
  kindId: KindId;
  menu?: string;
  draft?: ContentDraft | null;
  profile?: StoreProfile | null;
  input?: MonthlyInput | null;
  storeName: string;
  photoIds: string[];
  theme?: ThemeId;
  /** 가게 정보에서 고른 색 */
  color?: string;
  now?: Date;
}

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;

/** 캡션 첫 줄 → 표지 제목 (이모지 빼고, 길면 쉼표 앞까지) */
export function coverTitle(firstLine: string, max: number): string {
  let t = firstLine.replace(EMOJI, "").replace(/\s{2,}/g, " ").trim();
  if ([...t].length > max) {
    const cut = t.split(/[,，·]/)[0].trim();
    t = [...cut].length >= 4 ? cut : t;
  }
  return [...t].length > max + 4 ? cutText(t, max) : t;
}

let seq = 0;
const sid = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`;

function nextClosedDay(input: MonthlyInput | null | undefined, now: Date): string | null {
  if (!input?.closedDays.length) return null;
  const [y, m] = input.month.split("-").map(Number);
  const today = now.getUTCFullYear() * 10000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate();
  const d = input.closedDays.find((day) => y * 10000 + m * 100 + day >= today) ?? input.closedDays[0];
  return `${m}월 ${d}일`;
}

/** 추천 하나 + 초안 + 가게 정보 + 올린 사진 → 처음 완성본 */
export function buildDesign(b: BuildInput): Design {
  const kind = KINDS[b.kindId];
  const p = b.profile;
  const register = TONES[normalizeTone(p?.tone)].register;
  const menus = p?.menus ?? [];
  const menu = b.menu || menus[0]?.name || kind.label;
  const priceOf = (name: string) => menus.find((m) => m.name === name)?.price || "[가격]";
  const event = b.input?.events[0];
  const firstLine = b.draft?.firstLine ?? `${menu} ${kind.label}`;
  const area = p?.area ? `${p.area}\n[영업시간]` : "[동네]\n[영업시간]";
  const cta = ctaFor(kind.goal, register);
  // 장마다 바뀌는 글을 위한 순번
  let a3 = 0;
  let a5 = 0;
  const a3Menus = [...(b.input?.newMenus ?? []), ...menus.map((m) => m.name)].filter((n, i, all) => all.indexOf(n) === i);

  const texts = (t: TemplateId): Record<string, string> => {
    const max = (k: string) => TEMPLATES[t].fields.find((f) => f.key === k)?.max ?? 20;
    switch (t) {
      case "A1":
        return { badge: kind.id === "c_event" ? "이벤트" : kind.topic === "new" ? "이번 달 신메뉴" : kind.label, title: kind.id === "c_event" && event ? event : coverTitle(firstLine, max("title")) };
      case "A2":
        return { kicker: `${b.storeName} ${kind.label}`, title: coverTitle(firstLine, max("title")) };
      case "A3": {
        const i = a3++;
        if (kind.id === "c_space") return { title: `[자리 ${i + 1} 이름]`, body: "[이 자리의 좋은 점 한 줄]" };
        const name = a3Menus[i] ?? `[메뉴 ${i + 1}]`;
        return { title: name, body: kind.id === "c_designs" ? "[디자인 설명 한 줄]" : `가격 ${priceOf(name)} · [한 줄 설명]` };
      }
      case "A4":
        return { left: "전", right: "후", title: coverTitle(firstLine, max("title")) };
      case "A5": {
        const i = a5++;
        if (kind.id === "c_reviews") return { title: `손님 후기 ${i + 1}`, body: "[받은 후기를 그대로 옮겨 적어 주세요]", tip: "" };
        if (kind.id === "c_faq") {
          const q = ["주차 되나요?", "예약해야 하나요?", "포장 되나요?"][i] ?? `[질문 ${i + 1}]`;
          return { title: q, body: "[답변]", tip: "" };
        }
        return { title: `[팁 ${i + 1}]`, body: "[설명을 적어 주세요]", tip: "" };
      }
      case "A6":
        return { cta, store: b.storeName, info: area };
      case "B1":
        return {};
      case "B2":
        return { badge: kind.id === "p_season" ? "한정" : "NEW", price: priceOf(menu) };
      case "B3":
        return { kicker: kind.id === "p_customer" ? "단골 손님" : "오늘의 메뉴", name: menu, price: priceOf(menu) };
      case "C1": {
        const day = nextClosedDay(b.input, b.now ?? new Date());
        return { badge: "공지", title: day ? `${day}\n하루 쉬어요` : "[공지 제목]", body: "[자세한 내용]", store: b.storeName };
      }
      case "C2":
        return { title: "MENU", items: menus.length ? menus.map((m) => `${m.name}|${m.price || "[가격]"}`).join("\n") : "[메뉴]|[가격]", note: "" };
      case "C3":
        return { kicker: "EVENT", title: event ?? "[행사 이름]", rows: "기간|[기간]\n방법|[예약·참여 방법]\n마감|[마감일]", note: "" };
      case "D1":
        return { kicker: kind.format === "reels" ? kind.label : "오늘의 메뉴", title: coverTitle(firstLine, max("title")), question: "", opt1: "", opt2: "" };
    }
  };

  let photoIndex = 0;
  const slides: Slide[] = kind.slides.map((t) => ({
    id: sid(),
    template: t,
    texts: texts(t),
    photos: Array.from({ length: TEMPLATES[t].photoSlots }, () => {
      const id = b.photoIds[photoIndex++];
      return id ? { photoId: id, x: 50, y: 50, zoom: 1 } : null;
    }),
  }));
  const at = (b.now ?? new Date()).toISOString();
  return { recId: b.recId, kindId: b.kindId, theme: b.theme ?? "cream", ...(b.color ? { color: b.color } : {}), slides, photoIds: [...b.photoIds], original: structuredClone(slides), createdAt: at, updatedAt: at };
}

