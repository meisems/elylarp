import { AppError } from "./core.ts";
import { fetchBlocked, LINK_LIMITS, sha256Hex } from "./links.ts";

// Server-side capture of public project sources (claim history, evidence links). Every hop is validated
// before it is requested: HTTPS, a public DNS name, no credentials or ports, and DNS answers that resolve
// only to public addresses (checked over DNS-over-HTTPS). Cloudflare Workers cannot reach private networks,
// so the DNS check is defence in depth against rebinding, not the only barrier. Responses are restricted to
// text types and a byte budget, and the content is only ever stored and rendered as inert text.

export const SOURCE_LIMITS = { bytes: LINK_LIMITS.bytes, redirects: 3, timeoutMs: 8000, hostSpacingMs: 30_000, urlLength: 500 };
const TEXT_TYPES = /^(text\/html|application\/xhtml\+xml|text\/plain)\b/i;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const USER_AGENT = "ElyLarpCapture/1.0 (deterministic evidence collection; no scripts executed)";
const TRACKING = /^(utm_[a-z]+|fbclid|gclid|mc_cid|mc_eid|ref_src)$/i;
const LOGIN_PATH = /\/(log-?in|sign-?in|auth(?:enticate)?|sso|account\/login)(?:\/|$|\?)/i;

/** The stored identity of a source URL: https, lowercase host, no fragment or tracking parameters. Throws on unsafe targets. */
export function canonicalSourceUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > SOURCE_LIMITS.urlLength) throw new AppError(`A source must be a public HTTPS URL under ${SOURCE_LIMITS.urlLength} characters.`);
  const blocked = fetchBlocked(value.trim()); if (blocked) throw new AppError(blocked);
  const url = new URL(value.trim()); url.hash = ""; url.hostname = url.hostname.toLowerCase();
  for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
  return url.toString();
}

function ipv4Private(ip: string): boolean {
  const parts = ip.split(".").map(Number); if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b, c] = parts;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
    || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113) || a >= 224;
}
/** True for loopback, private, link-local, documentation, multicast, and reserved addresses (IPv4 and IPv6). */
export function privateAddress(ip: string): boolean {
  const value = ip.trim().toLowerCase();
  if (/^\d+\.\d+\.\d+\.\d+$/.test(value)) return ipv4Private(value);
  if (!value.includes(":")) return true;
  const mapped = /^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(value); if (mapped) return ipv4Private(mapped[1]);
  if (value === "::" || value === "::1") return true;
  const first = Number.parseInt(value.split(":")[0] || "0", 16);
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00 || value.startsWith("2001:db8:") || value.startsWith("2001:0db8:");
}
export type DnsCheck = (host: string) => Promise<{ ok: true } | { ok: false; error: string }>;
/** A, then AAAA, over Cloudflare DNS-over-HTTPS. Any private answer, or no answer at all, refuses the host. */
export function dohCheck(fetcher: typeof fetch = fetch): DnsCheck {
  return async (host) => {
    const answers: string[] = [];
    for (const type of ["A", "AAAA"]) {
      try {
        const response = await fetcher(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(4000) });
        if (!response.ok) return { ok: false, error: "The source's DNS could not be checked, so it was not requested." };
        const body = await response.json() as { Answer?: { type?: number; data?: string }[] };
        for (const answer of body.Answer ?? []) if ((answer.type === 1 || answer.type === 28) && typeof answer.data === "string") answers.push(answer.data);
      } catch { return { ok: false, error: "The source's DNS could not be checked, so it was not requested." }; }
    }
    if (!answers.length) return { ok: false, error: "The source's host name does not resolve." };
    if (answers.some(privateAddress)) return { ok: false, error: "The source's host name resolves to a private or reserved address and is not requested." };
    return { ok: true };
  };
}

export type CaptureStatus = "captured" | "failed" | "blocked" | "login-required" | "unsupported-content" | "rate-limited";
export type Capture = { status: "captured"; finalUrl: string; redirects: string[]; httpStatus: number; contentType: string; text: string; bytesRead: number; truncated: boolean; sha256: string; retrievedAt: string }
  | { status: Exclude<CaptureStatus, "captured">; redirects: string[]; httpStatus?: number; error: string; retrievedAt: string };

