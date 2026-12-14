// From pasted text to one coin address, shared by the website and the bot: tickers are looked up on GeckoTerminal,
// X posts are read for the address they name, and anything ambiguous is put back to the person as choices.

import { postAddresses, searchTicker } from "./chain/gecko.ts";
import { readIntake, type CheckInput } from "./check/input.ts";
import { usd } from "./web/format.ts";

export type Resolved =
  | { type: "check"; input: CheckInput; notes: string[] }
  | { type: "choose"; text: string; options: { label: string; value: string }[] }
  | { type: "refuse"; reason: string };

const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

async function byTicker(symbol: string, rest: { urls: string[]; claim: string | null; notes: string[] }, fetcher?: typeof fetch): Promise<Resolved> {
  const found = await searchTicker(symbol, fetcher);
  if (found === null) return { type: "refuse", reason: `Could not look up $${symbol} right now (Elysium token directories did not answer). Paste the coin's 0x address instead.` };
  if (!found.length) return { type: "refuse", reason: `No Elysium coin matching $${symbol} was found. Paste its 0x address instead.` };
  const via = found[0].venue ?? "Elysium directory";
  if (found.length === 1) return { type: "check", input: { address: found[0].address, urls: rest.urls, claim: rest.claim }, notes: [...rest.notes, `$${symbol} was matched to ${found[0].address} (${via}).`] };
  return {
    type: "choose",
    text: `${found.length} Elysium coins match "${symbol}". Which one?`,
    options: found.slice(0, 6).map((item) => {
      const stat = item.liquidityUsd !== null ? `liq ${usd(item.liquidityUsd)}` : item.mcapUsd != null ? `mcap ${usd(item.mcapUsd)}` : null;
      return {
        label: [`$${item.symbol.replace(/^\$+/, "")}`, item.name, item.venue ?? null, short(item.address), stat].filter(Boolean).join(" · "),
        value: item.address,
      };
    }),
  };
}

export async function resolveText(text: string, fetcher?: typeof fetch): Promise<Resolved> {
  const intake = readIntake(text);
  if (intake.type === "refuse") return intake;
  if (intake.type === "check") return intake;
  if (intake.type === "choose") return { type: "choose", text: "That names more than one address. Which coin?", options: intake.addresses.map((address) => ({ label: short(address), value: address })) };
  if (intake.type === "ticker") return byTicker(intake.symbol, intake, fetcher);
  const post = await postAddresses(intake.postId, fetcher);
  if (!post) return { type: "refuse", reason: "That X post could not be read through X's public embed data (it may be deleted, private or age-restricted). Paste the coin's address instead." };
  const from = `Found in the X post by @${post.author ?? "unknown"}.`;
  if (post.addresses.length === 1) return { type: "check", input: { address: post.addresses[0], urls: [], claim: null }, notes: [...intake.notes, from] };
  if (post.addresses.length > 1) return { type: "choose", text: "The post names more than one address. Which coin?", options: post.addresses.slice(0, 6).map((address) => ({ label: short(address), value: address })) };
  if (post.tickers.length === 1) return byTicker(post.tickers[0], { urls: [], claim: null, notes: [from] }, fetcher);
  if (post.tickers.length > 1) return { type: "choose", text: "The post names several tickers. Which coin?", options: post.tickers.slice(0, 6).map((ticker) => ({ label: `$${ticker}`, value: `$${ticker}` })) };
  return { type: "refuse", reason: "That X post names no coin address or $TICKER. Paste the coin's address instead." };
}
