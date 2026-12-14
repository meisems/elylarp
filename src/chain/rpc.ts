// A small JSON-RPC client over a network's public endpoints: batched requests, per-request timeout, failover to the
// next endpoint when one fails, hits a node limit, or returns pruned-state errors. Adopts OGsium's per-isolate
// chain/genesis verification, 60s failure cooldown, and archive-node prioritization. Read-only methods only.

import type { NetworkRecord } from "../lib/network.ts";

export const ELYSIUM_GENESIS = "0x14cd46a8e7cfd201c7a79d307c320213f984e7a2b3297cd4e2c4b514538db600";

export type RpcRequest = { method: string; params: unknown[] };
export type RpcResult<T> = { ok: true; value: T } | { ok: false; error: string };
export interface RpcVerify { chainId: number; genesis?: string | null }
export interface RpcBatchOptions { archive?: boolean }

const READ_ONLY = new Set(["eth_getTransactionCount", "eth_getBalance", "eth_chainId", "eth_blockNumber", "eth_getBlockByNumber", "eth_getLogs", "eth_call", "eth_estimateGas", "eth_getCode", "eth_getStorageAt", "eth_getTransactionByHash", "eth_getTransactionReceipt"]);
const STATE_METHODS = new Set(["eth_call", "eth_getCode", "eth_getStorageAt", "eth_getBalance", "eth_getTransactionCount"]);
const HEX_BLOCK = /^0x[0-9a-f]+$/i;
const REST_MS = 60_000;

const ARCHIVE_ERR = /missing trie node|state is not available|pruned|historical state|ancient|header not found/i;
const NODE_LIMIT_ERR = /log range|range is|exceeds|too (many|large|big)|limit|batch|rate|unavailable|try again|busy|not served|not supported|block range|free tier/i;

/** Per-isolate endpoint state (matching OGsium): verified identity, 60s failure cooldown, and pruned archive marker. */
const verified = new Map<string, boolean>();
const resting = new Map<string, number>();
const pruned = new Set<string>();

/** Clears per-isolate endpoint state (for tests). */
export function resetRpcState(): void {
  verified.clear();
  resting.clear();
  pruned.clear();
}

const verifyKey = (chainId: number | undefined, genesis: string | null | undefined, url: string) =>
  `${chainId ?? ""}|${genesis ?? ""}|${url}`;

/** Seeds the per-isolate identity cache (e.g. from networkGate) to avoid duplicate eth_chainId roundtrips. */
export function markRpcVerified(url: string, chainId: number, genesis: string | null | undefined, ok: boolean): void {
  verified.set(verifyKey(chainId, genesis, url), ok);
}

function needsArchive(requests: RpcRequest[], opts?: RpcBatchOptions): boolean {
  if (opts?.archive) return true;
  return requests.some((req) => {
    if (!STATE_METHODS.has(req.method)) return false;
    const tag = req.params[req.method === "eth_getStorageAt" ? 2 : 1];
    return typeof tag === "string" && HEX_BLOCK.test(tag);
  });
}

export class Rpc {
  readonly endpoints: string[]; requests = 0;
  private readonly fetcher: typeof fetch; private readonly timeoutMs: number;
  private readonly verify?: RpcVerify;
  constructor(endpoints: string[], fetcher: typeof fetch = fetch, timeoutMs = 8000, verify?: RpcVerify) {
    this.endpoints = endpoints; this.timeoutMs = timeoutMs; this.verify = verify;
    // Wrapped, never stored bare: Workers throw "Illegal invocation" when fetch is called as a method of an object.
    this.fetcher = (input, init) => fetcher(input, init);
  }
  static for(network: NetworkRecord, fetcher?: typeof fetch, timeoutMs?: number) {
    const verify = network.chainId ? { chainId: network.chainId, genesis: network.chainId === 99901 ? ELYSIUM_GENESIS : null } : undefined;
    return new Rpc(network.publicRpcUrls, fetcher, timeoutMs, verify);
  }

  private verifyKey(url: string): string {
    return verifyKey(this.verify?.chainId, this.verify?.genesis, url);
  }

  private async onChain(url: string): Promise<boolean> {
    if (!this.verify) return true;
    const key = this.verifyKey(url);
    const known = verified.get(key);
    if (known !== undefined) return known;
    try {
      this.requests++;
      const response = await this.fetcher(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify([
          { jsonrpc: "2.0", id: 0, method: "eth_chainId", params: [] },
          { jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: ["0x0", false] },
        ]),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) { resting.set(url, Date.now() + REST_MS); return false; }
      const answer = await response.json() as unknown;
      const list = Array.isArray(answer) ? answer as { id?: number; result?: unknown }[] : [answer as { id?: number; result?: unknown }];
      const cidItem = list.find((a) => a?.id === 0) ?? list[0];
      const blkItem = list.find((a) => a?.id === 1);
      const cid = typeof cidItem?.result === "string" ? Number.parseInt(cidItem.result, 16) : Number.NaN;
      if (Number.isFinite(cid) && cid !== this.verify.chainId) {
        verified.set(key, false);
        return false;
      }
      const hash = (blkItem?.result as { hash?: unknown } | null)?.hash;
      if (this.verify.genesis && typeof hash === "string" && hash.toLowerCase() !== this.verify.genesis.toLowerCase()) {
        verified.set(key, false);
        return false;
      }
      if (cid === this.verify.chainId) {
        verified.set(key, true);
        return true;
      }
      resting.set(url, Date.now() + REST_MS);
      return false;
    } catch {
      resting.set(url, Date.now() + REST_MS);
      return false;
    }
  }

