// ElyLarp Worker. One D1 binding (DB); no cron, no Durable Objects: every check runs when someone asks for one.
// Routes: / (check + board), /check (no-JS check), /r/<id> (report), /docs/*, /api/check (streamed check),
// /api/r/<id>, /api/board, /logo/<address>, /api/telegram (bot webhook, off until configured).

import { BRAND } from "./brand.ts";
import { elysiumMarketAndInfo } from "./chain/elysium-api.ts";
import { GECKO, geckoGet, knownImage, trendingBoard } from "./chain/gecko.ts";
import { coinStamp, type CheckResult } from "./check/check-result.ts";
import { runCheck, type CheckEvent } from "./check/run.ts";
import { networkWithRpc, PRIMARY_NETWORK } from "./lib/network.ts";
import { resolveText } from "./intake.ts";
import { REUSE_MS, Store, visitorKey } from "./store.ts";
import { handleTelegram, telegramReady } from "./telegram.ts";
import { serveAsset, serveFavicon } from "./web/assets.ts";
import { docPage } from "./web/docs.ts";
import { page, THEME_SCRIPT } from "./web/layout.ts";
import { MARK } from "./web/images.ts";
import { homeMain, notFoundMain, reportMain } from "./web/pages.ts";

export interface Env {
  DB: D1Database;
  /** Optional public origin (e.g. https://elylarp.example); otherwise the request's own origin. */
  ELYLARP_PUBLIC_URL?: string;
  /** Comma-separated Elysium public RPC endpoints (overrides default list when non-empty). */
  RPC_URLS?: string;
  /** Secret: salt for hashing visitors' addresses in the quota table. */
  ELYLARP_HASH_SALT?: string;
  /** Secrets for the Telegram bot; the bot stays off until both exist and BRAND.telegramBot is set. */
  ELYLARP_TELEGRAM_TOKEN?: string;
  ELYLARP_TELEGRAM_SECRET?: string;
}

