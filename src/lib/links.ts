// Guarded HTTPS fetching for public pages: which URLs may be fetched, and a bounded GET that re-validates every redirect.

export const LINK_LIMITS = { bytes: 512 * 1024, redirects: 3, timeoutMs: 8000 };
const USER_AGENT = "ElyLarpFetch/1.0 (deterministic evidence collection; no scripts executed)";
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

/** Only plain public DNS names over default HTTPS are fetched; IP literals and internal-looking names are refused. */
export function fetchBlocked(value: string): string | null {
  let url: URL; try { url = new URL(value); } catch { return "The link is not a valid URL."; }
  if (url.protocol !== "https:") return "Only HTTPS links are fetched.";
  if (url.username || url.password) return "Links with embedded credentials are not fetched.";
  if (url.port) return "Links with a non-default port are not fetched.";
  const host = url.hostname.toLowerCase();
  if (host.includes(":") || host.startsWith("[") || /^[0-9.]+$/.test(host) || /^0x[0-9a-f]+$/.test(host)) return "IP address links are not fetched; a public domain name is required.";
  if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(host)) return "The link does not use a public domain name.";
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|example)$/.test(host)) return "Reserved or internal domain names are not fetched.";
  return null;
}

async function readBounded(response: Response, limit: number): Promise<{ bytes: Uint8Array<ArrayBuffer>; truncated: boolean }> {
  const reader = response.body?.getReader();
  if (!reader) return { bytes: new Uint8Array(), truncated: false };
  const parts: Uint8Array[] = []; let size = 0; let truncated = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const room = limit - size;
    // Reaching the budget stops reading, so any remaining body is unread.
    if (value.length >= room) { parts.push(value.slice(0, room)); size += room; truncated = true; break; }
    parts.push(value); size += value.length;
  }
  if (truncated) await reader.cancel().catch(() => undefined);
  const bytes = new Uint8Array(size); let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return { bytes, truncated };
}

export type SafeFetch = { ok: true; finalUrl: string; redirects: string[]; status: number; contentType: string; bytes: Uint8Array<ArrayBuffer>; truncated: boolean } | { ok: false; redirects: string[]; error: string };
/** GET with every redirect hop re-validated, a timeout, and a byte budget. No cookies or scripts. */
export async function safeFetch(url: string, accept: string, maxBytes: number, fetcher: typeof fetch = fetch): Promise<SafeFetch> {
  const redirects: string[] = []; let current = url;
  for (let hop = 0; ; hop++) {
    const blocked = fetchBlocked(current); if (blocked) return { ok: false, redirects, error: blocked };
    let response: Response;
    try { response = await fetcher(current, { redirect: "manual", headers: { accept, "user-agent": USER_AGENT }, signal: AbortSignal.timeout(LINK_LIMITS.timeoutMs) }); }
    catch { return { ok: false, redirects, error: `The page could not be reached or did not respond within ${LINK_LIMITS.timeoutMs / 1000} seconds.` }; }
    if (REDIRECTS.has(response.status)) {
      await response.body?.cancel().catch(() => undefined);
      const location = response.headers.get("location");
      if (!location) return { ok: false, redirects, error: `HTTP ${response.status} redirect without a location.` };
      if (hop >= LINK_LIMITS.redirects) return { ok: false, redirects, error: `More than ${LINK_LIMITS.redirects} redirects.` };
      try { current = new URL(location, current).toString(); } catch { return { ok: false, redirects, error: "The redirect location is not a valid URL." }; }
      redirects.push(current); continue;
    }
    try { const { bytes, truncated } = await readBounded(response, maxBytes); return { ok: true, finalUrl: current, redirects, status: response.status, contentType: (response.headers.get("content-type") ?? "").slice(0, 100), bytes, truncated }; }
    catch { return { ok: false, redirects, error: "The response body could not be read." }; }
  }
}
export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return "0x" + [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
