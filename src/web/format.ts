// ElyLarp's own words for verdicts (rule elylarp-verdict-v1) and small formatters. Every word maps one-to-one onto a
// stored rule outcome; there is no combined score.

import type { ClaimStatus, CoinStamp, DistributionStatus } from "../check/check-result.ts";

export type Tone = "good" | "mid" | "bad" | "none";
export const STORY: Record<ClaimStatus | "not-assessed", { word: string; tone: Tone; means: string }> = {
  supported: { word: "Holds up", tone: "good", means: "Every material claim that was checked matched the evidence." },
  "partly-supported": { word: "Half there", tone: "mid", means: "Some of the story was shown; the rest is only said." },
  unverified: { word: "Just talk", tone: "none", means: "Nothing the coin claims could be shown from its sources or chain." },
  "not-assessed": { word: "Just talk", tone: "none", means: "The coin publishes no story that could be checked." },
  contradicted: { word: "Larp", tone: "bad", means: "At least one material claim is contradicted by what was read." },
};
export const HOLDERS: Record<DistributionStatus, { word: string; tone: Tone; means: string }> = {
  clear: { word: "Spread out", tone: "good", means: "The full ledger was replayed and reconciled; no concentration flag fired." },
  flags: { word: "Bunched", tone: "bad", means: "The full ledger was replayed; at least one concentration flag fired." },
  insufficient: { word: "Not read", tone: "none", means: "The ledger could not be completed, so no holder conclusion is made." },
  "not-run": { word: "Not read", tone: "none", means: "Holder checks did not run." },
};
export const CONTRACT: Record<CoinStamp, { word: string; tone: Tone; means: string }> = {
  OK: { word: "Hands off", tone: "good", means: "No live owner with mint or block powers, no upgradeable proxy with an admin, no holder over 30%." },
  SKETCHY: { word: "Has levers", tone: "mid", means: "Administrative functions with a live owner, a proxy, or a holder flag." },
  RISKY: { word: "Live levers", tone: "bad", means: "Mint or block powers with a live owner, an upgradeable proxy with an admin, or one holder with 30% or more." },
  UNREAD: { word: "Not read", tone: "none", means: "The ledger or controls could not be read." },
};
export const CLAIM_WORD: Record<ClaimStatus, { word: string; tone: Tone }> = {
  supported: { word: "Shown", tone: "good" }, "partly-supported": { word: "Partly shown", tone: "mid" }, unverified: { word: "Only said", tone: "none" }, contradicted: { word: "Does not hold", tone: "bad" },
};

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" };
export const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (char) => ESC[char]);
export const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
export const pct = (bps: number) => `${(bps / 100).toFixed(bps < 100 ? 2 : 1)}%`;
export function usd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e4) return `$${(value / 1e3).toFixed(1)}K`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value === 0) return "$0";
  // Small prices: four significant digits, with the zeros counted ("$0.0₄5123").
  const digits = Math.max(0, -Math.floor(Math.log10(value)) - 1);
  if (digits >= 4) return `$0.0${String(digits).split("").map((d) => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]).join("")}${Math.round(value * 10 ** (digits + 4)).toString().slice(0, 4)}`;
  return `$${value.toPrecision(4)}`;
}
export const change = (ratio: number | null | undefined) => ratio === null || ratio === undefined || !Number.isFinite(ratio) ? "—" : `${ratio >= 0 ? "+" : "−"}${Math.abs(ratio * 100).toFixed(1)}%`;
export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86_400)}d ago`;
}
export const utc = (iso: string | number) => `${new Date(iso).toISOString().slice(0, 16).replace("T", " ")} UTC`;
