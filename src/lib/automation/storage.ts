import { promises as fs } from "node:fs";
import path from "node:path";
import type { ApprovalCard } from "./approval";
import type { PlanResult } from "./plan";
import type { ScoredPost } from "./score";
import type { EditRecord, InsightsJson } from "./types";

/**
 * 자동화 기록 저장소 (파일).
 * - 기획안·점수는 회차 번호를 붙여 따로 저장하고 덮어쓰지 않아요.
 * - 실행마다 폴더를 만들고 단계마다 JSON 한 줄을 남겨요.
 * - 멈춤 파일(STOP)이 있으면 사람이 지울 때까지 스케줄러가 아무것도 발행하지 않아요.
 *
 * 로컬(npm run dev)·직접 띄운 서버용이에요. Vercel 같은 서버리스에서는 파일이 사라지므로
 * 그때는 같은 인터페이스로 Supabase 구현을 붙여야 해요.
 */

export function dataDir(): string {
  const dir = process.env.AUTOMATION_DATA_DIR?.trim() || "automation-data";
  // turbopackIgnore: 빌드가 이 경로 때문에 프로젝트 전체를 서버 번들로 추적하지 않게
  return path.isAbsolute(dir) ? dir : path.join(/* turbopackIgnore: true */ process.cwd(), dir);
}

const p = (...parts: string[]) => path.join(dataDir(), ...parts);

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(file: string, data: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tmp, file);
}

async function appendLine(file: string, data: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.appendFile(file, `${JSON.stringify(data)}\n`, "utf8");
}

