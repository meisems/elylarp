// The stored shape of one ElyLarp check (rule elylarp-check-v1). Two conclusions are kept apart on purpose: whether
// the project's story holds up against its sources (narrative), and what the holder ledger shows (distribution). A good
// distribution never props up a story, and a story never changes a distribution flag. There is no combined score.

import { RULES } from "../brand.ts";
import type { MarketNow } from "../chain/gecko.ts";
import { detectLore, type Lore } from "./narrative/lore.ts";

/**
 * Claim labels (narrative-v1):
 * - Supported: a reproducible check of this exact assertion matched, within the limits stated next to it.
 * - Partly supported: some of the assertion was confirmed and the rest was not checked or cannot be by this rule set.
 * - Unverified: no reproducible check ran, the evidence was unreachable, or the rule set has no check for this kind of
 *   claim. An unchecked claim is always Unverified, never Supported.
 * - Contradicted: a reproducible observation conflicts with the assertion.
 */
export type ClaimStatus = "supported" | "partly-supported" | "unverified" | "contradicted";
export const CLAIM_LABEL: Record<ClaimStatus, string> = { supported: "Supported", "partly-supported": "Partly supported", unverified: "Unverified", contradicted: "Contradicted" };

/**
 * Distribution states (distribution-flags-v1), scoped to the ledger at one checkpoint:
 * - clear: complete Transfer history reconciled with supply and checked balances, and no listed flag fired.
 * - flags: the same coverage, and at least one listed concentration flag fired.
 * - insufficient: coverage did not meet those conditions, so no aggregate claim is made.
 */
export type DistributionStatus = "clear" | "flags" | "insufficient" | "not-run";
export const DISTRIBUTION_LABEL: Record<DistributionStatus, string> = { clear: "No material distribution flag observed", flags: "Concentration flags", insufficient: "Insufficient coverage", "not-run": "Not run" };

/** The outcome of one chain assertion check: verified (consistent), finding (conflicts), or not established. */
export type ResultStatus = "verified" | "finding" | "unverified" | "unsupported";
export type ChainCheckId = "renounced" | "no-mint" | "no-tax" | "liquidity-locked";

export type StatementKind =
  | "pitch" | "token-address" | "network" | "product-live" | "product-planned" | "repository" | "partnership"
  | "ownership-renounced" | "liquidity-locked" | "audit" | "team-identity" | "zero-tax" | "tax-rate" | "mechanic" | "social" | "other";

export interface SourceRecord {
  url: string; finalUrl?: string; status: "captured" | "failed" | "blocked" | "login-required" | "unsupported-content" | "rate-limited" | "skipped";
  httpStatus?: number; sha256?: string; capturedAt: string; bytes?: number; truncated?: boolean; title?: string; error?: string;
  /** Earliest capture of this URL ElyLarp holds, when it differs from this one (no earlier history is implied). */
  firstCapturedAt?: string;
  /** The page contained text addressed to automated reviewers; it was treated as data and changed nothing. */
  injectionText?: boolean;
  kind: "page" | "repository";
}

export interface ClaimRecord {
  id: string;
  /** Who made it: the project's own source, or the person who asked (a newly supplied claim, not a project statement). */
  origin: "project" | "submitted";
  kind: StatementKind;
  /** A short name for the claim ("Burns supply"), when it has one. */
  title?: string;
  /** The exact bounded text: the page excerpt or the submitted claim. */
  text: string;
  sourceUrl: string | null;
  sourceHash: string | null;
  capturedAt: string | null;
  status: ClaimStatus;
  /** False when no reproducible check exists for this kind of claim in this rule version. */
  assessed: boolean;
  /** The check that ran, in words another person could repeat. */
  check: string;
  conclusion: string;
  limitation: string;
  evidence: string[];
  rule: typeof RULES.narrative;
  /** Material claims decide the summary; context statements (planned wording, networks) are listed but do not. */
  material: boolean;
}

