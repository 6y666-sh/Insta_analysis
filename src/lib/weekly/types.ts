import type { ContentType } from "../types";
import type { KindId } from "../kinds";
import type { ContentDraft, PlanRef } from "../monthly/types";

/** 이번 주 업종에서 뜬 콘텐츠 종류 */
export interface KindTrend {
  kindId: KindId;
  /** 잘된 게시물 수 */
  count: number;
  /** 평균 몇 배 */
  avgLift: number;
  score: number;
}

/** 이번 주 추천 하나 */
export interface WeeklyRec {
  id: string;
  kindId: KindId;
  format: ContentType;
  /** 주인공 메뉴(디자인·시술) */
  menu?: string;
  /** trend: 이번 주 뜨는 종류 / try: 새로 시도 / input: 사장님 입력(신메뉴·행사) */
  slot: "trend" | "try" | "input";
  reason: string;
  /** 사장님이 입력한 신메뉴·행사 이름 (input 자리일 때) */
  input?: string;
  refs: PlanRef[];
  /** 캡션·해시태그·대본·촬영 목록 */
  draft?: ContentDraft | null;
  /** 올릴 날짜 YYYY-MM-DD (KST). 달력에서 옮길 수 있어요 */
  date?: string;
  /** 올릴 시각 HH:MM */
  time?: string;
}

export interface WeeklyPlan {
  weekStart: string; // 월요일 YYYY-MM-DD
  createdAt: string;
  /** 지난 7일 기준인지 (잘된 게시물이 적으면 30일) */
  trendWindowDays: number;
  trends: KindTrend[];
  recs: WeeklyRec[];
  story: { title: string; how: string };
  /** 달력용으로 미리 잡은 주 (기본 글로 채워 둠, 그 주가 오면 AI 글로 다시 써요) */
  ahead?: boolean;
}
