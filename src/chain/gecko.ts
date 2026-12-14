// GeckoTerminal's public API (rule market-gt-v1): the trending board, "Right now" market figures, a coin's listed info
// and $TICKER search, for network "elysium". These are GeckoTerminal's statements, labelled as such on every page; no
// verdict is taken from them. Free use is rate limited (about 30 calls a minute), so answers are cached at the edge
// (Cache API) and in the isolate for a short time, and a failure is shown as "not available" rather than guessed.

import { elysiumMarketAndInfo, elysiumTrending, searchElysiumTokens } from "./elysium-api.ts";

export const GECKO = { api: "https://api.geckoterminal.com/api/v2", network: "elysium", site: "https://www.geckoterminal.com/elysium" } as const;
export const MARKET_RULE = "market-gt-v1";

export interface PoolRow { address: string; name: string; dex: string; liquidityUsd: number | null; url: string }
export interface MarketNow {
  rule: typeof MARKET_RULE; observedAt: string; source: "GeckoTerminal" | "AgoraDEX" | "Montra"; url: string;
  priceUsd: number | null; priceHype: number | null; fdvUsd: number | null; mcapUsd: number | null; liquidityUsd: number | null; volume24Usd: number | null;
  change: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  buys24: number | null; sells24: number | null; traders24: number | null; poolCreatedAt: string | null;
  pools: PoolRow[];
}
export interface TokenInfo { description: string | null; websites: string[]; x: string | null; telegram: string | null; discord: string | null; image: string | null; url: string }
export interface BoardRow { address: string; name: string; symbol: string; image: string | null; priceUsd: number | null; fdvUsd: number | null; liquidityUsd: number | null; volume24Usd: number | null; change24: number | null; dex: string; createdAt: string | null }
export interface TickerMatch { address: string; name: string; symbol: string; liquidityUsd: number | null; mcapUsd?: number | null; venue?: string | null }

type Json = Record<string, unknown>;
type Fetcher = typeof fetch;
const memo = new Map<string, { at: number; body: unknown }>();
const num = (value: unknown): number | null => { const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN; return Number.isFinite(n) ? n : null; };
const str = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;
const addressOf = (id: unknown): string | null => { const m = typeof id === "string" ? /^elysium_(0x[0-9a-fA-F]{40})$/.exec(id) : null; return m ? m[1].toLowerCase() : null; };
const dexName = (id: unknown, included: Json[]): string => { const row = included.find((item) => item.type === "dex" && item.id === id); return str((row?.attributes as Json | undefined)?.name) ?? str(id) ?? "unknown venue"; };

