// Linked wallets (rule wallet-links-v1): which of a token's largest holders look tied together, from public chain data
// only. Each signal is an edge with its evidence transaction. A pair is merged into a cluster only when its combined
// weight reaches LINK_THRESHOLD, so one weak signal (two buyers landing in the same block) is shown but never merges
// them alone. A funder or sender serving many wallets is a service, not a person, and links nobody. A cluster shows
// wallets that look connected, not who controls them or why.

import { hexBlock, type Rpc } from "./rpc.ts";

export const LINKS_RULE = "wallet-links-v1";
export type LinkReason = "shared_funder" | "direct_transfer" | "same_block" | "batch_funded" | "similar_buys";
export const LINK_WEIGHTS: Record<LinkReason, number> = { shared_funder: 1, direct_transfer: 0.9, same_block: 0.6, batch_funded: 0.6, similar_buys: 0.35 };
export const LINK_THRESHOLD = 0.7;
export const LINK_LIMITS = {
  /** Wallets traced per check, and the time they may take. Whatever is not traced is reported as such. */
  tracedWallets: 15, traceMs: 5_000, probes: 3,
  /** A funder with more transactions than this is a service (a bridge, a faucet, an exchange). */
  serviceTransactions: 1_000,
  /** A wallet that sent to more holders than this is a distributor; its transfers stay evidence but do not merge. */
  maxFanout: 8, maxPairwise: 25, batchWindowBlocks: 1_200, similarWindowBlocks: 20, amountTolerancePpm: 5_000,
} as const;

export interface LinkHolder { address: string; balance: bigint; hub: boolean }
export interface Funding { wallet: string; funder: string; service: boolean; block: number; amount: bigint; tx: string }
export interface LaunchBuy { wallet: string; block: number; amount: bigint; tx: string }
export interface WalletTransfer { from: string; to: string; block: number; tx: string }
export interface LinkEdge { a: string; b: string; reason: LinkReason; tx: string; block: number; tx2?: string; funder?: string }
export interface WalletCluster { id: string; members: string[]; balance: bigint; reasons: LinkReason[] }
export interface LaunchBundle { launchBlock: number; windowBlocks: number; buyers: number; bought: bigint; held: bigint; sameBlock: number; sharedFunders: { funder: string; wallets: string[] }[] }

const closeAmounts = (x: bigint, y: bigint) => {
  if (x === BigInt(0) || y === BigInt(0)) return false;
  const hi = x > y ? x : y; const lo = x > y ? y : x;
  return (hi - lo) * BigInt(1_000_000) <= hi * BigInt(LINK_LIMITS.amountTolerancePpm);
};
const pairsOf = <T>(items: T[]): [T, T][] => {
  const out: [T, T][] = [];
  if (items.length <= LINK_LIMITS.maxPairwise) { for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) out.push([items[i], items[j]]); } else for (let i = 1; i < items.length; i++) out.push([items[i - 1], items[i]]);
  return out;
};

