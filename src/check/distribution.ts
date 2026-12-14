// Holder distribution (rule distribution-flags-v1) and contract controls, from ElyLarp's own chain evidence
// (src/lib/chain/evidence.ts). A distribution conclusion is published only when the ledger is complete: every Transfer
// log from block 0 to the checkpoint replayed, the sum equal to totalSupply() there, and every checked top balance
// equal to balanceOf() there. Otherwise the answer is Insufficient coverage and no global percentage is claimed.
//
// Flag thresholds are fixed, versioned heuristics checked against labelled fixtures in tests/check.test.ts. They are
// not calibrated probabilities, and a clear result says only that no listed flag fired at this checkpoint.

import { EARLY_BLOCKS, knownLabel, LEDGER_LIMITS, type TokenEvidence } from "../chain/evidence.ts";
import { LINKS_RULE } from "../chain/links.ts";
import { EFFECT_LABELS } from "../chain/selectors.ts";
import { RULES } from "../brand.ts";
import type { ChainCheckId, ControlsResult, DistributionResult, OnChainSignal, ResultStatus } from "./check-result.ts";
import type { ChainFacts } from "./narrative/assess.ts";

export const FLAG_THRESHOLDS = { largestBps: 1500, topTenBps: 5000, firstMintBps: 500 } as const;
const pct = (bps: number) => `${(bps / 100).toFixed(bps < 100 ? 2 : 1)}%`;
const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
const ZERO = "0x0000000000000000000000000000000000000000";

export { EARLY_BLOCKS };
export const FAIRNESS_RULE = "holders-fairness-v1";
/**
 * The holder fairness score, 0 to 100, a published rule and not a probability. From 100: minus the largest holder's
 * share × 1.5 (at most 40), minus the top 10's share above 20% × 0.8 (at most 40), minus the early holders' share × 0.5
 * (at most 20). Shares are percent of circulating supply. It feeds neither the story's label nor the holders flag.
 */
export function fairnessScore(largestBps: number, topTenBps: number, earlyBps: number): number {
  const penalty = Math.min(40, largestBps / 100 * 1.5) + Math.min(40, Math.max(0, topTenBps / 100 - 20) * 0.8) + Math.min(20, earlyBps / 100 * 0.5);
  return Math.max(0, Math.round(100 - penalty));
}

/**
 * Packs bubbles into a round cloud: largest first, each in the nearest free spot to the centre, with a cluster's other
 * wallets placed next to it. Bubble area follows share. Deterministic: the same holders always draw the same map.
 */
export function packBubbles(rows: { a: string; bps: number; c?: string }[]): { a: string; bps: number; x: number; y: number; r: number; c?: string }[] {
  const sorted = [...rows].sort((p, q) => q.bps - p.bps || (p.a < q.a ? -1 : 1));
  const placed: { a: string; bps: number; x: number; y: number; r: number; c?: string }[] = [];
  // Scaled to the total, so a cloud is the same size whatever the shares add up to.
  const total = Math.max(1, sorted.reduce((sum, row) => sum + row.bps, 0)); const radius = (bps: number) => Math.max(2.2, Math.sqrt(bps / total) * 100);
  let start = 0;
  const put = (row: typeof sorted[number], cx: number, cy: number, from: number) => {
    const r = radius(row.bps);
    for (let step = from; step < 60_000; step++) {
      const angle = step * 2.399963; const reach = 1.15 * Math.sqrt(step); const x = cx + Math.cos(angle) * reach; const y = cy + Math.sin(angle) * reach;
      if (placed.some((other) => Math.hypot(other.x - x, other.y - y) < other.r + r + 1.2)) continue;
      placed.push({ ...row, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, r: Math.round(r * 10) / 10 });
      return step;
    }
    return from;
  };
  const done = new Set<string>();
  for (const row of sorted) {
    if (done.has(row.a)) continue;
    done.add(row.a); const step = put(row, 0, 0, start); start = Math.floor(step * 0.8);
    if (!row.c) continue;
    const anchor = placed[placed.length - 1];
    for (const mate of sorted) if (mate.c === row.c && !done.has(mate.a)) { done.add(mate.a); put(mate, anchor.x, anchor.y, 0); }
  }
  return placed;
}

