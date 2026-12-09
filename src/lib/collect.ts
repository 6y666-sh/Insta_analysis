import type { Account, Profile, Post, MyPost } from "./types";
import { isMockMode, MAX_COMPETITORS } from "./config";
import { kstDate, addDays } from "./dates";
import { getStore } from "./store";
import { businessDiscovery, discoveryErrorMessage, fetchMyPosts, fetchMyProfile } from "./instagram/graph";
import { generateAccount, isMockPersonalAccount } from "./mock/generate";
import { nextColorSlot } from "./colors";

export class UserFacingError extends Error {}

/** "@abc", "instagram.com/abc/" 같은 입력을 아이디만 남겨 정리 */
export function normalizeUsername(input: string): string {
  let s = input.trim();
  const m = s.match(/instagram\.com\/([^/?#]+)/i);
  if (m) s = m[1];
  s = s.replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9._]{1,30}$/.test(s)) throw new UserFacingError("인스타그램 아이디 형식이 아니에요. 영문·숫자·밑줄·마침표만 쓸 수 있어요.");
  return s;
}

async function discover(account: Account, username: string): Promise<{ profile: Profile; posts: Post[] }> {
  if (isMockMode()) {
    if (isMockPersonalAccount(username)) {
      throw new UserFacingError("이 계정은 비교할 수 없어요. 비즈니스·크리에이터 계정인지, 아이디가 맞는지 확인해 주세요.");
    }
    const data = generateAccount(username, { category: account.category, days: 30, now: new Date() });
    return { profile: data.profile, posts: data.posts };
  }
  const token = await getStore().getAccessToken(account.id);
  if (!token) throw new UserFacingError("인스타 연결 정보가 없어요. 다시 연결해 주세요.");
  try {
    return await businessDiscovery(account.igUserId, token, username);
  } catch (e) {
    throw new UserFacingError(discoveryErrorMessage(e));
  }
}

/** 경쟁 가게 등록: 비즈니스 계정인지 즉시 확인하고, 오늘 지표를 첫 기록으로 저장 */
export async function addCompetitor(account: Account, rawUsername: string) {
  const store = getStore();
  const username = normalizeUsername(rawUsername);
  if (username === account.username.toLowerCase()) throw new UserFacingError("내 가게 계정은 경쟁 가게로 등록할 수 없어요.");
  const existing = await store.listCompetitors(account.id);
  if (existing.some((c) => c.username === username)) throw new UserFacingError("이미 등록한 가게예요.");
  if (existing.length >= MAX_COMPETITORS) throw new UserFacingError(`경쟁 가게는 ${MAX_COMPETITORS}곳까지 등록할 수 있어요.`);

  const { profile, posts } = await discover(account, username);
  const competitor = await store.addCompetitor(account.id, profile, nextColorSlot(existing.map((c) => c.colorSlot)));

  if (isMockMode()) {
    // 목업 모드: 그래프가 비어 보이지 않도록 지난 30일 기록을 채워 둡니다
    const data = generateAccount(username, { category: account.category, days: 30, now: new Date() });
    for (const s of data.snapshots) {
      await store.saveCompetitorData(competitor.id, s.date, { ...profile, followersCount: s.followersCount, mediaCount: s.mediaCount }, []);
    }
    await store.saveCompetitorData(competitor.id, kstDate(new Date()), profile, posts);
  } else {
    await store.saveCompetitorData(competitor.id, kstDate(new Date()), profile, posts);
  }
  return competitor;
}

/** 매일 수집: 경쟁 가게별 Business Discovery + 내 계정 프로필·게시물 인사이트 */
export async function collectForAccount(accountId: string): Promise<{ ok: number; failed: number }> {
  const store = getStore();
  const account = await store.getAccount(accountId);
  if (!account) return { ok: 0, failed: 0 };
  const token = await store.getAccessToken(accountId);
  if (!token) return { ok: 0, failed: 0 };
  const today = kstDate(new Date());
  let ok = 0;
  let failed = 0;

  for (const c of await store.listCompetitors(accountId)) {
    try {
      const { profile, posts } = await businessDiscovery(account.igUserId, token, c.username);
      await store.saveCompetitorData(c.id, today, profile, posts);
      if (c.status !== "active") await store.setCompetitorStatus(c.id, "active", null);
      ok++;
    } catch (e) {
      await store.setCompetitorStatus(c.id, "unavailable", discoveryErrorMessage(e));
      failed++;
    }
  }

  try {
    const profile = await fetchMyProfile(account.igUserId, token);
    const posts: MyPost[] = await fetchMyPosts(account.igUserId, profile.username, token);
    await store.saveMyData(accountId, today, profile, posts);
    ok++;
  } catch {
    failed++;
  }
  return { ok, failed };
}

export function daysAgo(n: number): string {
  return addDays(kstDate(new Date()), -n);
}

/**
 * 업종별 추천 계정 수집 (하루 1번, 모든 사장님 공용).
 * Business Discovery는 IG 비즈니스 계정 토큰이 있어야 해서,
 * BENCHMARK_COLLECTOR_ACCOUNT_ID(운영자 계정)가 있으면 그 토큰을, 없으면 첫 연결 계정의 토큰을 씁니다.
 */
export async function collectBenchmarks(): Promise<{ ok: number; failed: number; skipped?: string }> {
  const store = getStore();
  const collectorId = process.env.BENCHMARK_COLLECTOR_ACCOUNT_ID ?? (await store.listAccountIds())[0];
  if (!collectorId) return { ok: 0, failed: 0, skipped: "연결된 계정 없음" };
  const collector = await store.getAccount(collectorId);
  const token = collector ? await store.getAccessToken(collector.id) : null;
  if (!collector || !token) return { ok: 0, failed: 0, skipped: "수집용 토큰 없음" };

  const today = kstDate(new Date());
  let ok = 0;
  let failed = 0;
  for (const b of await store.listBenchmarks()) {
    try {
      const { profile, posts } = await businessDiscovery(collector.igUserId, token, b.username);
      await store.saveBenchmarkData(b.id, today, profile, posts);
      if (b.status !== "active") await store.setBenchmarkStatus(b.id, "active", null);
      ok++;
    } catch (e) {
      await store.setBenchmarkStatus(b.id, "unavailable", discoveryErrorMessage(e));
      failed++;
    }
  }
  return { ok, failed };
}
