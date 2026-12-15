// Elysium-native token directories (AgoraDEX + Montra): ticker/name search, trending board, market figures,
// token descriptions/links, and indexed holder lists (used as fallback verified on chain via Multicall3).

import { registerImage, type BoardRow, type MarketNow, type PoolRow, type TickerMatch, type TokenInfo } from "./gecko.ts";

export const AGORA_SITE = "https://www.agoradex.app";
export const MONTRA_API = "https://api.montramarkets.xyz";
export const MONTRA_SITE = "https://montramarkets.xyz";

export interface AgoraRates { hypeUsd: number | null; kntqHype: number | null }
export interface ElysiumHoldersIndex {
  source: "AgoraDEX" | "Montra";
  count: number | null;
  creator: string | null;
  pools: string[];
  contracts: string[];
  wallets: string[];
}

type Json = Record<string, unknown>;
type Fetcher = typeof fetch;

const ADDR = /^0x[0-9a-f]{40}$/;
const memo = new Map<string, { at: number; body: unknown }>();

export const resetElysiumApiMemo = () => { memo.clear(); };

const num = (value: unknown): number | null => {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
};
const str = (value: unknown, max = 200): string | null => {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
  return cleaned || null;
};
const addr = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const a = value.trim().toLowerCase();
  return ADDR.test(a) ? a : null;
};

/** Allows AgoraDEX's image proxy, Montra's metadata host, and IPFS Filebase gateway. */
export function safeElysiumImage(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 512) return null;
  const trimmed = raw.trim();
  const full = trimmed.startsWith("/api/img?") ? `${AGORA_SITE}${trimmed}` : trimmed;
  if (full.length > 512) return null;
  try {
    const u = new URL(full);
    if (u.protocol !== "https:") return null;
    if (u.host === "www.agoradex.app" && u.pathname === "/api/img") return u.href;
    if (u.host === "api.montramarkets.xyz" && u.pathname.startsWith("/metadata/")) return u.href;
    if (u.host === "ipfs.filebase.io" && u.pathname.startsWith("/ipfs/")) return u.href;
    return null;
  } catch {
    return null;
  }
}

/** Converts one unit of `base` (HYPE, WHYPE, KNTQ, USDC, USDT, USD) into USD using AgoraDEX's live rates. */
export function baseToUsd(base: string | null | undefined, rates: AgoraRates): number | null {
  const b = (base ?? "HYPE").trim().toUpperCase();
  if (b === "HYPE" || b === "WHYPE") return rates.hypeUsd !== null && rates.hypeUsd > 0 ? rates.hypeUsd : null;
  if (b === "KNTQ") {
    return rates.hypeUsd !== null && rates.hypeUsd > 0 && rates.kntqHype !== null && rates.kntqHype > 0
      ? rates.hypeUsd * rates.kntqHype
      : null;
  }
  if (b === "USDC" || b === "USDT" || b === "USD") return 1;
  return null;
}

async function apiGet(url: string, ttl: number, fetcher: Fetcher = (i, init) => fetch(i, init), now = Date.now()): Promise<Json | null> {
  const hit = memo.get(url);
  if (hit && now - hit.at < ttl * 1000) return hit.body as Json;
  const edge = typeof caches !== "undefined" ? (caches as unknown as { default: Cache }).default : null;
  const key = new Request(url);
  const cached = await edge?.match(key).catch(() => undefined);
  if (cached) {
    const body = await cached.json().catch(() => null) as Json | null;
    if (body) { memo.set(url, { at: now, body }); return body; }
  }
  const response = await fetcher(url, { headers: { accept: "application/json", "user-agent": "ElyLarp/1.0" }, signal: AbortSignal.timeout(7000) }).catch(() => null);
  if (!response?.ok) return null;
  const text = await response.text().catch(() => "");
  let body: Json | null = null;
  try { body = JSON.parse(text) as Json; } catch { return null; }
  if (!body || typeof body !== "object") return null;
  memo.set(url, { at: now, body });
  if (memo.size > 300) memo.delete(memo.keys().next().value!);
  await edge?.put(key, new Response(text, { headers: { "content-type": "application/json", "cache-control": `public, max-age=${ttl}` } })).catch(() => undefined);
  return body;
}

