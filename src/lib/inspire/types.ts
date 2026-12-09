import type { ContentType } from "../types";

export type HookStyle = "question" | "event" | "new" | "limited" | "emoji" | "plain";

/** 게시물에서 뽑아낸 "왜 반응이 좋았는지" 판단 재료 */
export interface PostFeatures {
  contentType: ContentType;
  dow: string;
  hour: number;
  timeSlot: string;
  firstLine: string;
  hookStyle: HookStyle;
  captionLength: number;
  hashtags: string[];
  hasCallToAction: boolean;
  engagementRate: number;
  accountAvgRate: number | null;
  /** 같은 가게 평균 대비 몇 배 반응이 좋았는지 */
  liftVsAccount: number | null;
  likes: number;
  comments: number;
  commentShare: number;
}

export interface InspireFactor {
  label: string;
  detail: string;
}

export interface InspireIdea {
  title: string;
  contentType: ContentType;
  postingTime: string;
  shotList: string[];
  captionDraft: string;
  hashtags: string[];
}

export interface InspireResult {
  source: "ai" | "rule";
  summary: string;
  factors: InspireFactor[];
  idea: InspireIdea;
  /** 그대로 가져오면 안 되는 원본의 고유 요소 */
  avoid: string[];
  copyCheck: { passed: boolean; note: string };
}
