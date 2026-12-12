import { promises as fs } from "node:fs";
import path from "node:path";
import { dataDir } from "./storage";
import type { TrendItem } from "./types";

/**
 * 트렌드 입력 자리. 외부 트렌드(tmr 등) 연결 방식(MCP·공개 URL·A2A)이 아직 정해지지 않아서,
 * 지금은 automation-data/trends.json 파일이나 TRENDS_URL(JSON 배열)을 읽어요.
 * 형식: [{ name, rank, fit, risk: {level, label}, ideas: [{channel,title,detail}], spread: {change, stage} }]
 */
export async function loadTrends(fetchImpl: typeof fetch = fetch): Promise<TrendItem[]> {
  const url = process.env.TRENDS_URL;
  try {
    const raw: unknown = url
      ? await (await fetchImpl(url, { cache: "no-store" })).json()
      : JSON.parse(await fs.readFile(path.join(dataDir(), "trends.json"), "utf8"));
    return Array.isArray(raw) ? (raw.filter(isTrend) as TrendItem[]).map((t) => ({ ...t, ideas: t.ideas ?? [] })) : [];
  } catch {
    return [];
  }
}

function isTrend(x: unknown): boolean {
  const t = x as TrendItem;
  return !!t && typeof t.name === "string" && typeof t.fit === "number" && !!t.risk && Array.isArray(t.ideas ?? []) && !!t.spread;
}