export async function getAgoraRates(fetcher?: Fetcher, now = Date.now()): Promise<AgoraRates> {
  const body = await apiGet(`${AGORA_SITE}/api/tokens?limit=1`, 60, fetcher, now);
  const hypeUsd = num(body?.hypeUsd);
  const kntqHype = num(body?.kntqHype);
  return {
    hypeUsd: hypeUsd !== null && hypeUsd > 0 ? hypeUsd : null,
    kntqHype: kntqHype !== null && kntqHype > 0 ? kntqHype : null,
  };
}

function cleanLink(raw: unknown, host?: string): string | null {
  const s = str(raw, 300);
  if (!s) return null;
  const candidate = host && /^@?[A-Za-z0-9_]{1,32}$/.test(s) ? `https://${host}/${s.replace(/^@/, "")}` : s;
  const withProto = /^https?:\/\//i.test(candidate) ? candidate.replace(/^http:/i, "https:") : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(candidate) ? `https://${candidate}` : null;
  if (!withProto) return null;
  try { const u = new URL(withProto); return u.protocol === "https:" && u.hostname.includes(".") ? u.toString() : null; } catch { return null; }
}

function parseAgoraTokenRow(raw: unknown, rates: AgoraRates): (BoardRow & { mcapUsd: number | null; venue: string }) | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Json;
  const address = addr(t.address);
  if (!address) return null;
  const symbol = (str(t.symbol, 32) ?? "?").replace(/^\$+/, "") || "?";
  const name = str(t.name, 80) ?? symbol;
  const image = safeElysiumImage(t.image);
  if (image) registerImage(address, image);
  const base = str(t.base, 16) ?? "HYPE";
  const mult = baseToUsd(base, rates);
  const stats = t.stats && typeof t.stats === "object" ? (t.stats as Json) : {};
  const priceBase = num(stats.price);
  const mcapBase = num(stats.mcap);
  const vol = stats.volume && typeof stats.volume === "object" ? (stats.volume as Json) : {};
  const vol24Base = num(vol["24h"]);
  const chg = stats.change && typeof stats.change === "object" ? (stats.change as Json) : {};
  const chg24 = num(chg["24h"]);
  const tsRaw = num(t.createdAt);
  const createdMs = tsRaw === null ? null : tsRaw < 1e12 ? tsRaw * 1000 : tsRaw;
  const venue = str(t.launchpad, 24) ?? "elysium";
  return {
    address, name, symbol, image,
    priceUsd: mult !== null && priceBase !== null ? priceBase * mult : null,
    fdvUsd: mult !== null && mcapBase !== null ? mcapBase * mult : null,
    mcapUsd: mult !== null && mcapBase !== null ? mcapBase * mult : null,
    liquidityUsd: null,
    volume24Usd: mult !== null && vol24Base !== null ? vol24Base * mult : null,
    change24: chg24 !== null ? chg24 * 100 : null,
    dex: venue,
    venue,
    createdAt: createdMs !== null ? new Date(createdMs).toISOString() : null,
  };
}

function parseMontraTokenRow(raw: unknown): (BoardRow & { mcapUsd: number | null; venue: string }) | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Json;
  const address = addr(t.address);
  if (!address) return null;
  const symbol = (str(t.symbol, 32) ?? "?").replace(/^\$+/, "") || "?";
  const name = str(t.name, 80) ?? symbol;
  const image = safeElysiumImage(t.imageUrl ?? t.image);
  if (image) registerImage(address, image);
  const mcapUsd = num(t.marketCapUsd);
  const launchedAt = num(t.launchedAt);
  return {
    address, name, symbol, image,
    priceUsd: num(t.priceUsd),
    fdvUsd: mcapUsd,
    mcapUsd,
    liquidityUsd: null,
    volume24Usd: num(t.volume24hUsd),
    change24: num(t.change24hPct),
    dex: "montra",
    venue: "montra",
    createdAt: launchedAt !== null ? new Date(launchedAt < 1e12 ? launchedAt * 1000 : launchedAt).toISOString() : null,
  };
}

