import type { EnrichedPost, PlanPost } from "../types";
import { hourBin, median } from "../metrics";

/**
 * 거꾸로 만든 기획 문항: 반응 좋았던 게시물에서 기획 조건을 뽑고, 그 게시물의 유형·시간대를 정답으로 써요.
 * 정답을 따로 정할 필요가 없고, 판정도 코드로 해요.
 * 정답 흘림 방지: 문항(조건)에 유형·시간대를 드러내는 낱말이 있으면 코드로 지워요.
 */
export interface ReverseItem {
  id: string;
  /** 기획 AI에게 주는 조건 (주제 힌트) */
  hints: string[];
  answer: { type: EnrichedPost["type"]; hour_bin: string };
  /** 문항별 판정 기준 한 줄 */
  criterion: string;
}

const LEAK_RE = /릴스|reels?|reel|카드뉴스|캐러셀|carousel|사진|photo|영상|video|아침|점심|저녁|밤|새벽|오전|오후|\d+\s*시/i;

export function reverseItems(rows: EnrichedPost[], { minRel = 1.2, max = 20 } = {}): ReverseItem[] {
  const base = median(rows.filter((p) => p.eligible && p.er_reach != null).map((p) => p.er_reach!));
  if (base == null || base <= 0) return [];
  return rows
    .filter((p) => p.eligible && p.er_reach != null && p.er_reach / base >= minRel)
    .sort((a, b) => b.er_reach! - a.er_reach!)
    .slice(0, max)
    .map((p) => {
      const hints = p.hashtags.filter((t) => !LEAK_RE.test(t)).slice(0, 3);
      return {
        id: `rev-${p.post_id}`,
        hints,
        answer: { type: p.type, hour_bin: p.hour_bin },
        criterion: "같은 주제 힌트로 기획했을 때 유형과 2시간 단위 시간대가 모두 같으면 정답",
      };
    })
    .filter((it) => it.hints.length > 0);
}

/** 문항이 정답을 흘리는지 (테스트·생성 시 검사) */
export function leaksAnswer(item: ReverseItem): boolean {
  return item.hints.some((h) => LEAK_RE.test(h));
}

/** 기획 결과 판정 (모델 없이 코드) */
export function judgeReverse(item: ReverseItem, planned: Pick<PlanPost, "type" | "time">): boolean {
  const hour = Number(planned.time.split(":")[0]);
  return planned.type === item.answer.type && hourBin(hour) === item.answer.hour_bin;
}
