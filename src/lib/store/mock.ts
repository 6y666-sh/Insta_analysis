import type { Account, Benchmark, BenchmarkStrategy, Category, Competitor, DailySnapshot, MyPost, Post, Profile, ReportSummary, WeeklyReport } from "../types";
import type { LoginInput, Store } from "./types";
import type { MonthlyReport, MonthlyReportSummary } from "../monthly/types";
import { generateAccount, withMockInsights } from "../mock/generate";
import type { MonthlyInput, StoreProfile } from "../profile/types";
import type { WeeklyPlan } from "../weekly/types";
import type { Design } from "../design/model";
import type { HashtagPost, HashtagSource } from "../hashtags";
import type { FormulaSet } from "../formulas";
import type { Payment, Subscription } from "../billing/plans";

export const DEMO_ACCOUNT_ID = "demo";

interface CompetitorRow extends Competitor {
  accountId: string;
}

interface MockDb {
  accounts: Map<string, Account>;
  competitors: Map<string, CompetitorRow>;
  competitorSnapshots: Map<string, Map<string, DailySnapshot>>;
  competitorPosts: Map<string, Map<string, Post>>;
  mySnapshots: Map<string, Map<string, DailySnapshot>>;
  myPosts: Map<string, Map<string, MyPost>>;
  reports: Map<string, Map<string, WeeklyReport>>;
  benchmarks: Map<string, Benchmark>;
  benchmarkSnapshots: Map<string, Map<string, DailySnapshot>>;
  benchmarkPosts: Map<string, Map<string, Post>>;
  strategies: Map<string, BenchmarkStrategy>;
  monthlyReports: Map<string, Map<string, MonthlyReport>>;
  profiles: Map<string, StoreProfile>;
  monthlyInputs: Map<string, MonthlyInput>;
  hashtagSources: Map<string, HashtagSource>;
  hashtagPosts: Map<string, HashtagPost>;
  hashtagUsage: { igUserId: string; tag: string; at: string }[];
  formulaSets: Map<string, FormulaSet>;
  appSettings: Map<string, unknown>;
  subscriptions: Map<string, Subscription>;
  payments: Map<string, Payment>;
  usage: Map<string, number>;
  weeklyPlans: Map<string, WeeklyPlan>;
  designs: Map<string, Design>;
  photos: Map<string, { accountId: string; mime: string; bytes: Uint8Array }>;
  seq: number;
}

const DEMO_COMPETITORS = [
  { username: "dongne_coffee_lab", name: "동네커피연구소", postsPerWeek: 5, baseFollowers: 4200, mix: [0.3, 0.5, 0.2] as [number, number, number] },
  { username: "sunday_roastery", name: "선데이 로스터리", postsPerWeek: 3, baseFollowers: 2600, mix: [0.6, 0.15, 0.25] as [number, number, number] },
  { username: "mangwon_dessert_bar", name: "망원 디저트바", postsPerWeek: 4, baseFollowers: 3100, mix: [0.35, 0.3, 0.35] as [number, number, number] },
];

function toMap<T>(items: T[], key: (t: T) => string): Map<string, T> {
  return new Map(items.map((i) => [key(i), i]));
}