/** Searches AgoraDEX and Montra by symbol or coin name, returning ranked matches (or null if both failed). */
export async function searchElysiumTokens(query: string, fetcher?: Fetcher): Promise<TickerMatch[] | null> {
  const q = query.trim().replace(/^\$+/, "");
  if (!q) return [];
  const [agora, montra] = await Promise.all([
    apiGet(`${AGORA_SITE}/api/tokens?q=${encodeURIComponent(q)}&limit=12`, 120, fetcher),
    apiGet(`${MONTRA_API}/api/tokens?search=${encodeURIComponent(q)}&limit=12`, 120, fetcher),
  ]);
  if (!agora && !montra) return null;
  const rates: AgoraRates = {
    hypeUsd: num(agora?.hypeUsd) ?? null,
    kntqHype: num(agora?.kntqHype) ?? null,
  };
  const resolvedRates = rates.hypeUsd ? rates : agora ? await getAgoraRates(fetcher) : rates;
  const upper = q.toUpperCase();
  const byAddr = new Map<string, TickerMatch & { _rank: number }>();

  const consider = (row: { address: string; name: string; symbol: string; liquidityUsd: number | null; mcapUsd: number | null; venue: string } | null) => {
    if (!row) return;
    const symU = row.symbol.replace(/^\$+/, "").toUpperCase();
    const nameU = row.name.toUpperCase();
    const exactSym = symU === upper;
    const exactName = nameU === upper;
    const subMatch = symU.includes(upper) || nameU.includes(upper);
    if (!exactSym && !exactName && !subMatch) return;
    const rank = exactSym ? 3 : exactName ? 2 : 1;
    const prior = byAddr.get(row.address);
    const score = row.mcapUsd ?? row.liquidityUsd ?? 0;
    const priorScore = prior ? (prior.mcapUsd ?? prior.liquidityUsd ?? 0) : -1;
    if (!prior || rank > prior._rank || (rank === prior._rank && score > priorScore)) {
      byAddr.set(row.address, {
        address: row.address,
        name: row.name,
        symbol: row.symbol,
        liquidityUsd: row.liquidityUsd,
        mcapUsd: row.mcapUsd,
        venue: row.venue,
        _rank: rank,
      });
    }
  };

  for (const item of Array.isArray(agora?.tokens) ? agora.tokens : []) consider(parseAgoraTokenRow(item, resolvedRates));
  for (const item of Array.isArray(montra?.tokens) ? montra.tokens : Array.isArray(montra?.launches) ? montra.launches : []) consider(parseMontraTokenRow(item));

  return [...byAddr.values()]
    .sort((a, b) => b._rank - a._rank || (b.mcapUsd ?? b.liquidityUsd ?? 0) - (a.mcapUsd ?? a.liquidityUsd ?? 0))
    .map(({ _rank: _, ...rest }) => rest);
}

/** Trending Elysium coins from AgoraDEX (falling back to Montra). */
export async function elysiumTrending(fetcher?: Fetcher): Promise<BoardRow[] | null> {
  const agora = await apiGet(`${AGORA_SITE}/api/tokens?sort=trending&limit=20`, 180, fetcher);
  if (agora && Array.isArray(agora.tokens)) {
    const rates: AgoraRates = { hypeUsd: num(agora.hypeUsd), kntqHype: num(agora.kntqHype) };
    const resolved = rates.hypeUsd ? rates : await getAgoraRates(fetcher);
    const seen = new Set<string>();
    const out: BoardRow[] = [];
    for (const item of agora.tokens) {
      const row = parseAgoraTokenRow(item, resolved);
      if (!row || seen.has(row.address)) continue;
      seen.add(row.address);
      out.push(row);
    }
    if (out.length) return out;
  }
  const montra = await apiGet(`${MONTRA_API}/api/tokens?sort=trending&limit=20`, 180, fetcher);
  const raw = Array.isArray(montra?.tokens) ? montra.tokens : Array.isArray(montra?.launches) ? montra.launches : null;
  if (!raw) return null;
  return raw.map(parseMontraTokenRow).filter((x): x is BoardRow & { mcapUsd: number | null; venue: string } => Boolean(x));
}

