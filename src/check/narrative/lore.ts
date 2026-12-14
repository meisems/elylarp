// Lore detection (rule lore-v1): what a coin says it is, as one label, and the mechanics its own words promise. Fixed
// keyword patterns over the creator's launch description and the website's pitch; nothing is inferred beyond the words,
// and the words that matched are kept so anyone can see why a label was given. A label is a reading of the story, not a
// verdict on it: whether the story holds is decided by the claims.

export const LORE_RULE = "lore-v1";

/** What the coin says it is. The first matching row wins, so specific products come before broad words like "protocol". */
const KINDS: [string, RegExp][] = [
  ["Index token", /\bindex\b|\bbasket\b/i],
  ["Launchpad", /\blaunch\s*-?pad|\blauncher\b|bonding\s+curve/i],
  ["Prediction market", /prediction\s+market|\bbetting\b|\bwager/i],
  ["Perps and trading", /\bperps?\b|perpetual|leverage|trading\s+(?:bot|terminal|competition)|\bcopy\s*-?trad/i],
  ["DEX or swap", /\bdex\b|\bamm\b|\bswap\b|exchange/i],
  ["AI agent", /\bai\b|\bagents?\b|\bllm\b|\bgpt\b|machine\s+learning/i],
  ["Lending and yield", /\blend(?:ing)?\b|\bborrow|\byield\b|\bapy\b|\bapr\b|\bstaking\b/i],
  ["Stablecoin", /stablecoin|\bpegged\b/i],
  ["Game", /\bgame\b|\bgaming\b|play[\s-]to[\s-]earn|\bp2e\b/i],
  ["NFT and art", /\bnfts?\b|collectible|\bartwork\b/i],
  ["Charity coin", /\bcharit|\bdonat/i],
  ["Infrastructure", /\bbridge\b|\boracle\b|\bsdk\b|infrastructure|liquidity\s+layer|\bwallet\b|\bexplorer\b|analytics|\btooling\b/i],
  ["Platform token", /protocol\s+token|platform\s+token|utility\s+token|governance|official\s+[\w\s]{0,24}token|\bprotocol\b|\bplatform\b/i],
  ["Community coin", /\bcommunity\b|\bcto\b|\bfor\s+the\s+people\b/i],
  ["Meme coin", /\bmeme|\bdoge?\b|\bdogs?\b|\bcats?\b|\bfrog|\bpepe|\bwif\b|\bmoon|\bdegen|\blol\b|\bjeet|\bape\b|\bpump\b|\bvibes?\b/i],
];

/** Mechanics a story can promise. Each becomes a claim of its own; a few can be read on chain. */
export const PLEDGES: { id: PledgeId; label: string; pattern: RegExp }[] = [
  { id: "burn", label: "Burns supply", pattern: /\bburn(?:s|ed|ing)?\b|deflationary/i },
  { id: "buyback", label: "Buybacks", pattern: /\bbuy\s*-?\s*backs?\b/i },
  { id: "airdrop", label: "Airdrops", pattern: /\bair\s*-?drops?\b/i },
  { id: "staking", label: "Staking or rewards", pattern: /\bstak(?:e|ing)\b|\breal\s+yield\b|\bholder\s+rewards?\b|\brewards?\s+(?:for|to)\s+holders\b|\bapy\b|\bapr\b/i },
  { id: "vault", label: "A vault or treasury", pattern: /\bvaults?\b|\btreasury\b/i },
  { id: "fees", label: "Fee sharing", pattern: /\bfees?\s+(?:share|sharing|split|go(?:es)?\s+to|to\s+holders|back\s+to)|\brevenue\s+shar|\bshare\s+(?:of\s+)?(?:the\s+)?(?:fees|revenue)/i },
  { id: "charity", label: "Donations", pattern: /\bcharit|\bdonat/i },
  { id: "fair", label: "Fair launch, no team tokens", pattern: /\bfair\s*-?\s*launch|\bno\s+(?:team|dev)\s+(?:tokens?|allocation|wallet|supply)|\bzero\s+team|\bno\s+presale|\b0%\s+(?:team|dev)/i },
];
export type PledgeId = "burn" | "buyback" | "airdrop" | "staking" | "vault" | "fees" | "charity" | "fair";

export interface Lore {
  rule: typeof LORE_RULE;
  /** "Index token", "Meme coin"; "Name only" when there are no words to read. */
  kind: string;
  /** The story in one line, in the creator's own words (clipped), or null. */
  line: string | null;
  basis: "launch" | "site" | "listing" | "x" | "telegram" | "name";
  /** The words that gave the label. */
  matched: string | null;
  pledges: { id: PledgeId; label: string; text: string }[];
}

const clip = (value: string, max: number) => value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
/** The sentence (or line) of the text that holds a match, for quoting next to a pledge. */
function sentenceWith(text: string, pattern: RegExp): string {
  const parts = text.split(/\n|(?<=[.!?])\s+/).map((item) => item.trim()).filter(Boolean);
  return clip(parts.find((item) => pattern.test(item)) ?? text, 200);
}

/** Reads the story from the creator's words: a label, one line, and the mechanics it promises. */
export function detectLore(words: { text: string | null; basis: Lore["basis"] }[], name?: string | null): Lore {
  const usable = words.filter((item) => item.text && item.text.replace(/https?:\/\/\S+/g, "").trim().length >= 3) as { text: string; basis: Lore["basis"] }[];
  const all = usable.map((item) => item.text.replace(/https?:\/\/\S+/g, " ")).join("\n");
  if (!usable.length) return { rule: LORE_RULE, kind: "Name only", line: null, basis: "name", matched: null, pledges: [] };
  let kind = "Meme or narrative coin"; let matched: string | null = null;
  for (const [label, pattern] of KINDS) { const hit = pattern.exec(all); if (hit) { kind = label; matched = hit[0]; break; } }
  // A coin named after its product ("ElysIndex") tells the kind when the description does not.
  if (!matched && name) for (const [label, pattern] of KINDS.slice(0, 6)) { const hit = pattern.exec(name.replace(/([a-z])([A-Z])/g, "$1 $2")); if (hit) { kind = label; matched = hit[0]; break; } }
  const first = usable[0];
  const line = clip(first.text.replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim(), 160) || null;
  const pledges = PLEDGES.filter((item) => item.pattern.test(all)).map((item) => ({ id: item.id, label: item.label, text: sentenceWith(all, item.pattern) }));
  return { rule: LORE_RULE, kind, line, basis: first.basis, matched, pledges };
}

/** "a vault or treasury, airdrops and burns": a short list for sentences. */
export function listWords(items: string[]): string {
  const lower = items.map((item) => item.charAt(0).toLowerCase() + item.slice(1));
  return lower.length <= 1 ? lower.join("") : `${lower.slice(0, -1).join(", ")} and ${lower.at(-1)}`;
}