function seed(): MockDb {
  const now = new Date();
  const db: MockDb = {
    accounts: new Map(),
    competitors: new Map(),
    competitorSnapshots: new Map(),
    competitorPosts: new Map(),
    mySnapshots: new Map(),
    myPosts: new Map(),
    reports: new Map(),
    benchmarks: new Map(),
    benchmarkSnapshots: new Map(),
    benchmarkPosts: new Map(),
    strategies: new Map(),
    monthlyReports: new Map(),
    profiles: new Map(),
    monthlyInputs: new Map(),
    hashtagSources: new Map(),
    hashtagPosts: new Map(),
    hashtagUsage: [],
    formulaSets: new Map(),
    appSettings: new Map(),
    subscriptions: new Map(),
    payments: new Map(),
    usage: new Map(),
    weeklyPlans: new Map(),
    designs: new Map(),
    photos: new Map(),
    seq: 1,
  };
  const me = generateAccount("my_cafe_demo", { category: "cafe", days: 60, now, postsPerWeek: 1.5, baseFollowers: 1800, mix: [0.75, 0.1, 0.15], displayName: "우리동네 카페 (데모)" });
  db.accounts.set(DEMO_ACCOUNT_ID, {
    id: DEMO_ACCOUNT_ID,
    igUserId: me.profile.igUserId!,
    username: me.profile.username,
    name: me.profile.name,
    profilePictureUrl: null,
    category: "cafe",
    tokenExpiresAt: new Date(now.getTime() + 50 * 86400000).toISOString(),
  });
  db.mySnapshots.set(DEMO_ACCOUNT_ID, toMap(me.snapshots, (s) => s.date));
  db.myPosts.set(DEMO_ACCOUNT_ID, toMap(withMockInsights(me.posts, me.profile.followersCount), (p) => p.id));

  for (const [i, c] of DEMO_COMPETITORS.entries()) {
    const data = generateAccount(c.username, { category: "cafe", days: 60, now, postsPerWeek: c.postsPerWeek, baseFollowers: c.baseFollowers, mix: c.mix, displayName: c.name });
    const id = `c${db.seq++}`;
    db.competitors.set(id, {
      id,
      accountId: DEMO_ACCOUNT_ID,
      username: c.username,
      name: c.name,
      profilePictureUrl: null,
      colorSlot: i + 1,
      status: "active",
      statusMessage: null,
      createdAt: new Date(now.getTime() - 60 * 86400000).toISOString(),
    });
    db.competitorSnapshots.set(id, toMap(data.snapshots, (s) => s.date));
    db.competitorPosts.set(id, toMap(data.posts, (p) => p.id));
  }
  seedBenchmarks(db, now);
  seedHashtags(db, now);
  db.profiles.set(DEMO_ACCOUNT_ID, DEMO_PROFILE);
  return db;
}

/** 체험 모드 데모 가게 정보 (사장님이 가입 때 넣는 값의 예시) */
const DEMO_PROFILE: StoreProfile = {
  storeName: "우리동네 카페",
  area: "망원동",
  menus: [
    { name: "소금빵", price: "3,800원" },
    { name: "아인슈페너", price: "6,000원" },
    { name: "딸기 라떼", price: "6,500원" },
  ],
  tone: "warm",
  emoji: "many",
  canShoot: { kitchen: true, customers: true, ownerFace: false, video: true },
  shootsPerMonth: 4,
  bannedWords: [],
  updatedAt: new Date(0).toISOString(),
};

/** 체험 모드용 해시태그 인기 게시물 (가상) */
const DEMO_HASHTAGS: Record<Category, string[]> = {
  cafe: ["카페신메뉴", "디저트카페", "동네카페"],
  nail: ["네일아트", "겨울네일", "젤네일"],
  beauty: ["속눈썹펌", "피부관리", "헤어스타그램"],
};

function seedHashtags(db: MockDb, now: Date) {
  for (const category of Object.keys(DEMO_HASHTAGS) as Category[]) {
    for (const tag of DEMO_HASHTAGS[category]) {
      const id = `h${db.seq++}`;
      db.hashtagSources.set(id, { id, category, tag, active: true });
      const data = generateAccount(`hashtag_${tag}`, { category, days: 30, now, postsPerWeek: 7, baseFollowers: 15000, mix: [0.25, 0.45, 0.3] });
      for (const p of data.posts) {
        db.hashtagPosts.set(`${id}|${p.id}`, {
          id: p.id,
          sourceId: id,
          category,
          tag,
          caption: p.caption,
          contentType: p.contentType,
          likeCount: p.likeCount,
          commentsCount: p.commentsCount,
          permalink: `https://www.instagram.com/explore/tags/${encodeURIComponent(tag)}/`,
          timestamp: p.timestamp,
        });
      }
    }
  }
}

/**
 * 체험 모드용 예시 추천 계정. 실제 계정이 아니라는 것이 아이디·이름에 드러나게 합니다.
 * 실제 서비스에서는 운영자가 benchmarks 테이블에 직접 골라 넣습니다.
 */
const BENCHMARK_CATEGORY_LABEL: Record<Category, string> = { cafe: "카페", nail: "네일", beauty: "뷰티" };