/** Reads market figures and listed metadata/links for one Elysium token from AgoraDEX and Montra. */
export async function elysiumMarketAndInfo(
  address: string,
  fetcher?: Fetcher,
  now = Date.now(),
): Promise<{ market: MarketNow | null; info: TokenInfo | null; launchBlock: number | null; creator: string | null } | null> {
  const key = address.toLowerCase();
  const [agora, montra] = await Promise.all([
    apiGet(`${AGORA_SITE}/api/tokens/${key}`, 60, fetcher, now),
    apiGet(`${MONTRA_API}/api/tokens/${key}`, 60, fetcher, now),
  ]);
  if (!agora && !montra) return null;

  let market: MarketNow | null = null;
  let info: TokenInfo | null = null;
  let creator: string | null = null;
  let launchBlock: number | null = null;

  if (agora) {
    const rates = await getAgoraRates(fetcher, now);
    const base = str(agora.base, 16) ?? "HYPE";
    const mult = baseToUsd(base, rates);
    const stats = agora.stats && typeof agora.stats === "object" ? (agora.stats as Json) : {};
    const priceBase = num(stats.price);
    const mcapBase = num(stats.mcap);
    const vol = stats.volume && typeof stats.volume === "object" ? (stats.volume as Json) : {};
    const chg = stats.change && typeof stats.change === "object" ? (stats.change as Json) : {};
    const buys = num(stats.buys24h);
    const trades = num(stats.trades24h);
    const sells = buys !== null && trades !== null && trades >= buys ? trades - buys : null;
    const image = safeElysiumImage(agora.image);
    if (image) registerImage(key, image);
    creator = addr(agora.creator);
    const createdRaw = num(agora.createdAt);
    const createdMs = createdRaw === null ? null : createdRaw < 1e12 ? createdRaw * 1000 : createdRaw;
    const rawVenues = Array.isArray(agora.venues) ? agora.venues : [];
    const pools: PoolRow[] = rawVenues.slice(0, 3).map((v) => {
      const r = v && typeof v === "object" ? (v as Json) : {};
      const pid = str(r.pool, 100) ?? "";
      return { address: pid, name: str(r.label, 40) ?? "Elysium pool", dex: str(r.label, 40) ?? "Elysium", liquidityUsd: null, url: `${AGORA_SITE}/token/${key}` };
    });
    const priceUsd = mult !== null && priceBase !== null ? priceBase * mult : null;
    const priceHype = priceBase === null ? null
      : (base.toUpperCase() === "HYPE" || base.toUpperCase() === "WHYPE") ? priceBase
      : (base.toUpperCase() === "KNTQ" && rates.kntqHype) ? priceBase * rates.kntqHype : null;
    if (priceUsd !== null || mcapBase !== null) {
      market = {
        rule: "market-gt-v1",
        observedAt: new Date(now).toISOString(),
        source: "AgoraDEX",
        url: `${AGORA_SITE}/token/${key}`,
        priceUsd,
        priceHype,
        fdvUsd: mult !== null && mcapBase !== null ? mcapBase * mult : null,
        mcapUsd: mult !== null && mcapBase !== null ? mcapBase * mult : null,
        liquidityUsd: null,
        volume24Usd: mult !== null && num(vol["24h"]) !== null ? num(vol["24h"])! * mult : null,
        change: { m5: null, h1: num(chg["1h"]), h6: num(chg["6h"]), h24: num(chg["24h"]) },
        buys24: buys,
        sells24: sells,
        traders24: null,
        poolCreatedAt: createdMs !== null ? new Date(createdMs).toISOString() : null,
        pools,
      };
    }
    const links = agora.links && typeof agora.links === "object" ? (agora.links as Json) : {};
    const website = cleanLink(links.website ?? agora.website);
    const x = cleanLink(links.x ?? links.twitter ?? agora.twitter, "x.com");
    const telegram = cleanLink(links.telegram ?? agora.telegram, "t.me");
    const description = str(agora.description, 1500);
    if (description || website || x || telegram || image) {
      info = {
        description,
        websites: website ? [website] : [],
        x: x && /^https:\/\/(www\.)?(x|twitter)\.com\//i.test(x) ? x : null,
        telegram: telegram && /^https:\/\/(t\.me|telegram\.me)\//i.test(telegram) ? telegram : null,
        discord: cleanLink(links.discord),
        image,
        url: `${AGORA_SITE}/token/${key}`,
      };
    }
  }

  if (montra) {
    creator ??= addr(montra.creator);
    launchBlock = num(montra.launchBlock);
    const image = safeElysiumImage(montra.imageUrl ?? montra.image);
    if (image) registerImage(key, image);
    if (!market && (num(montra.priceUsd) !== null || num(montra.marketCapUsd) !== null)) {
      const chg24 = num(montra.change24hPct);
      const launchedAt = num(montra.launchedAt);
      market = {
        rule: "market-gt-v1",
        observedAt: new Date(now).toISOString(),
        source: "Montra",
        url: `${MONTRA_SITE}/token/${key}`,
        priceUsd: num(montra.priceUsd),
        priceHype: null,
        fdvUsd: num(montra.marketCapUsd),
        mcapUsd: num(montra.marketCapUsd),
        liquidityUsd: null,
        volume24Usd: num(montra.volume24hUsd),
        change: { m5: null, h1: null, h6: null, h24: chg24 !== null ? chg24 / 100 : null },
        buys24: null,
        sells24: null,
        traders24: null,
        poolCreatedAt: launchedAt !== null ? new Date(launchedAt < 1e12 ? launchedAt * 1000 : launchedAt).toISOString() : null,
        pools: [],
      };
    }
    if (!info) {
      const website = cleanLink(montra.website);
      const x = cleanLink(montra.twitter ?? montra.x, "x.com");
      const telegram = cleanLink(montra.telegram, "t.me");
      const description = str(montra.description, 1500);
      if (description || website || x || telegram || image) {
        info = {
          description,
          websites: website ? [website] : [],
          x: x && /^https:\/\/(www\.)?(x|twitter)\.com\//i.test(x) ? x : null,
          telegram: telegram && /^https:\/\/(t\.me|telegram\.me)\//i.test(telegram) ? telegram : null,
          discord: null,
          image,
          url: `${MONTRA_SITE}/token/${key}`,
        };
      }
    }
  }

  return { market, info, launchBlock, creator };
}

