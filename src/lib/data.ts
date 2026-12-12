import type { Account, Competitor, DailySnapshot, MyPost, Post } from "./types";
import { getStore } from "./store";
import { addDays, kstDate } from "./dates";
import { latestFollowers } from "./analytics";

export interface CompetitorData {
  competitor: Competitor;
  snapshots: DailySnapshot[];
  posts: Post[];
  followers: number;
}

export interface AccountData {
  account: Account;
  me: { snapshots: DailySnapshot[]; posts: MyPost[]; followers: number };
  competitors: CompetitorData[];
  followersByOwner: Record<string, number>;
}

/** 화면·리포트 계산에 필요한 데이터를 한 번에 불러옵니다 (기준일로부터 days일) */
export async function loadAccountData(account: Account, days: number, until: Date = new Date()): Promise<AccountData> {
  const store = getStore();
  const sinceDay = addDays(kstDate(until), -days);
  const sinceIso = new Date(until.getTime() - days * 86400000).toISOString();
  const [mySnapshots, myPosts, competitors] = await Promise.all([
    store.getMySnapshots(account.id, sinceDay),
    store.getMyPosts(account.id, sinceIso),
    store.listCompetitors(account.id),
  ]);
  const compData = await Promise.all(
    competitors.map(async (c) => {
      const [snapshots, posts] = await Promise.all([store.getCompetitorSnapshots(c.id, sinceDay), store.getCompetitorPosts(c.id, sinceIso)]);
      return { competitor: c, snapshots, posts, followers: latestFollowers(snapshots) };
    }),
  );
  const myFollowers = latestFollowers(mySnapshots);
  const followersByOwner: Record<string, number> = { [account.username]: myFollowers };
  for (const c of compData) followersByOwner[c.competitor.username] = c.followers;
  return { account, me: { snapshots: mySnapshots, posts: myPosts, followers: myFollowers }, competitors: compData, followersByOwner };
}

export interface CompetitorDetail {
  competitor: Competitor;
  snapshots: DailySnapshot[];
  /** 최근 게시물 최대 100개 (처음 등록 때 가져온 것 + 매일 수집) */
  posts: Post[];
  followers: number;
  me: { posts: Post[]; followers: number; snapshots: DailySnapshot[] };
}

/** 분석할 계정 하나의 상세 분석용 데이터. 내 계정 것이 아니면 null */
export async function loadCompetitorDetail(account: Account, competitorId: string, now: Date = new Date()): Promise<CompetitorDetail | null> {
  const store = getStore();
  const competitor = (await store.listCompetitors(account.id)).find((c) => c.id === competitorId);
  if (!competitor) return null;
  const sinceDay = addDays(kstDate(now), -90);
  const sinceIso = new Date(now.getTime() - 365 * 86400000).toISOString();
  const [snapshots, posts, mySnapshots, myPosts] = await Promise.all([
    store.getCompetitorSnapshots(competitor.id, sinceDay),
    store.getCompetitorPosts(competitor.id, sinceIso),
    store.getMySnapshots(account.id, sinceDay),
    store.getMyPosts(account.id, sinceIso),
  ]);
  const latest = (ps: Post[]) => [...ps].sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 100);
  return {
    competitor,
    snapshots,
    posts: latest(posts),
    followers: latestFollowers(snapshots),
    me: { posts: latest(myPosts), followers: latestFollowers(mySnapshots), snapshots: mySnapshots },
  };
}