/** Host spacing: at most one capture per host per window. Shared through the records database. */
export async function claimHostSlot(db: D1Database, host: string, now = Date.now()): Promise<boolean> {
  const result = await db.prepare("INSERT INTO fetch_hosts (host, last_fetch_at) VALUES (?, ?) ON CONFLICT(host) DO UPDATE SET last_fetch_at = excluded.last_fetch_at WHERE fetch_hosts.last_fetch_at <= ?").bind(host, now, now - SOURCE_LIMITS.hostSpacingMs).run();
  return (result.meta?.changes ?? 0) > 0;
}

/** One controlled GET of a public text source. Never throws for remote failures; the status says what happened. */
export async function captureSource(url: string, options: { fetcher?: typeof fetch; dns?: DnsCheck; now?: () => Date } = {}): Promise<Capture> {
  const fetcher = options.fetcher ?? fetch; const dns = options.dns ?? dohCheck(fetcher); const retrievedAt = (options.now ?? (() => new Date()))().toISOString();
  const redirects: string[] = []; let current = url;
  for (let hop = 0; ; hop++) {
    const blocked = fetchBlocked(current); if (blocked) return { status: "blocked", redirects, error: blocked, retrievedAt };
    const resolved = await dns(new URL(current).hostname); if (!resolved.ok) return { status: "blocked", redirects, error: resolved.error, retrievedAt };
    let response: Response;
    try { response = await fetcher(current, { redirect: "manual", headers: { accept: "text/html,application/xhtml+xml,text/plain;q=0.9", "user-agent": USER_AGENT }, signal: AbortSignal.timeout(SOURCE_LIMITS.timeoutMs) }); }
    catch { return { status: "failed", redirects, error: `The source could not be reached or did not respond within ${SOURCE_LIMITS.timeoutMs / 1000} seconds.`, retrievedAt }; }
    if (REDIRECTS.has(response.status)) {
      await response.body?.cancel().catch(() => undefined);
      const location = response.headers.get("location");
      if (!location) return { status: "failed", redirects, httpStatus: response.status, error: "A redirect without a location.", retrievedAt };
      if (hop >= SOURCE_LIMITS.redirects) return { status: "blocked", redirects, httpStatus: response.status, error: `More than ${SOURCE_LIMITS.redirects} redirects.`, retrievedAt };
      try { current = new URL(location, current).toString(); } catch { return { status: "blocked", redirects, error: "The redirect location is not a valid URL.", retrievedAt }; }
      redirects.push(current);
      if (LOGIN_PATH.test(new URL(current).pathname)) return { status: "login-required", redirects, httpStatus: response.status, error: "The source redirects to a sign-in page. Access controls are not bypassed.", retrievedAt };
      continue;
    }
    if (response.status === 401 || response.status === 403) { await response.body?.cancel().catch(() => undefined); return { status: response.status === 401 ? "login-required" : "blocked", redirects, httpStatus: response.status, error: `HTTP ${response.status}: the source refused anonymous access.`, retrievedAt }; }
    if (response.status === 429) { await response.body?.cancel().catch(() => undefined); return { status: "rate-limited", redirects, httpStatus: 429, error: "The source asked us to slow down (HTTP 429).", retrievedAt }; }
    if (response.status < 200 || response.status >= 300) { await response.body?.cancel().catch(() => undefined); return { status: "failed", redirects, httpStatus: response.status, error: `HTTP ${response.status}.`, retrievedAt }; }
    const contentType = (response.headers.get("content-type") ?? "").slice(0, 100);
    if (!TEXT_TYPES.test(contentType)) { await response.body?.cancel().catch(() => undefined); return { status: "unsupported-content", redirects, httpStatus: response.status, error: `Content type ${contentType || "unknown"} is not captured; only HTML and plain text are.`, retrievedAt }; }
    const reader = response.body?.getReader(); const parts: Uint8Array[] = []; let size = 0; let truncated = false;
    try {
      while (reader) { const { done, value } = await reader.read(); if (done) break; const room = SOURCE_LIMITS.bytes - size; if (value.length >= room) { parts.push(value.slice(0, room)); size += room; truncated = true; await reader.cancel().catch(() => undefined); break; } parts.push(value); size += value.length; }
    } catch { return { status: "failed", redirects, httpStatus: response.status, error: "The response body could not be read.", retrievedAt }; }
    const bytes = new Uint8Array(size); let offset = 0; for (const part of parts) { bytes.set(part, offset); offset += part.length; }
    return { status: "captured", finalUrl: current, redirects, httpStatus: response.status, contentType, text: new TextDecoder("utf-8").decode(bytes), bytesRead: size, truncated, sha256: await sha256Hex(bytes), retrievedAt };
  }
}