/** Reads indexed top holder addresses from AgoraDEX (falling back to Montra) for on-chain Multicall3 verification. */
export async function elysiumHolders(address: string, fetcher?: Fetcher): Promise<ElysiumHoldersIndex | null> {
  const key = address.toLowerCase();
  const agora = await apiGet(`${AGORA_SITE}/api/tokens/${key}/holders?limit=100`, 60, fetcher);
  if (agora && Array.isArray(agora.holders)) {
    const pools = new Set<string>();
    const contracts = new Set<string>();
    const ranked: { wallet: string; share: number }[] = [];
    let creator: string | null = null;
    for (const item of agora.holders) {
      if (!item || typeof item !== "object") continue;
      const r = item as Json;
      const wallet = addr(r.wallet);
      if (!wallet) continue;
      if (r.tag === "dev") creator ??= wallet;
      if (r.tag === "pool") pools.add(wallet);
      if (r.contract === true) contracts.add(wallet);
      const amount = num(r.amount) ?? 0;
      const share = num(r.share) ?? 0;
      if (amount > 0 || share > 0 || r.tag === "pool") ranked.push({ wallet, share });
    }
    ranked.sort((a, b) => b.share - a.share);
    const wallets = [...new Set(ranked.map((r) => r.wallet))].slice(0, 100);
    if (wallets.length) {
      return { source: "AgoraDEX", count: num(agora.count), creator, pools: [...pools], contracts: [...contracts], wallets };
    }
  }

  const montra = await apiGet(`${MONTRA_API}/api/tokens/${key}/holders?limit=100`, 60, fetcher);
  if (montra && Array.isArray(montra.holders)) {
    const wallets: string[] = [];
    let creator: string | null = null;
    for (const item of montra.holders) {
      if (!item || typeof item !== "object") continue;
      const r = item as Json;
      const wallet = addr(r.address);
      if (!wallet) continue;
      if (r.isCreator === true) creator ??= wallet;
      wallets.push(wallet);
    }
    const unique = [...new Set(wallets)].slice(0, 100);
    if (unique.length) {
      return { source: "Montra", count: num(montra.count), creator, pools: [], contracts: [], wallets: unique };
    }
  }
  return null;
}

/** AgoraDEX's holder index with each wallet's share (converted to percent of supply) and tags, for the quick holder word before a check. */
export async function elysiumHolderShares(address: string, fetcher?: Fetcher): Promise<{ holders: { share: number; pool: boolean; contract: boolean; dev: boolean }[] } | null> {
  const body = await apiGet(`${AGORA_SITE}/api/tokens/${address.toLowerCase()}/holders?limit=50`, 120, fetcher);
  if (!body || !Array.isArray(body.holders)) return null;
  const holders = body.holders.filter((item): item is Json => Boolean(item) && typeof item === "object")
    // AgoraDEX gives share as a fraction of supply (0.138 = 13.8%); burn addresses count as infrastructure, like pools.
    .map((r) => ({ share: (num(r.share) ?? 0) * 100, pool: r.tag === "pool" || r.tag === "burn", contract: r.contract === true, dev: r.tag === "dev" }))
    .filter((h) => h.share > 0);
  return holders.length ? { holders } : null;
}
