import type { MonthlyReport, MonthlyReportSummary } from "../monthly/types";
import type { MonthlyInput, StoreProfile } from "../profile/types";
import type { HashtagPost, HashtagSource } from "../hashtags";
import type { FormulaSet } from "../formulas";
import type { WeeklyPlan } from "../weekly/types";
import type { Design } from "../design/model";
import type { Payment, Subscription } from "../billing/plans";
import type { Account, Benchmark, BenchmarkStrategy, Category, Competitor, DailySnapshot, MyPost, Post, Profile, ReportSummary, WeeklyReport } from "../types";

export interface LoginInput {
  igUserId: string;
  username: string;
  name: string | null;
  profilePictureUrl: string | null;
  fbPageId: string;
  /** 앱 범위 Facebook 사용자 ID — 데이터 삭제 콜백에서 계정을 찾을 때 사용 */
  fbUserId: string;
  accessToken: string;
  tokenExpiresAt: string | null;
}

/** 저장소 추상화 — 목업(메모리)과 Supabase 구현이 같은 인터페이스를 씁니다 */
export interface Store {
  /** 데이터베이스가 답하는지 확인 (못 쓰면 던져요) */
  ping(): Promise<void>;
  getAccount(accountId: string): Promise<Account | null>;
  upsertAccountFromLogin(input: LoginInput): Promise<Account>;
  updateCategory(accountId: string, category: Category): Promise<void>;
  deleteAccount(accountId: string): Promise<void>;
  deleteAccountByFbUserId(fbUserId: string): Promise<void>;
  getAccessToken(accountId: string): Promise<string | null>;
  listAccountIds(): Promise<string[]>;

  listCompetitors(accountId: string): Promise<Competitor[]>;
  addCompetitor(accountId: string, profile: Profile, colorSlot: number): Promise<Competitor>;
  removeCompetitor(accountId: string, competitorId: string): Promise<void>;
  setCompetitorStatus(competitorId: string, status: Competitor["status"], message: string | null): Promise<void>;

  saveCompetitorData(competitorId: string, date: string, profile: Profile, posts: Post[]): Promise<void>;
  getCompetitorSnapshots(competitorId: string, sinceDay: string): Promise<DailySnapshot[]>;
  getCompetitorPosts(competitorId: string, sinceIso: string): Promise<Post[]>;

  saveMyData(accountId: string, date: string, profile: Profile, posts: MyPost[]): Promise<void>;
  getMySnapshots(accountId: string, sinceDay: string): Promise<DailySnapshot[]>;
  getMyPosts(accountId: string, sinceIso: string): Promise<MyPost[]>;

  // 업종별 추천 계정 (모든 사장님이 함께 보는 공용 데이터)
  listBenchmarks(category?: Category): Promise<Benchmark[]>;
  setBenchmarkStatus(benchmarkId: string, status: Benchmark["status"], message: string | null): Promise<void>;
  saveBenchmarkData(benchmarkId: string, date: string, profile: Profile, posts: Post[]): Promise<void>;
  getBenchmarkSnapshots(benchmarkId: string, sinceDay: string): Promise<DailySnapshot[]>;
  getBenchmarkPosts(benchmarkId: string, sinceIso: string): Promise<Post[]>;
  getStrategy(accountId: string, weekStart: string, category: Category): Promise<BenchmarkStrategy | null>;
  saveStrategy(accountId: string, strategy: BenchmarkStrategy): Promise<void>;

  listReports(accountId: string): Promise<ReportSummary[]>;
  getReport(accountId: string, weekStart: string): Promise<WeeklyReport | null>;
  saveReport(accountId: string, report: WeeklyReport): Promise<void>;

  // 월간 리포트 (분석 + 다음 달 제안 목록 + 만들어 둔 게시물 초안)
  listMonthlyReports(accountId: string): Promise<MonthlyReportSummary[]>;
  getMonthlyReport(accountId: string, month: string): Promise<MonthlyReport | null>;
  saveMonthlyReport(accountId: string, report: MonthlyReport): Promise<void>;

  // 사장님이 직접 넣는 가게 정보 / 이번 달 정보
  getStoreProfile(accountId: string): Promise<StoreProfile | null>;
  saveStoreProfile(accountId: string, profile: StoreProfile): Promise<void>;
  getMonthlyInput(accountId: string, month: string): Promise<MonthlyInput | null>;
  saveMonthlyInput(accountId: string, input: MonthlyInput): Promise<void>;

  // 업종 해시태그 인기 게시물 (공용)
  listHashtagSources(category?: Category): Promise<HashtagSource[]>;
  saveHashtagPosts(posts: HashtagPost[]): Promise<void>;
  getHashtagPosts(category: Category, sinceIso: string): Promise<HashtagPost[]>;
  /** 최근 검색한 해시태그 (7일 30개 한도 계산용) */
  getHashtagUsage(igUserId: string, sinceIso: string): Promise<string[]>;
  recordHashtagUsage(igUserId: string, tag: string): Promise<void>;

  // 업종별 이번 주 공식 (공용, 주 1번)
  getFormulaSet(category: Category, weekStart: string): Promise<FormulaSet | null>;
  saveFormulaSet(set: FormulaSet): Promise<void>;

  // 매주 추천 (이번 주 뜨는 종류 + 추천 3개 + 초안)
  getWeeklyPlan(accountId: string, weekStart: string): Promise<WeeklyPlan | null>;
  /** 최근 것부터 */
  listWeeklyPlans(accountId: string, limit: number): Promise<WeeklyPlan[]>;
  saveWeeklyPlan(accountId: string, plan: WeeklyPlan): Promise<void>;

  // 완성본 (글·사진·위치 데이터, 다시 열어 고칠 수 있음)
  getDesign(accountId: string, recId: string): Promise<Design | null>;
  saveDesign(accountId: string, design: Design): Promise<void>;
  deleteDesign(accountId: string, recId: string): Promise<void>;

  // 사장님이 올린 사진 (본인만 볼 수 있음)
  savePhoto(accountId: string, photo: { mime: string; bytes: Uint8Array }): Promise<{ id: string }>;
  getPhoto(accountId: string, photoId: string): Promise<{ mime: string; bytes: Uint8Array } | null>;

  // 예약 발행할 완성 이미지(JPEG). 인스타 서버가 가져갈 수 있게 기한이 있는 주소를 돌려줘요
  savePublishImage(accountId: string, bytes: Uint8Array, expiresInSec: number): Promise<{ url: string }>;

  // 서비스 전체 설정 (예: 기능별 AI 모델). 값이 없으면 null
  getAppSetting(key: string): Promise<unknown>;
  saveAppSetting(key: string, value: unknown): Promise<void>;

  // 월 구독 결제
  getSubscription(accountId: string): Promise<Subscription | null>;
  saveSubscription(sub: Subscription): Promise<void>;
  /** 결제일이 된 구독 (active·past_due) */
  listDueSubscriptions(nowIso: string): Promise<Subscription[]>;
  /** orderId 기준으로 넣거나 고쳐요 */
  savePayment(payment: Payment): Promise<void>;
  /** 최근 것부터 */
  listPayments(accountId: string, limit: number): Promise<Payment[]>;
  getUsage(accountId: string, month: string, kind: string): Promise<number>;
  /** 사용량을 by만큼 올리고 올린 뒤 값을 돌려줘요 */
  addUsage(accountId: string, month: string, kind: string, by: number): Promise<number>;
}
