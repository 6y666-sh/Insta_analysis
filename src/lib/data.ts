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
