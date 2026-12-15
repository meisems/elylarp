// ElyLarp's D1 store: finished reports, short-lived quota counters and source-page history. Every query is bounded.
// Cleanup runs inline with writes (no cron): reports older than RETENTION_DAYS and quota windows older than an hour.

import { coinStamp, type CheckResult } from "./check/check-result.ts";
import { scoresOf } from "./check/score.ts";
import type { CaptureHistory } from "./check/narrative/collect.ts";
import type { Statement } from "./check/narrative/extract.ts";

export const RETENTION_DAYS = 30;
/**
 * Free checks: FREE_CHECKS_PER_DAY new checks per visitor per UTC day (no sign-in; the visitor is a salted hash of the
 * connecting address). Opening any report, and pasting a coin checked within REUSE_MS, is free. A short burst limit and a
 * global hourly limit sit on top, and the investigator (paid per run) has its own daily cap.
 */
export const FREE_CHECKS_PER_DAY = 3;
export const QUOTAS = { burst: { count: 3, windowMs: 60_000 }, global: { count: 300, windowMs: 60 * 60_000 } } as const;
export const AGENT_DAILY_CAP = 150;
/** A check of the same coin within this time is answered from the stored report instead of read again. */
export const REUSE_MS = 10 * 60_000;
const DAY_MS = 86_400_000;
export const utcDay = (at: number) => new Date(at).toISOString().slice(0, 10);
const nextUtcMidnight = (at: number) => (Math.floor(at / DAY_MS) + 1) * DAY_MS;

const COLUMNS = "id, address, symbol, name, story, holders, contract, listed, via, created_at, duration_ms, story_score, story_word, holders_score, holders_word, total_score, investigated, dev, price_usd, fdv_usd, summary";
export interface ReportRow {
  id: string; address: string; symbol: string | null; name: string | null; story: string; holders: string; contract: string; listed: number; via: string; created_at: number; duration_ms: number | null;
  story_score: number | null; story_word: string | null; holders_score: number | null; holders_word: string | null; total_score: number | null; investigated: number; dev: string | null; price_usd: number | null; fdv_usd: number | null; summary: string | null;
}
export interface BoardRowChecked extends ReportRow { checks: number }
export type BoardList = "latest" | "most" | "real" | "larp";
export interface BoardQuery { list: BoardList; q: string; story: "any" | "real" | "larp" | "scam"; holders: "any" | "fair" | "hide-rigged"; rank: "story" | "holders" | "total"; window: "24h" | "7d" | "all"; limit: number }
export const BOARD_DEFAULTS: BoardQuery = { list: "latest", q: "", story: "any", holders: "any", rank: "total", window: "7d", limit: 40 };
/** Reads board options from a URL's query, keeping only known values. */
export function boardQuery(params: URLSearchParams): BoardQuery {
  const pick = <T extends string>(name: string, allowed: readonly T[], fallback: T): T => (allowed as readonly string[]).includes(params.get(name) ?? "") ? params.get(name) as T : fallback;
  return {
    list: pick("list", ["latest", "most", "real", "larp"], BOARD_DEFAULTS.list), q: (params.get("q") ?? "").trim().slice(0, 64),
    story: pick("story", ["any", "real", "larp", "scam"], "any"), holders: pick("holders", ["any", "fair", "hide-rigged"], "any"),
    rank: pick("rank", ["story", "holders", "total"], "total"), window: pick("window", ["24h", "7d", "all"], "7d"), limit: BOARD_DEFAULTS.limit,
  };
}