/** Every link signal among the eligible holders. Pure: the same inputs give the same edges. */
export function buildEdges(input: { holders: LinkHolder[]; funding: Funding[]; launchBuys: LaunchBuy[]; transfers: WalletTransfer[] }): LinkEdge[] {
  const eligible = new Set(input.holders.filter((item) => !item.hub).map((item) => item.address));
  const fanout = new Map<string, Set<string>>();
  const note = (from: string, to: string) => { if (from !== to && eligible.has(to)) fanout.set(from, (fanout.get(from) ?? new Set()).add(to)); };
  for (const item of input.transfers) note(item.from, item.to);
  for (const item of input.funding) if (!item.service) note(item.funder, item.wallet);
  const distributor = (address: string) => (fanout.get(address)?.size ?? 0) > LINK_LIMITS.maxFanout;
  const edges = new Map<string, LinkEdge>();
  const add = (x: string, y: string, reason: LinkReason, tx: string, block: number, extra: Partial<LinkEdge> = {}) => {
    if (x === y || !eligible.has(x) || !eligible.has(y)) return;
    const [a, b] = x < y ? [x, y] : [y, x]; const key = `${a}|${b}|${reason}`;
    if (!edges.has(key)) edges.set(key, { a, b, reason, tx, block, ...extra }); // The earliest evidence for each reason.
  };
  const funding = input.funding.filter((item) => eligible.has(item.wallet)).sort((p, q) => p.block - q.block || (p.wallet < q.wallet ? -1 : 1));
  const people = funding.filter((item) => !item.service);
  const byFunder = new Map<string, Funding[]>();
  for (const item of people) byFunder.set(item.funder, [...(byFunder.get(item.funder) ?? []), item]);
  for (const [funder, list] of byFunder) {
    // A distributor only links the wallets it funded in one transaction: one transaction, one actor.
    const groups = distributor(funder) ? [...list.reduce((map, item) => map.set(item.tx, [...(map.get(item.tx) ?? []), item]), new Map<string, Funding[]>()).values()] : [list];
    for (const group of groups) for (const [p, q] of pairsOf(group)) add(p.wallet, q.wallet, "shared_funder", p.tx, p.block, { tx2: q.tx, funder });
    if (!distributor(funder)) for (const item of list) add(funder, item.wallet, "direct_transfer", item.tx, item.block);
  }
  for (const item of [...input.transfers].sort((p, q) => p.block - q.block)) if (!distributor(item.from)) add(item.from, item.to, "direct_transfer", item.tx, item.block);
  for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
    const p = people[i]; const q = people[j];
    if (q.block - p.block > LINK_LIMITS.batchWindowBlocks) break;
    if (p.funder !== q.funder && closeAmounts(p.amount, q.amount)) add(p.wallet, q.wallet, "batch_funded", p.tx, p.block, { tx2: q.tx });
  }
  const buys = input.launchBuys.filter((item) => eligible.has(item.wallet)).sort((p, q) => p.block - q.block || (p.wallet < q.wallet ? -1 : 1));
  const byBlock = new Map<number, LaunchBuy[]>();
  for (const item of buys) { const list = byBlock.get(item.block) ?? []; if (!list.some((other) => other.wallet === item.wallet)) list.push(item); byBlock.set(item.block, list); }
  for (const list of byBlock.values()) for (const [p, q] of pairsOf(list)) add(p.wallet, q.wallet, "same_block", p.tx, p.block, { tx2: q.tx });
  for (let i = 0; i < buys.length; i++) for (let j = i + 1; j < buys.length; j++) {
    const p = buys[i]; const q = buys[j];
    if (q.block - p.block > LINK_LIMITS.similarWindowBlocks) break;
    if (p.wallet !== q.wallet && closeAmounts(p.amount, q.amount)) add(p.wallet, q.wallet, "similar_buys", p.tx, p.block, { tx2: q.tx });
  }
  return [...edges.values()];
}

const letter = (index: number) => { let out = ""; let n = index; do { out = String.fromCharCode(65 + (n % 26)) + out; n = Math.floor(n / 26) - 1; } while (n >= 0); return out; };
/** Connected groups over pairs whose combined weight reaches the threshold, largest balance first, lettered A, B, C. */
export function clusterize(holders: LinkHolder[], edges: LinkEdge[]): WalletCluster[] {
  const parent = new Map<string, string>(holders.filter((item) => !item.hub).map((item) => [item.address, item.address]));
  const find = (x: string): string => { let root = x; while (parent.get(root) !== root) root = parent.get(root)!; return root; };
  const scores = new Map<string, number>();
  for (const edge of edges) scores.set(`${edge.a}|${edge.b}`, (scores.get(`${edge.a}|${edge.b}`) ?? 0) + LINK_WEIGHTS[edge.reason]);
  for (const [pair, score] of scores) {
    if (score + 1e-9 < LINK_THRESHOLD) continue;
    const [a, b] = pair.split("|"); if (!parent.has(a) || !parent.has(b)) continue;
    const ra = find(a); const rb = find(b); if (ra !== rb) parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb);
  }
  const balances = new Map(holders.map((item) => [item.address, item.balance]));
  const groups = new Map<string, string[]>();
  for (const address of parent.keys()) groups.set(find(address), [...(groups.get(find(address)) ?? []), address]);
  return [...groups.values()].filter((members) => members.length >= 2).map((members) => {
    const set = new Set(members);
    return { members: members.sort(), balance: members.reduce((sum, item) => sum + (balances.get(item) ?? BigInt(0)), BigInt(0)), reasons: [...new Set(edges.filter((edge) => set.has(edge.a) && set.has(edge.b)).map((edge) => edge.reason))] };
  }).sort((p, q) => (q.balance > p.balance ? 1 : q.balance < p.balance ? -1 : p.members[0] < q.members[0] ? -1 : 1)).map((item, index) => ({ id: letter(index), ...item }));
}

