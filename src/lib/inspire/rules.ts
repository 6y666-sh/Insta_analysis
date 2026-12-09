import type { Category, ContentType } from "../types";
import { CONTENT_TYPE_LABEL } from "../types";
import type { HookStyle, InspireFactor, InspireIdea, InspireResult, PostFeatures } from "./types";

const HOOK_LABEL: Record<HookStyle, string> = {
  question: "첫 줄을 질문으로 시작",
  event: "첫 줄에 혜택(이벤트·할인)을 바로 제시",
  limited: "첫 줄에 한정·품절 같은 긴급함을 강조",
  new: "첫 줄에서 새 메뉴·새 시술을 알림",
  emoji: "첫 줄에 이모지로 분위기를 냄",
  plain: "짧고 담백한 첫 줄",
};

/** 특징 → "왜 반응이 좋았는지" 근거 목록 (숫자가 있는 것만) */
export function ruleFactors(f: PostFeatures, ownerLabel: string): InspireFactor[] {
  const out: InspireFactor[] = [];
  if (f.liftVsAccount && f.liftVsAccount >= 1.2) {
    out.push({
      label: `평소보다 ${f.liftVsAccount.toFixed(1)}배 반응`,
      detail: `${ownerLabel}의 다른 게시물 평균 참여율 ${((f.accountAvgRate ?? 0) * 100).toFixed(1)}%보다 높은 ${(f.engagementRate * 100).toFixed(1)}%가 나왔어요.`,
    });
  }
  out.push({
    label: `${CONTENT_TYPE_LABEL[f.contentType]} 형식`,
    detail:
      f.contentType === "reels"
        ? "릴스는 팔로워가 아닌 사람에게도 추천돼서 새 손님에게 닿기 쉬워요."
        : f.contentType === "carousel"
          ? "여러 장을 넘겨 보게 해서 머무는 시간이 길어지고 저장이 늘기 쉬워요."
          : "한 장으로 메시지가 바로 전달돼요. 사진 자체의 완성도가 중요해요.",
  });
  out.push({ label: HOOK_LABEL[f.hookStyle], detail: `첫 줄: "${f.firstLine.slice(0, 40)}${f.firstLine.length > 40 ? "…" : ""}"` });
  out.push({ label: `${f.dow}요일 ${f.timeSlot}(${f.hour}시) 업로드`, detail: "손님들이 휴대폰을 많이 보는 시간대에 올렸어요." });
  if (f.hasCallToAction) out.push({ label: "행동 유도 문구", detail: "예약·DM·저장처럼 다음 행동을 알려 줘서 댓글과 저장이 늘기 쉬워요." });
  if (f.commentShare >= 0.08) out.push({ label: `댓글 비중 ${(f.commentShare * 100).toFixed(0)}%`, detail: "좋아요에 비해 댓글이 많아 대화가 생긴 게시물이에요." });
  return out.slice(0, 5);
}

const SUBJECT: Record<Category, string> = { cafe: "우리 가게 대표 메뉴", nail: "이번 시즌 인기 디자인", beauty: "대표 시술" };