function seedBenchmarks(db: MockDb, now: Date) {
  const categories: Category[] = ["cafe", "nail", "beauty"];
  const mixes: [number, number, number][] = [
    [0.2, 0.6, 0.2],
    [0.3, 0.45, 0.25],
    [0.25, 0.35, 0.4],
    [0.4, 0.4, 0.2],
  ];
  for (const category of categories) {
    for (let i = 0; i < 4; i++) {
      const username = `example_${category}_${i + 1}`;
      const name = `예시 ${BENCHMARK_CATEGORY_LABEL[category]} 계정 ${i + 1} (가상)`;
      const data = generateAccount(username, {
        category,
        days: 60,
        now,
        postsPerWeek: 4 + (i % 3),
        // 인기 가게 숨기기 필터를 체험할 수 있게 규모를 넓게 (6천 ~ 7만 명)
        baseFollowers: [6000, 18000, 32000, 70000][i],
        mix: mixes[i],
        displayName: name,
      });
      const id = `b${db.seq++}`;
      db.benchmarks.set(id, { id, category, username, name, note: "체험 모드용 가상 계정이에요", status: "active", statusMessage: null });
      db.benchmarkSnapshots.set(id, toMap(data.snapshots, (s) => s.date));
      db.benchmarkPosts.set(id, toMap(data.posts, (p) => p.id));
    }
  }
}

// 개발 서버 핫 리로드에도 데이터가 유지되도록 전역에 보관
const g = globalThis as unknown as { __insta_mock_db?: MockDb };
function db(): MockDb {
  if (!g.__insta_mock_db) g.__insta_mock_db = seed();
  return g.__insta_mock_db;
}

/** 테스트용: 목업 DB 초기화 */
export function resetMockDb() {
  g.__insta_mock_db = undefined;
}

function stripAccount({ accountId: _a, ...c }: CompetitorRow): Competitor {
  return c;
}

export class MockStore implements Store {
  async getAccount(accountId: string) {
    return db().accounts.get(accountId) ?? null;
  }
  async upsertAccountFromLogin(input: LoginInput): Promise<Account> {
    const acc = { ...db().accounts.get(DEMO_ACCOUNT_ID)!, username: input.username };
    return acc;
  }
  async updateCategory(accountId: string, category: Category) {
    const a = db().accounts.get(accountId);
    if (a) a.category = category;
  }
  async deleteAccount() {
    resetMockDb();
  }
  async deleteAccountByFbUserId() {
    resetMockDb();
  }
  async getAccessToken() {
    return "mock-token";
  }
  async ping() {}
  async listAccountIds() {
    return [...db().accounts.keys()];
  }
  async listCompetitors(accountId: string) {
    return [...db().competitors.values()].filter((c) => c.accountId === accountId).map(stripAccount);
  }
  async addCompetitor(accountId: string, profile: Profile, colorSlot: number): Promise<Competitor> {
    const id = `c${db().seq++}`;
    const row: CompetitorRow = {
      id,
      accountId,
      username: profile.username,
      name: profile.name,
      profilePictureUrl: profile.profilePictureUrl,
      colorSlot,
      status: "active",
      statusMessage: null,
      createdAt: new Date().toISOString(),
    };
    db().competitors.set(id, row);
    return stripAccount(row);
  }
  async removeCompetitor(accountId: string, competitorId: string) {
    const c = db().competitors.get(competitorId);
    if (c && c.accountId === accountId) {
      db().competitors.delete(competitorId);
      db().competitorSnapshots.delete(competitorId);
      db().competitorPosts.delete(competitorId);
    }
  }
  async setCompetitorStatus(competitorId: string, status: Competitor["status"], message: string | null) {
    const c = db().competitors.get(competitorId);
    if (c) {
      c.status = status;
      c.statusMessage = message;
    }
  }
  async saveCompetitorData(competitorId: string, date: string, profile: Profile, posts: Post[]) {
    const row = db().competitors.get(competitorId);
    if (row) row.refreshedAt = new Date().toISOString();
    const snaps = db().competitorSnapshots.get(competitorId) ?? new Map();
    snaps.set(date, { date, followersCount: profile.followersCount, mediaCount: profile.mediaCount });
    db().competitorSnapshots.set(competitorId, snaps);
    const map = db().competitorPosts.get(competitorId) ?? new Map();
    for (const p of posts) map.set(p.id, p);
    db().competitorPosts.set(competitorId, map);
  }
  async getCompetitorSnapshots(competitorId: string, sinceDay: string) {
    return [...(db().competitorSnapshots.get(competitorId)?.values() ?? [])].filter((s) => s.date >= sinceDay).sort((a, b) => a.date.localeCompare(b.date));
  }
  async getCompetitorPosts(competitorId: string, sinceIso: string) {
    return [...(db().competitorPosts.get(competitorId)?.values() ?? [])].filter((p) => p.timestamp >= sinceIso).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }
  async saveMyData(accountId: string, date: string, profile: Profile, posts: MyPost[]) {
    const snaps = db().mySnapshots.get(accountId) ?? new Map();
    snaps.set(date, { date, followersCount: profile.followersCount, mediaCount: profile.mediaCount });
    db().mySnapshots.set(accountId, snaps);
    const map = db().myPosts.get(accountId) ?? new Map();
    for (const p of posts) map.set(p.id, p);
    db().myPosts.set(accountId, map);
  }
  async getMySnapshots(accountId: string, sinceDay: string) {
    return [...(db().mySnapshots.get(accountId)?.values() ?? [])].filter((s) => s.date >= sinceDay).sort((a, b) => a.date.localeCompare(b.date));
  }
  async getMyPosts(accountId: string, sinceIso: string) {
    return [...(db().myPosts.get(accountId)?.values() ?? [])].filter((p) => p.timestamp >= sinceIso).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }
  async listBenchmarks(category?: Category) {
    return [...db().benchmarks.values()].filter((b) => !category || b.category === category);
  }
  async setBenchmarkStatus(benchmarkId: string, status: Benchmark["status"], message: string | null) {
    const b = db().benchmarks.get(benchmarkId);
    if (b) {
      b.status = status;
      b.statusMessage = message;
    }
  }
  async saveBenchmarkData(benchmarkId: string, date: string, profile: Profile, posts: Post[]) {
    const bm = db().benchmarks.get(benchmarkId);
    if (bm) bm.refreshedAt = new Date().toISOString();
    const snaps = db().benchmarkSnapshots.get(benchmarkId) ?? new Map();
    snaps.set(date, { date, followersCount: profile.followersCount, mediaCount: profile.mediaCount });
    db().benchmarkSnapshots.set(benchmarkId, snaps);
    const map = db().benchmarkPosts.get(benchmarkId) ?? new Map();
    for (const p of posts) map.set(p.id, p);
    db().benchmarkPosts.set(benchmarkId, map);
  }
  async getBenchmarkSnapshots(benchmarkId: string, sinceDay: string) {
    return [...(db().benchmarkSnapshots.get(benchmarkId)?.values() ?? [])].filter((s) => s.date >= sinceDay).sort((a, b) => a.date.localeCompare(b.date));
  }
  async getBenchmarkPosts(benchmarkId: string, sinceIso: string) {
    return [...(db().benchmarkPosts.get(benchmarkId)?.values() ?? [])].filter((p) => p.timestamp >= sinceIso).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }
  async getStrategy(accountId: string, weekStart: string, category: Category) {
    return db().strategies.get(`${accountId}|${weekStart}|${category}`) ?? null;
  }
  async saveStrategy(accountId: string, strategy: BenchmarkStrategy) {
    db().strategies.set(`${accountId}|${strategy.weekStart}|${strategy.category}`, strategy);
  }

