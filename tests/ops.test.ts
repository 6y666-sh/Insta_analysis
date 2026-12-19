import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendMailMock = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock("nodemailer", () => ({ createTransport: () => ({ sendMail: sendMailMock }) }));

import { loggedFetch } from "@/lib/ai/client";
import { alertKey, newAlertState, shouldSend, smtpConfig } from "@/lib/ops/alert";
import { checkHealth, resetHealthCache } from "@/lib/ops/health";
import { countsOf, withJobLog } from "@/lib/ops/job";
import { logError } from "@/lib/ops/log";
import { redact } from "@/lib/ops/redact";
import { GET as health } from "@/app/api/health/route";

let lines: Record<string, unknown>[] = [];
beforeEach(() => {
  lines = [];
  const capture = (s: unknown) => {
    for (const l of String(s).split("\n")) if (l.startsWith("{")) lines.push(JSON.parse(l));
    return true;
  };
  vi.spyOn(process.stdout, "write").mockImplementation(capture);
  vi.spyOn(process.stderr, "write").mockImplementation(capture);
  sendMailMock.mockClear();
  resetHealthCache();
  delete (globalThis as { __alertState?: unknown }).__alertState;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("비밀 값 가리기", () => {
  it("토큰·키·이메일·카드번호를 가려요", () => {
    const secretish = ["EAA" + "b".repeat(40), "sk-ant-" + "c".repeat(20), "test_sk_" + "d".repeat(20), "owner@example.com", "1234-5678-9012-3456", "010-1234-5678"];
    const out = redact(`access_token=${"a".repeat(30)} ${secretish.join(" ")} /cb?code=zzz999&x=1`);
    for (const s of [...secretish, "a".repeat(30), "zzz999"]) expect(out).not.toContain(s);
  });
  it("평범한 오류 글은 그대로 둬요", () => {
    const msg = "Supabase 오류: Could not find the table 'public.app_settings' (code: PGRST205)";
    expect(redact(msg)).toBe(msg);
  });
});

describe("오류 기록과 메일", () => {
  it("스택까지 한 줄 JSON 으로 남기고, SMTP 설정이 없으면 메일을 보내지 않아요", () => {
    vi.stubEnv("SMTP_USER", "");
    logError("app_error", "수집 실패", new Error("boom"), { id: 1 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: "error", event: "app_error", msg: "수집 실패 Error: boom", id: 1 });
    expect(lines[0].stack).toContain("boom");
    expect(sendMailMock).not.toHaveBeenCalled();
  });
  it("설정이 있으면 가린 내용으로 한 번만 보내요", async () => {
    vi.stubEnv("SMTP_USER", "me@example.com");
    vi.stubEnv("SMTP_PASSWORD", "abcd efgh ijkl mnop");
    logError("app_error", "실패 token=supersecretvalue", new Error("x"));
    logError("request_error", "처리하지 못한 오류", new Error("x"));
    await vi.waitFor(() => expect(sendMailMock).toHaveBeenCalledTimes(1));
    const mail = (sendMailMock.mock.calls as unknown as [{ to: string; subject: string; text: string }][])[0][0];
    expect(mail.to).toBe("me@example.com");
    expect(mail.subject + mail.text).not.toContain("supersecretvalue");
  });
  it("메일이 실패해도 던지지 않고 비밀번호를 기록하지 않아요", async () => {
    vi.stubEnv("SMTP_USER", "me@example.com");
    vi.stubEnv("SMTP_PASSWORD", "abcdefghijklmnop");
    sendMailMock.mockRejectedValueOnce(Object.assign(new Error("bad abcdefghijklmnop"), { code: "EAUTH" }));
    logError("app_error", "실패");
    await vi.waitFor(() => expect(lines).toHaveLength(2));
    expect(lines[1]).toMatchObject({ event: "alert_mail", ok: false, code: "EAUTH" });
    expect(JSON.stringify(lines)).not.toContain("abcdefghijklmnop");
  });
  it("같은 오류는 6시간에 한 번, 전체는 한 시간에 10통까지", () => {
    const s = newAlertState();
    expect(shouldSend(s, "계정 12 실패", 0)).toBe(true);
    expect(shouldSend(s, "계정 34 실패", 1000)).toBe(false);
    expect(shouldSend(s, "계정 12 실패", 6 * 3600_000 + 1)).toBe(true);
    const t = newAlertState();
    const sent = Array.from({ length: 15 }, (_, i) => shouldSend(t, `오류 ${"가".repeat(i + 1)}`, 0)).filter(Boolean);
    expect(sent).toHaveLength(10);
    expect(shouldSend(t, "새 오류", 3600_001)).toBe(true);
    expect(alertKey("a 1bbd95e3-2686-4e34-81a6-cd4a7ea3dfff")).toBe("a #");
  });
  it("앱 비밀번호의 띄어쓰기를 없애고 Gmail 을 기본값으로 써요", () => {
    expect(smtpConfig({ SMTP_USER: "a@b.c" })).toBeNull();
    expect(smtpConfig({ SMTP_USER: "a@b.c", SMTP_PASSWORD: "aa bb" })).toEqual({ host: "smtp.gmail.com", port: 465, secure: true, user: "a@b.c", pass: "aabb", to: "a@b.c" });
  });
});

describe("크론 기록", () => {
  const req = new Request("http://x/api/cron/collect");
  it("성공 여부·시간·개수만 남겨요", async () => {
    const res = await withJobLog("collect", async () => Response.json({ accounts: 2, benchmarks: { ok: 37, failed: 8 }, caption: "비밀 글" }))(req);
    expect(await res.json()).toMatchObject({ accounts: 2 });
    expect(lines[0]).toMatchObject({ level: "info", event: "job", name: "collect", ok: true, n_accounts: 2, n_benchmarks_ok: 37, n_benchmarks_failed: 8 });
    expect(JSON.stringify(lines)).not.toContain("비밀 글");
  });
  it("401 은 기록하지 않고, 던진 오류는 기록하고 다시 던져요", async () => {
    await withJobLog("collect", async () => new Response(null, { status: 401 }))(req);
    expect(lines).toHaveLength(0);
    await expect(withJobLog("collect", async () => Promise.reject(new Error("x")))(req)).rejects.toThrow("x");
    expect(lines[0]).toMatchObject({ event: "job", ok: false });
  });
  it("배열과 글은 세지 않아요", () => expect(countsOf({ a: [1], b: "x", c: true })).toEqual({ n_c: true }));
});

describe("AI 호출 기록", () => {
  it("토큰 수는 남기고 내용은 남기지 않아요", async () => {
    const f = loggedFetch("suggestions", async () => Response.json({ model: "m", usage: { input_tokens: 5, output_tokens: 7 }, content: "답변 내용" }));
    const res = await f("https://api.anthropic.com/v1/messages", { method: "POST", body: "질문 내용" });
    expect(await res.json()).toMatchObject({ content: "답변 내용" });
    expect(lines[0]).toMatchObject({ event: "ai", name: "suggestions", ok: true, status: 200, input_tokens: 5, output_tokens: 7 });
    expect(JSON.stringify(lines)).not.toContain("내용");
  });
});

describe("상태 확인", () => {
  it("DB 가 답하면 200", async () => {
    const res = await health();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
  it("DB 가 안 되면 503 이고 이유는 바깥에 보이지 않아요", async () => {
    await checkHealth({ ping: async () => Promise.reject(new Error("db down")) });
    const res = await health();
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("db down");
    expect(lines[0]).toMatchObject({ event: "health", ok: false });
  });
});
