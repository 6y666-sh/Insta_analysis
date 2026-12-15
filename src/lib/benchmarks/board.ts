import type { Account, Benchmark, Category, DailySnapshot, Post } from "../types";
import { getStore } from "../store";
import { addDays, kstDate } from "../dates";
import { latestFollowers } from "../analytics";
import { analyzeAccount, type AccountAnalysis } from "../accountAnalysis";

/**
 * 계정 분석 화면의 "업종별 잘된 가게" 칸.
 * 운영자가 고른 추천 계정(benchmarks)을 내 비교표와 같은 숫자로 보여 주고, 팔로워 구간으로 인기 가게를 숨깁니다.
 */

export const FOLLOWER_BANDS = [
  { key: "under50k", label: "5만 명 미만", min: 0, max: 50000 },
  { key: "under10k", label: "1만 명 이하", min: 0, max: 10001 },
  { key: "10k-50k", label: "1만~5만 명", min: 10001, max: 50000 },
  { key: "over50k", label: "5만 명 이상", min: 50000, max: Infinity },
  { key: "all", label: "전체", min: 0, max: Infinity },
] as const;

export type FollowerBand = (typeof FOLLOWER_BANDS)[number]["key"];

/** 처음 열면 5만 명 이상(인기 가게)은 숨긴 상태 */
export const DEFAULT_BAND: FollowerBand = "under50k";

/** 인기 게시물 칸의 팔로워 구간 버튼 (처음엔 전체) */
export const POST_BANDS = (["all", "under10k", "10k-50k", "over50k"] as const).map((k) => FOLLOWER_BANDS.find((b) => b.key === k)!);

export function parsePostBand(v: string | undefined): FollowerBand {
  return POST_BANDS.some((b) => b.key === v) ? (v as FollowerBand) : "all";
}

export function parseBand(v: string | undefined): FollowerBand {
  return FOLLOWER_BANDS.some((b) => b.key === v) ? (v as FollowerBand) : DEFAULT_BAND;
}

/**
 * 팔로워 수가 구간에 들어가는지. 아직 수집 전이라 팔로워 수를 모르는 가게(null)는
 * 숨길 근거가 없으니 "전체"와 기본 구간에서만 보여 줍니다.
 */
export function inBand(followers: number | null, band: FollowerBand): boolean {
  const b = FOLLOWER_BANDS.find((x) => x.key === band)!;
  if (followers === null) return band === "all" || band === DEFAULT_BAND;
  return followers >= b.min && followers < b.max;
}

export interface BoardRow {
  benchmark: Benchmark;
  /** 수집 전이면 null */
  followers: number | null;
  analysis: AccountAnalysis | null;
}

/** 업종의 추천 가게들. 개인 계정 등으로 수집이 안 되는 가게(unavailable)와 내 계정은 뺍니다. 팔로워 많은 순 */
export async function loadBoard(account: Account, category: Category, now: Date = new Date()): Promise<BoardRow[]> {
  const store = getStore();
  const sinceDay = addDays(kstDate(now), -30);
  const sinceIso = new Date(now.getTime() - 30 * 86400000).toISOString();
  const list = (await store.listBenchmarks(category)).filter((b) => b.status === "active" && b.username.toLowerCase() !== account.username.toLowerCase());
  const rows = await Promise.all(
    list.map(async (benchmark): Promise<BoardRow> => {
      const [snapshots, posts] = await Promise.all([store.getBenchmarkSnapshots(benchmark.id, sinceDay), store.getBenchmarkPosts(benchmark.id, sinceIso)]);
      if (snapshots.length === 0) return { benchmark, followers: null, analysis: null };
      const followers = latestFollowers(snapshots);
      return { benchmark, followers, analysis: analyzeAccount({ posts, snapshots, followers, now }) };
    }),
  );
  return rows.sort((a, b) => (b.followers ?? -1) - (a.followers ?? -1));
}

export interface BenchmarkDetail {
  benchmark: Benchmark;
  snapshots: DailySnapshot[];
  posts: Post[];
  followers: number;
}

/** 추천 가게 하나의 상세 분석용 데이터 (최근 게시물 최대 100개) */
export async function loadBenchmarkDetail(benchmarkId: string, now: Date = new Date()): Promise<BenchmarkDetail | null> {
  const store = getStore();
  const benchmark = (await store.listBenchmarks()).find((b) => b.id === benchmarkId);
  if (!benchmark) return null;
  const [snapshots, posts] = await Promise.all([
    store.getBenchmarkSnapshots(benchmark.id, addDays(kstDate(now), -90)),
    store.getBenchmarkPosts(benchmark.id, new Date(now.getTime() - 365 * 86400000).toISOString()),
  ]);
  return {
    benchmark,
    snapshots,
    posts: [...posts].sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 100),
    followers: latestFollowers(snapshots),
  };
}
