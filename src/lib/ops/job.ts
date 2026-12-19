import { logEvent, type Fields } from "./log";

/** 결과 JSON 에서 개수(숫자)·참거짓만 뽑아요. 글 내용이나 계정별 자세한 값은 기록하지 않아요 */
export function countsOf(body: unknown): Fields {
  const out: Fields = {};
  if (!body || typeof body !== "object") return out;
  for (const [k, v] of Object.entries(body)) {
    if (typeof v === "number" || typeof v === "boolean") out[`n_${k}`] = v;
    else if (v && typeof v === "object" && !Array.isArray(v)) for (const [k2, v2] of Object.entries(v)) if (typeof v2 === "number") out[`n_${k}_${k2}`] = v2;
  }
  return out;
}

/** 크론 주소를 감싸서 언제 돌았고, 성공했고, 몇 초 걸렸는지 남겨요. 허락 없는 호출(401)은 기록하지 않아요 */
export function withJobLog(name: string, handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const started = Date.now();
    try {
      const res = await handler(req);
      if (res.status === 401) return res;
      const body = await res
        .clone()
        .json()
        .catch(() => null);
      const skipped = !!body && typeof body === "object" && "skipped" in body;
      logEvent("job", `${name} ${skipped ? "건너뜀" : res.ok ? "끝" : "실패"}`, { name, ok: res.ok, skipped: skipped || undefined, ms: Date.now() - started, ...countsOf(body) }, res.ok ? "info" : "warn");
      return res;
    } catch (e) {
      // 오류 내용은 Next 의 onRequestError 가 남기고 메일로 알려요
      logEvent("job", `${name} 실패`, { name, ok: false, ms: Date.now() - started }, "warn");
      throw e;
    }
  };
}