let scriptHash: Promise<string> | null = null;
const sha256b64 = async (text: string) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))));
async function securityHeaders(): Promise<Record<string, string>> {
  scriptHash ??= sha256b64(THEME_SCRIPT);
  return {
    "content-security-policy": `default-src 'none'; script-src 'self' 'sha256-${await scriptHash}'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
    "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", "x-frame-options": "DENY",
    "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()", "cross-origin-opener-policy": "same-origin",
  };
}
async function html(body: string, status = 200, cache = "no-cache"): Promise<Response> {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": cache, ...(await securityHeaders()) } });
}
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra } });
const originOf = (env: Env, url: URL) => (BRAND.domain || env.ELYLARP_PUBLIC_URL || url.origin).replace(/\/$/, "");

export type Emit = (event: CheckEvent | { t: "note"; text: string; tone?: string } | { t: "choose"; text: string; options: { label: string; value: string }[] } | { t: "reuse"; url: string; id: string; text: string }) => void;
/** Resolves the text, applies quotas and reuse, runs the check and stores it. Returns the report id, or null. */
export async function checkFlow(env: Env, q: string, who: string, via: "web" | "telegram", origin: string, emit: Emit): Promise<{ id: string; result: CheckResult } | null> {
  const store = new Store(env.DB);
  const resolved = await resolveText(q);
  if (resolved.type === "refuse") { emit({ t: "error", message: resolved.reason }); return null; }
  if (resolved.type === "choose") { emit({ t: "choose", text: resolved.text, options: resolved.options }); return null; }
  const { input, notes } = resolved;
  for (const text of notes) emit({ t: "note", text });
  const listed = !input.claim && !input.urls.length;
  if (listed) {
    const recent = await store.latestFor(input.address, REUSE_MS).catch(() => null);
    if (recent) {
      const report = await store.report(recent.id);
      emit({ t: "reuse", id: recent.id, url: `${origin}/r/${recent.id}`, text: `This coin was checked ${Math.round((Date.now() - recent.created_at) / 1000)} s ago; opening that report.` });
      return report ? { id: recent.id, result: report.result } : null;
    }
  }
  const allowed = await store.allow(await visitorKey(who, env.ELYLARP_HASH_SALT ?? "elylarp-dev-salt"));
  if (!allowed.ok) { emit({ t: "error", message: allowed.scope === "visitor" ? `Too many checks from you just now. Try again in ${Math.ceil(allowed.retryAfter / 60)} min.` : `${BRAND.name} has reached its hourly check limit. Try again in ${Math.ceil(allowed.retryAfter / 60)} min.` }); return null; }
  const result = await runCheck(input, { network: networkWithRpc(env.RPC_URLS), collect: { history: store.history() } }, emit);
  result.notes.push(...notes);
  if (!result.target?.contract) { emit({ t: "error", message: result.log.find((line) => /No contract|did not answer/.test(line.text))?.text ?? "No coin was found at that address on Elysium." }); return null; }
  const id = await store.save(result, { listed, via });
  emit({ t: "result", id, listed, result } as CheckEvent);
  return { id, result };
}

async function home(env: Env): Promise<string> {
  const store = new Store(env.DB);
  const board = await trendingBoard().catch(() => null);
  const [verdicts, recent] = await Promise.all([store.verdicts((board ?? []).map((row) => row.address)).catch(() => new Map()), store.recent(16).catch(() => [])]);
  return homeMain(board, verdicts, recent);
}

/** The coin's logo from AgoraDEX/Montra/GeckoTerminal image hosts, served from here (raster only, 300 KB) and cached a day. */
async function logo(request: Request, address: string): Promise<Response> {
  const edge = (caches as unknown as { default: Cache }).default;
  const key = new Request(new URL(`/logo/${address}`, request.url).toString());
  const hit = await edge.match(key).catch(() => undefined); if (hit) return hit;
  const none = (status = 404) => new Response("no logo", { status, headers: { "cache-control": "public, max-age=3600" } });
  let src = knownImage(address);
  if (!src) {
    const ely = await elysiumMarketAndInfo(address).catch(() => null);
    src = ely?.info?.image ?? null;
  }
  if (!src) {
    const body = await geckoGet(`/networks/${GECKO.network}/tokens/${address}`, 86_400);
    const url = (body?.data as { attributes?: { image_url?: unknown } } | undefined)?.attributes?.image_url;
    src = typeof url === "string" ? url : null;
  }
  if (!src || !/^https:\/\/(assets\.geckoterminal\.com\/|coin-images\.coingecko\.com\/|www\.agoradex\.app\/api\/img|api\.montramarkets\.xyz\/metadata\/|ipfs\.filebase\.io\/ipfs\/)/.test(src)) return none();
  const image = await fetch(src, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  const type = (image?.headers.get("content-type") ?? "").split(";")[0];
  if (!image?.ok || !/^image\/(png|jpeg|webp|gif|avif)$/.test(type)) return none();
  const bytes = await image.arrayBuffer();
  if (bytes.byteLength > 300_000) return none();
  const response = new Response(bytes, { headers: { "content-type": type, "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" } });
  await edge.put(key, response.clone()).catch(() => undefined);
  return response;
}

function streamCheck(env: Env, ctx: ExecutionContext, q: string, who: string, origin: string): Response {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter(); const encoder = new TextEncoder();
  let open = true;
  const emit: Emit = (event) => {
    if (!open) return;
    const out = event.t === "result" ? { t: "result", id: event.id, listed: event.listed, url: `${origin}/r/${event.id}` } : event;
    writer.write(encoder.encode(`${JSON.stringify(out)}\n`)).catch(() => { open = false; });
  };
  // The check runs to the end even if the visitor stops watching: waitUntil keeps it alive, and the report is stored.
  ctx.waitUntil(checkFlow(env, q, who, "web", origin, emit).catch((error: Error) => { emit({ t: "error", message: `The check stopped unexpectedly: ${error.message.slice(0, 120)}` }); }).finally(() => { open = false; writer.close().catch(() => undefined); }));
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url); const path = url.pathname; const origin = originOf(env, url);
    const who = request.headers.get("cf-connecting-ip") ?? "local";
    try {
      if (request.method === "POST" && path === "/api/check") {
        // Same-origin only: browsers send Origin on POST; other sites' pages cannot spend this site's quota.
        const from = request.headers.get("origin");
        if (from && from !== url.origin) return json({ error: "Cross-origin requests are not accepted." }, 403);
        if (!(request.headers.get("content-type") ?? "").includes("application/json")) return json({ error: "Send JSON: {\"q\": \"<coin>\"}." }, 415);
        const body = await request.json().catch(() => null) as { q?: unknown } | null;
        const q = typeof body?.q === "string" ? body.q.slice(0, 1500) : "";
        if (!q.trim()) return json({ error: "Paste a coin first." }, 400);
        return streamCheck(env, ctx, q, who, origin);
      }
      if (request.method === "POST" && path === "/api/telegram") return handleTelegram(request, env, ctx, origin);
      if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Method not allowed." }, 405, { allow: "GET, HEAD" });

      const asset = serveAsset(path); if (asset) return asset;
      const favicon = serveFavicon(path); if (favicon) return favicon;
      if (path === "/favicon.ico") return Response.redirect(new URL(MARK.faviconPng, request.url).toString(), 301);

      if (path === "/robots.txt") return new Response("User-agent: *\nAllow: /\nDisallow: /api/\n", { headers: { "content-type": "text/plain", "cache-control": "public, max-age=86400" } });
      if (path === "/") return html(page({ title: BRAND.name, path, origin, active: "check", main: await home(env) }));
      if (path === "/check") {
        // Without JavaScript the form lands here: the check runs now and the report opens when it is done.
        const q = url.searchParams.get("q")?.slice(0, 1500) ?? "";
        if (!q.trim()) return Response.redirect(`${origin}/`, 303);
        let message = "The check did not finish."; let choices: { label: string; value: string }[] = [];
        const done = await checkFlow(env, q, who, "web", origin, (event) => { if (event.t === "error") message = event.message; if (event.t === "choose") { message = event.text; choices = event.options; } });
        if (done) return Response.redirect(`${origin}/r/${done.id}`, 303);
        return html(page({ title: "Check", path, origin, noindex: true, main: `<section class="lead"><div><h1>Not checked</h1><p>${message.replace(/[<>&]/g, "")}</p>${choices.length ? `<ul>${choices.map((c) => `<li><a href="/check?q=${encodeURIComponent(c.value)}">${c.label.replace(/[<>&]/g, "")}</a></li>`).join("")}</ul>` : ""}<p><a href="/">Back</a></p></div></section>` }), 200, "no-store");
      }
      const report = /^\/r\/([A-Za-z0-9_-]{8,32})$/.exec(path);
      if (report) {
        const found = await new Store(env.DB).report(report[1]);
        if (!found) return html(page({ title: "Report not found", path, origin, noindex: true, main: notFoundMain("That report") }), 404);
        const t = found.result.target!;
        return html(page({ title: `$${(t.symbol ?? "?").replace(/^\$+/, "")} check`, description: `ElyLarp check of $${t.symbol ?? "?"} on Elysium: story, holders, contract and market at ${found.result.observedAt.slice(0, 16)} UTC.`, path, origin, noindex: !found.row.listed, main: reportMain(report[1], found.row, found.result, PRIMARY_NETWORK.explorerUrl) }));
      }
      const api = /^\/api\/r\/([A-Za-z0-9_-]{8,32})$/.exec(path);
      if (api) { const found = await new Store(env.DB).report(api[1]); return found ? json({ id: api[1], listed: Boolean(found.row.listed), stamps: { story: found.result.narrative.status, holders: found.result.distribution.status, contract: coinStamp(found.result).stamp }, result: found.result }) : json({ error: "Not found." }, 404); }
      if (path === "/api/board") { const board = await trendingBoard(); const verdicts = await new Store(env.DB).verdicts((board ?? []).map((row) => row.address)); return json({ source: "GeckoTerminal", board: (board ?? []).map((row) => ({ ...row, check: verdicts.get(row.address) ? { id: verdicts.get(row.address)!.id, story: verdicts.get(row.address)!.story, holders: verdicts.get(row.address)!.holders, contract: verdicts.get(row.address)!.contract } : null })) }); }
      if (path === "/api/health") return json({ ok: true, network: PRIMARY_NETWORK.chainId, telegram: telegramReady(env) });
      const coin = /^\/coin\/(0x[0-9a-fA-F]{40})$/.exec(path);
      if (coin) { const latest = await new Store(env.DB).latestFor(coin[1]); return Response.redirect(latest ? `${origin}/r/${latest.id}` : `${origin}/?q=${coin[1].toLowerCase()}`, 302); }
      const logoMatch = /^\/logo\/(0x[0-9a-fA-F]{40})$/.exec(path);
      if (logoMatch) return logo(request, logoMatch[1].toLowerCase());
      const doc = /^\/docs(?:\/([a-z-]+))?\/?$/.exec(path);
      if (doc) { const found = docPage(doc[1] ?? ""); if (found) return html(page({ title: found.title, path, origin, active: "docs", main: found.html })); }
      return html(page({ title: "Not found", path, origin, noindex: true, main: notFoundMain() }), 404);
    } catch (error) {
      console.error("request failed", path, error instanceof Error ? error.message : "unknown");
      return html(page({ title: "Something broke", path, origin, noindex: true, main: `<section class="lead"><div><h1>Something broke on our side.</h1><p>Nothing you did. Try again in a moment, or <a href="/">go home</a>.</p></div></section>` }), 500, "no-store");
    }
  },
} satisfies ExportedHandler<Env>;

