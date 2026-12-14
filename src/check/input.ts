// Rule elylarp-input-v1: turns one pasted text (from the website box or a bot message) into exactly one decision,
// deterministically. Nothing here reads the network. A coin can be named three ways: its 0x address, a link that
// contains it (a launchpad or explorer page), or its $TICKER (resolved later against the launchpads' listings, and
// put to the person when more than one coin shares it). An X post link is read later for the address it names.

import { canonicalSourceUrl } from "../lib/source-fetch.ts";

export interface CheckInput {
  /** Lowercase 0x address. */
  address: string;
  /** Project pages to read as the story's source, besides what the coin's launch record names. */
  urls: string[];
  /** A specific claim the person asked about, bounded. */
  claim: string | null;
}
export type Intake =
  | { type: "check"; input: CheckInput; notes: string[] }
  | { type: "ticker"; symbol: string; urls: string[]; claim: string | null; notes: string[] }
  | { type: "post"; postId: string; url: string; notes: string[] }
  | { type: "choose"; addresses: string[]; notes: string[] }
  | { type: "refuse"; reason: string };

export const INPUT_LIMITS = { urls: 3, claimChars: 300, addresses: 5, chars: 1500 } as const;
const ADDRESS = /(?<![0-9a-fA-Fx])0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g;
const URL_TEXT = /\bhttps?:\/\/[^\s<>"'`]+|\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|xyz|io|app|club|fun|trade|live|org|net|me|gg|co|ai)(?:\/[^\s<>"'`]*)?/gi;
const TICKER = /(?:^|\s)\$([A-Za-z][A-Za-z0-9]{0,14})\b/;
const X_POST = /^https:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/(\d{5,25})/i;
const TRAILING = /[)\].,;:!?'"»]+$/;
/** Pages that only show a coin (launchpads, explorers, charts): the address in them is the target, the page itself is
 * script-rendered and adds no story, so it is not read as a source. */
const COIN_PAGES = /(^|\.)(elyxa\.trade|boxa\.club|kleos\.fun|elyspump\.\w+|chainzy\.io|stockium\.fun|ascendlaunch\.xyz|olympad\.\w+|supercolony\.\w+|agoradex\.app|montramarkets\.xyz|ogsium\.app|elyscan\.live|kinetiq\.xyz|dexscreener\.com|geckoterminal\.com)$/i;

/** Addresses in order of first appearance, lowercase, distinct. */
export function addressesIn(text: string): string[] {
  return [...new Set([...text.matchAll(ADDRESS)].map((match) => match[0].toLowerCase()))];
}

function cleanUrls(raw: string[], notes: string[]): string[] {
  const out: string[] = [];
  for (const value of raw) {
    let candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    if (/^http:\/\//i.test(candidate)) candidate = `https://${candidate.slice(7)}`;
    try {
      const url = canonicalSourceUrl(candidate);
      if (COIN_PAGES.test(new URL(url).hostname)) continue;
      if (!out.includes(url)) out.push(url);
    } catch (error) { notes.push(`A link was not used: ${error instanceof Error ? error.message : "it is not a public HTTPS URL."}`); }
  }
  if (out.length > INPUT_LIMITS.urls) notes.push(`Only the first ${INPUT_LIMITS.urls} links are read; ${out.length - INPUT_LIMITS.urls} more were left out.`);
  return out.slice(0, INPUT_LIMITS.urls);
}

/** What remains once addresses, links, tickers and mentions are taken out: a claim when it has three words or more. */
function claimText(text: string): string | null {
  let rest = text.replace(URL_TEXT, " ").replace(ADDRESS, " ").replace(/\$[A-Za-z][A-Za-z0-9]{0,14}\b/g, " ").replace(/@[A-Za-z0-9_]{3,32}/g, " ");
  rest = rest.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().replace(/^(check|verify|scan|is it true that|is it true|claim:?)\s+/i, "").trim();
  if (rest.split(" ").filter((word) => /\p{L}/u.test(word)).length < 3) return null;
  return rest.length > INPUT_LIMITS.claimChars ? `${rest.slice(0, INPUT_LIMITS.claimChars - 1)}…` : rest;
}

/** The one decision for a pasted text. */
export function readIntake(raw: string): Intake {
  const notes: string[] = [];
  let text = String(raw ?? "");
  if (text.length > INPUT_LIMITS.chars) { text = text.slice(0, INPUT_LIMITS.chars); notes.push(`Only the first ${INPUT_LIMITS.chars} characters were read.`); }
  text = text.trim();
  if (!text) return { type: "refuse", reason: "Paste an Elysium coin: its 0x address, its $TICKER, a launchpad link, or an X post that names it." };
  const rawUrls = [...text.matchAll(URL_TEXT)].map((match) => match[0].replace(TRAILING, ""));
  const addresses = addressesIn(text);
  const claim = claimText(text);
  if (addresses.length > 1) return { type: "choose", addresses: addresses.slice(0, INPUT_LIMITS.addresses), notes };
  if (!addresses.length) {
    const post = rawUrls.map((value) => X_POST.exec(/^https?:\/\//i.test(value) ? value.replace(/^http:/i, "https:") : `https://${value}`)).find(Boolean);
    if (post) return { type: "post", postId: post[1], url: post[0], notes };
  }
  const urls = cleanUrls(rawUrls.filter((value) => !/(^|\/\/|\.)(x|twitter)\.com\//i.test(value)), notes);
  if (addresses.length === 1) return { type: "check", input: { address: addresses[0], urls, claim }, notes };
  const ticker = TICKER.exec(` ${text}`);
  if (ticker) return { type: "ticker", symbol: ticker[1].toUpperCase(), urls, claim, notes };
  // A bare word with no "$" is read as a ticker too, when it is the whole input.
  if (/^[A-Za-z][A-Za-z0-9]{1,14}$/.test(text)) return { type: "ticker", symbol: text.toUpperCase(), urls: [], claim: null, notes };
  if (urls.length) return { type: "refuse", reason: "ElyLarp checks coins. That link names no coin address: paste the coin's 0x address or $TICKER with it." };
  return { type: "refuse", reason: "No coin found in that. Paste its 0x address, its $TICKER, a launchpad link, or an X post that names it." };
}
