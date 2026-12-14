// A small JSON-RPC client over a network's public endpoints: batched requests, per-request timeout, failover to the
// next endpoint when one fails or answers an error for the whole batch. Read-only methods only; nothing is signed or
// sent. Endpoints are counted, so a check knows how many outbound requests it used.

import type { NetworkRecord } from "../lib/network.ts";

export type RpcRequest = { method: string; params: unknown[] };
export type RpcResult<T> = { ok: true; value: T } | { ok: false; error: string };
const READ_ONLY = new Set(["eth_getTransactionCount", "eth_getBalance", "eth_chainId", "eth_blockNumber", "eth_getBlockByNumber", "eth_getLogs", "eth_call", "eth_estimateGas", "eth_getCode", "eth_getStorageAt", "eth_getTransactionByHash", "eth_getTransactionReceipt"]);

export class Rpc {
  readonly endpoints: string[]; requests = 0;
  private readonly fetcher: typeof fetch; private readonly timeoutMs: number;
  /** Readers that failed in this client go last, so a hung one costs its timeout once, not on every read of a check. */
  private readonly failed = new Set<string>();
  constructor(endpoints: string[], fetcher: typeof fetch = fetch, timeoutMs = 8000) {
    this.endpoints = endpoints; this.timeoutMs = timeoutMs;
    // Wrapped, never stored bare: Workers throw "Illegal invocation" when fetch is called as a method of an object.
    this.fetcher = (input, init) => fetcher(input, init);
  }
  static for(network: NetworkRecord, fetcher?: typeof fetch, timeoutMs?: number) { return new Rpc(network.publicRpcUrls, fetcher, timeoutMs); }

  /** Several reads in one HTTP request; each item succeeds or fails on its own. Throws only when no endpoint answers. */
  async batch<T = unknown>(requests: RpcRequest[], endpoints = this.endpoints): Promise<RpcResult<T>[]> {
    if (!requests.length) return [];
    for (const request of requests) if (!READ_ONLY.has(request.method)) throw new Error(`Not a read-only method: ${request.method}`);
    let last = "no endpoint";
    for (const url of [...endpoints].sort((a, b) => Number(this.failed.has(a)) - Number(this.failed.has(b)))) {
      this.requests++;
      try {
        const response = await this.fetcher(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(requests.map((request, id) => ({ jsonrpc: "2.0", id, ...request }))), signal: AbortSignal.timeout(this.timeoutMs) });
        if (!response.ok) { last = `HTTP ${response.status}`; this.failed.add(url); continue; }
        const body = await response.json() as { id: number; result?: T; error?: { message?: string } }[] | { error?: { message?: string } };
        if (!Array.isArray(body)) { last = body.error?.message ?? "not a batch answer"; this.failed.add(url); continue; }
        const byId = new Map(body.map((item) => [item.id, item]));
        return requests.map((_, id) => { const item = byId.get(id); return item && "result" in item && item.error === undefined ? { ok: true as const, value: item.result as T } : { ok: false as const, error: (item?.error?.message ?? "no answer").slice(0, 160) }; });
      } catch (error) { last = error instanceof Error && /timeout|abort/i.test(`${error.name} ${error.message}`) ? "no answer in time" : "could not connect"; this.failed.add(url); }
    }
    throw new Error(`Chain readers did not answer (${last}).`);
  }
  /** One read asked of each reader in turn until one answers it: for reads only some readers accept, such as a whole-chain log query. */
  async callAny<T = unknown>(method: string, params: unknown[], endpoints = this.endpoints): Promise<T> {
    let last = "no endpoint";
    for (const url of [...endpoints].sort((a, b) => Number(this.failed.has(a)) - Number(this.failed.has(b)))) {
      const [result] = await this.batch<T>([{ method, params }], [url]).catch((error: Error): RpcResult<T>[] => [{ ok: false, error: error.message }]);
      if (result.ok) return result.value;
      last = result.error;
    }
    throw new Error(last);
  }
  async call<T = unknown>(method: string, params: unknown[], endpoints?: string[]): Promise<T> {
    const [result] = await this.batch<T>([{ method, params }], endpoints);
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