  async listReports(accountId: string): Promise<ReportSummary[]> {
    return [...(db().reports.get(accountId)?.values() ?? [])]
      .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
      .map((r) => ({ weekStart: r.weekStart, generatedAt: r.generatedAt, headline: r.data.headline }));
  }
  async getReport(accountId: string, weekStart: string) {
    return db().reports.get(accountId)?.get(weekStart) ?? null;
  }
  async saveReport(accountId: string, report: WeeklyReport) {
    const map = db().reports.get(accountId) ?? new Map();
    map.set(report.weekStart, report);
    db().reports.set(accountId, map);
  }

  async listMonthlyReports(accountId: string): Promise<MonthlyReportSummary[]> {
    return [...(db().monthlyReports.get(accountId)?.values() ?? [])]
      .sort((a, b) => b.month.localeCompare(a.month))
      .map((r) => ({ month: r.month, generatedAt: r.generatedAt, headline: r.data.headline }));
  }
  async getMonthlyReport(accountId: string, month: string) {
    return db().monthlyReports.get(accountId)?.get(month) ?? null;
  }
  async saveMonthlyReport(accountId: string, report: MonthlyReport) {
    const map = db().monthlyReports.get(accountId) ?? new Map();
    map.set(report.month, report);
    db().monthlyReports.set(accountId, map);
  }

  async getStoreProfile(accountId: string) {
    return db().profiles.get(accountId) ?? null;
  }
  async saveStoreProfile(accountId: string, profile: StoreProfile) {
    db().profiles.set(accountId, profile);
  }
  async getMonthlyInput(accountId: string, month: string) {
    return db().monthlyInputs.get(`${accountId}|${month}`) ?? null;
  }
  async saveMonthlyInput(accountId: string, input: MonthlyInput) {
    db().monthlyInputs.set(`${accountId}|${input.month}`, input);
  }

