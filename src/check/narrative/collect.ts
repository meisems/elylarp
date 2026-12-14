// Source collection for one check: public project pages through the existing guarded capture (lib/source-fetch.ts:
// HTTPS, public DNS names only, every redirect re-validated, DNS answers checked for private addresses, 512 KB, 8 s,
// text types only, no scripts), and linked public GitHub repositories through GitHub's REST API (fixed host). What could
// not be read is recorded as missing coverage, never filled in.

import { captureSource, type DnsCheck } from "../../lib/source-fetch.ts";
import { safeFetch } from "../../lib/links.ts";
import type { SourceRecord } from "../check-result.ts";
import { readPage, type PageReading, type Statement } from "./extract.ts";

export const NARRATIVE_LIMITS = { pages: 3, repositories: 2, statementsStored: 40 } as const;

export interface CapturedPage { record: SourceRecord; reading: PageReading | null; previous: { firstSeenAt: string; statements: Statement[] } | null }
export interface RepoEvidence {
  url: string; status: "public" | "missing" | "unavailable"; capturedAt: string; detail: string;
  pushedAt?: string; archived?: boolean; releases?: { tag: string; publishedAt: string | null }[]; description?: string | null;
}
/** Capture history ElyLarp itself recorded (larp_captures). It starts with ElyLarp's first capture of a URL. */
export interface CaptureHistory {
  earliest(url: string): Promise<{ sha256: string; firstSeenAt: number; statements: Statement[] } | null>;
  remember(url: string, sha256: string, statements: Statement[], at: number): Promise<void>;
}
export interface CollectDeps { fetcher?: typeof fetch; dns?: DnsCheck; history?: CaptureHistory; now?: () => number }

export async function capturePage(url: string, deps: CollectDeps): Promise<CapturedPage> {
  const now = deps.now ?? Date.now;
  const capture = await captureSource(url, { fetcher: deps.fetcher, dns: deps.dns, now: () => new Date(now()) });
  if (capture.status !== "captured") return { record: { url, kind: "page", status: capture.status, httpStatus: capture.httpStatus, capturedAt: capture.retrievedAt, error: capture.error }, reading: null, previous: null };
  const reading = readPage(capture.text, capture.contentType);
  let previous: CapturedPage["previous"] = null;
  if (deps.history) {
    const earliest = await deps.history.earliest(url).catch(() => null);
    if (earliest && earliest.sha256 !== capture.sha256) previous = { firstSeenAt: new Date(earliest.firstSeenAt).toISOString(), statements: earliest.statements };
    await deps.history.remember(url, capture.sha256, reading.statements.slice(0, NARRATIVE_LIMITS.statementsStored), now()).catch(() => undefined);
  }
  return {
    record: { url, kind: "page", status: "captured", finalUrl: capture.finalUrl, httpStatus: capture.httpStatus, sha256: capture.sha256, capturedAt: capture.retrievedAt, bytes: capture.bytesRead, truncated: capture.truncated, title: reading.title ?? undefined, injectionText: reading.injection || undefined, ...(previous ? { firstCapturedAt: previous.firstSeenAt } : {}) },
    reading, previous,
  };
}

const REPO = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})\/?$/i;
async function githubJson(path: string, fetcher?: typeof fetch): Promise<{ status: number; body: unknown } | null> {
  const result = await safeFetch(`https://api.github.com${path}`, "application/vnd.github+json", 256 * 1024, fetcher);
  if (!result.ok) return null;
  try { return { status: result.status, body: JSON.parse(new TextDecoder().decode(result.bytes)) }; } catch { return { status: result.status, body: null }; }
}
/** A public repository's existence and release history. Activity alone never shows that a product works. */
export async function readRepository(url: string, deps: CollectDeps): Promise<RepoEvidence> {
  const capturedAt = new Date((deps.now ?? Date.now)()).toISOString();
  const match = REPO.exec(url);
  if (!match) return { url, status: "unavailable", capturedAt, detail: "Not a github.com/owner/repository link." };
  const [, owner, name] = match;
  const repo = await githubJson(`/repos/${owner}/${name}`, deps.fetcher);
  if (!repo) return { url, status: "unavailable", capturedAt, detail: "GitHub's API could not be reached." };
  if (repo.status === 404) return { url, status: "missing", capturedAt, detail: "GitHub answers 404: the repository does not exist or is private." };
  if (repo.status === 403 || repo.status === 429) return { url, status: "unavailable", capturedAt, detail: "GitHub's anonymous rate limit was reached, so the repository was not read." };
  const body = repo.body as { private?: boolean; archived?: boolean; pushed_at?: string; description?: string | null } | null;
  if (repo.status !== 200 || !body) return { url, status: "unavailable", capturedAt, detail: `GitHub answered HTTP ${repo.status}.` };
  const releases = await githubJson(`/repos/${owner}/${name}/releases?per_page=3`, deps.fetcher);
  const list = releases?.status === 200 && Array.isArray(releases.body) ? (releases.body as { tag_name?: string; published_at?: string | null }[]).slice(0, 3).map((item) => ({ tag: String(item.tag_name ?? "").slice(0, 60), publishedAt: item.published_at ?? null })) : undefined;
  return { url, status: "public", capturedAt, detail: "Public repository.", pushedAt: body.pushed_at, archived: body.archived === true, releases: list, description: typeof body.description === "string" ? body.description.slice(0, 200) : null };
}