export function distributionFrom(evidence: TokenEvidence): DistributionResult {
  const { ledger, checkpoint } = evidence; const coverage: string[] = [];
  const point = { block: checkpoint.block, hash: checkpoint.hash, settlement: checkpoint.basis === "posted" ? "posted" : "sequenced-only" };
  const base = { rule: RULES.distribution, checkpoint: point, excluded: [], topHolders: [], flags: [], coverage };
  if (ledger.status !== "complete" || !ledger.supply) return { ...base, status: "insufficient", reason: ledger.reason ?? "The holder ledger is incomplete." };
  const supply = BigInt(ledger.supply);
  if (supply <= BigInt(0)) return { ...base, status: "insufficient", reason: "Total supply is zero." };
  if (ledger.source === "indexed-verified") {
    coverage.push(`Holder addresses come from ${ledger.indexSource ?? "an Elysium token index"} because full transfer replay was unavailable (${ledger.fallbackNote ?? "RPC log limit"}); balances were verified directly on chain at block ${checkpoint.block} via Multicall3.`);
  } else {
    coverage.push(`Every Transfer log from block 0 to ${checkpoint.block} (${ledger.transfers.toLocaleString("en-US")} transfers) replayed and reconciled with totalSupply(); ${ledger.balanceChecks.verified} top balances re-read with balanceOf() at that block.`);
  }
  coverage.push(checkpoint.basis === "posted" ? checkpoint.detail : `${checkpoint.detail} A re-sequence could change recent transfers.`);
  // Known infrastructure beyond the kept rows (a burn address ranked 26th) is still not circulating.
  const kept = new Set(ledger.holders.map((item) => item.address));
  const infra = [...ledger.holders.filter((item) => item.infrastructure), ...(ledger.mapped ?? []).filter((item) => item.infrastructure && !kept.has(item.address)).map((item) => ({ address: item.address, balance: item.balance.toString(), label: knownLabel(item.address), infrastructure: true }))];
  const excludedBalance = infra.reduce((sum, item) => sum + BigInt(item.balance), BigInt(0));
  const circulating = supply - excludedBalance;
  if (circulating <= BigInt(0)) return { ...base, status: "insufficient", reason: "Known infrastructure holds the whole supply, so there is no circulating share to measure.", coverage };
  const share = (balance: string) => Number(BigInt(balance) * BigInt(10_000) / circulating);
  const people = ledger.holders.filter((item) => !item.infrastructure);
  const creator = (evidence.launch?.creator ?? evidence.deployer?.address)?.toLowerCase() ?? null; const mintBlock = ledger.firstMint ? BigInt(ledger.firstMint.block) : null;
  const isEarly = (item: typeof people[number]) => Boolean(mintBlock !== null && item.firstBlock && BigInt(item.firstBlock) - mintBlock <= BigInt(EARLY_BLOCKS));
  const links = evidence.links; const funded = new Map((links?.funding ?? []).map((item) => [item.wallet, item]));
  const topHolders = people.slice(0, 20).map((item) => ({ address: item.address, shareBps: share(item.balance), ...(item.label ? { label: item.label } : item.address === creator ? { label: "Deployer" } : {}), ...(isEarly(item) ? { early: true } : {}), ...(creator && item.address !== creator && item.senders?.includes(creator) ? { fromDeployer: true } : {}), ...(item.address === creator ? { deployer: true } : {}), ...(links?.clusters.find((group) => group.members.includes(item.address)) ? { cluster: links.clusters.find((group) => group.members.includes(item.address))!.id } : {}), ...(funded.get(item.address) ? { funder: funded.get(item.address)!.funder, ...(funded.get(item.address)!.service ? { funderService: true } : {}), ...(creator && funded.get(item.address)!.funder === creator ? { fundedByDeployer: true } : {}) } : {}) }));
  const sum = (list: typeof people, of: bigint) => Number(list.reduce((total, item) => total + BigInt(item.balance), BigInt(0)) * BigInt(10_000) / of);
  const concentration = [1, 5, 10, 20].map((top) => ({ top, circulatingBps: sum(people.slice(0, top), circulating), supplyBps: sum(people.slice(0, top), supply) }));
  const topTenBps = topHolders.slice(0, 10).reduce((total, item) => total + item.shareBps, 0);
  const largestBps = topHolders[0]?.shareBps ?? 0;
  const mint = ledger.firstMint && !ledger.holders.find((item) => item.address === ledger.firstMint!.to)?.infrastructure ? ledger.firstMint : null;
  const mintRow = mint ? people.find((item) => item.address === mint.to) : undefined;
  const mintBps = mintRow ? share(mintRow.balance) : mint ? 0 : null;
  const flags: DistributionResult["flags"] = [];
  if (largestBps >= FLAG_THRESHOLDS.largestBps) flags.push({ id: "largest-holder", text: `The largest non-infrastructure holder (${short(topHolders[0].address)}${topHolders[0].label ? `, ${topHolders[0].label.toLowerCase()}` : ""}) holds ${pct(largestBps)} of circulating supply.`, threshold: `≥ ${pct(FLAG_THRESHOLDS.largestBps)}` });
  if (topTenBps >= FLAG_THRESHOLDS.topTenBps) flags.push({ id: "top-ten", text: `The top 10 non-infrastructure holders hold ${pct(topTenBps)} of circulating supply.`, threshold: `≥ ${pct(FLAG_THRESHOLDS.topTenBps)}` });
  if (mint && mintBps !== null && mintBps >= FLAG_THRESHOLDS.firstMintBps) flags.push({ id: "first-mint", text: `The first mint's recipient ${short(mint.to)} still holds ${pct(mintBps)}.`, threshold: `≥ ${pct(FLAG_THRESHOLDS.firstMintBps)}` });
  coverage.push("Holders that are contracts but not identified (for example a multisig or a vault) count as holders and are labelled.");
  coverage.push(ledger.source === "indexed-verified"
    ? "Top indexed holder balances (up to 100) were re-read on chain via Multicall3 at the checkpoint; wallets outside that index are not included."
    : `Rows past the ${LEDGER_LIMITS.topChecked} largest balances come from the replay and were not read again with balanceOf(). Labels cover known contracts and the launching wallet only: an unlabelled wallet is simply not tagged, and being early or funded by the deployer shows timing, not intent.`);
  coverage.push(links ? `First HYPE funding was traced for ${links.traced} of ${links.tracedOf} of the largest wallets by searching their balance history. A wallet funded through a contract call, or holding no HYPE now, stays untraced, and funders with over 1,000 transactions count as services and link nobody.` : "First HYPE funding was not traced in this check, so shared funders are not evaluated.");
  const excluded = infra.map((item) => ({ address: item.address, label: item.label ?? "Infrastructure", shareBps: Number(BigInt(item.balance) * BigInt(10_000) / supply) }));
  return {
    ...base, status: flags.length ? "flags" : "clear", reason: flags.length ? `${flags.length} listed flag${flags.length > 1 ? "s" : ""} fired at block ${checkpoint.block}.` : `No listed flag fired at block ${checkpoint.block}. This is not a statement that the token is fair or safe.`,
    holderCount: ledger.holderCount, denominator: circulating.toString(), denominatorLabel: "total supply minus balances held by known infrastructure",
    excluded, topHolders, topTenBps, largestBps, creatorBps: mintBps, flags, coverage, concentration,
    ...(links ? { links: { rule: LINKS_RULE, traced: links.traced, tracedOf: links.tracedOf, clusters: links.clusters.map((group) => ({ id: group.id, members: group.members, circulatingBps: Number(group.balance * BigInt(10_000) / circulating), supplyBps: Number(group.balance * BigInt(10_000) / supply), reasons: group.reasons })), edges: links.edges.filter((edge) => links.clusters.some((group) => group.members.includes(edge.a) && group.members.includes(edge.b))).slice(0, 150).map((edge) => ({ a: edge.a, b: edge.b, reason: edge.reason, tx: edge.tx })) } } : {}),
    ...(ledger.mapped?.length ? { map: packBubbles(ledger.mapped.filter((item) => !item.infrastructure).map((item) => { const group = links?.clusters.find((row) => row.members.includes(item.address)); return { a: item.address, bps: Number(item.balance * BigInt(10_000) / supply), ...(group ? { c: group.id } : {}) }; })) } : {}),
    ...(links?.bundle ? { bundle: { windowBlocks: links.bundle.windowBlocks, buyers: links.bundle.buyers, boughtBps: Number(links.bundle.bought * BigInt(10_000) / supply), heldBps: Number(links.bundle.held * BigInt(10_000) / supply), sameBlock: links.bundle.sameBlock, sharedFunders: links.bundle.sharedFunders.length } } : {}),
    fairness: fairnessScore(largestBps, topTenBps, people.slice(0, 20).filter(isEarly).reduce((total, item) => total + share(item.balance), 0)),
  };
}