  async listHashtagSources(category?: Category) {
    return [...db().hashtagSources.values()].filter((h) => h.active && (!category || h.category === category));
  }
  async saveHashtagPosts(posts: HashtagPost[]) {
    for (const p of posts) db().hashtagPosts.set(`${p.sourceId}|${p.id}`, p);
  }
  async getHashtagPosts(category: Category, sinceIso: string) {
    return [...db().hashtagPosts.values()].filter((p) => p.category === category && p.timestamp >= sinceIso);
  }
  async getHashtagUsage(igUserId: string, sinceIso: string) {
    return [...new Set(db().hashtagUsage.filter((u) => u.igUserId === igUserId && u.at >= sinceIso).map((u) => u.tag))];
  }
  async recordHashtagUsage(igUserId: string, tag: string) {
    db().hashtagUsage.push({ igUserId, tag, at: new Date().toISOString() });
  }

  async getFormulaSet(category: Category, weekStart: string) {
    return db().formulaSets.get(`${category}|${weekStart}`) ?? null;
  }
  async saveFormulaSet(set: FormulaSet) {
    db().formulaSets.set(`${set.category}|${set.weekStart}`, set);
  }

  async getAppSetting(key: string) {
    return db().appSettings.get(key) ?? null;
  }
  async saveAppSetting(key: string, value: unknown) {
    db().appSettings.set(key, value);
  }

  async getSubscription(accountId: string) {
    return structuredClone(db().subscriptions.get(accountId) ?? null);
  }
  async saveSubscription(sub: Subscription) {
    db().subscriptions.set(sub.accountId, structuredClone(sub));
  }
  async listDueSubscriptions(nowIso: string) {
    const now = new Date(nowIso).getTime();
    return [...db().subscriptions.values()].filter((s) => (s.status === "active" || s.status === "past_due") && new Date(s.nextChargeAt).getTime() <= now).map((s) => structuredClone(s));
  }
  async savePayment(payment: Payment) {
    db().payments.set(payment.orderId, structuredClone(payment));
  }
  async listPayments(accountId: string, limit: number) {
    return [...db().payments.values()]
      .filter((p) => p.accountId === accountId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map((p) => structuredClone(p));
  }
  async getUsage(accountId: string, month: string, kind: string) {
    return db().usage.get(`${accountId}|${month}|${kind}`) ?? 0;
  }
  async addUsage(accountId: string, month: string, kind: string, by: number) {
    const key = `${accountId}|${month}|${kind}`;
    const next = (db().usage.get(key) ?? 0) + by;
    db().usage.set(key, next);
    return next;
  }

  async getWeeklyPlan(accountId: string, weekStart: string) {
    return structuredClone(db().weeklyPlans.get(`${accountId}|${weekStart}`) ?? null);
  }
  async listWeeklyPlans(accountId: string, limit: number) {
    return [...db().weeklyPlans.entries()]
      .filter(([k]) => k.startsWith(`${accountId}|`))
      .map(([, v]) => structuredClone(v))
      .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
      .slice(0, limit);
  }
  async saveWeeklyPlan(accountId: string, plan: WeeklyPlan) {
    db().weeklyPlans.set(`${accountId}|${plan.weekStart}`, structuredClone(plan));
  }
  async getDesign(accountId: string, recId: string) {
    return structuredClone(db().designs.get(`${accountId}|${recId}`) ?? null);
  }
  async saveDesign(accountId: string, design: Design) {
    db().designs.set(`${accountId}|${design.recId}`, structuredClone(design));
  }
  async deleteDesign(accountId: string, recId: string) {
    db().designs.delete(`${accountId}|${recId}`);
  }
  async savePhoto(accountId: string, photo: { mime: string; bytes: Uint8Array }) {
    const id = `ph${db().seq++}${Math.random().toString(36).slice(2, 8)}`;
    db().photos.set(id, { accountId, ...photo });
    return { id };
  }
  async getPhoto(accountId: string, photoId: string) {
    const p = db().photos.get(photoId);
    return p && p.accountId === accountId ? { mime: p.mime, bytes: p.bytes } : null;
  }
  /** 체험 모드는 실제로 올리지 않으니(dry run) 주소 모양만 만들어요 */
  async savePublishImage(accountId: string, bytes: Uint8Array) {
    const id = `pub${db().seq++}${Math.random().toString(36).slice(2, 8)}`;
    db().photos.set(id, { accountId, mime: "image/jpeg", bytes });
    return { url: `https://example.invalid/mock-publish/${id}.jpg` };
  }
}
