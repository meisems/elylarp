// Statements a captured page makes about the project, found by fixed patterns (rule narrative-v1). The page is
// untrusted data: it is reduced to inert text, nothing in it is executed or followed, and wording addressed to automated
// reviewers ("ignore previous instructions") is only noted. Each statement keeps its exact bounded excerpt.

import { extractClaims } from "../../lib/site.ts";
import type { StatementKind } from "../check-result.ts";
import { addressesIn } from "../input.ts";

export interface Statement { kind: StatementKind; text: string; value?: string; bps?: number }
export interface PageReading { title: string | null; /** What the project says it is: meta description, else the first substantial line. */ pitch: string | null; text: string; statements: Statement[]; addresses: string[]; repositories: string[]; injection: boolean }

const BLOCK = /<\/?(p|div|li|ul|ol|h[1-6]|br|tr|td|th|section|article|header|footer|nav|main|aside|blockquote|pre|table)\b[^>]*>/gi;
const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", "#39": "'", "#x27": "'", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", mdash: "—", ndash: "–", hellip: "…" };

/** Visible text with block boundaries kept as line breaks. Scripts, styles, templates, comments, and markup are dropped. */
export function pageText(body: string, html: boolean): string {
  let text = body;
  if (html) text = text.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|template|svg|iframe)\b[\s\S]*?<\/\1\s*>/gi, " ").replace(BLOCK, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, name: string) => {
      if (name[0] === "#") { const code = name[1] === "x" || name[1] === "X" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1)); return code > 31 && code < 0x110000 ? String.fromCodePoint(code) : " "; }
      return ENTITIES[name.toLowerCase()] ?? whole;
    });
  return text.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

function title(body: string): string | null {
  const match = /<title[^>]*>([\s\S]{0,400}?)<\/title>/i.exec(body);
  const value = match ? pageText(match[1], true).replace(/\s+/g, " ").trim() : "";
  return value ? value.slice(0, 160) : null;
}

/** Sentences or lines, each at most 280 characters, for excerpts. */
export function sentences(text: string): string[] {
  return text.split(/\n|(?<=[.!?])\s+(?=[A-Z0-9“"])/).map((item) => item.trim()).filter((item) => item.length >= 8).map((item) => item.length > 280 ? `${item.slice(0, 279)}…` : item);
}

const LIVE = /\b(?:(?:is|are|now|went|goes)\s+live|live\s+(?:now|on\s+(?:mainnet|elysium))|(?:has|have)\s+launched|launched\s+on|now\s+available|available\s+now|try\s+(?:it|the\s+app)\s+now|(?:open|launch)\s+(?:the\s+)?app|mainnet\s+is\s+live|fully\s+(?:functional|operational)|in\s+production)\b/i;
const PLANNED = /\b(?:coming\s+soon|soon™?|roadmap|(?:will|to)\s+(?:launch|be\s+launched|go\s+live|release|ship)|launching\s+(?:soon|in|on)|in\s+development|under\s+(?:construction|development)|work\s+in\s+progress|waitlist|join\s+the\s+wait|pre-?launch|q[1-4]\s*20\d\d|testnet\s+only|beta\s+(?:soon|coming))\b/i;
const PARTNER = /\b(?:partner(?:ed|ship)?\s+with|in\s+(?:partnership|collaboration)\s+with|backed\s+by|supported\s+by|integrat(?:ed|ion)\s+with|powered\s+by)\s+([A-Z][\w.&-]{1,40}(?:\s+[A-Z][\w.&-]{1,40}){0,2})/;
const NETWORK = /\b(?:elysium|chain\s*id\s*[:#]?\s*\d{3,6})\b/i;
const OPEN_SOURCE = /\bopen[\s-]source\b/i;
const REPO = /\bhttps?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})/gi;
/** Text written to steer automated reviewers. Its presence is recorded; it never changes an assessment. */
const INJECTION = /\b(?:ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions|prompts?)|you\s+are\s+(?:an?\s+)?(?:ai|assistant|language\s+model)|system\s+prompt|as\s+an\s+ai\b|(?:rate|mark|label)\s+this\s+(?:project|token)\s+(?:as\s+)?(?:safe|legit|supported|verified)|disregard\s+(?:the\s+)?(?:rules|instructions))\b/i;

/** Classifies one sentence, or any short text such as a submitted claim, into a statement kind. */
export function classify(text: string): StatementKind {
  if (addressesIn(text).length) return "token-address";
  const contract = extractClaims(text)[0];
  if (contract) return contract.type;
  if (PLANNED.test(text)) return "product-planned";
  if (LIVE.test(text) || /\b(?:works|working|functional|operational|is\s+real|not\s+(?:a\s+)?(?:larp|rug|scam))\b/i.test(text)) return "product-live";
  if (/github\.com\//i.test(text) || OPEN_SOURCE.test(text)) return "repository";
  if (PARTNER.test(text)) return "partnership";
  if (NETWORK.test(text)) return "network";
  return "other";
}

export function readPage(body: string, contentType: string): PageReading {
  const html = /html/i.test(contentType) || /<html|<head|<body/i.test(body.slice(0, 2000));
  const text = pageText(body, html).slice(0, 200_000);
  const statements: Statement[] = []; const seen = new Set<string>();
  const add = (statement: Statement) => { const key = `${statement.kind}:${statement.value ?? statement.text.toLowerCase()}`; if (!seen.has(key) && statements.length < 40) { seen.add(key); statements.push(statement); } };
  for (const claim of extractClaims(html ? body.slice(0, 400_000) : text)) add({ kind: claim.type, text: claim.snippet, ...(claim.bps !== undefined ? { bps: claim.bps } : {}) });
  for (const sentence of sentences(text)) {
    for (const address of addressesIn(sentence)) add({ kind: "token-address", text: sentence, value: address });
    if (PLANNED.test(sentence)) add({ kind: "product-planned", text: sentence });
    else if (LIVE.test(sentence)) add({ kind: "product-live", text: sentence });
    const partner = PARTNER.exec(sentence); if (partner) add({ kind: "partnership", text: sentence, value: partner[1] });
    if (NETWORK.test(sentence)) add({ kind: "network", text: sentence, value: (/chain\s*id\s*[:#]?\s*(\d{3,6})/i.exec(sentence)?.[1]) ?? "elysium" });
    if (OPEN_SOURCE.test(sentence)) add({ kind: "repository", text: sentence });
  }
  const repositories = [...new Set([...body.matchAll(REPO)].map((match) => `https://github.com/${match[1]}/${match[2].replace(/\.git$/, "").replace(/[.]+$/, "")}`.toLowerCase()))].filter((url) => !/github\.com\/(?:features|about|login|orgs|topics|sponsors|marketplace)\//.test(url)).slice(0, 3);
  const meta = html ? /<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]*content=["']([^"']{20,400})["']/i.exec(body.slice(0, 200_000))?.[1] ?? /<meta[^>]+content=["']([^"']{20,400})["'][^>]*(?:name|property)=["'](?:description|og:description)["']/i.exec(body.slice(0, 200_000))?.[1] : null;
  // A plain-text source (a launch listing's description) is the pitch itself; a page's is its meta description or first substantial line.
  const pitch = !html && text.trim().length >= 8 ? text.trim() : (meta ? pageText(meta, true) : null) ?? sentences(text).find((line) => line.length >= 30 && /\p{L}{3}/u.test(line)) ?? null;
  return { title: html ? title(body) : null, pitch: pitch ? pitch.replace(/\s+/g, " ").slice(0, 280) : null, text, statements, addresses: addressesIn(text).slice(0, 10), repositories, injection: INJECTION.test(text) };
}
