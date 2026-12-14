// Rule token-evidence-v2: everything ElyLarp reads from the chain for one token, at one checkpoint, read-only.
// - Checkpoint: on a rollup with a posted-only reader, the last block posted to the parent chain, with its hash checked
//   on a second reader; otherwise head minus 64 blocks. Newer blocks are not used (they can be re-sequenced).
// - Identity and controls: name/symbol/decimals/totalSupply, owner(), paused(), EIP-1967 implementation and admin
//   slots, EIP-1167 minimal proxies, and an inventory of administrative function selectors in the runtime code.
// - Holder ledger: every Transfer log from block 0 to the checkpoint, replayed in order, then reconciled: the balances
//   must sum to totalSupply() at the checkpoint and the largest balances must equal balanceOf() there. Anything less is
//   reported as incomplete with the reason; nothing is estimated.

import { KNOWN_SPENDERS } from "../lib/approvals.ts";
import type { Location } from "../lib/locate.ts";
import { SCANNED_NETWORKS, type NetworkRecord } from "../lib/network.ts";
import { elysiumHolders } from "./elysium-api.ts";
import { asAddress, asText, asUint, balancesOf, hexBlock, Rpc, type RpcResult } from "./rpc.ts";
import { ADMIN_SELECTORS, scanBytecode, type AdminSelector } from "./selectors.ts";
import { readLaunchRecord, type LaunchRecord } from "./launch.ts";
import { buildEdges, clusterize, launchBundle, LINK_LIMITS, traceFunding, type Funding, type LaunchBuy, type LaunchBundle, type LinkEdge, type WalletCluster, type WalletTransfer } from "./links.ts";

export const TOKEN_EVIDENCE_RULE = "token-evidence-v2";
/**
 * The posted checkpoint is used only while it is this fresh. Elysium's postings now come up to about 3 hours apart, and most
 * coins here are hours old, so an older block would miss them or show their holders from before most of their trading.
 */
export const POSTED_MAX_AGE_SECONDS = 900;
/** Each reader's time to answer the first look at an address: long enough to be normal, short enough to reach the next reader. */
const LOCATE_TIMEOUT_MS = 3000;
/** A holder that first received the token within this many blocks of the first mint counts as early. */
export const EARLY_BLOCKS = 5;
/** The launch bundle: who received the token within this many blocks of the first mint, about 40 seconds on Elysium. */
export const LAUNCH_WINDOW_BLOCKS = 20;
export const LEDGER_LIMITS = { maxEvents: 60_000, maxSplitReads: 80, maxChunks: 40, chunksPerBatch: 10, topChecked: 12, topKept: 25, mapped: 100 } as const;
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO = "0x0000000000000000000000000000000000000000";
const DEAD = "0x000000000000000000000000000000000000dead";
const IMPLEMENTATION_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const ADMIN_SLOT = "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103";
const CALL = { name: "0x06fdde03", symbol: "0x95d89b41", decimals: "0x313ce567", totalSupply: "0x18160ddd", owner: "0x8da5cb5b", paused: "0x5c975abb", token0: "0x0dfe1681", token1: "0xd21220a7", balanceOf: "0x70a08231", extsload: "0x1e2eaeaf", protocolFeeController: "0xf02de3b2" };

export interface Checkpoint { block: string; hash: string; basis: "posted" | "head-minus-64"; detail: string }
export interface HolderRow { address: string; balance: string; kind: "eoa" | "contract" | "unknown"; label: string | null; infrastructure: boolean; /** The block it first received this token, and who sent it tokens (at most 40). */ firstBlock?: string; senders?: string[] }
export interface Ledger {
  status: "complete" | "incomplete"; reason: string | null; toBlock: string; transfers: number; holderCount: number;
  /** "replay" when every Transfer log was replayed; "indexed-verified" when top wallets came from an index and were verified on chain. */
  source?: "replay" | "indexed-verified"; indexSource?: string; fallbackNote?: string;
  supply: string | null; supplyMatches: boolean | null; holders: HolderRow[];
  balanceChecks: { attempted: number; verified: number; unavailable: number }; firstMint: { block: string; to: string; tx?: string } | null;
  /** Raw material for wallet links: token moves between the kept holders, and launch-window receipts with balances now. */
  moves?: WalletTransfer[]; launchBuys?: LaunchBuy[]; launchBalances?: Map<string, bigint>;
  /** The largest holders for the bubble map and for linking, with balances. Only the kept rows above are re-read. */
  mapped?: { address: string; balance: bigint; infrastructure: boolean }[];
}
export interface Controls {
  owner: string | null; ownerReadable: boolean; implementation: string | null; proxyKind: "eip1967" | "eip1167" | null; admin: string | null;
  paused: boolean | null; selectors: AdminSelector[]; delegatecall: boolean; scanned: boolean; codeBytes: number; codeHash: string | null;
}
export interface TokenEvidence {
  rule: typeof TOKEN_EVIDENCE_RULE; chainId: number; address: string; observedAt: string; checkpoint: Checkpoint;
  identity: { name: string | null; symbol: string | null; decimals: number | null; totalSupply: string | null };
  controls: Controls; ledger: Ledger; requests: number;
  /** The creator's metadata recorded on chain in the launch transaction (launch-record-v1), when there is one. */
  launch?: LaunchRecord | null;
  /** When the first mint happened (Unix seconds), and the launching wallet's transaction count at the checkpoint. Null when unread. */
  mintedAt?: number | null;
  deployer?: { address: string; transactions: number | null } | null;
  /** Linked wallets and the launch bundle (wallet-links-v1). Absent when the ledger is incomplete or the read failed. */
  links?: { funding: Funding[]; traced: number; tracedOf: number; edges: LinkEdge[]; clusters: WalletCluster[]; bundle: LaunchBundle | null } | null;
}

