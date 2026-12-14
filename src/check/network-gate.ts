// Live checks run only on a network whose reader proves its identity, read-only, before any scan: eth_chainId must be
// the record's chain ID and, where ElyLarp has pinned it, block 0 must have the pinned genesis hash. A mismatch or an
// unreadable reader disables live chain evidence for that check (Insufficient coverage, with the reason) and never
// falls back to another network that shares the Elysium name. Provisional standing stays on every answer.

import { markRpcVerified } from "../chain/rpc.ts";
import type { NetworkRecord } from "../lib/network.ts";

/** Genesis hashes read from two independent readers (rpc.elyscan.live, rpc.boxa.club) on 1 November 2026. */
export const PINNED_GENESIS: Record<string, string> = {
  "elysium-99901": "0x14cd46a8e7cfd201c7a79d307c320213f984e7a2b3297cd4e2c4b514538db600",
};
export interface GateResult { validated: boolean; detail: string; checkedAt: number }
const cache = new Map<string, GateResult>();
const TTL_MS = 10 * 60_000;

/** One JSON-RPC batch across public endpoints until one answers chain ID + genesis completely. */
async function readIdentity(network: NetworkRecord, fetcher: typeof fetch, pinned?: string): Promise<{ chain: string; genesis: string | null } | null> {
  let fallbackMismatch: { chain: string; genesis: string | null } | null = null;
  for (const url of network.publicRpcUrls) {
    try {
      const response = await fetcher(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify([{ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }, { jsonrpc: "2.0", id: 2, method: "eth_getBlockByNumber", params: ["0x0", false] }]), signal: AbortSignal.timeout(5000) });
      if (!response.ok) continue;
      const body = await response.json() as unknown;
      if (!Array.isArray(body)) continue;
      const chain = body.find((item) => item?.id === 1)?.result;
      const block = body.find((item) => item?.id === 2)?.result as { hash?: string } | null | undefined;
      if (typeof chain !== "string") continue;
      const genesis = typeof block?.hash === "string" ? block.hash.toLowerCase() : null;
      if (pinned && !genesis) continue;
      let chainOk = false;
      try { chainOk = Number(BigInt(chain)) === network.chainId; } catch { continue; }
      if (chainOk && (!pinned || genesis === pinned)) {
        if (network.chainId !== null) markRpcVerified(url, network.chainId, pinned ?? null, true);
        return { chain, genesis };
      }
      fallbackMismatch ??= { chain, genesis };
    } catch { /* the next endpoint */ }
  }
  return fallbackMismatch;
}

export async function networkGate(network: NetworkRecord, fetcher: typeof fetch = fetch, now = Date.now()): Promise<GateResult> {
  const cached = cache.get(network.id);
  if (cached && now - cached.checkedAt < TTL_MS) return cached;
  let outcome: GateResult;
  if (network.chainId === null) outcome = { validated: false, detail: `${network.name} has no published chain ID.`, checkedAt: now };
  else {
    const pinned = PINNED_GENESIS[network.id];
    const read = await readIdentity(network, (input, init) => fetcher(input, init), pinned);
    if (!read) outcome = { validated: false, detail: "The network's readers did not answer the identity check.", checkedAt: now };
    else if (Number(BigInt(read.chain)) !== network.chainId) outcome = { validated: false, detail: `The reader answered chain ${Number(BigInt(read.chain))}, not ${network.chainId}.`, checkedAt: now };
    else if (pinned && read.genesis !== pinned) outcome = { validated: false, detail: "The reader's genesis block does not match the pinned genesis hash.", checkedAt: now };
    else outcome = { validated: true, detail: pinned ? `Chain ID ${network.chainId} and pinned genesis hash matched.` : `Chain ID ${network.chainId} matched; no genesis hash is pinned for this network.`, checkedAt: now };
  }
  // A failed check is retried sooner than a passed one is re-run.
  cache.set(network.id, outcome.validated ? outcome : { ...outcome, checkedAt: now - TTL_MS + 60_000 });
  return outcome;
}
export function resetGateCache() { cache.clear(); }
