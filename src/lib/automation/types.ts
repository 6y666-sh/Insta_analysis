import type { ContentType } from "../types";

/**
 * 콘텐츠 자동화(고도화안 v3) 공용 스키마.
 * 필드 이름은 여기 한 곳에서만 정합니다. (예: 탐색 패턴 상대값 중앙값은 rel_median 하나로 통일)
 */

/** 분석에 쓰는 게시물 한 줄 (Graph API 내 게시물 + 인사이트에서 만들어요) */
export interface AutoPost {
  post_id: string;
  posted_at: string; // ISO
  type: ContentType;
  hashtags: string[]; // # 없이 소문자
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  reach: number;
  /** 게시 시점 팔로워 수 (참고용 er_followers 계산) */
  followers: number;
  /** 탐색 패턴 id (exp-007 등). 검증 게시물이면 null */
  pattern_id: string | null;
  is_exploration: boolean;
  source: PlanSource | null;
}

export type PlanSource = "verified" | "trend" | "internal" | "exploration";

export interface EnrichedPost extends AutoPost {
  /** 기본 지표: (좋아요+댓글+저장+공유)/도달 */
  er_reach: number | null;
  /** 참고용: (좋아요+댓글+저장)/팔로워 */
  er_followers: number | null;
  /** 2시간 단위 시간대 "20-22" (KST) */
  hour_bin: string;
  weekday: string; // 월~일
  week: string; // 그 주 월요일 YYYY-MM-DD (KST)
  /** 도달 100 미만이면 채택 판정에서 제외 */
  eligible: boolean;
}

export type ExplorationStatus = "running" | "promoted" | "stopped";

export interface ExplorationPattern {
  id: string;
  pattern: { type?: ContentType; hour?: string; hashtags?: string[]; topic?: string };
  source: "internal" | "trend";
  posts: number;
  rel_values: number[];
  rel_median: number | null;
  hits_over_1_2: number;
  status: ExplorationStatus;
}

export interface TrendShift {
  flag: boolean;
  /** 최근 4주 / EWMA */
  ratio: number | null;
  note: string;
}

/** 기획 AI에 넣는 인사이트 JSON. LLM은 원본 게시물을 직접 읽지 않고 이것만 봐요 */
export interface InsightsJson {
  generated_at: string;
  window: { ewma_weeks: number; half_life_weeks: number; simple_weeks: number };
  baseline_median_er: number | null;
  verified: {
    best_type: ContentType | null;
    best_hours: string[];
    top_hashtags: string[];
    er_ewma: number | null;
    er_recent4w: number | null;
    trend_shift: TrendShift;
  };
  exploration: ExplorationPattern[];
  revision_log: RevisionRule[];
  /** 이미 쓴 주제 (중복 방지용, AI에게 주기 전에 코드가 걸러요) */
  used_topics: string[];
  /** 지시문처럼 보여서 뺀 문장 수 */
  excluded_injection: number;
  /** 경쟁 가게 + 업종 인기 가게 분석 (내 데이터가 적을 때 기획 근거) */
  external?: ExternalInsights | null;
}

/** 외부 계정 분석. rel = 그 계정 평소(중앙값) 대비 몇 배 반응 */
export interface ExternalInsights {
  window_days: number;
  accounts: {
    username: string;
    kind: "competitor" | "benchmark";
    followers: number | null;
    posts: number;
    posts_per_week: number;
    /** 팔로워 100명당 게시물 1개 평균 반응(좋아요+댓글) */
    per100: number | null;
    best_type: ContentType | null;
    analyzed: boolean;
  }[];
  best_type: ContentType | null;
  type_rel: { type: ContentType; rel_median: number; count: number }[];
  best_hours: string[];
  top_hashtags: string[];
  heat: { type: string; weekday: string; hour: string; rel_median: number; count: number }[];
  /** 평소의 2배 이상 반응을 받은 게시물 */
  hits: { username: string; kind: "competitor" | "benchmark"; type: ContentType; hour: string; weekday: string; rel: number; first_line: string; permalink: string }[];
}

/** 외부 트렌드 후보 (tmr 형식) */
export type TrendStage = "early" | "spreading" | "peak" | null;
export interface TrendItem {
  name: string;
  rank: number;
  fit: number; // 0~100
  risk: { level: "low" | "mid" | "high"; label: string };
  ideas: { channel: string; title: string; detail: string }[];
  spread: { change: number | null; stage: TrendStage };
}

/** 주간 캘린더 한 칸 */
export interface PlanPost {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  type: ContentType;
  topic: string;
  hashtags: string[];
  source: PlanSource;
  pattern_id: string | null;
  basis: string;
}

export interface WeeklyCalendar {
  week: string;
  posts: PlanPost[];
}

/** 수정 기록: 필드 / 전 / 후 / 사유 */
export type EditField = "caption" | "hashtags" | "time" | "image";
export type EditReasonChoice = "사실 오류" | "톤" | "광고 같음" | "해시태그" | "시간" | "이미지" | "기타";
export interface EditRecord {
  field: EditField;
  before: string;
  after: string;
  reason: { choice: EditReasonChoice; memo: string };
  at: string;
  post_id: string;
}

/** 여러 번 반복된 수정만 규칙으로 올려 기획 프롬프트에 넣어요 */
export interface RevisionRule {
  field: EditField;
  reason: EditReasonChoice;
  count: number;
  example: { before: string; after: string; memo: string };
}