/** Contracts that hold tokens for a venue (routers, pool managers, launchpads, lockers) and burn addresses. */
export function knownLabel(address: string): string | null {
  const key = address.toLowerCase();
  return key === ZERO || key === DEAD ? "Burn address" : KNOWN_SPENDERS.get(key) ?? null;
}
const ok = <T>(result: RpcResult<T> | undefined): T | null => result && result.ok ? result.value : null;
async function sha256(hex: string): Promise<string> {
  const bytes = Uint8Array.from(hex.slice(2).match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
  return `0x${[...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

/** A checkpoint this many blocks below the head, not posted yet; `detail` says why it is used. */
async function headCheckpoint(rpc: Rpc, network: NetworkRecord, depth: number, detail: string): Promise<Checkpoint> {
  const readers = network.publicRpcUrls.filter((url) => url !== network.postedViewRpc);
  const head = BigInt(await rpc.call<string>("eth_blockNumber", [], readers));
  const block = head > BigInt(depth) ? head - BigInt(depth) : BigInt(0);
  const found = await rpc.call<{ hash?: string } | null>("eth_getBlockByNumber", [hexBlock(block), false], readers);
  if (!found?.hash) throw new Error("The checkpoint block could not be read.");
  return { block: block.toString(), hash: found.hash, basis: "head-minus-64", detail };
}

export async function readCheckpoint(rpc: Rpc, network: NetworkRecord, now: () => number = Date.now): Promise<Checkpoint> {
  const readers = network.publicRpcUrls.filter((url) => url !== network.postedViewRpc);
  let detail = network.postedViewRpc ? "The posted-only reader did not answer or disagreed, so the checkpoint is 64 blocks below the head and may not be posted yet." : "64 blocks below the head.";
  if (network.postedViewRpc) {
    const posted = await rpc.call<string>("eth_blockNumber", [], [network.postedViewRpc]).catch(() => null);
    if (posted) {
      const [main, view] = await Promise.all([rpc.call<{ hash?: string; timestamp?: string } | null>("eth_getBlockByNumber", [posted, false], readers).catch(() => null), rpc.call<{ hash?: string } | null>("eth_getBlockByNumber", [posted, false], [network.postedViewRpc]).catch(() => null)]);
      if (main?.hash && view?.hash && main.hash === view.hash) {
        const age = typeof main.timestamp === "string" ? now() / 1000 - Number(BigInt(main.timestamp)) : 0;
        if (age <= POSTED_MAX_AGE_SECONDS) return { block: BigInt(posted).toString(), hash: main.hash, basis: "posted", detail: `Last block posted to ${network.settlement.parentChain}, hash matched on two readers.` };
        detail = `The last block posted to ${network.settlement.parentChain} is ${Math.round(age / 60)} minutes old, so the checkpoint is 64 blocks below the head and may not be posted yet.`;
      }
    }
  }
  return headCheckpoint(rpc, network, 64, detail);
}

/** N-way eth_getCode search (OGsium proof.ts) to locate the earliest block where `address` has code, in <= 6 batches. */
export async function findDeployBlock(rpc: Rpc, readers: string[], address: string, toBlock: bigint): Promise<bigint | null> {
  let lo = BigInt(0); let hi = toBlock;
  const K = BigInt(20);
  for (let round = 0; round < 6 && hi - lo > BigInt(100); round++) {
    const span = hi - lo;
    const probes: bigint[] = [];
    for (let j = BigInt(1); j <= K; j++) {
      const b = lo + (span * j) / (K + BigInt(1));
      if (b > lo && b < hi && probes[probes.length - 1] !== b) probes.push(b);
    }
    if (!probes.length) break;
    const answers = await rpc.batch<string>(probes.map((b) => ({ method: "eth_getCode", params: [address, hexBlock(b)] })), readers, { archive: true }).catch(() => null);
    if (!answers || answers.some((a) => !a.ok)) return null;
    const first = answers.findIndex((a) => a.ok && typeof a.value === "string" && a.value.length > 2);
    if (first === -1) lo = probes[probes.length - 1];
    else {
      hi = probes[first];
      if (first > 0) lo = probes[first - 1];
    }
  }
  return lo;
}

type Log = { blockNumber?: string; logIndex?: string; transactionHash?: string; topics?: string[]; data?: string; removed?: boolean };
/** Every Transfer log of the token up to the checkpoint: one full-range read, else batched range chunks from deploy block. */
async function transferLogs(rpc: Rpc, network: NetworkRecord, address: string, toBlock: bigint): Promise<{ logs: Log[] } | { error: string; deployedBlock?: bigint | null }> {
  const readers = network.publicRpcUrls.filter((url) => url !== network.postedViewRpc);
  const filter = (from: bigint, to: bigint) => ({ method: "eth_getLogs", params: [{ address, topics: [TRANSFER], fromBlock: hexBlock(from), toBlock: hexBlock(to) }] });
  // Readers differ on long ranges and it changes: ask each in turn for the whole history. One that refuses only because
  // the answer has too many logs (Elysium's official reader caps answers at 10,000 logs, not blocks) is asked in halves.
  const request = filter(BigInt(0), toBlock);
  let splitter: string | null = null; let last = "no reader answered";
  for (const url of rpc.orderedEndpoints(readers)) {
    const ask = () => rpc.call<Log[]>(request.method, request.params, [url]).catch((error: Error) => error);
    let whole = await ask();
    // Retry once on transient connection errors or brief rate-limit bursts before moving on.
    if (whole instanceof Error && /could not connect|no answer in time/i.test(whole.message)) whole = await ask();
    else if (whole instanceof Error && /rate limit|too many requests|429/i.test(whole.message)) {
      await new Promise((done) => setTimeout(done, 550));
      whole = await ask();
    }
    if (Array.isArray(whole)) return { logs: whole };
    last = whole.message;
    if (!splitter && COUNT_CAP.test(whole.message)) { splitter = url; break; }
  }
  if (splitter) return splitLogs(rpc, splitter, readers, filter, BigInt(0), toBlock);
  const deployed = await findDeployBlock(rpc, readers, address, toBlock).catch(() => null);
  const startBlock = deployed ?? BigInt(0);
  const span = BigInt(network.logRangeBlocks);
  const chunks: [bigint, bigint][] = [];
  for (let from = startBlock; from <= toBlock; from += span) chunks.push([from, from + span - BigInt(1) < toBlock ? from + span - BigInt(1) : toBlock]);
  if (chunks.length > LEDGER_LIMITS.maxChunks) return { error: `No reader returned the whole transfer history (last answer: ${last.slice(0, 120)}), and reading from block ${startBlock} in ${network.logRangeBlocks}-block pieces would take ${chunks.length} reads, over the ${LEDGER_LIMITS.maxChunks} one check may make.`, deployedBlock: deployed };
  const logs: Log[] = [];
  for (let index = 0; index < chunks.length; index += LEDGER_LIMITS.chunksPerBatch) {
    const answers = await rpc.batch<Log[]>(chunks.slice(index, index + LEDGER_LIMITS.chunksPerBatch).map(([from, to]) => filter(from, to)), readers);
    const failed = answers.findIndex((item) => !item.ok);
    if (failed >= 0) return { error: `Transfer logs for blocks ${chunks[index + failed][0]}–${chunks[index + failed][1]} could not be read.`, deployedBlock: deployed };
    for (const answer of answers) if (answer.ok) logs.push(...answer.value);
    if (logs.length > LEDGER_LIMITS.maxEvents) return { error: `Over ${LEDGER_LIMITS.maxEvents.toLocaleString("en-US")} transfers: too many for one check.`, deployedBlock: deployed };
  }
  return { logs };
}

const COUNT_CAP = /logs? count|too many logs|more than \d+ (results|logs)|query returned more than|response size/i;
const SPLIT_CAP = /logs? count|too many logs|more than \d+ (results|logs)|query returned more than|response size|block range|range is|exceeds/i;
/** Reads [from, to] from one reader (failing over if it drops), halving any range refused for count or range size. */
async function splitLogs(rpc: Rpc, url: string, readers: string[], filter: (from: bigint, to: bigint) => { method: string; params: unknown[] }, from: bigint, to: bigint): Promise<{ logs: Log[] } | { error: string }> {
  const logs: Log[] = []; let queue: [bigint, bigint][] = [[from, to]]; let asks = 0; let currentUrl = url;
  while (queue.length) {
    const wave = queue.slice(0, 3); queue = queue.slice(3);
    asks += wave.length;
    if (asks > LEDGER_LIMITS.maxSplitReads) return { error: `The transfer history needed more than ${LEDGER_LIMITS.maxSplitReads} log reads (the reader limits each answer to 10,000 transfers and slows down bursts).` };
    const ask = (target: string) => rpc.batch<Log[]>(wave.map(([a, b]) => filter(a, b)), [target]).catch((error: Error) => error);
    let answers = await ask(currentUrl); if (answers instanceof Error) answers = await ask(currentUrl);
    if (answers instanceof Error) {
      const backup = rpc.orderedEndpoints(readers).find((candidate) => candidate !== currentUrl);
      if (backup) {
        const alt = await ask(backup);
        if (!(alt instanceof Error)) { currentUrl = backup; answers = alt; }
      }
    }
    if (answers instanceof Error) return { error: `Transfer logs could not be read: ${answers.message.slice(0, 120)}` };
    const again: [bigint, bigint][] = []; let limited = false;
    answers.forEach((answer, index) => {
      const [a, b] = wave[index];
      if (answer.ok) { logs.push(...answer.value); return; }
      // The public reader rate-limits bursts: the same range is asked again after a pause.
      if (/rate limit|too many requests|429/i.test(answer.error)) { limited = true; again.push([a, b]); return; }
      if (b > a && SPLIT_CAP.test(answer.error)) { const mid = a + (b - a) / BigInt(2); again.push([a, mid], [mid + BigInt(1), b]); return; }
      again.push([BigInt(-1), BigInt(-1)]);
    });
    if (again.some(([a]) => a < BigInt(0))) return { error: "Transfer logs for part of the history could not be read." };
    if (logs.length > LEDGER_LIMITS.maxEvents) return { error: `Over ${LEDGER_LIMITS.maxEvents.toLocaleString("en-US")} transfers: too many for one check.` };
    queue = [...again, ...queue];
    if (limited) await new Promise((done) => setTimeout(done, 350 + Math.min(1500, asks * 25)));
  }
  return { logs };
}

/** Identifies liquidity pools (token0/token1) and shared V4 pool managers among unidentified contracts. */
async function probeContracts(rpc: Rpc, address: string, block: string, holders: string[], kinds: Map<string, "eoa" | "contract" | "unknown">, endpoints?: string[]) {
  const pools = new Set<string>(); const managers = new Set<string>();
  const contracts = holders.filter((holder) => kinds.get(holder) === "contract" && !knownLabel(holder));
  if (!contracts.length) return { pools, managers };
  const probes = await rpc.batch<string>(contracts.flatMap((holder) => [{ method: "eth_call", params: [{ to: holder, data: CALL.token0 }, block] }, { method: "eth_call", params: [{ to: holder, data: CALL.token1 }, block] }]), endpoints).catch(() => null);
  contracts.forEach((holder, index) => { const pair = [asAddress(ok(probes?.[index * 2])), asAddress(ok(probes?.[index * 2 + 1]))]; if (pair.includes(address)) pools.add(holder); });
  const rest = contracts.filter((holder) => !pools.has(holder));
  if (rest.length) {
    const v4 = await rpc.batch<string>(rest.flatMap((holder) => [{ method: "eth_call", params: [{ to: holder, data: `${CALL.extsload}${"0".repeat(64)}` }, block] }, { method: "eth_call", params: [{ to: holder, data: CALL.protocolFeeController }, block] }]), endpoints).catch(() => null);
    rest.forEach((holder, index) => { const slot = ok(v4?.[index * 2]); const controller = ok(v4?.[index * 2 + 1]); if (typeof slot === "string" && slot.length === 66 && asAddress(controller) !== null) managers.add(holder); });
  }
  return { pools, managers };
}

async function probeTopHolders(rpc: Rpc, address: string, block: string, holders: string[], endpoints?: string[]) {
  const kinds = new Map<string, "eoa" | "contract" | "unknown">();
  if (!holders.length) return { kinds, pools: new Set<string>(), managers: new Set<string>() };
  const codes = await rpc.batch<string>(holders.map((holder) => ({ method: "eth_getCode", params: [holder, block] })), endpoints).catch(() => null);
  holders.forEach((holder, index) => {
    const code = ok(codes?.[index]);
    kinds.set(holder, code === null ? "unknown" : code === "0x" ? "eoa" : "contract");
  });
  return { kinds, ...(await probeContracts(rpc, address, block, holders, kinds, endpoints)) };
}

/** OGsium-style fallback: indexed top wallets from AgoraDEX/Montra, verified on chain at the checkpoint via Multicall3. */
async function readIndexedLedger(
  rpc: Rpc, network: NetworkRecord, address: string, checkpoint: Checkpoint, supply: bigint | null,
  fallbackReason: string, deployedBlock: bigint | null | undefined, fetcher?: typeof fetch,
): Promise<Ledger | null> {
  const idx = await elysiumHolders(address, fetcher).catch(() => null);
  if (!idx || !idx.wallets.length) return null;
  const readers = network.publicRpcUrls.filter((url) => url !== network.postedViewRpc);
  const blockNum = BigInt(checkpoint.block);
  const block = hexBlock(blockNum);
  const allWallets = [...new Set([...idx.wallets, ZERO, DEAD])];

  let balMap = await balancesOf(rpc, address, allWallets, blockNum, readers).catch(() => new Map<string, bigint | null>());
  if ([...balMap.values()].every((v) => v === null)) {
    const sample = allWallets.slice(0, LEDGER_LIMITS.topKept);
    const direct = await rpc.batch<string>(sample.map((h) => ({ method: "eth_call", params: [{ to: address, data: CALL.balanceOf + h.slice(2).padStart(64, "0") }, block] })), readers).catch(() => null);
    balMap = new Map<string, bigint | null>();
    sample.forEach((h, i) => balMap.set(h, asUint(ok(direct?.[i]))));
  }
  const checkedPairs = [...balMap.entries()].filter(([, v]) => v !== null) as [string, bigint][];
  if (!checkedPairs.length) return null;

  const positive = checkedPairs.filter(([, v]) => v > BigInt(0)).sort((a, b) => (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : a[0] < b[0] ? -1 : 1));
  if (!positive.length) return null;

  const top = positive.slice(0, LEDGER_LIMITS.topKept);
  const checked = top.slice(0, LEDGER_LIMITS.topChecked);
  const { kinds, pools, managers } = await probeTopHolders(rpc, address, block, checked.map(([h]) => h), readers);
  const idxPools = new Set(idx.pools);
  const idxContracts = new Set(idx.contracts);
  const labelOf = (holder: string) => knownLabel(holder) ?? (pools.has(holder) || idxPools.has(holder) ? "Liquidity pool" : managers.has(holder) ? "V4 pool manager (shared)" : null);

  let firstMint: Ledger["firstMint"] = null;
  if (deployedBlock !== null && deployedBlock !== undefined) {
    const windowEnd = deployedBlock + BigInt(9999) < blockNum ? deployedBlock + BigInt(9999) : blockNum;
    const mintLogs = await rpc.call<Log[]>("eth_getLogs", [{ address, topics: [TRANSFER, `0x${"0".repeat(64)}`], fromBlock: hexBlock(deployedBlock), toBlock: hexBlock(windowEnd) }], readers).catch(() => null);
    const first = Array.isArray(mintLogs) ? mintLogs.find((l) => !l.removed && asAddress(l.topics?.[2])) : undefined;
    if (first) firstMint = { block: BigInt(first.blockNumber ?? "0x0").toString(), to: asAddress(first.topics?.[2])!, tx: first.transactionHash };
  }

  const holders: HolderRow[] = top.map(([holder, balance]) => {
    const label = labelOf(holder);
    const kind = kinds.get(holder) ?? (idxContracts.has(holder) ? "contract" : "unknown");
    return {
      address: holder, balance: balance.toString(), kind,
      label: label ?? (kind === "contract" ? "Contract (unidentified)" : null),
      infrastructure: Boolean(label),
    };
  });

  return {
    status: "complete",
    reason: null,
    source: "indexed-verified",
    indexSource: idx.source,
    fallbackNote: fallbackReason,
    toBlock: checkpoint.block,
    transfers: 0,
    holderCount: idx.count ?? positive.length,
    supply: supply?.toString() ?? null,
    supplyMatches: null,
    holders,
    balanceChecks: { attempted: checked.length, verified: checked.length, unavailable: 0 },
    firstMint,
    mapped: positive.slice(0, LEDGER_LIMITS.mapped).map(([holder, balance]) => ({ address: holder, balance, infrastructure: Boolean(labelOf(holder)) })),
  };
}

async function readLedger(rpc: Rpc, network: NetworkRecord, address: string, checkpoint: Checkpoint, supply: bigint | null, fetcher?: typeof fetch): Promise<Ledger> {
  const block = hexBlock(BigInt(checkpoint.block));
  const empty = (reason: string): Ledger => ({ status: "incomplete", reason, toBlock: checkpoint.block, transfers: 0, holderCount: 0, supply: supply?.toString() ?? null, supplyMatches: null, holders: [], balanceChecks: { attempted: 0, verified: 0, unavailable: 0 }, firstMint: null });
  const read = await transferLogs(rpc, network, address, BigInt(checkpoint.block));
  if ("error" in read) {
    const indexed = await readIndexedLedger(rpc, network, address, checkpoint, supply, read.error, read.deployedBlock, fetcher).catch(() => null);
    return indexed ?? empty(read.error);
  }
  const seen = new Set<string>(); const balances = new Map<string, bigint>(); let firstMint: Ledger["firstMint"] = null; let transfers = 0; let malformed = 0;
  const ordered = read.logs.filter((log) => !log.removed).sort((a, b) => Number(BigInt(a.blockNumber ?? "0x0") - BigInt(b.blockNumber ?? "0x0")) || Number(BigInt(a.logIndex ?? "0x0") - BigInt(b.logIndex ?? "0x0")));
  for (const log of ordered) {
    const key = `${log.transactionHash}:${log.logIndex}`;
    if (seen.has(key)) continue; seen.add(key);
    const from = asAddress(log.topics?.[1]); const to = asAddress(log.topics?.[2]); const amount = asUint(log.data);
    if (log.topics?.length !== 3 || !from || !to || amount === null) { malformed++; continue; }
    transfers++;
    if (from === ZERO && !firstMint) firstMint = { block: BigInt(log.blockNumber ?? "0x0").toString(), to, tx: log.transactionHash };
    if (from !== ZERO) {
      const next = (balances.get(from) ?? BigInt(0)) - amount;
      if (next < BigInt(0)) return { ...empty(`Replaying the logs gives ${from} a negative balance at block ${BigInt(log.blockNumber ?? "0x0")}: the token moves balances without Transfer events (rebasing or non-standard).`), transfers };
      balances.set(from, next);
    }
    if (to !== ZERO) balances.set(to, (balances.get(to) ?? BigInt(0)) + amount);
  }
  if (malformed) return { ...empty(`${malformed} Transfer logs do not have the ERC-20 shape (for example an NFT), so balances cannot be replayed.`), transfers };
  const positive = [...balances].filter(([, value]) => value > BigInt(0)).sort((a, b) => (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : a[0] < b[0] ? -1 : 1));
  const total = positive.reduce((sum, [, value]) => sum + value, BigInt(0));
  const supplyMatches = supply === null ? null : total === supply;
  const top = positive.slice(0, LEDGER_LIMITS.topKept);
  // When each kept holder first received the token, and from whom: early receivers and direct transfers from the deployer.
  const received = new Map(positive.slice(0, LEDGER_LIMITS.mapped).map(([holder]) => [holder, { first: null as string | null, from: new Set<string>() }]));
  for (const log of ordered) { const row = received.get(asAddress(log.topics?.[2]) ?? ""); const from = asAddress(log.topics?.[1]); if (!row || !from) continue; row.first ??= BigInt(log.blockNumber ?? "0x0").toString(); if (row.from.size < 40) row.from.add(from); }
  const checked = top.slice(0, LEDGER_LIMITS.topChecked);
  // What wallet links read: moves between kept holders, and who received tokens right after the first mint.
  const moves: WalletTransfer[] = []; const launchBuys: LaunchBuy[] = []; const mintBlock = firstMint ? BigInt((firstMint as { block: string }).block) : null;
  for (const log of ordered) {
    const from = asAddress(log.topics?.[1]); const to = asAddress(log.topics?.[2]); const amount = asUint(log.data); if (!from || !to || !amount) continue;
    const at = BigInt(log.blockNumber ?? "0x0");
    if (received.has(from) && received.has(to) && from !== to && moves.length < 400) moves.push({ from, to, block: Number(at), tx: log.transactionHash ?? "" });
    if (mintBlock !== null && at - mintBlock <= BigInt(LAUNCH_WINDOW_BLOCKS) && from !== ZERO && to !== ZERO && !knownLabel(to) && launchBuys.length < 300) launchBuys.push({ wallet: to, block: Number(at), amount, tx: log.transactionHash ?? "" });
  }
  const answers = await rpc.batch<string>([
    ...checked.map(([holder]) => ({ method: "eth_call", params: [{ to: address, data: CALL.balanceOf + holder.slice(2).padStart(64, "0") }, block] })),
    ...checked.map(([holder]) => ({ method: "eth_getCode", params: [holder, block] })),
  ]).catch(() => null);
  let verified = 0; let unavailable = 0;
  const kinds = new Map<string, "eoa" | "contract" | "unknown">();
  checked.forEach(([holder, balance], index) => {
    const value = asUint(ok(answers?.[index]));
    if (value === null) unavailable++; else if (value === balance) verified++;
    const code = ok(answers?.[checked.length + index]);
    kinds.set(holder, code === null ? "unknown" : code === "0x" ? "eoa" : "contract");
  });
  // Contracts among the largest holders that answer token0()/token1() with this token are liquidity pools.
  const { pools, managers } = await probeContracts(rpc, address, block, checked.map(([holder]) => holder), kinds);
  const holders = top.map(([holder, balance]) => {
    const label = knownLabel(holder) ?? (pools.has(holder) ? "Liquidity pool" : managers.has(holder) ? "V4 pool manager (shared)" : null);
    return { address: holder, balance: balance.toString(), kind: kinds.get(holder) ?? "unknown", label: label ?? (kinds.get(holder) === "contract" ? "Contract (unidentified)" : null), infrastructure: Boolean(label), ...(received.get(holder)?.first ? { firstBlock: received.get(holder)!.first!, senders: [...received.get(holder)!.from] } : {}) };
  });
  const reason = supplyMatches === false ? `The replayed balances sum to ${total}, but totalSupply() is ${supply} at the checkpoint: some supply changes are not Transfer events.`
    : supplyMatches === null ? "totalSupply() could not be read at the checkpoint, so the ledger is not reconciled."
    : verified !== checked.length ? `${checked.length - verified} of ${checked.length} top balances did not match balanceOf() at the checkpoint${unavailable ? ` (${unavailable} unreadable)` : ""}.` : null;
  return { status: reason ? "incomplete" : "complete", reason, toBlock: checkpoint.block, transfers, holderCount: positive.length, supply: supply?.toString() ?? null, supplyMatches, holders, balanceChecks: { attempted: checked.length, verified, unavailable }, firstMint, moves, launchBuys, launchBalances: new Map(launchBuys.map((item) => [item.wallet, balances.get(item.wallet) ?? BigInt(0)])), mapped: positive.slice(0, LEDGER_LIMITS.mapped).map(([holder, balance]) => ({ address: holder, balance, infrastructure: Boolean(knownLabel(holder)) || pools.has(holder) || managers.has(holder) })) };
}

/** Traces first funding for the largest holders, then links them. A failed trace still links on token moves alone. */
async function readLinks(rpc: Rpc, ledger: Ledger, toBlock: bigint, now?: () => number): Promise<TokenEvidence["links"]> {
  const holders = (ledger.mapped ?? []).map((item) => ({ address: item.address, balance: item.balance, hub: item.infrastructure }));
  const wallets = ledger.holders.filter((item) => !item.infrastructure && item.kind !== "contract").slice(0, LINK_LIMITS.tracedWallets).map((item) => item.address);
  const { funding, traced } = await traceFunding(rpc, wallets, toBlock, now).catch(() => ({ funding: [] as Funding[], traced: 0 }));
  const launchBuys = (ledger.launchBuys ?? []).filter((item) => !holders.some((row) => row.hub && row.address === item.wallet));
  const edges = buildEdges({ holders, funding, launchBuys, transfers: ledger.moves ?? [] });
  const mint = ledger.firstMint;
  return { funding, traced, tracedOf: wallets.length, edges, clusters: clusterize(holders, edges), bundle: mint && launchBuys.length ? launchBundle({ launchBlock: Number(mint.block), windowBlocks: LAUNCH_WINDOW_BLOCKS, buys: launchBuys, balances: ledger.launchBalances ?? new Map(), funding }) : null };
}

export async function readTokenEvidence(network: NetworkRecord, address: string, options: { fetcher?: typeof fetch; now?: () => number } = {}): Promise<TokenEvidence> {
  const rpc = Rpc.for(network, options.fetcher);
  const contractAt = async (point: Checkpoint) => {
    const at = hexBlock(BigInt(point.block));
    const call = (data: string) => ({ method: "eth_call", params: [{ to: address, data }, at] });
    const reads = await rpc.batch<string>([call(CALL.name), call(CALL.symbol), call(CALL.decimals), call(CALL.totalSupply), call(CALL.owner), call(CALL.paused),
      { method: "eth_getStorageAt", params: [address, IMPLEMENTATION_SLOT, at] }, { method: "eth_getStorageAt", params: [address, ADMIN_SLOT, at] }, { method: "eth_getCode", params: [address, at] }]);
    const values = reads.map((item) => ok(item)); const code = values[8];
    return { values, runtime: typeof code === "string" && code !== "0x" ? code : null };
  };
  let checkpoint = await readCheckpoint(rpc, network, options.now);
  let read = await contractAt(checkpoint);
  // A coin younger than the checkpoint has no code there: move the read forward instead of reporting nothing.
  if (!read.runtime && checkpoint.basis === "posted") { checkpoint = await headCheckpoint(rpc, network, 64, `This coin launched after the last block posted to ${network.settlement.parentChain}, so the checkpoint is 64 blocks below the head and may not be posted yet.`); read = await contractAt(checkpoint); }
  if (!read.runtime) { checkpoint = await headCheckpoint(rpc, network, 0, "This coin launched moments ago, so the checkpoint is the latest block and may not be posted yet."); read = await contractAt(checkpoint); }
  const block = hexBlock(BigInt(checkpoint.block));
  const [name, symbol, decimals, supply, owner, paused, implementationSlot, adminSlot] = read.values; const runtime = read.runtime;
  if (!runtime) throw new Error("No contract code at the checkpoint.");
  const minimal = /^0x363d3d373d3d3d363d73([0-9a-f]{40})5af43d82803e903d91602b57fd5bf3$/i.exec(runtime);
  const slotImplementation = asAddress(implementationSlot); const implementation = minimal ? `0x${minimal[1].toLowerCase()}` : slotImplementation && slotImplementation !== ZERO ? slotImplementation : null;
  const implementationCode = implementation ? ok((await rpc.batch<string>([{ method: "eth_getCode", params: [implementation, block] }]))[0]) : null;
  const scans = [scanBytecode(runtime), ...(implementationCode && implementationCode !== "0x" ? [scanBytecode(implementationCode)] : [])];
  const found = ADMIN_SELECTORS.filter((item) => scans.some((scan) => scan.push4.has(item.selector)));
  const totalSupply = asUint(supply); const decimalsValue = asUint(decimals);
  const ownerValue = asAddress(owner); const admin = asAddress(adminSlot);
  const controls: Controls = {
    owner: ownerValue, ownerReadable: ownerValue !== null, implementation, proxyKind: minimal ? "eip1167" : implementation ? "eip1967" : null, admin: admin && admin !== ZERO ? admin : null,
    paused: paused === null ? null : asUint(paused) === BigInt(1), selectors: found, delegatecall: scans.some((scan) => scan.delegatecall), scanned: implementation ? Boolean(implementationCode && implementationCode !== "0x") : true,
    codeBytes: (runtime.length - 2) / 2, codeHash: await sha256(runtime),
  };
  const ledger = await readLedger(rpc, network, address, checkpoint, totalSupply, options.fetcher);
  const mint = ledger.firstMint;
  const launch = mint?.tx ? await readLaunchRecord(rpc, network, mint.tx, mint.block, knownLabel).catch(() => null) : null;
  // Extra context for the evidence panel. A failed read leaves it empty and nothing else depends on it.
  // A coin launched with empty metadata has no launch record, but its first mint still has a sender.
  const creator = launch?.creator ?? (mint?.tx ? (ok((await rpc.batch<unknown>([{ method: "eth_getTransactionByHash", params: [mint.tx] }]).catch(() => null))?.[0]) as { from?: string } | null)?.from?.toLowerCase() ?? null : null);
  const context = mint ? await rpc.batch<unknown>([{ method: "eth_getBlockByNumber", params: [hexBlock(BigInt(mint.block)), false] }, ...(creator ? [{ method: "eth_getTransactionCount", params: [creator, block] }] : [])]).catch(() => null) : null;
  // These are short quantities, not 32-byte words, so asUint does not apply.
  const quantity = (value: unknown) => typeof value === "string" && /^0x[0-9a-fA-F]+$/.test(value) ? BigInt(value) : null;
  const minted = quantity((ok(context?.[0]) as { timestamp?: string } | null)?.timestamp); const sent = quantity(ok(context?.[1]));
  const links = ledger.status === "complete" && ledger.source !== "indexed-verified" ? await readLinks(rpc, ledger, BigInt(checkpoint.block), options.now).catch(() => null) : null;
  return { rule: TOKEN_EVIDENCE_RULE, chainId: network.chainId!, address, observedAt: new Date((options.now ?? Date.now)()).toISOString(), checkpoint,
    identity: { name: asText(name), symbol: asText(symbol), decimals: decimalsValue !== null && decimalsValue <= BigInt(36) ? Number(decimalsValue) : null, totalSupply: totalSupply?.toString() ?? null },
    controls, ledger, launch, mintedAt: minted === null ? null : Number(minted), deployer: creator ? { address: creator, transactions: sent === null ? null : Number(sent) } : null, links, requests: rpc.requests };
}

/** Which scanned networks have contract code at the address (latest block), with its name and symbol. */
export async function locate(address: string, options: { fetcher?: typeof fetch; networks?: NetworkRecord[]; primaryChainId?: number; graceMs?: number } = {}): Promise<Location> {
  const networks = options.networks ?? SCANNED_NETWORKS;
  const reads = networks.map(async (network) => {
    try {
      const [code, symbol, name] = await Rpc.for(network, options.fetcher, LOCATE_TIMEOUT_MS).batch<string>([{ method: "eth_getCode", params: [address, "latest"] }, { method: "eth_call", params: [{ to: address, data: CALL.symbol }, "latest"] }, { method: "eth_call", params: [{ to: address, data: CALL.name }, "latest"] }], network.publicRpcUrls.filter((url) => url !== network.postedViewRpc));
      const value = ok(code);
      if (value === null) return { chainId: network.chainId!, network: network.name, status: "unreadable" as const, reason: "The code read failed." };
      return value === "0x" ? { chainId: network.chainId!, network: network.name, status: "no-code" as const, block: "latest" } : { chainId: network.chainId!, network: network.name, status: "contract" as const, block: "latest", symbol: asText(ok(symbol)), name: asText(ok(name)) };
    } catch { return { chainId: network.chainId!, network: network.name, status: "unreadable" as const, reason: "No reader answered." }; }
  });
  // A contract on the primary network settles the answer: the other networks get a short grace period, and any that
  // has not answered by then is reported as not read rather than holding up the check.
  const primary = options.primaryChainId === undefined ? -1 : networks.findIndex((network) => network.chainId === options.primaryChainId);
  let chains: Awaited<(typeof reads)[number]>[];
  if (primary >= 0 && (await reads[primary]).status === "contract") {
    const late = (network: NetworkRecord) => ({ chainId: network.chainId!, network: network.name, status: "unreadable" as const, reason: "Not read: the contract was found on the primary network first." });
    chains = await Promise.all(reads.map((read, index) => Promise.race([read, new Promise<ReturnType<typeof late>>((done) => setTimeout(() => done(late(networks[index])), options.graceMs ?? 250))])));
  } else chains = await Promise.all(reads);
  return { address, chains, found: chains.filter((item) => item.status === "contract").map((item) => item.chainId) };
}