export interface Finding { tone: "attention" | "info" | "reassurance"; text: string; ref?: string }

export interface DistributionResult {
  status: DistributionStatus; rule: typeof RULES.distribution; reason: string;
  checkpoint?: { block: string; hash: string; settlement: string };
  holderCount?: number; denominator?: string; denominatorLabel?: string;
  excluded: { address: string; label: string; shareBps: number }[];
  topHolders: { address: string; shareBps: number; label?: string; /** First received within EARLY_BLOCKS of the first mint. */ early?: boolean; /** Received tokens directly from the launching wallet. */ fromDeployer?: boolean; deployer?: boolean; /** Its linked-wallet cluster letter. */ cluster?: string; /** Its first HYPE funder, when traced. */ funder?: string; funderService?: boolean; fundedByDeployer?: boolean }[];
  topTenBps?: number; largestBps?: number; creatorBps?: number | null;
  /** Top 1, 5, 10 and 20 shares of circulating supply and of total supply, for results read since this was added. */
  concentration?: { top: number; circulatingBps: number; supplyBps: number }[];
  /** Linked wallets among the largest holders (wallet-links-v1); absent on older results. It feeds no verdict. */
  links?: { rule: string; traced: number; tracedOf: number; clusters: { id: string; members: string[]; circulatingBps: number; supplyBps?: number; reasons: string[] }[]; edges: { a: string; b: string; reason: string; tx: string }[] };
  /** The bubble map: the largest non-infrastructure wallets as a packed cloud, drawn when the check ran. bps is of total supply. */
  map?: { a: string; bps: number; x: number; y: number; r: number; c?: string }[];
  /** Who received the token right after launch; shares are of total supply. */
  bundle?: { windowBlocks: number; buyers: number; boughtBps: number; heldBps: number; sameBlock: number; sharedFunders: number };
  /** holders-fairness-v1, 0 to 100. Describes the distribution only; it feeds no verdict. */
  fairness?: number;
  flags: { id: string; text: string; threshold: string }[];
  coverage: string[];
}

/** One raw on-chain fact behind a reading, with where it was read. "unknown" means it could not be read or detected. */
export interface OnChainSignal { id: string; label: string; value: string; tone: "ok" | "attention" | "neutral" | "unknown"; source: string }

export interface ControlsResult {
  owner: string; admin: string; implementation: string; source: string;
  powers: string[]; sale: string; liquidity: string[]; launch: string[]; market: string[];
  missing: string[];
}

