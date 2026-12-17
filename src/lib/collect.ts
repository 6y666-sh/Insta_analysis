import type { Account, Category, Profile, Post, MyPost } from "./types";
import { FIRST_FETCH_POSTS, isMockMode, MAX_COMPETITORS } from "./config";
import { competitorLimit } from "./billing";
import { kstDate, addDays } from "./dates";
import { getStore } from "./store";
import { businessDiscovery, discoveryErrorMessage, fetchMyPosts, fetchMyProfile, hashtagSearch, hashtagTopMedia } from "./instagram/graph";
import { isHashtagCollectEnabled, pickHashtagsWithinLimit } from "./hashtags";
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

async function discover(account: Account, username: string, maxPosts: number): Promise<{ profile: Profile; posts: Post[] }> {
  if (isMockMode()) {
    if (isMockPersonalAccount(username)) {
      throw new UserFacingError("이 계정은 분석할 수 없어요. 비즈니스·크리에이터 계정인지, 아이디가 맞는지 확인해 주세요.");
    }
    // 목업: 실제처럼 최근 게시물 maxPosts개 (약 4달 치를 만들고 잘라 씀)
    const data = generateAccount(username, { category: account.category, days: 120, now: new Date() });
    return { profile: data.profile, posts: data.posts.slice(0, maxPosts) };
  }
  const token = await getStore().getAccessToken(account.id);
  if (!token) throw new UserFacingError("인스타 연결 정보가 없어요. 다시 연결해 주세요.");
  try {
    return await businessDiscovery(account.igUserId, token, username, maxPosts);
  } catch (e) {
    throw new UserFacingError(discoveryErrorMessage(e));
  }
}

/** 분석할 계정 등록: 비즈니스 계정인지 즉시 확인하고, 오늘 지표 + 최근 게시물 최대 100개를 첫 기록으로 저장 */
export async function addCompetitor(account: Account, rawUsername: string) {
  const store = getStore();
  const username = normalizeUsername(rawUsername);
  if (username === account.username.toLowerCase()) throw new UserFacingError("내 계정은 분석할 계정으로 넣을 수 없어요. 내 계정은 '내 게시물'에서 볼 수 있어요.");
  const existing = await store.listCompetitors(account.id);
  if (existing.some((c) => c.username === username)) throw new UserFacingError("이미 넣은 계정이에요.");
  if (existing.length >= MAX_COMPETITORS) throw new UserFacingError(`분석할 계정은 ${MAX_COMPETITORS}곳까지 넣을 수 있어요.`);
  const limit = await competitorLimit(account.id);
  if (existing.length >= limit) throw new UserFacingError(`지금 요금제는 분석할 계정을 ${limit}곳까지 넣을 수 있어요. 요금제를 올리면 더 넣을 수 있어요.`);

  const { profile, posts } = await discover(account, username, FIRST_FETCH_POSTS);
  const competitor = await store.addCompetitor(account.id, profile, nextColorSlot(existing.map((c) => c.colorSlot)));

  if (isMockMode()) {
    // 목업 모드: 그래프가 비어 보이지 않도록 지난 30일 기록을 채워 둡니다
    // discover()와 같은 120일 데이터에서 마지막 30일만 써야 오늘 팔로워 수와 이어집니다
    const data = generateAccount(username, { category: account.category, days: 120, now: new Date() });
    for (const s of data.snapshots.slice(-30)) {
      await store.saveCompetitorData(competitor.id, s.date, { ...profile, followersCount: s.followersCount, mediaCount: s.mediaCount }, []);
    }
    await store.saveCompetitorData(competitor.id, kstDate(new Date()), profile, posts);
  } else {
    await store.saveCompetitorData(competitor.id, kstDate(new Date()), profile, posts);
  }
  return competitor;
}

/** 매일 수집: 분석할 계정별 Business Discovery + 내 계정 프로필·게시물 인사이트 */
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