export function randomId(bytes = 12): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export class Store {
  readonly db: D1Database;
  private readonly now: () => number;
  constructor(db: D1Database, now: () => number = Date.now) { this.db = db; this.now = now; }

  async save(result: CheckResult, options: { listed: boolean; via: "web" | "telegram" | "x" }): Promise<string> {
    const id = randomId();
    const t = result.target!; const sc = scoresOf(result); const m = result.market.status === "ok" ? result.market.value ?? null : null;
    const summary = result.agent?.status === "done" ? result.agent.summary : null;
    await this.db.prepare("INSERT INTO reports (id, address, symbol, name, story, holders, contract, listed, via, created_at, duration_ms, result, story_score, story_word, holders_score, holders_word, total_score, investigated, dev, price_usd, fdv_usd, summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, t.address.toLowerCase(), t.symbol, t.name, result.narrative.status, result.distribution.status, coinStamp(result).stamp, options.listed ? 1 : 0, options.via, this.now(), result.durationMs ?? null, JSON.stringify(result),
        sc.story, sc.storyWord, sc.holders, sc.holdersWord, sc.total, result.agent?.status === "done" ? 1 : 0, result.dev?.toLowerCase() ?? null, m?.priceUsd ?? null, m?.fdvUsd ?? null, summary).run();
    // About one write in twenty also clears what has expired: bounded work, no scheduled job.
    if (Math.random() < 0.05) await this.cleanup().catch(() => undefined);
    return id;
  }
  async cleanup(): Promise<void> {
    const now = this.now();
    await this.db.batch([
      this.db.prepare("DELETE FROM reports WHERE id IN (SELECT id FROM reports WHERE created_at < ? LIMIT 200)").bind(now - RETENTION_DAYS * 86_400_000),
      this.db.prepare("DELETE FROM quotas WHERE key IN (SELECT key FROM quotas WHERE window_start < ? LIMIT 500)").bind(now - 2 * DAY_MS),
    ]);
  }
  async report(id: string): Promise<{ row: ReportRow; result: CheckResult } | null> {
    if (!/^[A-Za-z0-9_-]{8,32}$/.test(id)) return null;
    const row = await this.db.prepare("SELECT * FROM reports WHERE id = ?").bind(id).first<ReportRow & { result: string }>();
    if (!row) return null;
    const { result, ...rest } = row;
    const parsed = JSON.parse(result) as CheckResult;
    if (rest.story_score === null) {
      // A report saved before scores existed: score it from its stored result once, so the board can list it.
      const sc = scoresOf(parsed); const m = parsed.market.status === "ok" ? parsed.market.value ?? null : null;
      Object.assign(rest, { story_score: sc.story, story_word: sc.storyWord, holders_score: sc.holders, holders_word: sc.holdersWord, total_score: sc.total, price_usd: m?.priceUsd ?? null, fdv_usd: m?.fdvUsd ?? null });
      await this.db.prepare("UPDATE reports SET story_score = ?, story_word = ?, holders_score = ?, holders_word = ?, total_score = ?, price_usd = ?, fdv_usd = ? WHERE id = ?").bind(sc.story, sc.storyWord, sc.holders, sc.holdersWord, sc.total, rest.price_usd, rest.fdv_usd, id).run().catch(() => undefined);
    }
    return { row: rest, result: parsed };
  }
  /** The newest listed report of a coin, if any (reports with a person's own claim are never reused for others). */
  async latestFor(address: string, maxAgeMs?: number): Promise<ReportRow | null> {
    const since = maxAgeMs === undefined ? 0 : this.now() - maxAgeMs;
    return this.db.prepare(`SELECT ${COLUMNS} FROM reports WHERE address = ? AND listed = 1 AND created_at >= ? ORDER BY created_at DESC LIMIT 1`).bind(address.toLowerCase(), since).first<ReportRow>();
  }
  /** Latest listed verdict per coin for a set of addresses (board chips). */
  async verdicts(addresses: string[]): Promise<Map<string, ReportRow>> {
    const list = [...new Set(addresses.map((item) => item.toLowerCase()))].slice(0, 50);
    if (!list.length) return new Map();
    const marks = list.map(() => "?").join(",");
    const rows = await this.db.prepare(`SELECT ${COLUMNS.split(", ").map((c) => `r.${c}`).join(", ")} FROM reports r JOIN (SELECT address, MAX(created_at) AS at FROM reports WHERE listed = 1 AND address IN (${marks}) GROUP BY address) m ON r.address = m.address AND r.created_at = m.at WHERE r.listed = 1`).bind(...list).all<ReportRow>();
    return new Map((rows.results ?? []).map((row) => [row.address, row]));
  }
  async recent(limit = 12): Promise<ReportRow[]> {
    const rows = await this.db.prepare(`SELECT ${COLUMNS} FROM reports WHERE listed = 1 ORDER BY created_at DESC LIMIT ?`).bind(Math.min(50, limit)).all<ReportRow>();
    // One row per coin: the newest.
    const seen = new Set<string>();
    return (rows.results ?? []).filter((row) => !seen.has(row.address) && seen.add(row.address));
  }
  /**
   * Spends one free check, and says whether it may run. Per visitor: FREE_CHECKS_PER_DAY per UTC day and a short burst
   * limit; across everyone, an hourly limit. The visitor key is a salted SHA-256 of the connecting address; the address
   * itself is never stored.
   */
  async allow(visitorKey: string): Promise<{ ok: true; left: number } | { ok: false; retryAfter: number; scope: "day" | "visitor" | "global" }> {
    const now = this.now();
    const day = await this.take(`d:${visitorKey}:${utcDay(now)}`, { count: FREE_CHECKS_PER_DAY, windowMs: DAY_MS }, now);
    if (day.over) return { ok: false, retryAfter: Math.ceil((nextUtcMidnight(now) - now) / 1000), scope: "day" };
    const burst = await this.take(`v:${visitorKey}`, QUOTAS.burst, now);
    if (burst.over) return { ok: false, retryAfter: burst.retryAfter, scope: "visitor" };
    const global = await this.take(`g:${Math.floor(now / QUOTAS.global.windowMs)}`, QUOTAS.global, now);
    if (global.over) return { ok: false, retryAfter: global.retryAfter, scope: "global" };
    return { ok: true, left: Math.max(0, FREE_CHECKS_PER_DAY - day.count) };
  }
  /** Free checks left today for a visitor, without spending one. */
  async credits(visitorKey: string): Promise<{ left: number; of: number; resetsAt: string }> {
    const now = this.now();
    const row = await this.db.prepare("SELECT count FROM quotas WHERE key = ?").bind(`d:${visitorKey}:${utcDay(now)}`).first<{ count: number }>();
    return { left: Math.max(0, FREE_CHECKS_PER_DAY - (row?.count ?? 0)), of: FREE_CHECKS_PER_DAY, resetsAt: new Date(nextUtcMidnight(now)).toISOString() };
  }
  /** Counts one investigator run against the day's cap; false once the cap is reached. */
  async allowAgent(cap = AGENT_DAILY_CAP): Promise<boolean> {
    const now = this.now();
    return !(await this.take(`a:${utcDay(now)}`, { count: cap, windowMs: DAY_MS }, now)).over;
  }
  private async take(key: string, rule: { count: number; windowMs: number }, now: number): Promise<{ over: boolean; count: number; retryAfter: number }> {
    const row = await this.db.prepare("INSERT INTO quotas (key, window_start, count) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN quotas.window_start <= ? THEN 1 ELSE quotas.count + 1 END, window_start = CASE WHEN quotas.window_start <= ? THEN excluded.window_start ELSE quotas.window_start END RETURNING window_start, count")
      .bind(key, now, now - rule.windowMs, now - rule.windowMs).first<{ window_start: number; count: number }>();
    const count = row?.count ?? 1;
    return { over: count > rule.count, count, retryAfter: row ? Math.ceil((row.window_start + rule.windowMs - now) / 1000) : 0 };
  }

  /** The board: one row per coin (its latest listed check in the window), filtered, searched and ordered. */
  async board(query: BoardQuery): Promise<BoardRowChecked[]> {
    const since = query.window === "24h" ? this.now() - DAY_MS : query.window === "7d" ? this.now() - 7 * DAY_MS : 0;
    const where: string[] = ["r.listed = 1"]; const binds: unknown[] = [since];
    const q = query.q.replace(/^\$+/, "");
    if (/^0x[0-9a-fA-F]{40}$/.test(q)) { where.push("(r.address = ? OR r.dev = ?)"); binds.push(q.toLowerCase(), q.toLowerCase()); }
    else if (q) { where.push("(LOWER(r.symbol) LIKE ? OR LOWER(r.name) LIKE ? OR r.address LIKE ?)"); const like = `%${q.toLowerCase().replace(/[%_]/g, "")}%`; binds.push(like, like, `${q.toLowerCase().replace(/[%_]/g, "")}%`); }
    if (query.story === "real") where.push("r.story_score >= 65 AND r.story_word != 'Scam'");
    if (query.story === "larp") where.push("(r.story_score < 33 OR r.story_word = 'Scam')");
    if (query.story === "scam") where.push("r.story_word = 'Scam'");
    if (query.holders === "fair") where.push("r.holders_word IN ('Fair', 'Okay')");
    if (query.holders === "hide-rigged") where.push("(r.holders_word IS NULL OR r.holders_word != 'Rigged')");
    const rankColumn = query.rank === "story" ? "r.story_score" : query.rank === "holders" ? "r.holders_score" : "r.total_score";
    const order = query.list === "most" ? "latest.n DESC, r.created_at DESC" : query.list === "real" ? `${rankColumn} DESC NULLS LAST, r.created_at DESC` : query.list === "larp" ? `${rankColumn} ASC NULLS LAST, r.created_at DESC` : "r.created_at DESC";
    const sql = `WITH latest AS (SELECT address, MAX(created_at) AS at, COUNT(*) AS n FROM reports WHERE listed = 1 AND created_at >= ? GROUP BY address)
SELECT ${COLUMNS.split(", ").map((c) => `r.${c}`).join(", ")}, latest.n AS checks FROM reports r JOIN latest ON r.address = latest.address AND r.created_at = latest.at WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ?`;
    const rows = await this.db.prepare(sql).bind(...binds, Math.min(100, query.limit)).all<BoardRowChecked>();
    return rows.results ?? [];
  }
  /** Launching wallets whose coins were checked: how many coins, and how many came out real (latest check per coin). */
  async devs(limit = 8): Promise<{ dev: string; coins: number; real: number; larp: number }[]> {
    const rows = await this.db.prepare(`WITH latest AS (SELECT address, MAX(created_at) AS at FROM reports WHERE listed = 1 GROUP BY address)
SELECT r.dev AS dev, COUNT(*) AS coins, SUM(CASE WHEN r.story_score >= 65 AND r.story_word != 'Scam' THEN 1 ELSE 0 END) AS real, SUM(CASE WHEN r.story_score < 33 OR r.story_word = 'Scam' THEN 1 ELSE 0 END) AS larp
FROM reports r JOIN latest ON r.address = latest.address AND r.created_at = latest.at WHERE r.listed = 1 AND r.dev IS NOT NULL GROUP BY r.dev ORDER BY real DESC, coins DESC LIMIT ?`).bind(limit).all<{ dev: string; coins: number; real: number; larp: number }>();
    return rows.results ?? [];
  }
  async getKv(key: string): Promise<string | null> { return (await this.db.prepare("SELECT value FROM kv WHERE key = ?").bind(key).first<{ value: string }>())?.value ?? null; }
  async setKv(key: string, value: string): Promise<void> { await this.db.prepare("INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(key, value, this.now()).run(); }
  history(): CaptureHistory {
    return {
      earliest: async (url) => {
        const row = await this.db.prepare("SELECT sha256, first_seen_at, statements FROM captures WHERE url = ?").bind(url).first<{ sha256: string; first_seen_at: number; statements: string }>();
        return row ? { sha256: row.sha256, firstSeenAt: row.first_seen_at, statements: JSON.parse(row.statements) as Statement[] } : null;
      },
      remember: async (url, sha256, statements, at) => {
        await this.db.prepare("INSERT INTO captures (url, sha256, first_seen_at, statements) VALUES (?, ?, ?, ?) ON CONFLICT(url) DO NOTHING").bind(url, sha256, at, JSON.stringify(statements)).run();
      },
    };
  }
}

export async function visitorKey(ip: string, salt: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}:${ip}`);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].slice(0, 16).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