/** The story as the project tells it. Statements, quoted; the claims in them are checked separately. */
export interface StoryDigest {
  site: { url: string; text: string } | null;
  launch: { text: string | null; url: string | null; tx: string; venue: string | null; website: string | null; x: string | null; telegram: string | null; creator?: string | null } | null;
  /** What it is and what it promises, read from those words (lore-v1). */
  lore?: Lore;
  /** Its X profile and Telegram page, read as public pages (socials-v1). */
  x?: { handle: string; url: string; name: string | null; bio: string | null; followers: number | null; posts: number | null; joined: string | null } | null;
  telegram?: { name: string; url: string; title: string | null; description: string | null; members: string | null } | null;
  /** An optional AI restatement of the coin's own words (ai-lore-v1); never used for any verdict. */
  ai?: { text: string; provider: string; model: string } | null;
  /** The coin's listing on its launchpad's own site (launchpads-v1). */
  listing?: { venue: string; url: string; description: string | null; buybackBps: number | null; creatorShareBps: number | null; buyback: boolean | null } | null;
}
/** A captured "page" that is a recorded statement rather than a website: an on-chain launch record (or an older listing capture). */
export const isRecordUrl = (url: string) => /\/tx\/0x[0-9a-fA-F]{64}$/.test(url) || /^https:\/\/www\.geckoterminal\.com\/elysium\/tokens\//.test(url);
export interface CheckResult {
  rule: typeof RULES.check;
  kind: "token" | "project" | "claim";
  demo: boolean;
  network: { id: string; name: string; chainId: number; standing: string; status: string; validated: boolean; detail: string } | null;
  target: { address: string; name: string | null; symbol: string | null; contract: boolean | null } | null;
  observedAt: string;
  narrative: { status: ClaimStatus | "not-assessed"; derivation: string; claims: ClaimRecord[]; unchecked: number; sources: SourceRecord[] };
  distribution: DistributionResult;
  controls: ControlsResult | null;
  /** Other coins on the board from the same launching wallet, as they stand now. Null: the board or the deployer was not known. */
  deployerLaunches?: { address: string; symbol: string | null; launchpad: string; createdAt: number | null; mcapUsd: number | null; liquidityHype: number | null; verdict: string | null }[] | null;
  /** The raw signals for the evidence panel; absent on older results. */
  onchain?: OnChainSignal[] | null;
  /** "Right now": Kleos's market figures for the token, a statement of Kleos, never part of either conclusion. */
  market: { status: "ok" | "none" | "failed" | "not-run"; value?: MarketNow; reason?: string };
  /** What the project says it is, in its own words: its website's pitch and the metadata its creator recorded on chain at launch. */
  story?: StoryDigest;
  /** The investigation log: each step that ran and what it read. */
  log: { at: string; text: string }[];
  durationMs?: number;
  findings: Finding[];
  missing: string[];
  notes: string[];
  state: "complete" | "partial";
  /** The investigator's reading (agent-v1): a Claude agent that used the coin's site in a browser and read X and GitHub. */
  agent?: AgentReport;
  /** The launching wallet ("dev"), when the launch record or the holder index names it. */
  dev?: string | null;
}

/** What the investigator found. "skipped": it was not configured or not allowed for this check, with the reason. */
export type AgentReport =
  | { status: "skipped" | "failed"; reason: string }
  | {
    status: "done"; rule: "agent-v1"; model: string;
    /** 0–100: how much of the story the agent could show to be real. */
    storyScore: number;
    /** Deliberate deception was shown (a faked product, a copied identity, a contract that is not what it says). */
    scam: boolean;
    /** One line a person can repeat. */
    summary: string;
    findings: { tag: "works" | "risk"; text: string; evidence: string }[];
    /** What would move the verdict, either way. */
    wouldChange: string[];
    /** Every action the agent took, in order (the command log). */
    steps: { at: string; action: string; detail: string }[];
    usage: { input: number; output: number };
  };

/** How the narrative summary follows from the material claims (also printed on every report). */
export const NARRATIVE_DERIVATION = "Contradicted if any material claim is contradicted. Otherwise Supported only when every material claim was assessed and supported. Otherwise Partly supported when at least one is supported or partly supported. Otherwise Unverified. Context statements do not count.";

export function narrativeSummary(claims: ClaimRecord[]): { status: ClaimStatus | "not-assessed"; unchecked: number } {
  const material = claims.filter((item) => item.material);
  const unchecked = material.filter((item) => !item.assessed).length;
  if (!material.length) return { status: "not-assessed", unchecked };
  if (material.some((item) => item.status === "contradicted")) return { status: "contradicted", unchecked };
  if (!unchecked && material.every((item) => item.status === "supported")) return { status: "supported", unchecked };
  if (material.some((item) => item.status === "supported" || item.status === "partly-supported")) return { status: "partly-supported", unchecked };
  return { status: "unverified", unchecked };
}

/** The stamp words used in short answers: the story's label, and LARP for a contradicted story. */
export const STORY_STAMP: Record<ClaimStatus | "not-assessed", string> = { supported: "BACKED", "partly-supported": "PARTLY BACKED", unverified: "UNPROVEN", contradicted: "CONTRADICTED", "not-assessed": "UNPROVEN" };
export type CoinStamp = "OK" | "SKETCHY" | "RISKY" | "UNREAD";
/**
 * The coin stamp (rule coin-stamp-v1): a label, not a score, from the holder ledger and the contract controls.
 * UNREAD: the ledger could not be completed. RISKY: one holder has 30% or more of circulating supply, or minting or
 * blocking functions exist while the contract still has a live owner, or it is an upgradeable proxy with an admin.
 * SKETCHY: any other listed holder flag, administrative functions with a live owner, or a proxy. OK otherwise.
 */
