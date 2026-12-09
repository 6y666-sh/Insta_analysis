import type { ContentType } from "../types";
import type { Formula } from "../formulas";
import type { MonthlyInput } from "../profile/types";

/** 팔로워를 늘린 게시물: 올린 다음 날 팔로워가 평소보다 크게 늘어난 경우 */
export interface GrowthEvent {
  postId: string;
  date: string; // 게시한 날 (KST, YYYY-MM-DD)
  contentType: ContentType;
  title: string; // 캡션 첫 줄
  permalink: string;
  gain: number; // 다음 날 늘어난 팔로워 수
}

export interface MonthlyPostCard {
  id: string;
  ownerUsername: string;
  ownerName: string;
  isMine: boolean;
  competitorId: string | null;
  contentType: ContentType;
  title: string;
  timestamp: string;
  permalink: string;
  /** 큰 숫자 하나와 그 설명 (예: 5,820 / "명이 봄") */
  big: string;
  bigLabel: string;
  note: string;
}

export interface MonthlyAccountRow {
  username: string;
  name: string;
  isMe: boolean;
  colorSlot: number;
  followersEnd: number | null;
  followerDelta: number | null;
  growthRate: number | null; // 0.12 = 12%
  posts: number;
  reels: number;
  /** 팔로워 100명 중 게시물 1개에 좋아요·댓글을 단 사람 수(평균) */
  reactionsPer100: number | null;
}

export interface BarStat {
  label: string;
  count: number;
  value: number | null;
}

export interface MonthlySummary {
  followersStart: number | null;
  followersEnd: number | null;
  followerDelta: number | null;
  posts: number;
  prevPosts: number | null;
  avgReach: number | null;
  prevAvgReach: number | null;
  saved: number | null;
  prevSaved: number | null;
  reactionsPer100: number | null;
  prevReactionsPer100: number | null;
}

/** 근거로 삼은 업종 잘된 게시물 */
export interface PlanRef {
  label: string;
  permalink: string;
  caption: string;
  /** "평소의 3.4배" */
  liftText?: string;
}

/** 다음 달에 올릴 게시물 하나 (제안 목록) */
export interface ContentPlanItem {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // "19:00"
  contentType: ContentType;
  topic: string;
  goal: string;
  reason: string;
  /** 쓴 공식 (v2). 예전 리포트에는 없을 수 있음 */
  formulaId?: string;
  formulaName?: string;
  /** 이 게시물의 주인공 메뉴(디자인·시술) */
  menu?: string;
  /** 공식 구성 순서에 가게 메뉴를 넣은 것 */
  steps?: string[];
  /** 근거 게시물 (v2) */
  refs?: PlanRef[];
  /** 예전 리포트(경쟁 가게 참고 게시물 1개) */
  ref?: PlanRef | null;
}

/** 예전 리포트와 새 리포트 모두에서 근거 게시물 목록 꺼내기 */
export function refsOf(item: ContentPlanItem): PlanRef[] {
  return item.refs ?? (item.ref ? [item.ref] : []);
}

/** 화면에 보여 줄 업종 잘된 게시물 카드 */
export interface HitCard {
  id: string;
  source: "benchmark" | "hashtag";
  ownerLabel: string;
  contentType: ContentType;
  title: string;
  topicLabel: string;
  permalink: string;
  timestamp: string;
  reactions: number;
  liftText: string;
  per100: number | null;
}

export interface ReelScene {
  time: string; // "0~2초"
  scene: string;
  subtitle: string;
}

/** 제안 목록 하나로 만든 실제 게시물 초안 */
export interface ContentDraft {
  itemId: string;
  source: "ai" | "rule";
  createdAt: string;
  firstLine: string;
  caption: string;
  hashtags: string[];
  shotList: string[];
  reelScript: ReelScene[] | null;
  slides: string[] | null;
  copyNote: string;
}

export interface MonthlyReportData {
  month: string; // 리포트가 다루는 달 YYYY-MM
  planMonth: string; // 제안 목록이 다루는 다음 달
  headline: string;
  subline: string;
  rank: number | null; // 경쟁 가게 포함 팔로워 증가율 순위
  summary: MonthlySummary;
  growthEvents: GrowthEvent[];
  /** 그 달 우리 가게 팔로워 수 (날짜별) */
  followerSeries: { date: string; followers: number }[];
  rows: MonthlyAccountRow[];
  myTypes: BarStat[];
  mySlots: BarStat[];
  myTopPosts: MonthlyPostCard[];
  competitorTopPosts: MonthlyPostCard[];
  findings: string[];
  plan: ContentPlanItem[];
  planSource: "ai" | "rule";
  drafts: Record<string, ContentDraft>;
  /** v2: 같은 업종 잘된 게시물 (보여 주기용 상위 몇 개) */
  hits?: HitCard[];
  hitsTotal?: number;
  /** v2: 이번 달 쓴 업종 공식 */
  formulas?: Formula[];
  /** v2: 계획을 만들 때 쓴 사장님 입력 */
  usedProfile?: boolean;
  usedInput?: MonthlyInput | null;
}

export interface MonthlyReport {
  month: string;
  generatedAt: string;
  data: MonthlyReportData;
}

export interface MonthlyReportSummary {
  month: string;
  generatedAt: string;
  headline: string;
}