async function readLines<T>(file: string): Promise<T[]> {
  try {
    return (await fs.readFile(file, "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as T);
  } catch {
    return [];
  }
}

export interface AutomationState {
  /** 이번 주 탐색이 trend 차례인지 internal 차례인지 (주마다 번갈아) */
  nextTurn: "trend" | "internal";
  lastPlannedWeek: string | null;
  /** 주별 source 개수 (최근 4주 누적 비율 검사용) */
  weekCounts: { week: string; counts: Record<string, number> }[];
  /** 최근 발행 실패 코드 (같은 실패 반복 감지) */
  recentFailures: { code: string; at: string; card: string }[];
}

const DEFAULT_STATE: AutomationState = { nextTurn: "trend", lastPlannedWeek: null, weekCounts: [], recentFailures: [] };

export const automationStore = {
  getState: () => readJson<AutomationState>(p("state.json"), DEFAULT_STATE),
  saveState: (s: AutomationState) => writeJson(p("state.json"), s),

  saveInsights: (ins: InsightsJson) => writeJson(p("insights", `${ins.generated_at}.json`), ins),
  async latestInsights(): Promise<InsightsJson | null> {
    try {
      const files = (await fs.readdir(p("insights"))).filter((f) => f.endsWith(".json")).sort();
      return files.length ? readJson<InsightsJson | null>(p("insights", files[files.length - 1]), null) : null;
    } catch {
      return null;
    }
  },

  /** 기획안 회차 저장: plans/2026-12-14/round-001.json (덮어쓰기 금지) */
  async savePlanRound(week: string, data: { plan: PlanResult; scored: ScoredPost[]; skipped: ScoredPost[] }): Promise<number> {
    const dir = p("plans", week);
    await fs.mkdir(dir, { recursive: true });
    const n = (await fs.readdir(dir)).filter((f) => f.startsWith("round-")).length + 1;
    const file = path.join(dir, `round-${String(n).padStart(3, "0")}.json`);
    await fs.writeFile(file, JSON.stringify({ round: n, saved_at: new Date().toISOString(), ...data }, null, 2), { encoding: "utf8", flag: "wx" });
    return n;
  },

  listCards: () => readJson<ApprovalCard[]>(p("cards.json"), []),
  async saveCard(card: ApprovalCard) {
    const cards = await automationStore.listCards();
    const i = cards.findIndex((c) => c.id === card.id);
    if (i >= 0) cards[i] = card;
    else cards.push(card);
    await writeJson(p("cards.json"), cards);
  },
  async getCard(id: string) {
    return (await automationStore.listCards()).find((c) => c.id === id) ?? null;
  },

  appendEdit: (e: EditRecord) => appendLine(p("edits.jsonl"), e),
  listEdits: () => readLines<EditRecord>(p("edits.jsonl")),

  /** 발행된 게시물 → 패턴 꼬리표 (분석 때 탐색 여부를 이어 붙임) */
  async tagPublished(mediaId: string, tag: { pattern_id: string | null; source: string }) {
    const tags = await readJson<Record<string, unknown>>(p("published-tags.json"), {});
    tags[mediaId] = tag;
    await writeJson(p("published-tags.json"), tags);
  },
  publishedTags: () => readJson<Record<string, { pattern_id: string | null; source: "verified" | "trend" | "internal" | "exploration" | null }>>(p("published-tags.json"), {}),
};

// ── 멈춤 파일 ──────────────────────────────────────────────

export const STOP_FILE = () => p("STOP");

export async function stopReason(): Promise<string | null> {
  try {
    return await fs.readFile(STOP_FILE(), "utf8");
  } catch {
    return null;
  }
}

export async function writeStop(reason: string) {
  await fs.mkdir(dataDir(), { recursive: true });
  await fs.writeFile(STOP_FILE(), `${new Date().toISOString()}\n${reason}\n\n이 파일을 사람이 지우기 전까지 발행을 멈춰요.\n`, "utf8");
}

export async function clearStop() {
  await fs.rm(STOP_FILE(), { force: true });
}

// ── 실행 기록 ─────────────────────────────────────────────

export interface RunLine {
  time: string;
  step: string;
  code: "ok" | "warn" | "bad" | "stop" | "skip";
  reasons: string[];
}

/** 실행마다 폴더를 새로 만들고 카운터도 새로 시작해요 (이전 실행 기록이 섞이지 않게) */
export class RunLog {
  readonly id: string;
  readonly counts = { ok: 0, warn: 0, bad: 0, stop: 0, skip: 0 };
  private lines: RunLine[] = [];

  constructor(kind: string, now = new Date()) {
    this.id = `${now.toISOString().replace(/[:.]/g, "-")}-${kind}`;
  }

  get dir() {
    return p("runs", this.id);
  }

  async log(step: string, code: RunLine["code"], reasons: string[] = []) {
    const line: RunLine = { time: new Date().toISOString(), step, code, reasons };
    this.counts[code]++;
    this.lines.push(line);
    await appendLine(path.join(this.dir, "log.jsonl"), line);
  }

  /** 보고서: 멈췄으면 "멈춘 이유" 줄 포함 */
  async finish(stoppedBecause?: string) {
    const body = [
      `# 실행 ${this.id}`,
      `- 결과: ok ${this.counts.ok} · 경고 ${this.counts.warn} · 실패 ${this.counts.bad} · 건너뜀 ${this.counts.skip}`,
      stoppedBecause ? `- 멈춘 이유: ${stoppedBecause}` : "- 멈춘 이유: 없음",
      "",
      ...this.lines.map((l) => `- ${l.time} [${l.step}] ${l.code} ${l.reasons.join(" / ")}`),
    ].join("\n");
    await fs.mkdir(this.dir, { recursive: true });
    await fs.writeFile(path.join(this.dir, "report.md"), body, "utf8");
    return { id: this.id, counts: this.counts };
  }
}

export async function listRuns(limit = 10): Promise<{ id: string; lines: RunLine[] }[]> {
  try {
    const ids = (await fs.readdir(p("runs"))).sort().reverse().slice(0, limit);
    return Promise.all(ids.map(async (id) => ({ id, lines: await readLines<RunLine>(p("runs", id, "log.jsonl")) })));
  } catch {
    return [];
  }
}