export function coinStamp(r: CheckResult): { stamp: CoinStamp; reasons: string[] } {
  const d = r.distribution; const c = r.controls;
  if (d.status === "insufficient" || d.status === "not-run" || !c) return { stamp: "UNREAD", reasons: [d.reason] };
  const renounced = c.owner.startsWith("zero address"); const noOwner = c.owner.startsWith("no owner()");
  const liveOwner = !renounced && !noOwner;
  const proxy = !c.implementation.startsWith("not an"); const proxyAdmin = proxy && !c.admin.startsWith("none");
  const dangerous = c.powers.filter((item) => /^(minting|blocking)/.test(item));
  const reasons: string[] = [];
  if ((d.largestBps ?? 0) >= 3000) reasons.push(`one holder has ${((d.largestBps ?? 0) / 100).toFixed(1)}% of circulating supply`);
  if (liveOwner && dangerous.length) reasons.push(`${dangerous.map((item) => item.split(":")[0]).join(" and ")} with a live owner`);
  if (proxyAdmin) reasons.push("upgradeable proxy with an admin");
  if (reasons.length) return { stamp: "RISKY", reasons };
  for (const flag of d.flags) reasons.push(flag.text.replace(/\.$/, ""));
  if (liveOwner && c.powers.length) reasons.push("administrative functions with a live owner");
  if (proxy) reasons.push("upgradeable proxy");
  return { stamp: reasons.length ? "SKETCHY" : "OK", reasons };
}
const share = (bps: number) => `${(bps / 100).toFixed(bps < 100 ? 2 : 1)}%`;
/** The stored lore, or one read now from the stored words (results saved before lore-v1 have none). */
export function loreOf(r: CheckResult): Lore | null {
  if (r.story?.lore) return r.story.lore;
  if (!r.story) return null;
  return detectLore([{ text: r.story.launch?.text ?? null, basis: "launch" }, { text: r.story.site?.text ?? null, basis: "site" }], r.target?.name);
}
const lowerFirst = (value: string) => value.charAt(0).toLowerCase() + value.slice(1);
const bare = (value: string) => value.replace(/^(?:Backed so far|Partly backed|Contradicted|Unproven): /, "").replace(/\.$/, "");
/** The pitch claim's checks in short words: "website elyxa.trade is online; it doesn't show this contract address". */
const pitchFacts = (conclusion: string) => bare(conclusion).replace(/; it doesn't say the product is live yet/, "").replace(/, so only the creator's launch description was read/, "");
const listOf = (items: string[]) => items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** The verdict line: what the coin is, whether its story holds, and its holders, in one or two sentences from the result's own fields. */
export function summarySentence(r: CheckResult): string {
  const d = r.distribution; const material = r.narrative.claims.filter((item) => item.material);
  const pitch = r.narrative.claims.find((item) => item.kind === "pitch");
  const read = loreOf(r); const kind = read && read.kind !== "Name only" ? read.kind : null;
  const pledges = material.filter((item) => item.kind === "mechanic");
  const unshown = pledges.filter((item) => item.status === "unverified").map((item) => lowerFirst(item.title ?? "a mechanic"));
  const shown = pledges.filter((item) => item.status === "supported" || item.status === "partly-supported").map((item) => bare(item.conclusion));
  const contradiction = material.find((item) => item.status === "contradicted");
  const parts = contradiction ? [`${contradiction.title ? `${contradiction.title} claim does not hold` : "the story does not hold"}: ${lowerFirst(bare(contradiction.conclusion))}`]
    : [pitch ? (pitch.sourceUrl ? pitchFacts(pitch.conclusion) : "no website or description is published") : "no public story could be read",
      ...material.filter((item) => item.kind === "social" && item.status === "supported").map((item) => bare(item.conclusion).replace(/ \(.*\)$/, "")),
      ...(shown.length ? [lowerFirst(shown[0])] : []),
      ...(unshown.length ? [`promises ${listOf(unshown)}, none shown on chain`] : [])];
  const story = `${kind ? `${kind}: ` : ""}${parts.join("; ")}.`;
  const holders = d.status === "flags" ? `Holders: ${lowerFirst(d.flags[0]?.text.replace(/\.$/, "") ?? "a listed flag fired")}.`
    : d.status === "clear" ? `Holders spread out: ${d.holderCount ? `${d.holderCount} holders, ` : ""}top 10 hold ${share(d.topTenBps ?? 0)} of circulating.`
    : d.status === "insufficient" ? `Holder shares withheld: ${lowerFirst(d.reason.replace(/\.$/, ""))}.` : "";
  return [story.charAt(0).toUpperCase() + story.slice(1), holders].filter(Boolean).join(" ");
}

