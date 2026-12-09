import type { ContentType } from "../types";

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

/** 다음 달에 올릴 게시물 하나 (제안 목록) */
export interface ContentPlanItem {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // "19:00"
  contentType: ContentType;
  topic: string;
  goal: string;
  reason: string;
  ref: { label: string; permalink: string; caption: string } | null;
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
