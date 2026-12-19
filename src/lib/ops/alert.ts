import type { Fields } from "./log";

/**
 * 앱 오류를 메일로 알려요 (Gmail SMTP).
 * 서버 .env 에 SMTP_USER, SMTP_PASSWORD(구글 앱 비밀번호)가 있을 때만 켜져요. 받는 주소는 ALERT_EMAIL_TO (비우면 SMTP_USER).
 * 같은 오류는 6시간에 한 번, 전체는 한 시간에 10통까지만 보내요 (메일 폭탄 방지).
 */
const SAME_ERROR_MS = 6 * 60 * 60_000;
const HOUR_MS = 60 * 60_000;
const MAX_PER_HOUR = 10;

export interface AlertState {
  lastByKey: Map<string, number>;
  sent: number[];
}
export const newAlertState = (): AlertState => ({ lastByKey: new Map(), sent: [] });

/** 숫자·id 만 다른 같은 오류는 하나로 봐요 */
export const alertKey = (text: string) =>
  text
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "#")
    .replace(/\d+/g, "#")
    .slice(0, 200);

/** 지금 보내도 되는지 정하고, 보낸다면 기록해요 */
export function shouldSend(state: AlertState, text: string, now = Date.now()): boolean {
  const key = alertKey(text);
  const last = state.lastByKey.get(key);
  if (last !== undefined && now - last < SAME_ERROR_MS) return false;
  state.sent = state.sent.filter((t) => now - t < HOUR_MS);
  if (state.sent.length >= MAX_PER_HOUR) return false;
  for (const [k, t] of state.lastByKey) if (now - t >= SAME_ERROR_MS) state.lastByKey.delete(k);
  state.lastByKey.set(key, now);
  state.sent.push(now);
  return true;
}

export function smtpConfig(env: Record<string, string | undefined> = process.env) {
  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASSWORD?.replace(/\s/g, "");
  if (!user || !pass) return null;
  const port = Number(env.SMTP_PORT) || 465;
  return { host: env.SMTP_HOST?.trim() || "smtp.gmail.com", port, secure: port === 465, user, pass, to: env.ALERT_EMAIL_TO?.trim() || user };
}

/** 메일 한 통 보내기. 설정이 없으면 false */
export async function sendMail(subject: string, text: string): Promise<boolean> {
  const c = smtpConfig();
  if (!c) return false;
  const { createTransport } = await import("nodemailer");
  const transport = createTransport({
    host: c.host,
    port: c.port,
    secure: c.secure,
    requireTLS: !c.secure,
    auth: { user: c.user, pass: c.pass },
    connectionTimeout: 10_000,
    socketTimeout: 15_000,
  });
  await transport.sendMail({ from: { name: "인스타파일럿 알림", address: c.user }, to: c.to, subject, text });
  return true;
}

const g = globalThis as { __alertState?: AlertState };

/** 기다리지 않고 보내요. text 는 이미 비밀 값을 가린 글이어야 해요 */
export function notifyError(text: string, fields: Fields = {}, sameAs = text): void {
  if (!smtpConfig()) return;
  g.__alertState ??= newAlertState();
  const state = g.__alertState;
  if (!shouldSend(state, sameAs)) return;
  const oneLine = text.replace(/\s+/g, " ").trim();
  const when = new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
  const where = Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
  const body = [`앱에서 오류가 났어요.`, "", `시각: ${when}`, where, "", oneLine.slice(0, 1500), "", "자세한 기록은 VictoriaLogs 에서 level:=\"error\" 로 찾아보세요.", "같은 오류는 6시간에 한 번만 알려요."].join("\n");
  sendMail(`[인스타파일럿] 오류: ${oneLine.slice(0, 80)}`, body).catch((e: unknown) => {
    // 못 보낸 오류는 다음에 또 나면 다시 보내 봐요 (시간당 횟수 제한은 그대로)
    state.lastByKey.delete(alertKey(sameAs));
    // console.error 를 쓰면 다시 알림으로 돌아와서, 바로 적기만 해요
    const code = e && typeof e === "object" && "code" in e ? String(e.code) : "unknown";
    process.stderr.write(`${JSON.stringify({ level: "warn", event: "alert_mail", msg: "알림 메일을 못 보냈어요", ok: false, code })}\n`);
  });
}