const SHOTS: Record<Category, Record<ContentType, string[]>> = {
  cafe: {
    reels: ["첫 1초: 완성된 메뉴를 화면 가득 클로즈업", "만드는 손만 나오게 위에서 3~4컷 (붓기, 올리기, 마무리)", "마지막 컷: 창가 자연광 아래 테이블에 놓인 모습", "세로 화면, 전체 10초 안팎"],
    carousel: ["1장: 메뉴를 45도 각도로 가까이", "2장: 단면이나 재료가 보이는 컷", "3장: 매장 분위기(창가·좌석)", "4장: 가격·혜택을 적은 안내 이미지"],
    photo: ["자연광이 드는 창가에서 45도 각도", "배경은 단순하게, 메뉴가 화면의 3분의 2를 차지하게", "손으로 잔을 드는 컷이면 더 생동감 있어요"],
  },
  nail: {
    reels: ["첫 1초: 완성된 손을 빛에 비춰 반짝이는 모습", "케어 → 컬러 → 아트 과정을 손 위치 고정하고 위에서", "마지막 컷: 손을 천천히 돌려 각도별로", "세로 화면, 전체 10초 안팎"],
    carousel: ["1장: 완성 디자인 정면", "2장: 각도를 바꾼 디테일 컷", "3장: 사용한 컬러 샘플", "4장: 가격·예약 안내"],
    photo: ["흰 배경이나 단색 천 위에서 손 정면", "자연광 또는 링라이트로 반사광 살리기", "손가락을 살짝 모아 자연스러운 포즈"],
  },
  beauty: {
    reels: ["첫 1초: 시술 후 결과를 가까이", "시술 과정 핵심 장면 3컷 (같은 조명·같은 각도)", "마지막 컷: 전후 비교를 나란히", "세로 화면, 전체 10~15초"],
    carousel: ["1장: 시술 후 결과", "2장: 시술 전 같은 각도", "3장: 디테일 클로즈업", "4장: 관리 팁 또는 예약 안내"],
    photo: ["같은 조명·같은 각도로 찍은 결과 사진", "배경은 매장 벽처럼 단순하게", "얼굴 노출이 부담되면 옆모습·부분 컷으로"],
  },
};

/** 받침 유무에 따라 을/를 */
export function eulReul(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${word}을(를)`;
  return `${word}${code % 28 ? "을" : "를"}`;
}

const HOOK_LINE: Record<HookStyle, (subject: string) => string> = {
  question: (s) => `${s}, 아직 안 드셔 보셨나요?`,
  event: (s) => `이번 주에 ${s} 찾아 주시면 [혜택]을 드려요 🎁`,
  limited: (s) => `${s}, 이번 주는 [수량]개만 준비했어요`,
  new: (s) => `${eulReul(s)} 새로 준비했어요 ✨`,
  emoji: (s) => `✨ 오늘의 ${s} ✨`,
  plain: (s) => `오늘은 ${eulReul(s)} 소개할게요`,
};

export function ruleIdea(f: PostFeatures, category: Category, myTags: string[]): InspireIdea {
  const subject = SUBJECT[category];
  const hook = HOOK_LINE[f.hookStyle](subject);
  const cta = category === "cafe" ? "저장해 두고 친구와 함께 들러 주세요!" : "예약은 프로필 링크나 DM으로 편하게 주세요!";
  const shared = f.hashtags.filter((t) => !/[가-힣]+(동|역)/.test(t)).slice(0, 2); // 동네 이름 태그는 그대로 쓰지 않음
  const tags = [...new Set([...shared, ...myTags.slice(0, 3)])].slice(0, 5);
  return {
    title: `${subject}로 ${CONTENT_TYPE_LABEL[f.contentType]} 만들기`,
    contentType: f.contentType,
    postingTime: `${f.dow}요일 ${f.hour}시`,
    shotList: SHOTS[category][f.contentType],
    captionDraft: `${hook}\n사장님이 직접 고른 재료로 하나하나 정성껏 준비했어요.\n${cta}`,
    hashtags: tags.length ? tags : ["동네가게"],
  };
}

export function ruleInspire(f: PostFeatures, ownerLabel: string, category: Category, myTags: string[]): Omit<InspireResult, "copyCheck"> {
  return {
    source: "rule",
    summary: `${ownerLabel}의 이 게시물은 ${CONTENT_TYPE_LABEL[f.contentType]} 형식과 "${HOOK_LABEL[f.hookStyle]}" 방식이 잘 맞았어요.`,
    factors: ruleFactors(f, ownerLabel),
    idea: ruleIdea(f, category, myTags),
    avoid: [
      "원본 사진·영상, 캡션 문장은 그대로 쓰지 마세요.",
      "다른 가게의 상호·동네 이름 태그는 빼고, 우리 가게 메뉴와 동네로 바꾸세요.",
      "[ ] 칸은 실제로 진행하는 혜택·수량으로 채우고, 하지 않는 이벤트는 지워 주세요.",
    ],
  };
}
