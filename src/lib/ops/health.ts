import { getStore, type Store } from "../store";
import { logEvent } from "./log";

const TIMEOUT_MS = 5_000;
const CACHE_MS = 10_000;
let last: { at: number; result: Promise<boolean> } | null = null;

/** 데이터베이스까지 5초 안에 답하는지. 바깥에서 마구 불러도 DB 에는 10초에 한 번만 물어봐요 */
export function checkHealth(store: Pick<Store, "ping"> = getStore(), now = Date.now()): Promise<boolean> {
  if (last && now - last.at < CACHE_MS) return last.result;
  last = { at: now, result: run(store) };
  return last.result;
}

export function resetHealthCache() {
  last = null;
}

async function run(store: Pick<Store, "ping">): Promise<boolean> {
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      store.ping(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("5초 안에 답이 없어요")), TIMEOUT_MS);
      }),
    ]);
    return true;
  } catch (e) {
    // 메일은 Uptime Kuma 가 보내니 여기서는 기록만 해요
    logEvent("health", `데이터베이스 확인 실패: ${e instanceof Error ? e.message : String(e)}`, { ok: false, ms: Date.now() - started }, "warn");
    return false;
  } finally {
    clearTimeout(timer);
  }
}
