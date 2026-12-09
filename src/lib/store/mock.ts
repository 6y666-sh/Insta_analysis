import type { Account, Category, Competitor, DailySnapshot, MyPost, Post, Profile, ReportSummary, WeeklyReport } from "../types";
import type { LoginInput, Store } from "./types";
import { generateAccount, withMockInsights } from "../mock/generate";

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
  return db;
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
}