export function controlsFrom(evidence: TokenEvidence): ControlsResult {
  const c = evidence.controls; const missing: string[] = [];
  const owner = !c.ownerReadable ? "no owner() getter answered" : c.owner === ZERO ? "zero address (owner() renounced)" : short(c.owner!);
  const implementation = c.proxyKind === "eip1167" ? `EIP-1167 minimal proxy → ${short(c.implementation!)}` : c.proxyKind === "eip1967" ? `EIP-1967 proxy → ${short(c.implementation!)}` : "not an EIP-1967 or EIP-1167 proxy";
  const admin = c.admin ? short(c.admin) : "none in the EIP-1967 admin slot";
  missing.push("Diamond, beacon, and custom delegatecall proxies are not resolved.");
  if (c.delegatecall && !c.proxyKind) missing.push("The code contains DELEGATECALL without a recognised proxy pattern: code it calls was not read.");
  const groups = new Map<string, string[]>();
  for (const item of c.selectors) groups.set(item.effect, [...(groups.get(item.effect) ?? []), item.signature]);
  const powers = [...groups].map(([effect, list]) => `${EFFECT_LABELS[effect as keyof typeof EFFECT_LABELS]}: ${list.slice(0, 3).join(", ")}${list.length > 3 ? ` +${list.length - 3}` : ""}`);
  if (powers.length) missing.push("A matching selector does not prove the function is callable or who may call it.");
  if (!c.scanned) missing.push("The implementation's code could not be read, so its functions were not inventoried.");
  missing.push("No buy or sell simulation in this version: whether a sale goes through is not shown. Never read anything here as honeypot-free.");
  const pools = evidence.ledger.holders.filter((item) => item.label === "Liquidity pool" || /pool manager/i.test(item.label ?? ""));
  const supply = evidence.ledger.supply ? BigInt(evidence.ledger.supply) : null;
  const liquidity = pools.map((item) => `${item.label} ${short(item.address)} holds ${supply ? pct(Number(BigInt(item.balance) * BigInt(10_000) / supply)) : "?"} of supply`);
  if (!liquidity.length) missing.push("No liquidity pool was identified among the largest holders.");
  missing.push("Liquidity locks are not assessed.");
  const launch = [...new Set(evidence.ledger.holders.filter((item) => item.infrastructure && /launch|locker/i.test(item.label ?? "")).map((item) => `${item.label} holds tokens`))];
  if (evidence.ledger.firstMint) launch.push(`First mint at block ${evidence.ledger.firstMint.block} to ${short(evidence.ledger.firstMint.to)}`);
  return { owner, admin, implementation, source: `Code SHA-256 ${c.codeHash?.slice(0, 18) ?? "?"}…, ${c.codeBytes.toLocaleString("en-US")} bytes (source not verified)`, powers, sale: "not simulated in this version", liquidity, launch, market: [], missing };
}