async function collectorAccount(): Promise<{ account: Account; token: string } | null> {
  const store = getStore();
  // 빈 문자열(BENCHMARK_COLLECTOR_ACCOUNT_ID=)도 "없음"으로 보고 첫 연결 계정을 써요
  const collectorId = process.env.BENCHMARK_COLLECTOR_ACCOUNT_ID?.trim() || (await store.listAccountIds())[0];
  if (!collectorId) return null;
  const account = await store.getAccount(collectorId);
  const token = account ? await store.getAccessToken(account.id) : null;
  return account && token ? { account, token } : null;
}

/**
 * 업종 해시태그 인기 게시물 수집 (주 1번, 모든 사장님 공용).
 * Meta 앱 심사(Instagram Public Content Access) 승인 전에는 HASHTAG_COLLECT_ENABLED를 켜지 마세요.
 * IG 계정 1개당 7일 동안 서로 다른 해시태그 30개까지만 검색할 수 있어서 남은 한도만큼만 검색합니다.
 */
export async function collectHashtags(): Promise<{ ok: number; failed: number; skipped?: string; overLimit?: string[] }> {
  if (!isHashtagCollectEnabled()) return { ok: 0, failed: 0, skipped: "HASHTAG_COLLECT_ENABLED가 꺼져 있음 (Meta 앱 심사 후 켜기)" };
  const store = getStore();
  const collector = await collectorAccount();
  if (!collector) return { ok: 0, failed: 0, skipped: "수집용 토큰 없음" };
  const igUserId = collector.account.igUserId;
  const sources = await store.listHashtagSources();
  const used = await store.getHashtagUsage(igUserId, new Date(Date.now() - 7 * 86400000).toISOString());
  const { run, skipped } = pickHashtagsWithinLimit(
    sources.map((s) => s.tag),
    used,
  );
  let ok = 0;
  let failed = 0;
  for (const source of sources.filter((s) => run.includes(s.tag))) {
    try {
      const hashtagId = await hashtagSearch(igUserId, collector.token, source.tag);
      if (!used.includes(source.tag)) {
        await store.recordHashtagUsage(igUserId, source.tag);
        used.push(source.tag);
      }
      if (!hashtagId) continue;
      const posts = await hashtagTopMedia(hashtagId, igUserId, collector.token, { sourceId: source.id, category: source.category, tag: source.tag });
      await store.saveHashtagPosts(posts);
      ok++;
    } catch (e) {
      console.error("해시태그 수집 실패", source.tag, e);
      failed++;
    }
  }
  return { ok, failed, overLimit: skipped.length ? skipped : undefined };
}

/**
 * 업종별 추천 계정 수집 (하루 1번, 모든 사장님 공용).
 * Business Discovery는 IG 비즈니스 계정 토큰이 있어야 해서,
 * BENCHMARK_COLLECTOR_ACCOUNT_ID(운영자 계정)가 있으면 그 토큰을, 없으면 첫 연결 계정의 토큰을 씁니다.
 */
export async function collectBenchmarks(opts: { category?: Category; onlyMissingToday?: boolean } = {}): Promise<{ ok: number; failed: number; skipped?: string }> {
  const store = getStore();
  const c = await collectorAccount();
  if (!c) return { ok: 0, failed: 0, skipped: "수집용 토큰 없음" };
  const { account: collector, token } = c;

  const today = kstDate(new Date());
  let ok = 0;
  let failed = 0;
  for (const b of await store.listBenchmarks(opts.category)) {
    const history = await store.getBenchmarkSnapshots(b.id, "2000-01-01");
    if (opts.onlyMissingToday && history.some((h) => h.date === today)) continue;
    try {
      // 처음 모으는 가게는 최근 게시물 100개, 그 뒤로는 매일 30개
      const maxPosts = history.length === 0 ? FIRST_FETCH_POSTS : 30;
      const { profile, posts } = await businessDiscovery(collector.igUserId, token, b.username, maxPosts);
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
