// Contract claims a project page makes about itself (renounced, locked liquidity, audit, KYC, taxes), found by fixed
// patterns in the served HTML's visible text. Nothing here executes page scripts or follows links.

export interface SiteClaim { type: "ownership-renounced" | "liquidity-locked" | "audit" | "team-identity" | "zero-tax" | "tax-rate"; phrase: string; snippet: string; side?: "buy" | "sell"; bps?: number }

function visibleText(html: string): string {
  return html.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'")
    .replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}
const CLAIM_RULES: { type: SiteClaim["type"]; pattern: RegExp }[] = [
  { type: "ownership-renounced", pattern: /\b(?:ownership\s+(?:is\s+|has\s+been\s+)?renounced|renounced\s+(?:the\s+)?(?:contract|ownership)|contract\s+(?:is\s+)?renounced)\b/gi },
  { type: "liquidity-locked", pattern: /\b(?:(?:liquidity|lp)(?:\s+tokens?)?\s+(?:is\s+|are\s+|has\s+been\s+)?(?:locked|burn(?:ed|t))|locked\s+liquidity|burn(?:ed|t)\s+(?:the\s+)?(?:lp|liquidity))\b/gi },
  { type: "audit", pattern: /\b[Aa]udit(?:ed|s)?\b(?:\s+by\s+[A-Z][\w.-]{1,40})?/g },
  { type: "team-identity", pattern: /\b(?:kyc(?:'?d|\s+verified)?|doxx?ed(?:\s+team)?)\b/gi },
  { type: "zero-tax", pattern: /\b(?:(?:0|zero)\s*%?\s*(?:buy\s*(?:\/|and|&)\s*sell\s+)?tax(?:es)?|no\s+(?:buy\s*(?:\/|and|&)\s*sell\s+)?tax(?:es)?|tax[-\s]free)\b/gi },
  { type: "tax-rate", pattern: /\b(?:(buy|sell)\s+tax(?:es)?\s*(?:is|:|of|=)?\s*(\d{1,2}(?:\.\d{1,2})?)\s*%|(\d{1,2}(?:\.\d{1,2})?)\s*%\s*(buy|sell)\s+tax)/gi },
];
/** Phrases the page states about itself, with surrounding text. Each is a claim to test, never a fact. */
export function extractClaims(html: string): SiteClaim[] {
  const text = visibleText(html).slice(0, 300000);
  const claims: SiteClaim[] = []; const seen = new Set<string>();
  for (const rule of CLAIM_RULES) {
    for (const match of text.matchAll(rule.pattern)) {
      const index = match.index ?? 0;
      const snippet = text.slice(Math.max(0, index - 70), Math.min(text.length, index + match[0].length + 70)).trim();
      const side = rule.type === "tax-rate" ? (match[1] ?? match[4] ?? "").toLowerCase() as "buy" | "sell" : undefined;
      const percent = rule.type === "tax-rate" ? match[2] ?? match[3] : undefined;
      const key = `${rule.type}:${side ?? ""}:${percent ?? match[0].toLowerCase()}`;
      if (seen.has(key)) continue; seen.add(key);
      claims.push({ type: rule.type, phrase: match[0].slice(0, 80), snippet: snippet.slice(0, 220), ...(side ? { side } : {}), ...(percent ? { bps: Math.round(Number(percent) * 100) } : {}) });
      if (claims.length >= 12) return claims;
    }
  }
  return claims;
}