/** The raw signals for the report's evidence panel. They restate what was read; they do not change any verdict. */
export function onchainSignals(evidence: TokenEvidence): OnChainSignal[] {
  const c = evidence.controls; const block = evidence.checkpoint.block; const at = `at block ${block}`;
  const has = (effect: string) => c.selectors.filter((item) => item.effect === effect).map((item) => item.signature);
  const inCode = (id: string, label: string, effect: string, none: string): OnChainSignal => {
    const list = has(effect); const unread = !c.scanned;
    return { id, label, value: list.length ? `Present: ${list.slice(0, 3).join(", ")}` : unread ? "Could not be read" : none, tone: list.length ? "attention" : unread ? "unknown" : "ok", source: "Function selectors in the contract's bytecode. A match does not prove who may call it." };
  };
  const out: OnChainSignal[] = [];
  const when = evidence.mintedAt ? new Date(evidence.mintedAt * 1000) : null; const observed = Date.parse(evidence.observedAt);
  const days = when ? (observed - when.getTime()) / 86_400_000 : null;
  out.push({ id: "age", label: "Contract age", value: when && days !== null ? `${days < 1 ? `${Math.max(0, Math.round(days * 24))} hours` : `${Math.round(days)} days`} at this check (first mint ${when.toISOString().slice(0, 16).replace("T", " ")} UTC)` : evidence.ledger.firstMint ? `First mint at block ${evidence.ledger.firstMint.block}; its time could not be read` : "Could not be read", tone: when ? "neutral" : "unknown", source: "The block of the first mint in the Transfer logs." });
  const d = evidence.deployer;
  out.push({ id: "deployer", label: "Deployer activity", value: d ? `${short(d.address)}: ${d.transactions === null ? "transaction count could not be read" : `${d.transactions.toLocaleString("en-US")} transactions ${at}`}` : "No launching wallet was identified", tone: d?.transactions !== null && d ? "neutral" : "unknown", source: "The sender of the launch transaction, and eth_getTransactionCount." });
  out.push({ id: "ownership", label: "Ownership", value: !c.ownerReadable ? "No owner() getter answered" : c.owner === ZERO ? "Renounced: owner() is the zero address" : `Not renounced: owner() is ${short(c.owner!)}`, tone: !c.ownerReadable ? "unknown" : c.owner === ZERO ? "ok" : "attention", source: `owner() ${at}.` });
  out.push({ id: "proxy", label: "Upgradeable", value: c.proxyKind ? `Yes: ${c.proxyKind.toUpperCase()} proxy${c.admin ? ` with admin ${short(c.admin)}` : ""}` : "Not a recognised proxy", tone: c.proxyKind ? "attention" : "neutral", source: `EIP-1967 slots and bytecode ${at}. Diamond, beacon and custom proxies are not resolved.` });
  out.push({ ...inCode("pause", "Pause functions", "pause", "None of the listed functions"), ...(c.paused ? { value: "Paused right now", tone: "attention" as const } : {}) });
  out.push(inCode("blacklist", "Blacklist or trading limits", "restriction", "None of the listed functions"));
  out.push(inCode("mint", "Mint functions", "supply", "None of the listed functions"));
  out.push(inCode("fee", "Fee settings", "fee", "None of the listed functions"));
  const supply = evidence.ledger.supply ? BigInt(evidence.ledger.supply) : null; const shareOf = (balance: string) => supply && supply > BigInt(0) ? pct(Number(BigInt(balance) * BigInt(10_000) / supply)) : "?";
  const lockers = evidence.ledger.holders.filter((item) => /locker/i.test(item.label ?? "")); const pools = evidence.ledger.holders.filter((item) => item.label === "Liquidity pool" || /pool manager/i.test(item.label ?? ""));
  out.push({ id: "liquidity", label: "Liquidity", value: pools.length ? pools.slice(0, 2).map((item) => `${item.label} ${short(item.address)} holds ${shareOf(item.balance)} of supply`).join("; ") : evidence.ledger.status === "complete" ? "No pool among the largest holders" : "Could not be read", tone: pools.length ? "neutral" : "unknown", source: "Largest holders that answer token0() and token1(), or known pool contracts." });
  out.push({ id: "lock", label: "Liquidity lock", value: lockers.length ? `${lockers[0].label} holds ${shareOf(lockers[0].balance)} of supply` : "Not detectable from what was read", tone: lockers.length ? "ok" : "unknown", source: "Known locker contracts among the largest holders. Lock terms inside a pool or launchpad are not read." });
  return out;
}