  /** Orders endpoints: verified first, non-rested before rested, and full-archive before pruned on historical reads. */
  orderedEndpoints(endpoints = this.endpoints, archive = false): string[] {
    const now = Date.now();
    const isRested = (u: string) => (resting.get(u) ?? 0) > now;
    const allowed = this.verify ? endpoints.filter((u) => verified.get(this.verifyKey(u)) !== false) : [...endpoints];
    if (!archive) {
      return [...allowed.filter((u) => !isRested(u)), ...allowed.filter((u) => isRested(u))];
    }
    return [
      ...allowed.filter((u) => !isRested(u) && !pruned.has(u)),
      ...allowed.filter((u) => isRested(u) && !pruned.has(u)),
      ...allowed.filter((u) => !isRested(u) && pruned.has(u)),
      ...allowed.filter((u) => isRested(u) && pruned.has(u)),
    ];
  }

  /** Several reads in one HTTP request; each item succeeds or fails on its own. Throws only when no endpoint answers. */
  async batch<T = unknown>(requests: RpcRequest[], endpoints = this.endpoints, opts?: RpcBatchOptions): Promise<RpcResult<T>[]> {
    if (!requests.length) return [];
    for (const request of requests) if (!READ_ONLY.has(request.method)) throw new Error(`Not a read-only method: ${request.method}`);
    let last = "no endpoint";
    const order = this.orderedEndpoints(endpoints, needsArchive(requests, opts));
    for (let idx = 0; idx < order.length; idx++) {
      const url = order[idx];
      const hasNext = idx < order.length - 1;
      if (!(await this.onChain(url))) {
        last = verified.get(this.verifyKey(url)) === false ? "wrong chain or genesis" : "failed identity check";
        continue;
      }
      this.requests++;
      try {
        const response = await this.fetcher(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(requests.map((request, id) => ({ jsonrpc: "2.0", id, ...request }))), signal: AbortSignal.timeout(this.timeoutMs) });
        if (!response.ok) { last = `HTTP ${response.status}`; resting.set(url, Date.now() + REST_MS); continue; }
        const body = await response.json() as { id: number; result?: T; error?: { message?: string } }[] | { error?: { message?: string } };
        if (!Array.isArray(body)) { last = body.error?.message ?? "not a batch answer"; resting.set(url, Date.now() + REST_MS); continue; }
        const byId = new Map(body.map((item) => [item.id, item]));
        const items: RpcResult<T>[] = requests.map((_, id) => {
          const item = byId.get(id);
          return item && "result" in item && item.error === undefined
            ? { ok: true as const, value: item.result as T }
            : { ok: false as const, error: (item?.error?.message ?? "no answer").slice(0, 160) };
        });
        const archErr = items.find((item) => !item.ok && ARCHIVE_ERR.test(item.error));
        if (archErr && !archErr.ok && hasNext) {
          pruned.add(url);
          last = archErr.error;
          continue;
        }
        const limitErr = items.find((item) => !item.ok && NODE_LIMIT_ERR.test(item.error));
        if (limitErr && !limitErr.ok && hasNext) {
          resting.set(url, Date.now() + REST_MS);
          last = limitErr.error;
          continue;
        }
        if (items.every((item) => !item.ok) && hasNext) {
          resting.set(url, Date.now() + REST_MS);
          last = !items[0].ok ? items[0].error : "no answer";
          continue;
        }
        resting.delete(url);
        return items;
      } catch (error) {
        last = error instanceof Error && /timeout|abort/i.test(`${error.name} ${error.message}`) ? "no answer in time" : "could not connect";
        resting.set(url, Date.now() + REST_MS);
      }
    }
    throw new Error(`Chain readers did not answer (${last}).`);
  }
  /** One read asked of each reader in turn until one answers it: for reads only some readers accept, such as a whole-chain log query. */
  async callAny<T = unknown>(method: string, params: unknown[], endpoints = this.endpoints): Promise<T> {
    let last = "no endpoint";
    for (const url of this.orderedEndpoints(endpoints)) {
      const [result] = await this.batch<T>([{ method, params }], [url]).catch((error: Error): RpcResult<T>[] => [{ ok: false, error: error.message }]);
      if (result.ok) return result.value;
      last = result.error;
    }
    throw new Error(last);
  }
  async call<T = unknown>(method: string, params: unknown[], endpoints?: string[], opts?: RpcBatchOptions): Promise<T> {
    const [result] = await this.batch<T>([{ method, params }], endpoints, opts);
    if (!result.ok) throw new Error(result.error);
    return result.value;
  }
}

