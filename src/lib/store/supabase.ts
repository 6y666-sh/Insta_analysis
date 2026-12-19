import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { MonthlyReport, MonthlyReportSummary } from "../monthly/types";
import type { Account, Benchmark, BenchmarkStrategy, Category, Competitor, DailySnapshot, MyPost, Post, Profile, ReportSummary, WeeklyReport } from "../types";
import type { LoginInput, Store } from "./types";
import { normalizeProfile, type MonthlyInput, type StoreProfile } from "../profile/types";
import type { WeeklyPlan } from "../weekly/types";
import type { Design } from "../design/model";
import type { HashtagPost, HashtagSource } from "../hashtags";
import type { FormulaSet } from "../formulas";
import type { Payment, Subscription } from "../billing/plans";
import { requireEnv } from "../config";
import { decrypt, encrypt } from "../crypto";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Supabase 오류: ${res.error.message}`);
  return res.data;
}

const toAccount = (r: Row): Account => ({
  id: r.id,
  igUserId: r.ig_user_id,
  username: r.username,
  name: r.name,
  profilePictureUrl: r.profile_picture_url,
  category: r.category,
  tokenExpiresAt: r.token_expires_at,
});

const toCompetitor = (r: Row): Competitor => ({
  id: r.id,
  username: r.username,
  name: r.name,
  profilePictureUrl: r.profile_picture_url,
  colorSlot: r.color_slot,
  status: r.status,
  statusMessage: r.status_message,
  createdAt: r.created_at,
  refreshedAt: r.refreshed_at ?? null,
});

const toSubscription = (r: Row): Subscription => ({
  accountId: r.account_id,
  plan: r.plan,
  status: r.status,
  customerKey: r.customer_key,
  billingKey: r.billing_key_enc ? decrypt(r.billing_key_enc) : null,
  cardLabel: r.card_label,
  currentPeriodStart: new Date(r.current_period_start).toISOString(),
  currentPeriodEnd: new Date(r.current_period_end).toISOString(),
  nextChargeAt: new Date(r.next_charge_at).toISOString(),
  cancelAtPeriodEnd: !!r.cancel_at_period_end,
  pendingPlan: r.pending_plan ?? null,
  failCount: r.fail_count ?? 0,
  updatedAt: new Date(r.updated_at).toISOString(),
});

const toSnapshot = (r: Row): DailySnapshot => ({ date: r.date, followersCount: r.followers_count, mediaCount: r.media_count });

const toPost = (r: Row, owner: string): Post => ({
  id: r.media_id,
  ownerUsername: owner,
  caption: r.caption ?? "",
  timestamp: new Date(r.posted_at).toISOString(),
  contentType: r.content_type,
  likeCount: r.like_count ?? 0,
  commentsCount: r.comments_count ?? 0,
  viewCount: r.view_count,
  permalink: r.permalink,
  imageUrl: r.image_url ?? null,
});

const postRow = (p: Post) => ({
  media_id: p.id,
  caption: p.caption,
  content_type: p.contentType,
  like_count: p.likeCount,
  comments_count: p.commentsCount,
  view_count: p.viewCount,
  permalink: p.permalink,
  posted_at: p.timestamp,
  updated_at: new Date().toISOString(),
});

/**
 * Supabase 구현. 서버에서만 service_role 키로 접근하며,
 * 모든 테이블은 RLS가 켜져 있고 공개 정책이 없어 브라우저에서는 읽을 수 없습니다.
 */
export class SupabaseStore implements Store {
  private sb: SupabaseClient;
  constructor() {
    this.sb = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  }

  async ping() {
    check(await this.sb.from("accounts").select("id").limit(1));
  }
  async getAccount(accountId: string) {
    const data = check(await this.sb.from("accounts").select("*").eq("id", accountId).maybeSingle());
    return data ? toAccount(data) : null;
  }
  async upsertAccountFromLogin(input: LoginInput) {
    const data = check(
      await this.sb
        .from("accounts")
        .upsert(
          {
            ig_user_id: input.igUserId,
            username: input.username,
            name: input.name,
            profile_picture_url: input.profilePictureUrl,
            fb_page_id: input.fbPageId,
            fb_user_id: input.fbUserId,
            access_token_enc: encrypt(input.accessToken),
            token_expires_at: input.tokenExpiresAt,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "ig_user_id" },
        )
        .select("*")
        .single(),
    );
    return toAccount(data);
  }
  async updateCategory(accountId: string, category: Category) {
    check(await this.sb.from("accounts").update({ category }).eq("id", accountId));
  }
  async deleteAccount(accountId: string) {
    await this.removePhotoFiles(accountId);
    check(await this.sb.from("accounts").delete().eq("id", accountId));
  }
  async deleteAccountByFbUserId(fbUserId: string) {
    const rows = check(await this.sb.from("accounts").select("id").eq("fb_user_id", fbUserId));
    for (const r of rows ?? []) await this.removePhotoFiles(r.id as string);
    check(await this.sb.from("accounts").delete().eq("fb_user_id", fbUserId));
  }
  /** 탈퇴하면 올린 사진 파일도 지웁니다 (표는 계정과 함께 지워짐) */
  private async removePhotoFiles(accountId: string) {
    const rows = check(await this.sb.from("content_photos").select("path").eq("account_id", accountId));
    const paths = (rows ?? []).map((r: Row) => r.path as string).filter(Boolean);
    for (let i = 0; i < paths.length; i += 100) await this.sb.storage.from(PHOTO_BUCKET).remove(paths.slice(i, i + 100));
    // 예약 발행용 이미지 (content_photos 줄 없이 폴더에만 있음)
    const pub = await this.sb.storage.from(PHOTO_BUCKET).list(`${accountId}/publish`, { limit: 1000 });
    const pubPaths = (pub.data ?? []).map((f) => `${accountId}/publish/${f.name}`);
    for (let i = 0; i < pubPaths.length; i += 100) await this.sb.storage.from(PHOTO_BUCKET).remove(pubPaths.slice(i, i + 100));
  }
  async getAccessToken(accountId: string) {
    const data = check(await this.sb.from("accounts").select("access_token_enc").eq("id", accountId).maybeSingle());
    return data?.access_token_enc ? decrypt(data.access_token_enc) : null;
  }
  async listAccountIds() {
    const data = check(await this.sb.from("accounts").select("id"));
    return (data ?? []).map((r: Row) => r.id as string);
  }

  async listCompetitors(accountId: string) {
    const data = check(await this.sb.from("competitors").select("*").eq("account_id", accountId).order("created_at"));
    return (data ?? []).map(toCompetitor);
  }
  async addCompetitor(accountId: string, profile: Profile, colorSlot: number) {
    const data = check(
      await this.sb
        .from("competitors")
        .insert({
          account_id: accountId,
          ig_user_id: profile.igUserId,
          username: profile.username,
          name: profile.name,
          profile_picture_url: profile.profilePictureUrl,
          color_slot: colorSlot,
        })
        .select("*")
        .single(),
    );
    return toCompetitor(data);
  }
  async removeCompetitor(accountId: string, competitorId: string) {
    check(await this.sb.from("competitors").delete().eq("id", competitorId).eq("account_id", accountId));
  }
  async setCompetitorStatus(competitorId: string, status: Competitor["status"], message: string | null) {
    check(await this.sb.from("competitors").update({ status, status_message: message }).eq("id", competitorId));
  }

  async saveCompetitorData(competitorId: string, date: string, profile: Profile, posts: Post[]) {
    check(
      await this.sb.from("competitors").update({ name: profile.name, profile_picture_url: profile.profilePictureUrl, refreshed_at: new Date().toISOString() }).eq("id", competitorId),
    );
    check(
      await this.sb
        .from("competitor_daily")
        .upsert({ competitor_id: competitorId, date, followers_count: profile.followersCount, media_count: profile.mediaCount }),
    );
    if (posts.length) {
      check(await this.sb.from("competitor_posts").upsert(posts.map((p) => ({ competitor_id: competitorId, ...postRow(p), image_url: p.imageUrl ?? null }))));
    }
  }
  async getCompetitorSnapshots(competitorId: string, sinceDay: string) {
    const data = check(await this.sb.from("competitor_daily").select("*").eq("competitor_id", competitorId).gte("date", sinceDay).order("date"));
    return (data ?? []).map(toSnapshot);
  }
  async getCompetitorPosts(competitorId: string, sinceIso: string) {
    const c = check(await this.sb.from("competitors").select("username").eq("id", competitorId).single());
    const data = check(
      await this.sb.from("competitor_posts").select("*").eq("competitor_id", competitorId).gte("posted_at", sinceIso).order("posted_at", { ascending: false }),
    );
    return (data ?? []).map((r: Row) => toPost(r, c?.username ?? ""));
  }

  async saveMyData(accountId: string, date: string, profile: Profile, posts: MyPost[]) {
    check(
      await this.sb
        .from("accounts")
        .update({ username: profile.username, name: profile.name, profile_picture_url: profile.profilePictureUrl })
        .eq("id", accountId),
    );
    check(await this.sb.from("my_daily").upsert({ account_id: accountId, date, followers_count: profile.followersCount, media_count: profile.mediaCount }));
    if (posts.length) {
      check(
        await this.sb.from("my_posts").upsert(
          posts.map((p) => ({ account_id: accountId, ...postRow(p), reach: p.reach, views: p.views, saved: p.saved, shares: p.shares })),
        ),
      );
    }
  }
  async getMySnapshots(accountId: string, sinceDay: string) {
    const data = check(await this.sb.from("my_daily").select("*").eq("account_id", accountId).gte("date", sinceDay).order("date"));
    return (data ?? []).map(toSnapshot);
  }
  async getMyPosts(accountId: string, sinceIso: string): Promise<MyPost[]> {
    const acc = await this.getAccount(accountId);
    const data = check(
      await this.sb.from("my_posts").select("*").eq("account_id", accountId).gte("posted_at", sinceIso).order("posted_at", { ascending: false }),
    );
    return (data ?? []).map((r: Row) => ({ ...toPost(r, acc?.username ?? ""), reach: r.reach, views: r.views, saved: r.saved, shares: r.shares }));
  }

  async listBenchmarks(category?: Category): Promise<Benchmark[]> {
    let q = this.sb.from("benchmarks").select("*").eq("active", true).order("created_at");
    if (category) q = q.eq("category", category);
    const data = check(await q);
    return (data ?? []).map((r: Row) => ({
      id: r.id,
      category: r.category,
      username: r.username,
      name: r.name,
      note: r.note,
      status: r.status,
      statusMessage: r.status_message,
      refreshedAt: r.refreshed_at ?? null,
    }));
  }
  async setBenchmarkStatus(benchmarkId: string, status: Benchmark["status"], message: string | null) {
    check(await this.sb.from("benchmarks").update({ status, status_message: message }).eq("id", benchmarkId));
  }
  async saveBenchmarkData(benchmarkId: string, date: string, profile: Profile, posts: Post[]) {
    check(await this.sb.from("benchmarks").update({ name: profile.name, refreshed_at: new Date().toISOString() }).eq("id", benchmarkId));
    check(await this.sb.from("benchmark_daily").upsert({ benchmark_id: benchmarkId, date, followers_count: profile.followersCount, media_count: profile.mediaCount }));
    if (posts.length) check(await this.sb.from("benchmark_posts").upsert(posts.map((p) => ({ benchmark_id: benchmarkId, ...postRow(p), image_url: p.imageUrl ?? null }))));
  }
  async getBenchmarkSnapshots(benchmarkId: string, sinceDay: string) {
    const data = check(await this.sb.from("benchmark_daily").select("*").eq("benchmark_id", benchmarkId).gte("date", sinceDay).order("date"));
    return (data ?? []).map(toSnapshot);
  }
  async getBenchmarkPosts(benchmarkId: string, sinceIso: string) {
    const b = check(await this.sb.from("benchmarks").select("username").eq("id", benchmarkId).single());
    const data = check(
      await this.sb.from("benchmark_posts").select("*").eq("benchmark_id", benchmarkId).gte("posted_at", sinceIso).order("posted_at", { ascending: false }),
    );
    return (data ?? []).map((r: Row) => toPost(r, b?.username ?? ""));
  }
  async getStrategy(accountId: string, weekStart: string, category: Category): Promise<BenchmarkStrategy | null> {
    const data = check(
      await this.sb.from("benchmark_strategies").select("data").eq("account_id", accountId).eq("week_start", weekStart).eq("category", category).maybeSingle(),
    );
    return data ? (data.data as BenchmarkStrategy) : null;
  }
  async saveStrategy(accountId: string, strategy: BenchmarkStrategy) {
    check(
      await this.sb.from("benchmark_strategies").upsert({
        account_id: accountId,
        week_start: strategy.weekStart,
        category: strategy.category,
        generated_at: strategy.generatedAt,
        data: strategy,
      }),
    );
  }

  async listReports(accountId: string): Promise<ReportSummary[]> {
    const data = check(
      await this.sb.from("weekly_reports").select("week_start, generated_at, headline").eq("account_id", accountId).order("week_start", { ascending: false }),
    );
    return (data ?? []).map((r: Row) => ({ weekStart: r.week_start, generatedAt: r.generated_at, headline: r.headline }));
  }
  async getReport(accountId: string, weekStart: string): Promise<WeeklyReport | null> {
    const data = check(await this.sb.from("weekly_reports").select("*").eq("account_id", accountId).eq("week_start", weekStart).maybeSingle());
    return data ? { weekStart: data.week_start, generatedAt: data.generated_at, data: data.data } : null;
  }
  async saveReport(accountId: string, report: WeeklyReport) {
    check(
      await this.sb.from("weekly_reports").upsert({
        account_id: accountId,
        week_start: report.weekStart,
        generated_at: report.generatedAt,
        headline: report.data.headline,
        data: report.data,
      }),
    );
  }

  async listMonthlyReports(accountId: string): Promise<MonthlyReportSummary[]> {
    const data = check(
      await this.sb.from("monthly_reports").select("month, generated_at, headline").eq("account_id", accountId).order("month", { ascending: false }),
    );
    return (data ?? []).map((r: Row) => ({ month: r.month, generatedAt: r.generated_at, headline: r.headline }));
  }
  async getMonthlyReport(accountId: string, month: string): Promise<MonthlyReport | null> {
    const data = check(await this.sb.from("monthly_reports").select("*").eq("account_id", accountId).eq("month", month).maybeSingle());
    return data ? { month: data.month, generatedAt: data.generated_at, data: data.data } : null;
  }
  async saveMonthlyReport(accountId: string, report: MonthlyReport) {
    check(
      await this.sb.from("monthly_reports").upsert({
        account_id: accountId,
        month: report.month,
        generated_at: report.generatedAt,
        headline: report.data.headline,
        data: report.data,
      }),
    );
  }

  async getStoreProfile(accountId: string): Promise<StoreProfile | null> {
    const data = check(await this.sb.from("store_profiles").select("data").eq("account_id", accountId).maybeSingle());
    return data ? normalizeProfile(data.data as StoreProfile) : null;
  }
  async saveStoreProfile(accountId: string, profile: StoreProfile) {
    check(await this.sb.from("store_profiles").upsert({ account_id: accountId, updated_at: profile.updatedAt, data: profile }));
  }
  async getMonthlyInput(accountId: string, month: string): Promise<MonthlyInput | null> {
    const data = check(await this.sb.from("monthly_inputs").select("data").eq("account_id", accountId).eq("month", month).maybeSingle());
    return data ? (data.data as MonthlyInput) : null;
  }
  async saveMonthlyInput(accountId: string, input: MonthlyInput) {
    check(await this.sb.from("monthly_inputs").upsert({ account_id: accountId, month: input.month, updated_at: input.updatedAt, data: input }));
  }

  async listHashtagSources(category?: Category): Promise<HashtagSource[]> {
    let q = this.sb.from("hashtag_sources").select("*").eq("active", true).order("created_at");
    if (category) q = q.eq("category", category);
    const data = check(await q);
    return (data ?? []).map((r: Row) => ({ id: r.id, category: r.category, tag: r.tag, active: r.active }));
  }
  async saveHashtagPosts(posts: HashtagPost[]) {
    if (!posts.length) return;
    check(
      await this.sb.from("hashtag_posts").upsert(
        posts.map((p) => ({
          source_id: p.sourceId,
          media_id: p.id,
          caption: p.caption,
          content_type: p.contentType,
          like_count: p.likeCount,
          comments_count: p.commentsCount,
          permalink: p.permalink,
          posted_at: p.timestamp,
          fetched_at: new Date().toISOString(),
        })),
      ),
    );
  }
  async getHashtagPosts(category: Category, sinceIso: string): Promise<HashtagPost[]> {
    const data = check(
      await this.sb.from("hashtag_posts").select("*, hashtag_sources!inner(category, tag)").eq("hashtag_sources.category", category).gte("posted_at", sinceIso),
    );
    return (data ?? []).map((r: Row) => ({
      id: r.media_id,
      sourceId: r.source_id,
      category: r.hashtag_sources.category,
      tag: r.hashtag_sources.tag,
      caption: r.caption ?? "",
      contentType: r.content_type,
      likeCount: r.like_count,
      commentsCount: r.comments_count ?? 0,
      permalink: r.permalink,
      timestamp: new Date(r.posted_at).toISOString(),
    }));
  }
  async getHashtagUsage(igUserId: string, sinceIso: string): Promise<string[]> {
    const data = check(await this.sb.from("hashtag_usage").select("tag").eq("ig_user_id", igUserId).gte("first_used_at", sinceIso));
    return [...new Set((data ?? []).map((r: Row) => r.tag as string))];
  }
  async recordHashtagUsage(igUserId: string, tag: string) {
    check(await this.sb.from("hashtag_usage").insert({ ig_user_id: igUserId, tag }));
  }

  async getFormulaSet(category: Category, weekStart: string): Promise<FormulaSet | null> {
    const data = check(await this.sb.from("content_formulas").select("data").eq("category", category).eq("week_start", weekStart).maybeSingle());
    return data ? (data.data as FormulaSet) : null;
  }
  async saveFormulaSet(set: FormulaSet) {
    check(await this.sb.from("content_formulas").upsert({ category: set.category, week_start: set.weekStart, generated_at: set.generatedAt, data: set }));
  }

  async getAppSetting(key: string): Promise<unknown> {
    const data = check(await this.sb.from("app_settings").select("value").eq("key", key).maybeSingle());
    return data ? data.value : null;
  }
  async saveAppSetting(key: string, value: unknown) {
    check(await this.sb.from("app_settings").upsert({ key, value, updated_at: new Date().toISOString() }));
  }

  async getSubscription(accountId: string): Promise<Subscription | null> {
    const r = check(await this.sb.from("subscriptions").select("*").eq("account_id", accountId).maybeSingle());
    return r ? toSubscription(r) : null;
  }
  async saveSubscription(sub: Subscription) {
    check(
      await this.sb.from("subscriptions").upsert({
        account_id: sub.accountId,
        plan: sub.plan,
        status: sub.status,
        customer_key: sub.customerKey,
        billing_key_enc: sub.billingKey ? encrypt(sub.billingKey) : null,
        card_label: sub.cardLabel,
        current_period_start: sub.currentPeriodStart,
        current_period_end: sub.currentPeriodEnd,
        next_charge_at: sub.nextChargeAt,
        cancel_at_period_end: sub.cancelAtPeriodEnd,
        pending_plan: sub.pendingPlan,
        fail_count: sub.failCount,
        updated_at: new Date().toISOString(),
      }),
    );
  }
  async listDueSubscriptions(nowIso: string): Promise<Subscription[]> {
    const rows = check(await this.sb.from("subscriptions").select("*").in("status", ["active", "past_due"]).lte("next_charge_at", nowIso));
    return (rows ?? []).map(toSubscription);
  }
  async savePayment(p: Payment) {
    check(
      await this.sb.from("payments").upsert({
        order_id: p.orderId,
        account_id: p.accountId,
        plan: p.plan,
        kind: p.kind,
        amount: p.amount,
        status: p.status,
        payment_key: p.paymentKey,
        fail_reason: p.failReason,
        created_at: p.createdAt,
        approved_at: p.approvedAt,
      }),
    );
  }
  async listPayments(accountId: string, limit: number): Promise<Payment[]> {
    const rows = check(await this.sb.from("payments").select("*").eq("account_id", accountId).order("created_at", { ascending: false }).limit(limit));
    return (rows ?? []).map(
      (r: Row): Payment => ({
        orderId: r.order_id,
        accountId: r.account_id,
        plan: r.plan,
        kind: r.kind,
        amount: r.amount,
        status: r.status,
        paymentKey: r.payment_key,
        failReason: r.fail_reason,
        createdAt: new Date(r.created_at).toISOString(),
        approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : null,
      }),
    );
  }
  async getUsage(accountId: string, month: string, kind: string): Promise<number> {
    const r = check(await this.sb.from("usage_counters").select("count").eq("account_id", accountId).eq("month", month).eq("kind", kind).maybeSingle());
    return r ? Number(r.count) : 0;
  }
  async addUsage(accountId: string, month: string, kind: string, by: number): Promise<number> {
    const data = check(await this.sb.rpc("increment_usage", { p_account: accountId, p_month: month, p_kind: kind, p_by: by }));
    return Number(data);
  }

  async getWeeklyPlan(accountId: string, weekStart: string): Promise<WeeklyPlan | null> {
    const data = check(await this.sb.from("weekly_plans").select("data").eq("account_id", accountId).eq("week_start", weekStart).maybeSingle());
    return data ? (data.data as WeeklyPlan) : null;
  }
  async listWeeklyPlans(accountId: string, limit: number): Promise<WeeklyPlan[]> {
    const rows = check(await this.sb.from("weekly_plans").select("data").eq("account_id", accountId).order("week_start", { ascending: false }).limit(limit));
    return (rows ?? []).map((r: Row) => r.data as WeeklyPlan);
  }
  async saveWeeklyPlan(accountId: string, plan: WeeklyPlan) {
    check(await this.sb.from("weekly_plans").upsert({ account_id: accountId, week_start: plan.weekStart, data: plan }));
  }
  async getDesign(accountId: string, recId: string): Promise<Design | null> {
    const data = check(await this.sb.from("content_designs").select("data").eq("account_id", accountId).eq("rec_id", recId).maybeSingle());
    return data ? (data.data as Design) : null;
  }
  async saveDesign(accountId: string, design: Design) {
    check(await this.sb.from("content_designs").upsert({ account_id: accountId, rec_id: design.recId, updated_at: design.updatedAt, data: design }));
  }
  async deleteDesign(accountId: string, recId: string) {
    check(await this.sb.from("content_designs").delete().eq("account_id", accountId).eq("rec_id", recId));
  }
  async savePhoto(accountId: string, photo: { mime: string; bytes: Uint8Array }) {
    const row = check(await this.sb.from("content_photos").insert({ account_id: accountId, mime: photo.mime }).select("id").single()) as Row;
    const path = `${accountId}/${row.id}`;
    const up = await this.sb.storage.from(PHOTO_BUCKET).upload(path, photo.bytes, { contentType: photo.mime, upsert: true });
    if (up.error) throw new Error(`사진 저장 실패: ${up.error.message}`);
    check(await this.sb.from("content_photos").update({ path }).eq("id", row.id));
    return { id: row.id as string };
  }
  async getPhoto(accountId: string, photoId: string) {
    const row = check(await this.sb.from("content_photos").select("mime, path").eq("id", photoId).eq("account_id", accountId).maybeSingle());
    if (!row?.path) return null;
    const dl = await this.sb.storage.from(PHOTO_BUCKET).download(row.path);
    if (dl.error || !dl.data) return null;
    return { mime: row.mime as string, bytes: new Uint8Array(await dl.data.arrayBuffer()) };
  }
  /** 비공개 버킷에 두고, 예약 시각 뒤까지 유효한 서명 주소를 만들어요 (인스타 서버가 그 주소로 가져가요) */
  async savePublishImage(accountId: string, bytes: Uint8Array, expiresInSec: number) {
    const path = `${accountId}/publish/${crypto.randomUUID()}.jpg`;
    const up = await this.sb.storage.from(PHOTO_BUCKET).upload(path, bytes, { contentType: "image/jpeg", upsert: false });
    if (up.error) throw new Error(`발행 이미지 저장 실패: ${up.error.message}`);
    const signed = await this.sb.storage.from(PHOTO_BUCKET).createSignedUrl(path, Math.round(expiresInSec));
    if (signed.error || !signed.data?.signedUrl) throw new Error(`발행 이미지 주소 만들기 실패: ${signed.error?.message ?? "주소 없음"}`);
    return { url: signed.data.signedUrl };
  }
}

/** 사장님 사진 저장소 (비공개 버킷, 서버가 본인 확인 후 내려줌) */
const PHOTO_BUCKET = "content-photos";
