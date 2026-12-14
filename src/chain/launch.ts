// Rule launch-record-v1: the story a coin's creator put on chain when it launched.
// Elysium launchpads (BOXA, Kleos, ElysPump and others) take the token's metadata in the launch call and emit it in a
// launch event: a JSON string with the creator's description, website, X, Telegram and image. ElyLarp finds the
// transaction of the token's first mint (from the replayed Transfer logs), reads its receipt and input, decodes every
// ABI string in them, and keeps the metadata object. It is the creator's own statement, recorded in the same
// transaction that created this token's supply, so it belongs to this contract by construction; it is still a
// statement, not proof.

import type { NetworkRecord } from "../lib/network.ts";
import { Rpc } from "./rpc.ts";

export const LAUNCH_RULE = "launch-record-v1";
/** A launch-metadata document (a token URI such as api.elyxa.trade/m/<id> or a .json file), not a project website. */
export const isMetadataUri = (url: string | null | undefined) => Boolean(url && (/\.json(\?|$)/i.test(url) || /^https?:\/\/api\.[^/]+\/m\//i.test(url) || /\/ipfs\//i.test(url)));
export interface LaunchRecord {
  rule: typeof LAUNCH_RULE; tx: string; block: string; creator: string | null; emitter: string | null; venue: string | null;
  name: string | null; symbol: string | null; description: string | null; website: string | null; x: string | null;
  telegram: string | null; image: string | null; links: string[]; raw: string; explorer: string | null;
}

const bytesOf = (hex: string) => Uint8Array.from(hex.replace(/^0x/, "").match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
/** Every ABI-encoded string in a blob, at any nesting depth (strings inside structs count their offsets from the struct,
 *  so offsets are not followed): a length word, then that many valid UTF-8 bytes, then zero padding to the next word. */
export function abiStrings(hex: string, skip = 0): string[] {
  const data = bytesOf(hex).slice(skip); const found = new Set<string>();
  const wordAt = (at: number) => { let value = 0; for (let i = at; i < at + 32; i++) { if (i < at + 26 && data[i] !== 0) return -1; value = value * 256 + data[i]; } return value; };
  for (let at = 0; at + 64 <= data.length; at += 32) {
    const length = wordAt(at); const end = at + 32 + length; const padded = at + 32 + Math.ceil(length / 32) * 32;
    if (length < 1 || length > 4096 || padded > data.length || data.slice(end, padded).some((byte) => byte !== 0)) continue;
    try {
      const text = utf8.decode(data.slice(at + 32, end));
      if (/[\u0000-\u0008\u000e-\u001f]/.test(text) || !/[\p{L}\p{N}]/u.test(text)) continue;
      found.add(text); at = padded - 32;
    } catch { /* not text */ }
  }
  return [...found];
}

const clean = (value: unknown, max = 600) => typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim().slice(0, max) || null : null;
const link = (value: unknown, host?: string): string | null => {
  const text = clean(value, 300); if (!text) return null;
  const handle = host && /^@?[A-Za-z0-9_]{1,30}$/.test(text) ? `https://${host}/${text.replace(/^@/, "")}` : text;
  const raw = /^https?:\/\//i.test(handle) ? handle : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(handle) ? `https://${handle}` : null;
  try { const url = raw ? new URL(raw.replace(/^http:/i, "https:")) : null; return url && url.hostname.includes(".") ? url.toString() : null; } catch { return null; }
};
const urlsIn = (text: string) => [...text.matchAll(/https?:\/\/[^\s"'<>)]+/gi)].map((match) => link(match[0].replace(/[.,;]+$/, ""))).filter((item): item is string => Boolean(item));
const SOCIAL = /(^|\.)(x\.com|twitter\.com|t\.me|telegram\.me|discord\.gg|discord\.com)$/i;
const IMAGE = /\.(png|jpe?g|gif|webp|svg)(\?|$)|\/api\/img\//i;

/** The metadata object among a transaction's strings: the first JSON object with a description, website or socials. */
export function launchFromStrings(strings: string[], base: Pick<LaunchRecord, "tx" | "block" | "creator" | "emitter" | "venue" | "explorer">): LaunchRecord | null {
  let meta: Record<string, unknown> | null = null; let raw = "";
  for (const text of strings) {
    if (!/^\s*\{/.test(text)) continue;
    try { const value = JSON.parse(text) as unknown; if (value && typeof value === "object" && !Array.isArray(value) && ["description", "website", "twitter", "x", "telegram"].some((key) => key in (value as object))) { meta = value as Record<string, unknown>; raw = text; break; } } catch { /* not JSON */ }
  }
  const plain = strings.filter((text) => text !== raw && !/^\s*\{/.test(text));
  const description = clean(meta?.description);
  const extra = [...(description ? urlsIn(description) : []), ...plain.flatMap(urlsIn)];
  const website = link(meta?.website) ?? extra.find((url) => !SOCIAL.test(new URL(url).hostname) && !IMAGE.test(url)) ?? null;
  const record: LaunchRecord = {
    rule: LAUNCH_RULE, ...base, name: clean(plain[0], 80), symbol: clean(plain[1], 24)?.replace(/^\$+/, "") ?? null, description, website,
    x: link(meta?.x ?? meta?.twitter, "x.com"), telegram: link(meta?.telegram, "t.me"), image: link(meta?.image) ?? extra.find((url) => IMAGE.test(url)) ?? null,
    links: [...new Set(extra)].slice(0, 8), raw: raw.slice(0, 2000),
  };
  return description || website || record.x || record.telegram ? record : null;
}

type Receipt = { from?: string; logs?: { address?: string; data?: string }[] };
type Tx = { from?: string; to?: string; input?: string };
/** Reads the launch record from the transaction that first minted the token; null when it carries no metadata. */
export async function readLaunchRecord(rpc: Rpc, network: NetworkRecord, tx: string, block: string, label: (address: string) => string | null): Promise<LaunchRecord | null> {
  const readers = network.publicRpcUrls.filter((url) => url !== network.postedViewRpc);
  const [receipt, input] = await rpc.batch<unknown>([{ method: "eth_getTransactionReceipt", params: [tx] }, { method: "eth_getTransactionByHash", params: [tx] }], readers).catch(() => []);
  const r = receipt?.ok ? receipt.value as Receipt | null : null; const t = input?.ok ? input.value as Tx | null : null;
  if (!r && !t) return null;
  const explorer = network.explorerUrl ? `${network.explorerUrl.replace(/\/$/, "")}/tx/${tx}` : null;
  // Prefer the launch event (a log whose strings carry the metadata), then the launch call's own input.
  for (const log of r?.logs ?? []) {
    const found = launchFromStrings(abiStrings(log.data ?? "0x"), { tx, block, creator: (t?.from ?? r?.from ?? null)?.toLowerCase() ?? null, emitter: log.address?.toLowerCase() ?? null, venue: log.address ? label(log.address) : null, explorer });
    if (found) return found;
  }
  if (t?.input && t.input.length > 10) return launchFromStrings(abiStrings(t.input, 4), { tx, block, creator: t.from?.toLowerCase() ?? null, emitter: t.to?.toLowerCase() ?? null, venue: t.to ? label(t.to) : null, explorer });
  return null;
}
