// ElyLarp's scores (rule elylarp-score-v1). Two 0–100 numbers, each with a word, and their plain average:
// - Story: how much of what the coin says was shown to be real. From the investigator's reading when it ran (the agent
//   used the product, read X and GitHub), otherwise from the claim-by-claim check alone. A word band always matches
//   its number; "Scam" is a flag (deliberate deception was shown), never a number range of its own.
// - Holders: how fairly the supply is spread, from the replayed ledger (holders-fairness-v1) and its flags.
// - Right now: rising, flat or falling, from the market's own 5-minute and 1-hour moves. Never part of a score.

import type { CheckResult } from "./check-result.ts";
import type { Tone } from "../web/format.ts";

export type StoryWord = "Real" | "Mostly real" | "Half there" | "Just talk" | "Leans larp" | "Larp" | "Scam";
export type HoldersWord = "Fair" | "Okay" | "Bunched" | "Rigged" | "Not read";
export type Momentum = "Rising" | "Flat" | "Falling";

/** Story bands: the lowest score each word starts at, from the top. */
export const STORY_BANDS: { word: StoryWord; from: number; tone: Tone; means: string }[] = [
  { word: "Real", from: 80, tone: "good", means: "What it says was shown: the product works, the code and accounts are what they claim." },
  { word: "Mostly real", from: 65, tone: "good", means: "Most of the story was shown; a few parts are only said." },
  { word: "Half there", from: 45, tone: "mid", means: "Some of the story was shown; as much again is only said." },
  { word: "Just talk", from: 33, tone: "none", means: "Little of the story could be shown; most of it is words." },
  { word: "Leans larp", from: 20, tone: "bad", means: "The story claims more than anything ElyLarp could find behind it." },
  { word: "Larp", from: 0, tone: "bad", means: "The story does not hold: claims were contradicted, or nothing stands behind them." },
];
export const SCAM = { word: "Scam" as const, tone: "bad" as Tone, means: "Evidence of deliberate deception: a faked product, a copied identity, or a contract that is not what it says." };
export const HOLDER_BANDS: { word: Exclude<HoldersWord, "Not read">; from: number; tone: Tone; means: string }[] = [
  { word: "Fair", from: 60, tone: "good", means: "Supply is spread out; no listed concentration flag fired." },
  { word: "Okay", from: 40, tone: "mid", means: "Some concentration, within what most new Elysium coins show." },
  { word: "Bunched", from: 25, tone: "bad", means: "A few wallets hold a large part of the supply." },
  { word: "Rigged", from: 0, tone: "bad", means: "Insiders or linked wallets hold enough to move the price at will." },
];

export const storyWord = (score: number, scam = false): { word: StoryWord; tone: Tone; means: string } => scam ? SCAM : STORY_BANDS.find((band) => score >= band.from) ?? STORY_BANDS.at(-1)!;
export const holdersWord = (score: number | null): { word: HoldersWord; tone: Tone; means: string } => score === null ? { word: "Not read", tone: "none", means: "The holder ledger could not be completed, so there is no holder score." } : HOLDER_BANDS.find((band) => score >= band.from) ?? HOLDER_BANDS.at(-1)!;

const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));

/** The story score from the claim checks alone (used when the investigator did not run, and as its starting point). */
export function claimScore(r: CheckResult): number {
  const material = r.narrative.claims.filter((claim) => claim.material);
  if (!material.length) return 24;
  const weight = { supported: 1, "partly-supported": 0.55, unverified: 0.2, contradicted: 0 } as const;
  const mean = material.reduce((sum, claim) => sum + weight[claim.status], 0) / material.length;
  let score = 18 + mean * 74;
  const contradicted = material.filter((claim) => claim.status === "contradicted").length;
  if (contradicted) score = Math.min(score, 30) - 8 * (contradicted - 1);
  if (material.length < 2) score = Math.min(score, 62);
  return clamp(score);
}

/** The holder score: holders-fairness-v1 when the ledger was replayed, capped by the flags that fired. */
export function holdersScore(r: CheckResult): number | null {
  const d = r.distribution;
  if (d.status !== "clear" && d.status !== "flags") return null;
  let score = typeof d.fairness === "number" ? d.fairness : 100 - Math.min(100, ((d.topTenBps ?? 0) / 100) * 1.1);
  const largest = (d.largestBps ?? 0) / 100;
  if (largest >= 30) score = Math.min(score, 20);
  else if (largest >= 15) score = Math.min(score, 38);
  if (d.flags.length) score = Math.min(score, 58 - 6 * (d.flags.length - 1));
  const linked = d.links?.clusters.reduce((sum, cluster) => sum + cluster.circulatingBps, 0) ?? 0;
  if (linked >= 2500) score = Math.min(score, 24);
  return clamp(score);
}

export interface Scores {
  rule: "elylarp-score-v1";
  story: number; storyWord: StoryWord; scam: boolean; storyBasis: "investigator" | "claims";
  holders: number | null; holdersWord: HoldersWord;
  /** The average of the two; the story score alone when holders were not read. */
  total: number;
}

export function scoresOf(r: CheckResult): Scores {
  const agent = r.agent?.status === "done" ? r.agent : null;
  const story = clamp(agent ? agent.storyScore : claimScore(r));
  const scam = Boolean(agent?.scam);
  const holders = holdersScore(r);
  return {
    rule: "elylarp-score-v1", story: scam ? Math.min(story, 10) : story, storyWord: storyWord(story, scam).word, scam, storyBasis: agent ? "investigator" : "claims",
    holders, holdersWord: holdersWord(holders).word,
    total: holders === null ? (scam ? Math.min(story, 10) : story) : clamp(((scam ? Math.min(story, 10) : story) + holders) / 2),
  };
}

/** Rising / Flat / Falling: ±5% over 5 minutes when the market gives it, else ±10% over an hour. */
export function momentum(change: { m5: number | null; h1: number | null } | null | undefined): { word: Momentum; tone: Tone; basis: string } | null {
  if (!change) return null;
  if (change.m5 !== null) return { word: change.m5 >= 0.05 ? "Rising" : change.m5 <= -0.05 ? "Falling" : "Flat", tone: change.m5 >= 0.05 ? "good" : change.m5 <= -0.05 ? "bad" : "none", basis: "5 min" };
  if (change.h1 !== null) return { word: change.h1 >= 0.1 ? "Rising" : change.h1 <= -0.1 ? "Falling" : "Flat", tone: change.h1 >= 0.1 ? "good" : change.h1 <= -0.1 ? "bad" : "none", basis: "1 hour" };
  return null;
}

/**
 * The holder word shown before anyone checks a coin, from the launchpad's holder index (not replayed, not verified):
 * the share of supply held by its ten largest wallets that are not pools or contracts.
 */
export function quickHolders(index: { holders: { share: number; pool: boolean; contract: boolean; dev: boolean }[] }): { word: string; tone: Tone; insidersPct: number; devPct: number } {
  const people = index.holders.filter((holder) => !holder.pool && !holder.contract).sort((a, b) => b.share - a.share);
  const insiders = people.slice(0, 10).reduce((sum, holder) => sum + holder.share, 0);
  const dev = people.filter((holder) => holder.dev).reduce((sum, holder) => sum + holder.share, 0);
  const tone: Tone = insiders >= 45 || dev >= 15 ? "bad" : insiders >= 25 ? "mid" : "good";
  const word = dev >= 10 ? `Dev holds ${dev.toFixed(0)}%` : insiders >= 25 ? `Top 10 hold ${insiders.toFixed(0)}%` : "Looks spread";
  return { word, tone, insidersPct: insiders, devPct: dev };
}