/** Who received the token in the launch window, what they got then, what they hold now, and who funded them. */
export function launchBundle(input: { launchBlock: number; windowBlocks: number; buys: LaunchBuy[]; balances: Map<string, bigint>; funding: Funding[] }): LaunchBundle {
  const bought = new Map<string, { first: number; total: bigint }>();
  for (const item of [...input.buys].sort((p, q) => p.block - q.block)) { const row = bought.get(item.wallet); if (row) row.total += item.amount; else bought.set(item.wallet, { first: item.block, total: item.amount }); }
  const funders = new Map<string, string[]>();
  for (const item of input.funding) if (!item.service && bought.has(item.wallet)) funders.set(item.funder, [...(funders.get(item.funder) ?? []), item.wallet]);
  return {
    launchBlock: input.launchBlock, windowBlocks: input.windowBlocks, buyers: bought.size,
    bought: [...bought.values()].reduce((sum, item) => sum + item.total, BigInt(0)),
    held: [...bought.keys()].reduce((sum, item) => sum + (input.balances.get(item) ?? BigInt(0)), BigInt(0)),
    sameBlock: [...bought.values()].filter((item) => item.first === input.launchBlock).length,
    sharedFunders: [...funders].filter(([, wallets]) => wallets.length >= 2).map(([funder, wallets]) => ({ funder, wallets })),
  };
}

type Tx = { hash?: string; from?: string; to?: string | null; value?: string };
const positive = (value: unknown) => { try { return typeof value === "string" && BigInt(value) > BigInt(0); } catch { return false; } };
/**
 * Each wallet's first HYPE funding, found by searching its balance history at past blocks and reading the transaction
 * in that block. It costs no fee and needs no account. A wallet whose balance is zero now, or that was funded through
 * a contract call, comes back untraced: native transfers emit no logs. It stops at its deadline and returns what it has.
 */
export async function traceFunding(rpc: Rpc, wallets: string[], toBlock: bigint, now: () => number = Date.now): Promise<{ funding: Funding[]; traced: number }> {
  const deadline = now() + LINK_LIMITS.traceMs; const head = Number(toBlock);
  const atHead = wallets.length ? await rpc.batch<string>(wallets.map((wallet) => ({ method: "eth_getBalance", params: [wallet, hexBlock(toBlock)] }))) : [];
  const spans = new Map<string, [number, number]>();
  wallets.forEach((wallet, index) => { const read = atHead[index]; if (read?.ok && positive(read.value)) spans.set(wallet, [0, head]); });
  while (now() < deadline && [...spans.values()].some(([lo, hi]) => lo < hi)) {
    const asked: { wallet: string; block: number }[] = [];
    for (const [wallet, [lo, hi]] of spans) if (lo < hi) for (let k = 1; k <= LINK_LIMITS.probes; k++) asked.push({ wallet, block: lo + Math.floor((hi - lo) * k / (LINK_LIMITS.probes + 1)) });
    const answers = await rpc.batch<string>(asked.map((item) => ({ method: "eth_getBalance", params: [item.wallet, hexBlock(item.block)] })));
    const stopped = new Set<string>();
    asked.forEach((item, index) => {
      if (stopped.has(item.wallet)) return; const answer = answers[index]; const span = spans.get(item.wallet)!;
      if (!answer?.ok) { spans.delete(item.wallet); stopped.add(item.wallet); return; }
      if (positive(answer.value)) { span[1] = Math.min(span[1], item.block); stopped.add(item.wallet); } else span[0] = Math.max(span[0], item.block + 1);
    });
  }
  const found = [...spans].filter(([, [lo, hi]]) => lo >= hi).map(([wallet, [block]]) => ({ wallet, block }));
  if (!found.length) return { funding: [], traced: 0 };
  const blocks = await rpc.batch<{ transactions?: Tx[] }>(found.map((item) => ({ method: "eth_getBlockByNumber", params: [hexBlock(item.block), true] })));
  const hits = found.flatMap((item, index) => {
    const read = blocks[index]; const tx = read?.ok ? read.value?.transactions?.find((row) => row.to?.toLowerCase() === item.wallet && positive(row.value) && row.from && row.hash) : null;
    return tx ? [{ wallet: item.wallet, block: item.block, funder: tx.from!.toLowerCase(), amount: BigInt(tx.value!), tx: tx.hash! }] : [];
  });
  const funders = [...new Set(hits.map((item) => item.funder))];
  const facts = funders.length ? await rpc.batch<string>(funders.flatMap((funder) => [{ method: "eth_getTransactionCount", params: [funder, hexBlock(toBlock)] }, { method: "eth_getCode", params: [funder, hexBlock(toBlock)] }])).catch(() => null) : [];
  const service = new Map(funders.map((funder, index) => {
    const count = facts?.[index * 2]; const code = facts?.[index * 2 + 1];
    // Not knowing is treated as a service: it must never link people on a guess.
    return [funder, !count?.ok || !code?.ok || code.value !== "0x" || Number(count.value) > LINK_LIMITS.serviceTransactions];
  }));
  return { funding: hits.map((item) => ({ ...item, service: service.get(item.funder) ?? true })), traced: found.length };
}
