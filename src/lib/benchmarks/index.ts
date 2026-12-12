import type { Account, Category } from "../types";
import { getStore } from "../store";
import { addDays, kstDate, weekStartOf } from "../dates";
import { computeMyStats, computePatterns, type CategoryPatterns, type MyStats } from "./patterns";
import { generateStrategy } from "./strategy";
import { average, engagementRate, latestFollowers } from "../analytics";
import type { Benchmark, DailySnapshot, Post } from "../types";

export const BENCHMARK_DAYS = 30;

export async function loadBenchmarkPatterns(category: Category, now = new Date()): Promise<CategoryPatterns> {
  const store = getStore();
  const sinceDay = addDays(kstDate(now), -BENCHMARK_DAYS);
  const sinceIso = new Date(now.getTime() - BENCHMARK_DAYS * 86400000).toISOString();
  const list = (await store.listBenchmarks(category)).filter((b) => b.status === "active");
  const inputs = await Promise.all(
    list.map(async (benchmark) => ({
      benchmark,
      snapshots: await store.getBenchmarkSnapshots(benchmark.id, sinceDay),
      posts: await store.getBenchmarkPosts(benchmark.id, sinceIso),
    })),
  );
  return computePatterns(inputs, BENCHMARK_DAYS);
}

export async function loadMyStats(account: Account, now = new Date()): Promise<MyStats> {
  const store = getStore();
  const sinceDay = addDays(kstDate(now), -BENCHMARK_DAYS);
  const sinceIso = new Date(now.getTime() - BENCHMARK_DAYS * 86400000).toISOString();
  const [posts, snaps] = await Promise.all([store.getMyPosts(account.id, sinceIso), store.getMySnapshots(account.id, sinceDay)]);
  return computeMyStats(posts, latestFollowers(snaps), BENCHMARK_DAYS);
}

/** 이번 주 전략: 이미 만든 게 있으면 저장된 것을, 없으면 새로 만들어 저장 (AI는 주 1회) */
export async function getOrCreateStrategy(account: Account, category: Category, opts: { create: boolean }, now = new Date()) {
  const store = getStore();
  const weekStart = weekStartOf(now);
  const saved = await store.getStrategy(account.id, weekStart, category);
  if (saved || !opts.create) return saved;
  const [patterns, me] = await Promise.all([loadBenchmarkPatterns(category, now), loadMyStats(account, now)]);
  if (patterns.accounts.length === 0) return null;
  const strategy = await generateStrategy(patterns, me, category, weekStart);
  await store.saveStrategy(account.id, strategy);
  return strategy;
}

export interface PopularShop {
  benchmark: Benchmark;
  snapshots: DailySnapshot[];
  posts: Post[];
  followers: number;
  /** 최근 게시물 평균 참여율 (팔로워 대비) */
  avgEngagementRate: number;
}

/**
 * 경쟁 비교 화면에 함께 보여 줄 업종 인기 가게.
 * 최근 30일 게시물이 3개 이상인 활성 계정 중 평균 참여율이 높은 순으로 n곳.
 */
export async function loadPopularShops(category: Category, n = 3, now = new Date()): Promise<PopularShop[]> {
  const store = getStore();
  const sinceDay = addDays(kstDate(now), -BENCHMARK_DAYS);
  const sinceIso = new Date(now.getTime() - BENCHMARK_DAYS * 86400000).toISOString();
  const list = (await store.listBenchmarks(category)).filter((b) => b.status === "active");
  const shops = await Promise.all(
    list.map(async (benchmark) => {
      const [snapshots, posts] = await Promise.all([store.getBenchmarkSnapshots(benchmark.id, sinceDay), store.getBenchmarkPosts(benchmark.id, sinceIso)]);
      const followers = latestFollowers(snapshots);
      const avgEngagementRate = average(posts.map((p) => engagementRate(p, followers))) ?? 0;
      return { benchmark, snapshots, posts, followers, avgEngagementRate };
    }),
  );
  return shops
    .filter((s) => s.posts.length >= 3 && s.followers > 0)
    .sort((a, b) => b.avgEngagementRate - a.avgEngagementRate)
    .slice(0, n);
}
