import type { ContentType, Suggestion } from "../types";
import { CONTENT_TYPE_LABEL } from "../types";
import type { SuggestionInput } from "./input";

const IDEAS: Record<SuggestionInput["category"], { title: string; caption: string; tip: string }[]> = {
  cafe: [
    { title: "시즌 신메뉴 만드는 과정 보여 주기", caption: "이번 주 새로 나온 메뉴, 만드는 과정부터 보여 드릴게요 ☕️ 오늘 오시면 첫 잔 맛보실 수 있어요!", tip: "음료를 따르는 순간을 세로로 가까이 찍고, 창가 자연광을 쓰세요." },
    { title: "이번 주 한정 이벤트 안내", caption: "이번 주만! 두 분이 오시면 쿠키를 하나 더 드려요 🍪 저장해 두고 친구와 함께 오세요.", tip: "이벤트 혜택을 첫 장에 크게, 메뉴 사진은 둘째 장부터 넣으세요." },
    { title: "단골이 가장 많이 찾는 메뉴 TOP 3", caption: "단골손님들이 제일 많이 시키는 메뉴 TOP 3를 모아 봤어요. 여러분의 최애는 몇 번인가요?", tip: "같은 테이블·같은 각도로 메뉴 3개를 찍으면 캐러셀이 깔끔해 보여요." },
  ],
  nail: [
    { title: "이번 주 인기 디자인 시술 과정", caption: "요즘 제일 많이 찾으시는 디자인, 시술 과정 그대로 담았어요 💅 예약은 DM으로 주세요!", tip: "손 위치를 고정하고 위에서 찍으면 과정 영상이 흔들리지 않아요." },
    { title: "시즌 컬러 모음", caption: "이번 시즌 새로 들어온 컬러들 한 번에 보여 드려요. 어떤 색이 제일 끌리세요?", tip: "흰 배경 위에 팁 샘플을 나란히 놓고 찍으세요." },
    { title: "첫 방문 혜택 안내", caption: "처음 오시는 분께는 이번 주 특별 혜택을 드려요. 저장해 두고 예약할 때 보여 주세요!", tip: "매장 내부 사진과 함께 혜택 문구를 첫 장에 넣으세요." },
  ],
  beauty: [
    { title: "비포·애프터 시술 결과", caption: "시술 전후 차이, 직접 확인해 보세요 ✨ 자연스러운 결과를 원하시면 DM 주세요.", tip: "같은 조명·같은 각도로 전후 사진을 찍어야 차이가 잘 보여요." },
    { title: "관리 꿀팁 짧은 영상", caption: "시술 후 오래 유지하는 관리법 3가지 알려 드릴게요. 저장해 두고 따라 해 보세요!", tip: "원장님 얼굴이나 손이 나오게 세로로 15초 안에 찍으세요." },
    { title: "이번 주 예약 가능 시간 안내", caption: "이번 주 아직 예약 가능한 시간을 정리했어요. 원하시는 시간 DM 주세요 🙌", tip: "매장 대표 사진 위에 시간표를 깔끔하게 올리세요." },
  ],
};

function bestType(input: SuggestionInput): ContentType {
  const ranked = [...input.competitorTypeStats].filter((s) => s.count > 0).sort((a, b) => (b.avgEngagementRate ?? 0) - (a.avgEngagementRate ?? 0));
  return ranked[0]?.contentType ?? "reels";
}

function bestTime(input: SuggestionInput): string {
  const counts = new Map<string, number>();
  for (const p of input.competitorTopPosts) counts.set(p.when, (counts.get(p.when) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return top ?? "목요일 12시";
}

/** API 키가 없거나 AI 호출이 실패할 때 쓰는 규칙 기반 제안 3개 */
export function ruleBasedSuggestions(input: SuggestionInput): Suggestion[] {
  const type = bestType(input);
  const typeStat = input.competitorTypeStats.find((s) => s.contentType === type);
  const unusedTags = input.competitorBestTags.map((t) => t.tag).filter((t) => !input.myTags.includes(t));
  const tags = (unusedTags.length ? unusedTags : input.competitorBestTags.map((t) => t.tag)).slice(0, 5);
  const time = bestTime(input);
  const ideas = IDEAS[input.category];
  const types: ContentType[] = [type, "carousel", type === "photo" ? "reels" : "photo"];

  return ideas.map((idea, i) => ({
    title: idea.title,
    contentType: types[i],
    postingTime: i === 0 ? time : i === 1 ? "화요일 19시" : "토요일 11시",
    captionDraft: idea.caption,
    hashtags: tags.length ? tags : ["동네가게"],
    photoTip: idea.tip,
    reason:
      i === 0 && typeStat?.avgEngagementRate
        ? `경쟁 가게에서 ${CONTENT_TYPE_LABEL[type]} 평균 참여율이 ${(typeStat.avgEngagementRate * 100).toFixed(1)}%로 가장 높았어요.`
        : i === 1
          ? "경쟁 가게 인기 게시물에 이벤트·혜택 안내가 자주 보였어요."
          : `경쟁 가게는 주 ${input.competitorPostsPerWeek.toFixed(1)}회, 사장님은 주 ${input.myPostsPerWeek.toFixed(1)}회 올렸어요. 한 번 더 올려 보세요.`,
  }));
}
