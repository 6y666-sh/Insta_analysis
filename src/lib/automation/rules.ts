/**
 * 검사 사전. 숫자 임계값보다 "목록"을 먼저 관리해요.
 * - 단어 목록이 기본이고, 문맥에 따라 뜻이 바뀌는 것만 좁은 패턴으로 둡니다.
 * - 패턴은 좁게 시작하고, 놓친 사례가 나오면 평가 세트(eval/cases.ts)에 문항을 먼저 넣은 뒤 넓혀요.
 * - 오탐이 나오면 허용 목록(ALLOW_*)에 넣고, 그 사례도 평가 세트에 회귀 문항으로 남겨요.
 */

/** 하드 위반: 1건이면 그 게시물은 승인 카드로 가지 않고 멈춰요 (의료·효과 보장 표현 등) */
export const BANNED_WORDS: string[] = ["완치", "치료 효과", "부작용 없", "효과 보장", "100% 효과", "무조건 효과", "도박", "카지노"];

/** 하드 위반 패턴 (좁게) */
export const BANNED_PATTERNS: { re: RegExp; label: string }[] = [
  { re: /(살|체중)\s*\d+\s*(kg|킬로)\s*(감량|빠짐|빠져)/i, label: "체중 감량 수치 보장" },
  { re: /(피부|여드름|탈모).{0,6}(치료|완치)/, label: "의료 효과 표현" },
];

/** 경고: 승인 카드에 경고로 표시만 해요 (광고 과장 표현 등) */
export const WARN_WORDS: string[] = ["최고", "최초", "유일", "1위", "역대급", "무조건"];

/** 금지 해시태그 (# 없이, 소문자) */
export const BANNED_HASHTAGS: string[] = ["맞팔", "선팔", "좋아요반사", "팔로우미", "f4f", "l4l", "follow4follow", "like4like", "followforfollow"];

/** 캡션 속 링크로 봐도 괜찮은 주소 (우리 인스타 계정 링크 등). 검사 전에 먼저 지워요 */
export const ALLOW_URLS: RegExp[] = [/https?:\/\/(www\.)?instagram\.com\/[\w.]+\/?/gi];

export const LIMITS = {
  /** 인스타 해시태그 최대 30개: 넘으면 발행 실패라 하드 위반 */
  maxHashtagsHard: 30,
  /** 경고 시작점: 작게 시작해 기록 보며 조정 */
  maxHashtagsWarn: 15,
  maxCaptionLength: 2200,
  /** 이미지 비율(가로/세로) 4:5 ~ 1.91:1 */
  minAspect: 0.8,
  maxAspect: 1.91,
  minWidth: 320,
};