export const hexBlock = (block: bigint | number) => `0x${BigInt(block).toString(16)}`;
export const word = (hex: string, index = 0) => hex.slice(2 + index * 64, 2 + (index + 1) * 64);
export const asAddress = (hex: string | null | undefined): string | null => typeof hex === "string" && /^0x[0-9a-fA-F]{64}$/.test(hex) ? `0x${hex.slice(26).toLowerCase()}` : null;
export const asUint = (hex: string | null | undefined): bigint | null => typeof hex === "string" && /^0x[0-9a-fA-F]{1,64}$/.test(hex) ? BigInt(hex) : null;
/** An ABI string, or a legacy bytes32 string, or null. */
export function asText(hex: string | null | undefined): string | null {
  if (typeof hex !== "string" || !/^0x[0-9a-fA-F]*$/.test(hex) || hex.length < 66) return null;
  const bytes = (body: string) => new TextDecoder().decode(Uint8Array.from(body.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16)));
  const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80) || null;
  if (hex.length >= 130) {
    const offset = Number(BigInt(`0x${word(hex, 0)}`)); const start = 2 + offset * 2;
    if (offset === 32 && hex.length >= start + 64) { const length = Number(BigInt(`0x${hex.slice(start, start + 64)}`)); if (length <= 256 && hex.length >= start + 64 + length * 2) return clean(bytes(hex.slice(start + 64, start + 64 + length * 2))); }
  }
  return clean(bytes(word(hex, 0)).replace(/\u0000+$/, ""));
}

export const MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11";
const padWord = (n: number | bigint) => n.toString(16).padStart(64, "0");

/** aggregate3((address target, bool allowFailure, bytes callData)[]) with balanceOf(holder) on `token`. */
export function encodeBalances(token: string, holders: string[]): string {
  const n = holders.length;
  const TUPLE = 6 * 32;
  let out = "0x82ad56cb" + padWord(32) + padWord(n);
  for (let i = 0; i < n; i++) out += padWord(n * 32 + i * TUPLE);
  const tok = token.slice(2).toLowerCase().padStart(64, "0");
  for (const h of holders) {
    const call = "70a08231" + h.slice(2).toLowerCase().padStart(64, "0");
    out += tok + padWord(1) + padWord(96) + padWord(36) + call.padEnd(128, "0");
  }
  return out;
}

/** Decodes aggregate3's (bool success, bytes returnData)[] into balances; a failed or short answer becomes null. */
export function decodeBalances(data: string, expected: number): (bigint | null)[] {
  const d = data.startsWith("0x") ? data.slice(2) : data;
  const at = (byte: number): bigint => {
    const w = d.slice(byte * 2, byte * 2 + 64);
    if (w.length !== 64) throw new Error("Short multicall answer");
    return BigInt(`0x${w}`);
  };
  const arr = Number(at(0));
  const n = Number(at(arr));
  if (n !== expected) throw new Error("Multicall answered a different number of calls");
  const base = arr + 32;
  const out: (bigint | null)[] = [];
  for (let i = 0; i < n; i++) {
    const t = base + Number(at(base + i * 32));
    const ok = at(t) === BigInt(1);
    const off = t + Number(at(t + 32));
    const len = Number(at(off));
    out.push(ok && len >= 32 ? at(off + 32) : null);
  }
  return out;
}

/** Reads balances of many holders at one block in a single eth_call via Multicall3 (chunks of 150). */
export async function balancesOf(rpc: Rpc, token: string, holders: string[], block: bigint | "latest" = "latest", endpoints?: string[]): Promise<Map<string, bigint | null>> {
  const out = new Map<string, bigint | null>();
  if (!holders.length) return out;
  const tag = block === "latest" ? "latest" : hexBlock(block);
  const parts: string[][] = [];
  for (let i = 0; i < holders.length; i += 150) parts.push(holders.slice(i, i + 150));
  const answers = await rpc.batch<string>(
    parts.map((p) => ({ method: "eth_call", params: [{ to: MULTICALL3, data: encodeBalances(token, p) }, tag] })),
    endpoints,
    { archive: block !== "latest" },
  );
  parts.forEach((p, i) => {
    const a = answers[i];
    let values: (bigint | null)[];
    try {
      values = a.ok && typeof a.value === "string" && a.value.length > 2 ? decodeBalances(a.value, p.length) : p.map(() => null);
    } catch {
      values = p.map(() => null);
    }
    p.forEach((h, j) => out.set(h, values[j]));
  });
  return out;
}
