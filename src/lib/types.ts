export type ContentType = "photo" | "reels" | "carousel";
export type Category = "cafe" | "nail" | "beauty";

export const CATEGORY_LABEL: Record<Category, string> = {
  cafe: "카페",
  nail: "네일",
  beauty: "뷰티(속눈썹·헤어·피부)",
};

export const CONTENT_TYPE_LABEL: Record<ContentType, string> = {
  photo: "사진 1장",
  reels: "릴스",
  carousel: "카드뉴스",
};

/** Business Discovery 또는 내 계정 조회로 얻는 프로필 */
export interface Profile {
  igUserId: string | null;
  username: string;
  name: string | null;
  profilePictureUrl: string | null;
  followersCount: number;
  mediaCount: number;
}

/** 공개 게시물 (경쟁 가게·내 가게 공통) */
export interface Post {
  id: string;
  ownerUsername: string;
  caption: string;
  timestamp: string; // ISO
  contentType: ContentType;
  likeCount: number;
  commentsCount: number;
  viewCount: number | null;
  permalink: string;
  /** 썸네일 이미지 주소 (분석할 계정 게시물만 저장, 없으면 null) */
  imageUrl?: string | null;
}

/** 내 게시물 + 인사이트 (본인 계정만 조회 가능) */
export interface MyPost extends Post {
  reach: number | null;
  views: number | null;
  saved: number | null;
  shares: number | null;
}

export interface DailySnapshot {
  date: string; // YYYY-MM-DD (KST)
  followersCount: number;
  mediaCount: number;
}

export interface Account {
  id: string;
  igUserId: string;
  username: string;
  name: string | null;
  profilePictureUrl: string | null;
  category: Category;
  tokenExpiresAt: string | null;
}

export interface Competitor {
  id: string;
  username: string;
  name: string | null;
  profilePictureUrl: string | null;
  /** 색 슬롯(1~10). 등록 때 비어 있는 가장 작은 번호를 받아, 다른 가게를 지워도 색이 바뀌지 않습니다 */
  colorSlot: number;
  status: "active" | "unavailable";
  statusMessage: string | null;
  createdAt: string;
  /** 마지막으로 인스타그램에서 숫자를 새로 가져온 시각 (없으면 null) */
  refreshedAt?: string | null;
}

export interface Suggestion {
  title: string;
  contentType: ContentType;
  postingTime: string;
  captionDraft: string;
  hashtags: string[];
  photoTip: string;
  reason: string;
}

export interface ReportAccountRow {
  username: string;
  name: string | null;
  isMe: boolean;
  colorSlot: number; // 내 가게 0, 분석할 계정 1~10
  postsThisWeek: number;
  postsLastWeek: number;
  followersStart: number | null;
  followersEnd: number | null;
  followerDelta: number | null;
  avgEngagementRate: number | null; // 0.034 = 3.4%
}

export interface WeeklyReportData {
  headline: string;
  rows: ReportAccountRow[];
  bestCompetitorPost: (Post & { engagementRate: number }) | null;
  myBestPost: MyPost | null;
  suggestions: Suggestion[];
  suggestionSource: "ai" | "rule";
}

export interface WeeklyReport {
  weekStart: string; // 리포트가 다루는 주의 월요일 (KST, YYYY-MM-DD)
  generatedAt: string;
  data: WeeklyReportData;
}

export interface ReportSummary {
  weekStart: string;
  generatedAt: string;
  headline: string;
}

/** 업종별 추천(벤치마크) 계정 — 운영자가 직접 골라 넣는 목록 */
export interface Benchmark {
  id: string;
  category: Category;
  username: string;
  name: string | null;
  /** 운영자가 적어 두는 추천 이유 */
  note: string | null;
  status: "active" | "unavailable";
  statusMessage: string | null;
  /** 마지막으로 인스타그램에서 숫자를 새로 가져온 시각 (없으면 null) */
  refreshedAt?: string | null;
}

export interface StrategyItem {
  title: string;
  evidence: string;
  action: string;
}

export interface WeeklyPlanItem {
  day: string;
  contentType: ContentType;
  idea: string;
}

export interface BenchmarkStrategy {
  weekStart: string;
  category: Category;
  generatedAt: string;
  source: "ai" | "rule";
  summary: string;
  strategies: StrategyItem[];
  weeklyPlan: WeeklyPlanItem[];
}
