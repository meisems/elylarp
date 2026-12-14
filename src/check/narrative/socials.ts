// The coin's own social accounts, read as public pages (rule socials-v1): the X profile its launch record or listing
// links (through FxTwitter's public profile API, since X itself needs a sign-in) and its Telegram group or channel
// page (t.me). Bios and descriptions are the project's own words, so they feed the lore and are checked like any
// statement: does the X bio name this contract, does the account or group exist. Never signed in to; nothing followed.

export const SOCIALS_RULE = "socials-v1";
export interface XProfile { handle: string; url: string; name: string | null; bio: string | null; followers: number | null; posts: number | null; joined: string | null; website: string | null }
export interface TgPage { name: string; url: string; title: string | null; description: string | null; members: string | null }
export type Read<T> = { status: "ok"; value: T } | { status: "missing" } | { status: "failed"; reason: string };

const clean = (value: unknown, max = 600) => typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim().slice(0, max) || null : null;
/** The handle in an x.com or twitter.com profile link ("https://x.com/elyxa_trade" → "elyxa_trade"), or null. */
export function xHandle(link: string | null | undefined): string | null {
  if (!link) return null;
  const match = /^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/@?([A-Za-z0-9_]{1,15})(?:[/?#]|$)/i.exec(link.trim()) ?? /^@?([A-Za-z0-9_]{1,15})$/.exec(link.trim());
  const handle = match?.[1] ?? null;
  return handle && !/^(i|intent|home|search|share|hashtag|explore|settings)$/i.test(handle) ? handle : null;
}
/** The public name in a t.me link ("https://t.me/boxaclub" → "boxaclub"); invite links (+…, joinchat) are not readable. */
export function tgName(link: string | null | undefined): string | null {
  const match = link ? /^(?:https?:\/\/)?(?:t|telegram)\.me\/(?:s\/)?([A-Za-z0-9_]{4,32})(?:[/?#]|$)/i.exec(link.trim()) : null;
  return match && !/^joinchat$/i.test(match[1]) ? match[1] : null;
}

async function getText(url: string, fetcher: typeof fetch, accept: string): Promise<{ status: number; body: string }> {
  const response = await fetcher(url, { headers: { accept, "user-agent": "Mozilla/5.0 (compatible; ElyLarp)" }, redirect: "follow", signal: AbortSignal.timeout(7000) });
  const body = (await response.text()).slice(0, 300_000);
  return { status: response.status, body };
}

export async function readX(link: string | null | undefined, fetcher: typeof fetch = (input, init) => fetch(input, init)): Promise<Read<XProfile> | null> {
  const handle = xHandle(link); if (!handle) return null;
  // The profile mirror can answer "not found" for an account that exists (seen live), so it is tried twice, and an
  // account is called missing only when X's own embed service also answers 404 for it.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { status, body } = await getText(`https://api.fxtwitter.com/${handle}`, fetcher, "application/json");
      const user = status === 200 ? (JSON.parse(body) as { user?: Record<string, unknown> }).user : undefined;
      if (user) {
        const site = user.website as { url?: unknown } | null | undefined;
        const num = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
        return { status: "ok", value: { handle: clean(user.screen_name, 20) ?? handle, url: `https://x.com/${clean(user.screen_name, 20) ?? handle}`, name: clean(user.name, 80), bio: clean(user.description), followers: num(user.followers), posts: num(user.tweets), joined: clean(user.joined, 40), website: clean(site?.url, 200)?.replace(/^http:/i, "https:") ?? null } };
      }
    } catch { /* tried again, then confirmed with X */ }
  }
  try {
    const response = await fetcher(`https://publish.x.com/oembed?url=${encodeURIComponent(`https://twitter.com/${handle}`)}&omit_script=1`, { headers: { accept: "application/json" }, redirect: "follow", signal: AbortSignal.timeout(6000) });
    if (response.status === 404) return { status: "missing" };
    if (response.ok) {
      // The account exists; only its name is known (no bio or counts without the profile mirror).
      const embed = await response.json().catch(() => null) as { author_name?: unknown } | null;
      return { status: "ok", value: { handle, url: `https://x.com/${handle}`, name: clean(embed?.author_name, 80), bio: null, followers: null, posts: null, joined: null, website: null } };
    }
    return { status: "failed", reason: `X answered HTTP ${response.status}` };
  } catch (error) { return { status: "failed", reason: error instanceof Error ? error.message.slice(0, 80) : "unreadable" }; }
}

const meta = (html: string, property: string) => { const match = new RegExp(`<meta[^>]+property="${property}"[^>]+content="([^"]*)"`, "i").exec(html); return match ? match[1].replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">") : null; };
export async function readTelegram(link: string | null | undefined, fetcher: typeof fetch = (input, init) => fetch(input, init)): Promise<Read<TgPage> | null> {
  const name = tgName(link); if (!name) return null;
  try {
    const { status, body } = await getText(`https://t.me/${name}`, fetcher, "text/html");
    if (status !== 200) return { status: "failed", reason: `t.me answered HTTP ${status}` };
    const title = clean(/<div class="tgme_page_title"[^>]*>\s*<span[^>]*>([^<]{1,120})</.exec(body)?.[1] ?? null, 120);
    const extra = clean(/<div class="tgme_page_extra">([^<]{1,80})</.exec(body)?.[1] ?? null, 80);
    // A name nobody holds gets Telegram's generic "Contact @name" page with no title block.
    if (!title) return { status: "missing" };
    return { status: "ok", value: { name, url: `https://t.me/${name}`, title, description: clean(meta(body, "og:description"), 400), members: extra && /member|subscriber|online/i.test(extra) ? extra : null } };
  } catch (error) { return { status: "failed", reason: error instanceof Error ? error.message.slice(0, 80) : "unreadable" }; }
}

const hostOf = (url: string | null | undefined) => { try { return url ? new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "").toLowerCase() : null; } catch { return null; } };
const escapeRe = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export interface BioFacts { names: string[]; namesThis: boolean; ticker: boolean; name: boolean; sameSite: string | null; siteIn: "bio" | "profile" | null; telegram: boolean; discord: boolean; live: boolean; planned: boolean; related: boolean }
/**
 * What an X bio says about the coin, beyond a contract address: does it mention the ticker or the project name, link
 * the coin's website (in the bio or as the profile's website), link a Telegram or Discord, and describe a working
 * product or only plans. "related" is true when anything ties the account to this coin.
 */
export function bioFacts(profile: XProfile, coin: { address?: string | null; symbol?: string | null; name?: string | null; websites?: (string | null | undefined)[] }): BioFacts {
  const bio = profile.bio ?? ""; const lower = bio.toLowerCase();
  const names = [...new Set((bio.match(/0x[0-9a-fA-F]{40}/g) ?? []).map((item) => item.toLowerCase()))];
  const namesThis = Boolean(coin.address && names.includes(coin.address.toLowerCase()));
  const symbol = (coin.symbol ?? "").replace(/^\$+/, "");
  // "$ABC" anywhere counts; a bare word counts only for tickers of four letters or more (short ones are ordinary words).
  const ticker = symbol.length >= 2 && (new RegExp(`\\$${escapeRe(symbol)}(?![A-Za-z0-9])`, "i").test(bio) || (symbol.length >= 4 && new RegExp(`(?<![A-Za-z0-9])${escapeRe(symbol)}(?![A-Za-z0-9])`, "i").test(bio)));
  const projectName = (coin.name ?? "").trim();
  const name = projectName.length >= 3 && (lower.includes(projectName.toLowerCase()) || (profile.name ?? "").toLowerCase().includes(projectName.toLowerCase()) || profile.handle.toLowerCase().includes(projectName.toLowerCase().replace(/[^a-z0-9]/g, "")));
  // The coin's website can be linked in the bio text or in the profile's own website field; which one is kept.
  const coinSites = (coin.websites ?? []).map(hostOf).filter(Boolean) as string[];
  const inBio = (bio.match(/https?:\/\/\S+|\b[a-z0-9-]+\.(?:xyz|io|fun|app|com|trade|finance|club|net|org|gg|pro|ai|dev)\b\S*/gi) ?? []).map(hostOf).find((item) => item && coinSites.includes(item)) ?? null;
  const inProfile = hostOf(profile.website); const profileSite = inProfile && coinSites.includes(inProfile) ? inProfile : null;
  const sameSite = inBio ?? profileSite; const siteIn: BioFacts["siteIn"] = inBio ? "bio" : profileSite ? "profile" : null;
  const telegram = /\bt\.me\/|telegram/i.test(bio); const discord = /discord\.(gg|com)\//i.test(bio);
  const planned = /\b(coming soon|soon|roadmap|waitlist|launching|in development|beta soon)\b/i.test(bio);
  const live = !planned && /\b(live|launched|now available|try it|app is|trade now|mainnet)\b/i.test(bio);
  return { names, namesThis, ticker, name, sameSite, siteIn, telegram, discord, live, planned, related: namesThis || ticker || name || Boolean(sameSite) };
}
/**
 * What the account says, credited to where it says it: "@elyxa_trade's bio names this contract and links a Discord;
 * its profile links elyxa.trade (the coin's website)". Without a handle: "Bio …; profile links …".
 */
export function xSentence(handle: string | null, facts: BioFacts, symbol: string | null | undefined): string {
  const said = [facts.namesThis ? "names this contract" : null, facts.ticker && symbol ? `mentions $${symbol.replace(/^\$+/, "")}` : null, facts.name && !facts.ticker ? "names the project" : null].filter(Boolean) as string[];
  const links = [facts.siteIn === "bio" ? `${facts.sameSite} (the coin's website)` : null, facts.telegram ? "a Telegram" : null, facts.discord ? "a Discord" : null].filter(Boolean) as string[];
  const and = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items[0];
  const bio = [...said, links.length ? `links ${and(links)}` : null, facts.live ? "says the product is live" : facts.planned ? "describes plans" : null].filter(Boolean) as string[];
  const profile = facts.siteIn === "profile" ? `links ${facts.sameSite} (the coin's website)` : null;
  const owner = handle ? `@${handle}'s` : null;
  if (bio.length) return `${owner ? `${owner} bio` : "Bio"} ${and(bio)}${profile ? `; ${owner ? "its profile" : "profile"} ${profile}` : ""}`;
  if (profile) return `${owner ? `${owner} profile` : "Profile"} ${profile}`;
  return `${owner ? `${owner} bio` : "Bio"} says nothing that ties it to this coin`;
}
/** The bio facts in words: "mentions $ELYXA, links elyxa.trade (the coin's website) and a Discord; says it is live". */
export function bioWords(facts: BioFacts, symbol: string | null | undefined): string {
  const said = [facts.ticker && symbol ? `mentions $${symbol.replace(/^\$+/, "")}` : null, facts.name && !facts.ticker ? "names the project" : null].filter(Boolean);
  const links = [facts.sameSite ? `${facts.sameSite} (the coin's website)` : null, facts.telegram ? "a Telegram" : null, facts.discord ? "a Discord" : null].filter(Boolean) as string[];
  const parts = [...said, links.length ? `links ${links.length > 1 ? `${links.slice(0, -1).join(", ")} and ${links.at(-1)}` : links[0]}` : null, facts.live ? "says the product is live" : facts.planned ? "describes plans" : null].filter(Boolean);
  return parts.join(", ");
}
