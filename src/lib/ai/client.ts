import Anthropic from "@anthropic-ai/sdk";
import { logEvent } from "../ops/log";
import type { AiFeature } from "./modelCatalog";

type Usage = { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number };

/** 호출마다 기능·모델·걸린 시간·토큰 수를 남기는 fetch. 보낸 글과 받은 글은 기록하지 않아요 */
export function loggedFetch(feature: AiFeature, base: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const started = Date.now();
    let res: Response;
    try {
      res = await base(input, init);
    } catch (e) {
      logEvent("ai", `AI ${feature} 연결 실패`, { name: feature, ok: false, ms: Date.now() - started }, "warn");
      throw e;
    }
    const ms = Date.now() - started;
    const json = res.headers.get("content-type")?.includes("application/json")
      ? ((await res
          .clone()
          .json()
          .catch(() => null)) as { model?: string; usage?: Usage } | null)
      : null;
    logEvent(
      "ai",
      `AI ${feature} ${res.ok ? "끝" : "실패"}`,
      { name: feature, ok: res.ok, status: res.status, ms, model: json?.model, input_tokens: json?.usage?.input_tokens, output_tokens: json?.usage?.output_tokens, cache_read_tokens: json?.usage?.cache_read_input_tokens },
      res.ok ? "info" : "warn",
    );
    return res;
  };
}

/** AI 기능은 모두 이걸로 Claude 를 불러요 (호출 기록이 남아요) */
export function aiClient(feature: AiFeature): Anthropic {
  return new Anthropic({ fetch: loggedFetch(feature) });
}