/** The story in plain words: what was shown to be real, what was only said, and what does not hold. */
export function narrativeParagraph(r: CheckResult): string {
  const material = r.narrative.claims.filter((item) => item.material);
  const name = (item: ClaimRecord) => item.title ? lowerFirst(item.title) : item.kind === "pitch" ? (/doesn't show this contract address/.test(item.conclusion) ? "that its website is about this contract (the site doesn't show its address)" : /doesn't say the product is live/.test(item.conclusion) ? "a working product" : "its own description") : item.kind === "token-address" ? "the contract its page names" : item.kind === "product-live" ? "a working product" : item.kind === "repository" ? "public code" : lowerFirst(item.kind.replace(/-/g, " "));
  const real = material.filter((item) => item.status === "supported" || item.status === "partly-supported");
  const unshown = material.filter((item) => item.status === "unverified");
  const wrong = material.filter((item) => item.status === "contradicted");
  const lore = loreOf(r);
  const said = lore?.line ? `It says: “${lore.line}”` : "It publishes no description of itself";
  return [
    `${said}${lore && lore.kind !== "Name only" ? ` (${lowerFirst(lore.kind)})` : ""}.`,
    real.length ? `Shown: ${real.map((item) => bare(item.conclusion)).slice(0, 3).join("; ")}.` : "",
    unshown.length ? `Said but not shown: ${listOf(unshown.map(name).slice(0, 5))}.` : "",
    wrong.length ? `Does not hold: ${wrong.map((item) => bare(item.conclusion)).slice(0, 2).join("; ")}.` : "",
  ].filter(Boolean).join(" ");
}

/** Older results' wording, said the way current checks say it (applied when a stored result is shown). */
const LEGACY: [RegExp, string][] = [
  [/the site answered \(HTTP \d+\)/g, "the website is online"], [/it does not name this contract/g, "it doesn't show this contract address"],
  [/it names a different contract/g, "it shows a different contract address"], [/it names this contract/g, "it shows this contract address"],
  [/it makes no working-product statement/g, "it doesn't say the product is live yet"], [/it describes a working product/g, "it says the product is live"],
  [/it describes only plans/g, "it only describes plans"], [/Promised; nothing ElyLarp reads shows it yet\./g, "Promised in its own words; nothing on chain shows it yet."],
  [/there is no website, only the creator's description recorded on chain at launch/g, "there's no website, only the creator's launch description"],
];
export const plainWords = (text: string) => LEGACY.reduce((value, [pattern, words]) => value.replace(pattern, words), text);
/** A stored result with its claim and finding texts in current wording. */
export function modernize(r: CheckResult): CheckResult {
  for (const claim of r.narrative?.claims ?? []) claim.conclusion = plainWords(claim.conclusion);
  for (const finding of r.findings ?? []) finding.text = plainWords(finding.text);
  return r;
}
