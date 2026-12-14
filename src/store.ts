// ElyLarp's D1 store: finished reports, short-lived quota counters and source-page history. Every query is bounded.
// Cleanup runs inline with writes (no cron): reports older than RETENTION_DAYS and quota windows older than an hour.

import { coinStamp, type CheckResult } from "./check/check-result.ts";
import type { CaptureHistory } from "./check/narrative/collect.ts";
import type { Statement } from "./check/narrative/extract.ts";

export const RETENTION_DAYS = 30;
export const QUOTAS = { perVisitor: { count: 6, windowMs: 10 * 60_000 }, global: { count: 300, windowMs: 60 * 60_000 } } as const;
/** A check of the same coin within this time is answered from the stored report instead of read again. */
export const REUSE_MS = 3 * 60_000;

export interface ReportRow { id: string; address: string; symbol: string | null; name: string | null; story: string; holders: string; contract: string; listed: number; via: string; created_at: number; duration_ms: number | null }

export function randomId(bytes = 12): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export class Store {
  readonly db: D1Database;
  private readonly now: () => number;
  constructor(db: D1Database, now: () => number = Date.now) { this.db = db; this.now = now; }

  async save(result: CheckResult, options: { listed: boolean; via: "web" | "telegram" }): Promise<string> {
    const id = randomId();
    const t = result.target!;
    await this.db.prepare("INSERT INTO reports (id, address, symbol, name, story, holders, contract, listed, via, created_at, duration_ms, result) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, t.address.toLowerCase(), t.symbol, t.name, result.narrative.status, result.distribution.status, coinStamp(result).stamp, options.listed ? 1 : 0, options.via, this.now(), result.durationMs ?? null, JSON.stringify(result)).run();
    // About one write in twenty also clears what has expired: bounded work, no scheduled job.
    if (Math.random() < 0.05) await this.cleanup().catch(() => undefined);
    return id;
  }
  async cleanup(): Promise<void> {
    const now = this.now();
    await this.db.batch([
      this.db.prepare("DELETE FROM reports WHERE id IN (SELECT id FROM reports WHERE created_at < ? LIMIT 200)").bind(now - RETENTION_DAYS * 86_400_000),
      this.db.prepare("DELETE FROM quotas WHERE key IN (SELECT key FROM quotas WHERE window_start < ? LIMIT 500)").bind(now - QUOTAS.global.windowMs),
    ]);
  }
  async report(id: string): Promise<{ row: ReportRow; result: CheckResult } | null> {
    if (!/^[A-Za-z0-9_-]{8,32}$/.test(id)) return null;
    const row = await this.db.prepare("SELECT * FROM reports WHERE id = ?").bind(id).first<ReportRow & { result: string }>();
    if (!row) return null;
    const { result, ...rest } = row;
    return { row: rest, result: JSON.parse(result) as CheckResult };
  }
  /** The newest listed report of a coin, if any (reports with a person's own claim are never reused for others). */
  async latestFor(address: string, maxAgeMs?: number): Promise<ReportRow | null> {
    const since = maxAgeMs === undefined ? 0 : this.now() - maxAgeMs;
    return this.db.prepare("SELECT id, address, symbol, name, story, holders, contract, listed, via, created_at, duration_ms FROM reports WHERE address = ? AND listed = 1 AND created_at >= ? ORDER BY created_at DESC LIMIT 1").bind(address.toLowerCase(), since).first<ReportRow>();
  }
  /** Latest listed verdict per coin for a set of addresses (board chips). */
  async verdicts(addresses: string[]): Promise<Map<string, ReportRow>> {
    const list = [...new Set(addresses.map((item) => item.toLowerCase()))].slice(0, 50);
    if (!list.length) return new Map();
    const marks = list.map(() => "?").join(",");
    const rows = await this.db.prepare(`SELECT r.id, r.address, r.symbol, r.name, r.story, r.holders, r.contract, r.listed, r.via, r.created_at, r.duration_ms FROM reports r JOIN (SELECT address, MAX(created_at) AS at FROM reports WHERE listed = 1 AND address IN (${marks}) GROUP BY address) m ON r.address = m.address AND r.created_at = m.at WHERE r.listed = 1`).bind(...list).all<ReportRow>();
    return new Map((rows.results ?? []).map((row) => [row.address, row]));
  }
  async recent(limit = 12): Promise<ReportRow[]> {
    const rows = await this.db.prepare("SELECT id, address, symbol, name, story, holders, contract, listed, via, created_at, duration_ms FROM reports WHERE listed = 1 ORDER BY created_at DESC LIMIT ?").bind(Math.min(50, limit)).all<ReportRow>();
    // One row per coin: the newest.
    const seen = new Set<string>();
    return (rows.results ?? []).filter((row) => !seen.has(row.address) && seen.add(row.address));
  }
  /**
   * Counts one check against the visitor's window and the global hour, and says whether it may run. The visitor key is
   * a salted SHA-256 of the connecting address; the address itself is never stored.
   */
  async allow(visitorKey: string): Promise<{ ok: true } | { ok: false; retryAfter: number; scope: "visitor" | "global" }> {
    const now = this.now();
    const take = async (key: string, rule: { count: number; windowMs: number }) => {
      const row = await this.db.prepare("INSERT INTO quotas (key, window_start, count) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN quotas.window_start <= ? THEN 1 ELSE quotas.count + 1 END, window_start = CASE WHEN quotas.window_start <= ? THEN excluded.window_start ELSE quotas.window_start END RETURNING window_start, count")
        .bind(key, now, now - rule.windowMs, now - rule.windowMs).first<{ window_start: number; count: number }>();
      return row && row.count > rule.count ? Math.ceil((row.window_start + rule.windowMs - now) / 1000) : 0;
    };
    const visitor = await take(`v:${visitorKey}`, QUOTAS.perVisitor);
    if (visitor) return { ok: false, retryAfter: visitor, scope: "visitor" };
    const global = await take(`g:${Math.floor(now / QUOTAS.global.windowMs)}`, QUOTAS.global);
    if (global) return { ok: false, retryAfter: global, scope: "global" };
    return { ok: true };
  }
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