/** The contract assertions the narrative rules compare claims with, derived from the same evidence. */
export function chainFactsFrom(evidence: TokenEvidence): ChainFacts {
  const c = evidence.controls; const checks: Partial<Record<ChainCheckId, { status: ResultStatus; assessment: string }>> = {};
  const has = (effect: string) => c.selectors.filter((item) => item.effect === effect).map((item) => item.signature);
  const control = [...has("role"), ...has("upgrade")];
  if (!c.ownerReadable) checks.renounced = { status: "unverified", assessment: "owner() did not answer, so renouncement cannot be tested; roles or other admin paths may exist." };
  else if (c.owner !== ZERO) checks.renounced = { status: "finding", assessment: `owner() returns ${c.owner} at block ${evidence.checkpoint.block}.` };
  else if (c.admin || c.proxyKind === "eip1967") checks.renounced = { status: "finding", assessment: `owner() is the zero address, but the contract is a proxy${c.admin ? ` with admin ${c.admin}` : ""}, so its code can still change.` };
  else if (control.length) checks.renounced = { status: "unverified", assessment: `owner() is the zero address, but role or upgrade functions are in the code (${control.slice(0, 3).join(", ")}).` };
  else checks.renounced = { status: "verified", assessment: `owner() returns the zero address at block ${evidence.checkpoint.block}, with no proxy admin and no role or upgrade functions in the code. Other control paths are not ruled out.` };
  const mint = has("supply");
  checks["no-mint"] = mint.length ? { status: "finding", assessment: `Minting functions are in the code: ${mint.slice(0, 3).join(", ")}.` } : { status: "unverified", assessment: "No listed minting function was found; other code paths are not ruled out." };
  const fee = has("fee");
  checks["no-tax"] = fee.length ? { status: "unverified", assessment: `Fee settings exist in the code (${fee.slice(0, 2).join(", ")}); whether a fee is charged now was not simulated.` } : { status: "unverified", assessment: "No listed fee function was found; taxes are not simulated in this version." };
  checks["liquidity-locked"] = { status: "unsupported", assessment: "Liquidity locks are not assessed in this version." };
  return { address: evidence.address, chainId: evidence.chainId, block: evidence.checkpoint.block, checks, sale: null };
}
