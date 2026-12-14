// A small D1 stand-in on Node's built-in SQLite, migrated from migrations/*.sql. It keeps the D1 semantics the code
// relies on: prepare/bind/first/all/run, meta.changes, RETURNING, and batch() as one transaction that rolls back.
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

type Result = { results: Record<string, unknown>[]; success: true; meta: { changes: number } };
class Statement {
  private readonly sqlite: DatabaseSync; readonly sql: string; private readonly params: SQLInputValue[];
  constructor(sqlite: DatabaseSync, sql: string, params: SQLInputValue[] = []) { this.sqlite = sqlite; this.sql = sql; this.params = params; }
  bind(...params: unknown[]) { return new Statement(this.sqlite, this.sql, params.map((value) => (value === undefined ? null : value) as SQLInputValue)); }
  execute(): Result {
    const statement = this.sqlite.prepare(this.sql);
    if (statement.columns().length) { const before = this.sqlite.prepare("SELECT total_changes() AS n").get() as { n: number }; const results = statement.all(...this.params) as Record<string, unknown>[]; const after = this.sqlite.prepare("SELECT total_changes() AS n").get() as { n: number }; return { results, success: true, meta: { changes: after.n - before.n } }; }
    const info = statement.run(...this.params);
    return { results: [], success: true, meta: { changes: Number(info.changes) } };
  }
  async first<T>(column?: string): Promise<T | null> { const row = this.execute().results[0]; return (row === undefined ? null : column ? row[column] : row) as T | null; }
  async all<T>() { return this.execute() as unknown as { results: T[]; success: true; meta: { changes: number } }; }
  async run() { return this.execute(); }
}

export function memoryD1(dir = new URL("../migrations/", import.meta.url)): { db: D1Database; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(":memory:");
  for (const name of readdirSync(dir).filter((file) => file.endsWith(".sql")).sort()) sqlite.exec(readFileSync(new URL(name, dir), "utf8"));
  const db = {
    prepare: (sql: string) => new Statement(sqlite, sql),
    async batch(statements: Statement[]) {
      sqlite.exec("BEGIN");
      try { const out = statements.map((statement) => statement.execute()); sqlite.exec("COMMIT"); return out; }
      catch (error) { sqlite.exec("ROLLBACK"); throw error; }
    },
    async exec(sql: string) { sqlite.exec(sql); return { count: 0, duration: 0 }; },
  };
  return { db: db as unknown as D1Database, sqlite };
}
