import type { Account, Benchmark, Competitor, Post, Profile } from "./types";
import { FIRST_FETCH_POSTS, isMockMode } from "./config";
import { kstDate } from "./dates";
import { getStore } from "./store";
import { businessDiscovery, discoveryErrorMessage, GraphError } from "./instagram/graph";

/**
 * 화면을 열 때 바로 갱신: 마지막으로 가져온 지 1시간이 지난 가게만 Business Discovery로 새로 가져옵니다.
 * - 새벽 3시 크론은 그래프용 하루 기록으로 그대로 둡니다 (오늘 기록은 갱신할 때마다 최신 값으로 덮어씀).
 * - 인스타 호출 한도를 지키려고 한 번에 3곳씩, 화면 하나당 최대 MAX_PER_VIEW곳만 가져옵니다.
 * - 실패하면 저장된 값을 그대로 보여 줍니다. 호출 한도에 걸리면 남은 가게는 다음에 갱신합니다.
 */

export const REFRESH_AFTER_MS = 60 * 60 * 1000;
export const REFRESH_CONCURRENCY = 3;
export const MAX_PER_VIEW = 20;
/** 한 곳을 기다리는 최대 시간. 넘으면 이번엔 저장된 값을 씁니다 */
const CALL_TIMEOUT_MS = 8000;

export function isStale(refreshedAt: string | null | undefined, now: Date, maxAgeMs = REFRESH_AFTER_MS): boolean {
  if (!refreshedAt) return true;
  return now.getTime() - new Date(refreshedAt).getTime() >= maxAgeMs;
}

/** 호출 한도·일시 장애처럼 "가게 문제가 아닌" 실패: 가게를 '분석 불가'로 바꾸지 않음 */
function isTransient(e: unknown): boolean {
  if (e instanceof GraphError) return [1, 2, 4, 17, 32, 613, 190].includes(e.code ?? -1) || e.code === null;
  return true;
}

function isRateLimit(e: unknown): boolean {
  return e instanceof GraphError && [4, 17, 32, 613].includes(e.code ?? -1);
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export type Discover = (username: string, maxPosts: number) => Promise<{ profile: Profile; posts: Post[] }>;

export interface RefreshTarget {
  key: string;
  username: string;
  refreshedAt: string | null | undefined;
  firstTime: boolean;
  save: (profile: Profile, posts: Post[]) => Promise<void>;
  markUnavailable: (message: string) => Promise<void>;
  markActive: () => Promise<void>;
  wasUnavailable: boolean;
}

export interface RefreshResult {
  refreshed: string[];
  failed: string[];
  /** 호출 한도에 걸려 이번엔 건너뛴 곳 */
  deferred: string[];
}

/** 오래된 대상만 골라 3곳씩 새로 가져옵니다 (순수 로직, 테스트용으로 discover를 받음) */
export async function refreshTargets(targets: RefreshTarget[], discover: Discover, now: Date, opts: { concurrency?: number; max?: number; timeoutMs?: number } = {}): Promise<RefreshResult> {
  const stale = targets
    .filter((t) => isStale(t.refreshedAt, now))
    .sort((a, b) => (a.refreshedAt ?? "").localeCompare(b.refreshedAt ?? "")) // 오래된 것부터
    .slice(0, opts.max ?? MAX_PER_VIEW);
  const result: RefreshResult = { refreshed: [], failed: [], deferred: [] };
  let stop = false;
  let i = 0;
  const worker = async () => {
    while (i < stale.length) {
      const t = stale[i++];
      if (stop) {
        result.deferred.push(t.key);
        continue;
      }
      try {
        const { profile, posts } = await withTimeout(discover(t.username, t.firstTime ? FIRST_FETCH_POSTS : 30), opts.timeoutMs ?? CALL_TIMEOUT_MS);
        await t.save(profile, posts);
        if (t.wasUnavailable) await t.markActive();
        result.refreshed.push(t.key);
      } catch (e) {
        if (isRateLimit(e)) {
          stop = true;
          result.deferred.push(t.key);
        } else {
          if (!isTransient(e)) await t.markUnavailable(discoveryErrorMessage(e)).catch(() => {});
          result.failed.push(t.key);
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(opts.concurrency ?? REFRESH_CONCURRENCY, stale.length) }, worker));
  return result;
}

async function discoverWith(account: Account): Promise<Discover | null> {
  if (isMockMode()) return null; // 체험 모드는 예시 데이터라 새로 가져올 곳이 없음
  const token = await getStore().getAccessToken(account.id);
  if (!token) return null;
  return (username, maxPosts) => businessDiscovery(account.igUserId, token, username, maxPosts);
}

/** 분석할 계정들 중 1시간 지난 곳 갱신 */
export async function refreshCompetitors(account: Account, competitors: Competitor[], now = new Date()): Promise<RefreshResult | null> {
  const discover = await discoverWith(account);
  if (!discover) return null;
  const store = getStore();
  const today = kstDate(now);
  return refreshTargets(
    competitors.map((c) => ({
      key: c.id,
      username: c.username,
      refreshedAt: c.refreshedAt,
      firstTime: false, // 넣을 때 이미 100개를 가져옴
      save: (profile, posts) => store.saveCompetitorData(c.id, today, profile, posts),
      markUnavailable: (m) => store.setCompetitorStatus(c.id, "unavailable", m),
      markActive: () => store.setCompetitorStatus(c.id, "active", null),
      wasUnavailable: c.status !== "active",
    })),
    discover,
    now,
  );
}

/** 업종별 잘된 가게 중 1시간 지난 곳 갱신 (보고 있는 사장님 토큰으로) */
export async function refreshBenchmarks(account: Account, benchmarks: Benchmark[], now = new Date()): Promise<RefreshResult | null> {
  const discover = await discoverWith(account);
  if (!discover) return null;
  const store = getStore();
  const today = kstDate(now);
  return refreshTargets(
    benchmarks
      .filter((b) => b.status === "active" && b.username.toLowerCase() !== account.username.toLowerCase())
      .map((b) => ({
        key: b.id,
        username: b.username,
        refreshedAt: b.refreshedAt,
        firstTime: !b.refreshedAt,
        save: (profile, posts) => store.saveBenchmarkData(b.id, today, profile, posts),
        markUnavailable: (m) => store.setBenchmarkStatus(b.id, "unavailable", m),
        markActive: () => store.setBenchmarkStatus(b.id, "active", null),
        wasUnavailable: false,
      })),
    discover,
    now,
  );
}

/** "12분 전" 같은 짧은 표시 */
export function agoText(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return "아직 안 가져옴";
  const min = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60000));
  if (min < 1) return "방금";
  if (min < 60) return `${min}분 전`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}
