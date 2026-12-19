import { redact } from "./redact";
import { notifyError } from "./alert";

/**
 * 운영 기록: 한 줄 JSON 으로 남겨요. 서버의 수집기(Fluent Bit)가 VictoriaLogs 로 보내서
 * `event:="job" ok:="false"` 처럼 항목별로 찾을 수 있어요.
 * 캡션·이름 같은 고객 내용은 넣지 말고, 기능 이름·성공 여부·걸린 시간·개수만 넣어요.
 */
type Field = string | number | boolean | null | undefined;
export type Fields = Record<string, Field>;
type Level = "info" | "warn" | "error";

const MAX_TEXT = 2000;
const clean = (v: Field): Field => (typeof v === "string" ? redact(v).slice(0, MAX_TEXT) : v);

function write(level: Level, event: string, msg: string, fields: Fields) {
  const line: Fields = { level, event, msg: clean(msg) };
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) line[k] = clean(v);
  const out = level === "error" ? process.stderr : process.stdout;
  out.write(`${JSON.stringify(line)}\n`);
}

export function logEvent(event: string, msg: string, fields: Fields = {}, level: "info" | "warn" = "info") {
  write(level, event, msg, fields);
}

/** 오류 기록 + 메일 알림(SMTP 를 설정했을 때만). 알림이 실패해도 앱 흐름에는 영향이 없어요 */
export function logError(event: string, msg: string, error?: unknown, fields: Fields = {}) {
  const e = error instanceof Error ? error : undefined;
  const detail = e ? `${e.name}: ${e.message}` : error === undefined ? "" : String(error);
  const text = [msg, detail].filter(Boolean).join(" ");
  write("error", event, text, { ...fields, stack: e?.stack });
  // Next 가 같은 오류를 한 번 더 적어도(⨯) 메일은 한 통만 가게, 오류 글 자체로 같은지 봐요
  notifyError(redact(text), { event, ...fields }, redact(detail || msg));
}

/**
 * 앱 곳곳의 console.error 를 운영 기록으로 모아요 (여러 줄 스택도 한 줄로, 비밀 값은 가리고, 메일 알림까지).
 * 서버가 켜질 때 instrumentation 에서 한 번만 불러요.
 */
export function captureConsoleErrors() {
  const g = globalThis as { __consoleErrorCaptured?: boolean };
  if (g.__consoleErrorCaptured) return;
  g.__consoleErrorCaptured = true;
  console.error = (...args: unknown[]) => {
    const error = args.find((a) => a instanceof Error);
    const msg = args
      .filter((a) => a !== error)
      .map((a) => (typeof a === "string" ? a : typeof a === "number" ? String(a) : ""))
      .filter(Boolean)
      .join(" ");
    logError("app_error", msg, error);
  };
}