/** One GET, cached for `ttl` seconds at the edge and in the isolate. Null when GeckoTerminal does not answer usably. */
export async function geckoGet(path: string, ttl: number, fetcher: Fetcher = (input, init) => fetch(input, init), now = Date.now()): Promise<Json | null> {
  const url = `${GECKO.api}${path}`;
  const hit = memo.get(url); if (hit && now - hit.at < ttl * 1000) return hit.body as Json;
  const edge = typeof caches !== "undefined" ? (caches as unknown as { default: Cache }).default : null;
  const key = new Request(url);
  const cached = await edge?.match(key).catch(() => undefined);
  if (cached) { const body = await cached.json().catch(() => null) as Json | null; if (body) { memo.set(url, { at: now, body }); return body; } }
  const response = await fetcher(url, { headers: { accept: "application/json;version=20230203" }, signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!response?.ok) return null;
  const text = await response.text().catch(() => "");
  let body: Json | null = null; try { body = JSON.parse(text) as Json; } catch { return null; }
  memo.set(url, { at: now, body });
  if (memo.size > 300) memo.delete(memo.keys().next().value!);
  await edge?.put(key, new Response(text, { headers: { "content-type": "application/json", "cache-control": `public, max-age=${ttl}` } })).catch(() => undefined);
  return body;
}
export const resetGeckoMemo = () => { memo.clear(); images.clear(); };
/** Logo URLs seen in any answer, by token address, so /logo/<address> rarely needs a call of its own. */
const images = new Map<string, string>();
const seeImage = (address: string, url: unknown) => { if (typeof url === "string" && /^https:\/\//.test(url) && !/missing/.test(url)) { images.set(address.toLowerCase(), url); if (images.size > 2000) images.delete(images.keys().next().value!); } };
export function registerImage(address: string, url: unknown): void { seeImage(address, url); }
export const knownImage = (address: string) => images.get(address.toLowerCase()) ?? null;

/** The trending Elysium pools, one row per coin (GeckoTerminal first, falling back to AgoraDEX/Montra). */
export async function trendingBoard(fetcher?: Fetcher): Promise<BoardRow[] | null> {
  const body = await geckoGet(`/networks/${GECKO.network}/trending_pools?include=base_token,dex&page=1`, 180, fetcher);
  if (body && Array.isArray(body.data)) {
    const included = Array.isArray(body.included) ? body.included as Json[] : [];
    const rows: BoardRow[] = []; const seen = new Set<string>();
    for (const pool of body.data as Json[]) {
      const a = pool.attributes as Json; const rel = pool.relationships as Json;
      const tokenId = ((rel?.base_token as Json)?.data as Json)?.id; const address = addressOf(tokenId);
      if (!address || seen.has(address)) continue; seen.add(address);
      const token = (included.find((item) => item.type === "token" && item.id === tokenId)?.attributes ?? {}) as Json;
      seeImage(address, token.image_url);
      rows.push({
        address, name: str(token.name) ?? str(a.name)?.split(" / ")[0] ?? "Unnamed", symbol: (str(token.symbol) ?? "?").replace(/^\$+/, ""),
        image: str(token.image_url) && token.image_url !== "missing.png" ? str(token.image_url) : null,
        priceUsd: num(a.base_token_price_usd), fdvUsd: num(a.fdv_usd), liquidityUsd: num(a.reserve_in_usd),
        volume24Usd: num((a.volume_usd as Json)?.h24), change24: num((a.price_change_percentage as Json)?.h24),
        dex: dexName(((rel?.dex as Json)?.data as Json)?.id, included), createdAt: str(a.pool_created_at),
      });
    }
    if (rows.length) return rows;
  }
  return elysiumTrending(fetcher);
}

/** "Right now": price, cap, liquidity and activity (GeckoTerminal, falling back to AgoraDEX/Montra). */
export async function marketNow(address: string, fetcher?: Fetcher, now = Date.now()): Promise<MarketNow | null> {
  const [body, ely] = await Promise.all([
    geckoGet(`/networks/${GECKO.network}/tokens/${address.toLowerCase()}?include=top_pools`, 60, fetcher, now).catch(() => null),
    elysiumMarketAndInfo(address, fetcher, now).catch(() => null),
  ]);
  const token = (body?.data as Json | undefined)?.attributes as Json | undefined;
  const pools = (Array.isArray(body?.included) ? body.included as Json[] : []).filter((item) => item.type === "pool");
  if (token && pools.length) {
    seeImage(address, token.image_url);
    const top = pools[0].attributes as Json;
    const tx = ((top.transactions as Json)?.h24 ?? {}) as Json;
    const change = (top.price_change_percentage ?? {}) as Json;
    const pct = (value: unknown) => { const n = num(value); return n === null ? null : n / 100; };
    return {
      rule: MARKET_RULE, observedAt: new Date(now).toISOString(), source: "GeckoTerminal", url: `${GECKO.site}/pools/${str(top.address) ?? ""}`,
      priceUsd: num(token.price_usd), priceHype: num(top.base_token_price_native_currency), fdvUsd: num(token.fdv_usd), mcapUsd: num(token.market_cap_usd),
      liquidityUsd: num(token.total_reserve_in_usd), volume24Usd: num((token.volume_usd as Json)?.h24),
      change: { m5: pct(change.m5), h1: pct(change.h1), h6: pct(change.h6), h24: pct(change.h24) },
      buys24: num(tx.buys), sells24: num(tx.sells), traders24: num(tx.unique_traders), poolCreatedAt: str(top.pool_created_at),
      pools: pools.slice(0, 3).map((pool) => { const a = pool.attributes as Json; const id = str(a.address) ?? ""; return { address: id, name: str(a.name) ?? id, dex: str(((pool.relationships as Json)?.dex as Json)?.data && (((pool.relationships as Json).dex as Json).data as Json).id) ?? "unknown venue", liquidityUsd: num(a.reserve_in_usd), url: `${GECKO.site}/pools/${id}` }; }),
    };
  }
  if (ely?.market) return ely.market;
  if (!body && !ely) throw new Error("Market data providers did not answer.");
  return null;
}

/** The coin's listed info (AgoraDEX/Montra merged with GeckoTerminal; submitted for the coin, not verified by ElyLarp). */
export async function tokenInfo(address: string, fetcher?: Fetcher): Promise<TokenInfo | null> {
  const [body, ely] = await Promise.all([
    geckoGet(`/networks/${GECKO.network}/tokens/${address.toLowerCase()}/info`, 600, fetcher).catch(() => null),
    elysiumMarketAndInfo(address, fetcher).catch(() => null),
  ]);
  const a = (body?.data as Json | undefined)?.attributes as Json | undefined;
  let gt: TokenInfo | null = null;
  if (a) {
    seeImage(address, a.image_url);
    const handle = str(a.twitter_handle);
    const telegram = str(a.telegram_handle);
    const websites = (Array.isArray(a.websites) ? a.websites : []).map(str).filter((url): url is string => Boolean(url && /^https:\/\//i.test(url)));
    gt = {
      description: str(a.description)?.slice(0, 1500) ?? null,
      websites: websites.filter((url) => !/^https:\/\/(www\.)?(x|twitter)\.com\//i.test(url)).slice(0, 2),
      // A handle that is all digits is a post ID entered in the wrong field, not an account.
      x: handle && /^[A-Za-z0-9_]{1,15}$/.test(handle) && !/^\d+$/.test(handle) ? `https://x.com/${handle}` : websites.find((url) => /^https:\/\/(www\.)?(x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/?$/i.test(url)) ?? null,
      telegram: telegram && /^[A-Za-z0-9_]{4,32}$/.test(telegram) ? `https://t.me/${telegram}` : null,
      discord: str(a.discord_url), image: str(a.image_url),
      url: `${GECKO.site}/tokens/${address.toLowerCase()}`,
    };
  }
  const ei = ely?.info ?? null;
  if (!gt && !ei) return null;
  if (!gt) return ei;
  if (!ei) return gt;
  return {
    description: gt.description ?? ei.description,
    websites: gt.websites.length ? gt.websites : ei.websites,
    x: gt.x ?? ei.x,
    telegram: gt.telegram ?? ei.telegram,
    discord: gt.discord ?? ei.discord,
    image: gt.image ?? ei.image,
    url: gt.description ? gt.url : ei.url,
  };
}

/** Coins on Elysium matching `symbol` or name: AgoraDEX/Montra first, falling back to GeckoTerminal. */
export async function searchTicker(symbol: string, fetcher?: Fetcher): Promise<TickerMatch[] | null> {
  const native = await searchElysiumTokens(symbol, fetcher).catch(() => null);
  if (native && native.length) return native;
  const body = await geckoGet(`/search/pools?query=${encodeURIComponent(symbol)}&network=${GECKO.network}&include=base_token`, 300, fetcher);
  if (!body || !Array.isArray(body.data)) return native;
  const included = Array.isArray(body.included) ? body.included as Json[] : [];
  const best = new Map<string, TickerMatch>();
  for (const pool of body.data as Json[]) {
    const tokenId = (((pool.relationships as Json)?.base_token as Json)?.data as Json)?.id; const address = addressOf(tokenId);
    const token = (included.find((item) => item.type === "token" && item.id === tokenId)?.attributes ?? {}) as Json;
    if (!address || (str(token.symbol) ?? "").replace(/^\$+/, "").toUpperCase() !== symbol.toUpperCase()) continue;
    const liquidity = num((pool.attributes as Json)?.reserve_in_usd);
    const prior = best.get(address);
    if (!prior || (liquidity ?? 0) > (prior.liquidityUsd ?? 0)) best.set(address, { address, name: str(token.name) ?? symbol, symbol: str(token.symbol) ?? symbol, liquidityUsd: liquidity, venue: "geckoterminal" });
  }
  return [...best.values()].sort((x, y) => (y.liquidityUsd ?? 0) - (x.liquidityUsd ?? 0));
}

/** The address named by an X post, read from X's public embed data (no login). Null when it names none or one is unreadable. */
export async function postAddresses(postId: string, fetcher: Fetcher = (input, init) => fetch(input, init)): Promise<{ addresses: string[]; tickers: string[]; author: string | null } | null> {
  const token = ((Number(postId) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
  const response = await fetcher(`https://cdn.syndication.twimg.com/tweet-result?id=${postId}&token=${token}&lang=en`, { signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!response?.ok) return null;
  const body = await response.json().catch(() => null) as Json | null;
  if (!body) return null;
  const text = [str(body.text), ...((body.entities as Json)?.urls as Json[] ?? []).map((item) => str(item.expanded_url))].filter(Boolean).join(" ");
  const quoted = body.quoted_tweet as Json | undefined;
  const all = `${text} ${str(quoted?.text) ?? ""}`;
  return {
    addresses: [...new Set([...all.matchAll(/0x[0-9a-fA-F]{40}/g)].map((m) => m[0].toLowerCase()))],
    tickers: [...new Set([...all.matchAll(/\$([A-Za-z][A-Za-z0-9]{0,14})\b/g)].map((m) => m[1].toUpperCase()))],
    author: str((body.user as Json | undefined)?.screen_name),
  };
}
