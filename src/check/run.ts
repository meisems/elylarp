// One ElyLarp check, run on demand and streamed as it goes (rule elylarp-check-v1). Four steps, each a real piece of
// work that reports what it read: find the coin on Elysium, read its chain (holder ledger, controls, launch record)
// with the market beside it, read the story's sources (launch record, listing, website, X, Telegram), then weigh the
// claims. Nothing waits on a timer; a step that fails says so and the check goes on with what it has.

import { RULES } from "../brand.ts";
import { readTokenEvidence, locate as locateOnChain, type TokenEvidence } from "../chain/evidence.ts";
import { isMetadataUri, type LaunchRecord } from "../chain/launch.ts";
import { marketNow, tokenInfo, type MarketNow, type TokenInfo } from "../chain/gecko.ts";
import { sha256Hex } from "../lib/links.ts";
import { PRIMARY_NETWORK, type NetworkRecord } from "../lib/network.ts";
import type { Location } from "../lib/locate.ts";
import { isRecordUrl, narrativeSummary, NARRATIVE_DERIVATION, type CheckResult, type DistributionResult, type StoryDigest } from "./check-result.ts";
import { chainFactsFrom, controlsFrom, distributionFrom, onchainSignals } from "./distribution.ts";
import type { CheckInput } from "./input.ts";
import { assessNarrative, type ChainFacts } from "./narrative/assess.ts";
import { capturePage, NARRATIVE_LIMITS, readRepository, type CapturedPage, type CollectDeps, type RepoEvidence } from "./narrative/collect.ts";
import { readPage } from "./narrative/extract.ts";
import { detectLore } from "./narrative/lore.ts";
import { readTelegram, readX, type Read, type TgPage, type XProfile } from "./narrative/socials.ts";
import { networkGate, type GateResult } from "./network-gate.ts";

export type Phase = "resolve" | "chain" | "sources" | "verdict" | "investigate";
export const PHASES: { id: Phase; label: string }[] = [
  { id: "resolve", label: "Find the coin on Elysium" },
  { id: "chain", label: "Read its chain" },
  { id: "sources", label: "Read its story" },
  { id: "verdict", label: "Weigh the claims" },
  { id: "investigate", label: "Use the product" },
];
export type CheckEvent =
  | { t: "phase"; phase: Phase; state: "start" | "done" | "failed"; ms?: number }
  | { t: "log"; phase: Phase; text: string }
  | { t: "result"; id: string | null; listed: boolean; result: CheckResult }
  | { t: "error"; message: string };

export interface CheckDeps {
  fetcher?: typeof fetch;
  now?: () => number;
  network?: NetworkRecord;
  locate?: (address: string) => Promise<Location>;
  gate?: () => Promise<GateResult>;
  read?: (address: string) => Promise<TokenEvidence>;
  market?: (address: string) => Promise<MarketNow | null>;
  info?: (address: string) => Promise<TokenInfo | null>;
  collect?: CollectDeps;
}

const SOURCES_BUDGET_MS = 12_000;
const within = <T>(work: Promise<T>, ms: number, fallback: T): Promise<T> => { let timer: ReturnType<typeof setTimeout> | undefined; return Promise.race([work.finally(() => clearTimeout(timer)), new Promise<T>((resolve) => { timer = setTimeout(() => resolve(fallback), Math.max(0, ms)); })]); };
const units = (raw: string, decimals: number) => { const big = BigInt(raw); return big < BigInt(Number.MAX_SAFE_INTEGER) ? Number(big) / 10 ** decimals : Number(big / BigInt(10) ** BigInt(Math.max(0, decimals - 6))) / 10 ** Math.min(6, decimals); };
const usd = (value: number) => value >= 1 ? `$${Math.round(value).toLocaleString("en-US")}` : `$${value.toPrecision(3)}`;
const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

/** Runs one check, calling `emit` as each step starts, logs and ends. Resolves with the finished result. */
export async function runCheck(input: CheckInput, deps: CheckDeps, emit: (event: CheckEvent) => void): Promise<CheckResult> {
  const fetcher = deps.fetcher ?? ((i: RequestInfo | URL, init?: RequestInit) => fetch(i, init));
  const clock = deps.now ?? Date.now; const started = clock();
  const log: { at: number; text: string }[] = []; const notes: string[] = [];
  const say = (phase: Phase, text: string) => { log.push({ at: clock(), text }); emit({ t: "log", phase, text }); };
  const step = async <T>(phase: Phase, work: () => Promise<T>): Promise<T> => {
    const at = clock(); emit({ t: "phase", phase, state: "start" });
    try { const value = await work(); emit({ t: "phase", phase, state: "done", ms: clock() - at }); return value; }
    catch (error) { emit({ t: "phase", phase, state: "failed", ms: clock() - at }); throw error; }
  };
  const network = deps.network ?? PRIMARY_NETWORK;

  // 1. Find the coin: contract code on chain 99901, and the reader's identity (chain ID + pinned genesis).
  const resolved = await step("resolve", async () => {
    const [where, gate] = await Promise.all([
      (deps.locate ?? ((a: string) => locateOnChain(a, { fetcher, networks: [network] })))(input.address),
      (deps.gate ?? (() => networkGate(network, fetcher)))(),
    ]);
    const here = where.chains.find((item) => item.chainId === network.chainId);
    const contract = here?.status === "contract" ? true : here?.status === "no-code" ? false : null;
    const target = { address: input.address, name: here?.status === "contract" ? here.name : null, symbol: here?.status === "contract" ? here.symbol?.replace(/^\$+/, "") ?? null : null, contract };
    const networkInfo = { id: network.id, name: network.name, chainId: network.chainId!, standing: network.standing, status: network.status, validated: gate.validated, detail: gate.detail };
    if (contract === true) say("resolve", `Contract ${target.symbol ? `$${target.symbol}` : "found"}${target.name ? ` (${target.name})` : ""} on ${network.name}, chain ${network.chainId}.`);
    else if (contract === false) say("resolve", "No contract code at this address on Elysium: a wallet, or not deployed here.");
    else say("resolve", "The Elysium readers did not answer, so the address could not be looked up.");
    say("resolve", gate.validated ? `Reader identity confirmed: ${gate.detail}` : `Reader identity NOT confirmed: ${gate.detail}`);
    return { target, network: networkInfo, unread: contract === null };
  });

  // 2. The chain: holder ledger, controls and launch record at one checkpoint, with GeckoTerminal's market beside it.
  type ChainDigest = { status: "ok" | "skipped" | "failed"; reason?: string; evidence?: TokenEvidence; market: CheckResult["market"] };
  const chain: ChainDigest = await step("chain", async () => {
    if (resolved.unread) return { status: "failed" as const, reason: "The Elysium readers did not answer, so this coin was not read. Try again in a minute.", market: { status: "not-run" as const, reason: "The coin was not found." } };
    if (!resolved.target.contract) return { status: "skipped" as const, reason: "There is no contract at this address on Elysium.", market: { status: "not-run" as const, reason: "No contract." } };
    if (!resolved.network.validated) return { status: "skipped" as const, reason: `The reader's network identity was not confirmed: ${resolved.network.detail}`, market: { status: "not-run" as const, reason: "Chain not read." } };
    const [evidence, market] = await Promise.all([
      (deps.read ?? ((a: string) => readTokenEvidence(network, a, { fetcher, now: clock })))(input.address).catch((error: Error) => error),
      (deps.market ?? ((a: string) => marketNow(a, fetcher)))(input.address).then(
        (value): CheckResult["market"] => value ? { status: "ok", value } : { status: "none", reason: "GeckoTerminal lists no pool for this coin." },
        (error: Error): CheckResult["market"] => ({ status: "failed", reason: error.message.slice(0, 120) })),
    ]);
    if (evidence instanceof Error) { say("chain", `The chain read failed: ${evidence.message.slice(0, 140)}`); return { status: "failed" as const, reason: `The chain read failed: ${evidence.message.slice(0, 140)}`, market }; }
    const l = evidence.ledger; const c = evidence.controls;
    say("chain", `Checkpoint block ${Number(evidence.checkpoint.block).toLocaleString("en-US")}: ${evidence.checkpoint.detail}`);
    say("chain", l.status === "complete"
      ? (l.source === "indexed-verified"
        ? `Holders (${l.indexSource ?? "Elysium index"} + verified on chain via Multicall3): ${l.holderCount.toLocaleString("en-US")} holders; ${l.balanceChecks.verified} top balances matched at block ${evidence.checkpoint.block}.`
        : `Replayed ${l.transfers.toLocaleString("en-US")} transfers from block 0: ${l.holderCount.toLocaleString("en-US")} holders; balances sum to totalSupply(); ${l.balanceChecks.verified}/${l.balanceChecks.attempted} top balances match balanceOf().`)
      : `Holder ledger incomplete after ${l.transfers.toLocaleString("en-US")} transfers: ${l.reason}`);
    say("chain", `Controls: owner ${c.ownerReadable ? (c.owner === "0x0000000000000000000000000000000000000000" ? "renounced (zero address)" : c.owner) : "has no owner() getter"}; ${c.proxyKind ? `${c.proxyKind.toUpperCase()} proxy` : "not a proxy"}; ${c.selectors.length ? `${c.selectors.length} administrative function(s) in the code` : "no listed administrative functions in the code"}.`);
    say("chain", evidence.launch ? `Launch record found (tx ${evidence.launch.tx.slice(0, 10)}…${evidence.launch.venue ? `, ${evidence.launch.venue}` : ""}): the creator's metadata on chain${evidence.launch.description ? ", with a description" : ""}${evidence.launch.website ? `, website ${host(evidence.launch.website)}` : ""}.` : l.firstMint?.tx ? "Launch record: the first-mint transaction carries no project metadata." : "Launch record: not read (the first mint was not found).");
    if (market.status === "ok" && market.value) {
      const v = market.value;
      // Market cap from the supply read on chain at the checkpoint, never from the listing's own figure.
      if (v.priceUsd !== null && evidence.identity.totalSupply && evidence.identity.decimals !== null) v.fdvUsd = v.priceUsd * units(evidence.identity.totalSupply, evidence.identity.decimals);
      say("chain", `Market (${v.source}): ${v.priceUsd !== null ? usd(v.priceUsd) : "no price"}${v.fdvUsd !== null ? `, fully diluted ${usd(v.fdvUsd)}` : ""}${v.liquidityUsd !== null ? `, liquidity ${usd(v.liquidityUsd)}` : v.volume24Usd !== null ? `, 24h vol ${usd(v.volume24Usd)}` : ""}${v.change.h24 !== null ? `, 24h ${v.change.h24 >= 0 ? "+" : ""}${(v.change.h24 * 100).toFixed(1)}%` : ""}.`);
    } else say("chain", `Market: ${market.reason}`);
    say("chain", `${evidence.requests} chain requests.`);
    return { status: "ok" as const, evidence, market };
  });
  const evidence = chain.evidence ?? null; const launch: LaunchRecord | null = evidence?.launch ?? null;

  // 3. The story's sources: the launch record, GeckoTerminal's listing, the website, X and Telegram.
  const sources = await step("sources", async () => {
    const until = clock() + SOURCES_BUDGET_MS; const left = () => until - clock();
    const urls = [...input.urls]; const pages: CapturedPage[] = [];
    const info = resolved.target.contract ? await within((deps.info ?? ((a: string) => tokenInfo(a, fetcher)))(input.address).catch(() => null), 5_000, null) : null;
    const record = async (url: string, title: string, text: string) => {
      const bytes = new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;
      pages.push({ record: { url, kind: "page", status: "captured", httpStatus: 200, sha256: await sha256Hex(bytes), capturedAt: new Date(clock()).toISOString(), bytes: bytes.length, title }, reading: { ...readPage(text, "text/plain"), text: "" }, previous: null });
    };
    if (launch?.description && launch.explorer) { await record(launch.explorer, `Launch record on chain${launch.venue ? ` (${launch.venue})` : ""}: the creator's description`, launch.raw || launch.description); say("sources", "Read the creator's description from the token's launch transaction on chain."); }
    const listingVenue = info?.url.includes("agoradex.app") ? "AgoraDEX" : info?.url.includes("montramarkets.xyz") ? "Montra" : "GeckoTerminal";
    if (info?.description) { await record(info.url, `${listingVenue} token info: the coin's listed description`, info.description); say("sources", `Read the coin's description as listed on ${listingVenue} (submitted for the coin; not checked by ElyLarp).`); }
    const add = (url: string | null | undefined, from: string) => { if (!urls.length && url && !isMetadataUri(url) && /^https:\/\//i.test(url)) { urls.push(url); notes.push(`The website ${url} comes from ${from}, not from the request.`); } };
    add(launch?.website, `the creator's launch record on chain (tx ${launch?.tx ?? ""})`);
    add(info?.websites[0], `the coin's ${listingVenue} listing`);
    const xLink = launch?.x ?? info?.x ?? null; const tgLink = launch?.telegram ?? info?.telegram ?? null;
    const socials = within(Promise.all([readX(xLink, fetcher), readTelegram(tgLink, fetcher)]).catch((): [null, null] => [null, null]), Math.min(7_500, left()), [null, null] as [Read<XProfile> | null, Read<TgPage> | null]);
    if (!urls.length) {
      const [profile] = await socials; const site = profile?.status === "ok" ? profile.value.website : null;
      const https = site ? (/^https?:\/\//i.test(site) ? site : `https://${site}`).replace(/^http:/i, "https:") : null;
      if (https && !/^https:\/\/(www\.)?(x|twitter)\.com\b/i.test(https)) add(https, "the coin's X profile");
    }
    const late = (url: string): CapturedPage => ({ record: { url, kind: "page", status: "failed", capturedAt: new Date(clock()).toISOString(), error: "The page did not finish loading in time." }, reading: null, previous: null });
    const collect = deps.collect ?? { fetcher };
    const captured = await Promise.all(urls.slice(0, NARRATIVE_LIMITS.pages).filter((url) => !/^https:\/\/github\.com\//i.test(url)).map((url) => within(capturePage(url, collect).catch(() => late(url)), left() - 3_000, late(url))));
    for (const page of captured) {
      pages.push({ ...page, reading: page.reading ? { ...page.reading, text: "" } : null });
      say("sources", page.record.status === "captured" ? `Read ${host(page.record.url)} (HTTP ${page.record.httpStatus}): ${page.reading?.statements.length ?? 0} statements.` : `Could not read ${host(page.record.url)}: ${page.record.error ?? page.record.status}`);
    }
    const [x, telegram] = await socials;
    if (x) say("sources", x.status === "ok" ? `Read the X profile @${x.value.handle}${x.value.followers !== null ? ` (${x.value.followers.toLocaleString("en-US")} followers)` : ""}.` : x.status === "missing" ? "The linked X account does not exist." : `The X profile could not be read: ${x.reason}`);
    if (telegram) say("sources", telegram.status === "ok" ? `Read the Telegram page t.me/${telegram.value.name}${telegram.value.members ? ` (${telegram.value.members})` : ""}.` : telegram.status === "missing" ? "The linked Telegram name is not taken by anyone." : `The Telegram page could not be read: ${telegram.reason}`);
    const repoUrls = [...new Set([...urls.filter((url) => /^https:\/\/github\.com\/[^/]+\/[^/]+\/?$/i.test(url)), ...pages.flatMap((page) => page.reading?.repositories ?? [])])].slice(0, NARRATIVE_LIMITS.repositories);
    const unreadRepo = (url: string): RepoEvidence => ({ url, status: "unavailable", capturedAt: new Date(clock()).toISOString(), detail: "GitHub did not answer in time." });
    const repos = await Promise.all(repoUrls.map((url) => within(readRepository(url, collect).catch(() => unreadRepo(url)), Math.max(1_000, left()), unreadRepo(url))));
    for (const repo of repos) say("sources", `Repository ${repo.url.replace("https://github.com/", "")}: ${repo.detail}`);
    if (!pages.length && !x && !telegram) say("sources", "No website, description or account is published for this coin anywhere ElyLarp reads.");
    return { pages, repos, x, telegram, info };
  });

  // 4. Weigh the claims and compose the report.
  const result = await step("verdict", async () => {
    const distribution: DistributionResult = evidence ? distributionFrom(evidence) : { status: resolved.target.contract === false ? "not-run" : "insufficient", rule: RULES.distribution, reason: chain.reason ?? "Holder checks were not run.", excluded: [], topHolders: [], flags: [], coverage: [] };
    const facts: ChainFacts | null = evidence ? chainFactsFrom(evidence) : null;
    const site = sources.pages.find((page) => page.reading?.pitch && !isRecordUrl(page.record.url));
    const story: StoryDigest = {
      site: site ? { url: site.record.url, text: site.reading!.pitch!.slice(0, 400) } : null,
      launch: launch ? { text: launch.description?.slice(0, 400) ?? null, url: launch.explorer, tx: launch.tx, venue: launch.venue, website: launch.website, x: launch.x, telegram: launch.telegram, creator: launch.creator } : null,
      x: sources.x?.status === "ok" ? sources.x.value : null,
      telegram: sources.telegram?.status === "ok" ? sources.telegram.value : null,
      listing: sources.info?.description ? { venue: sources.info.url.includes("agoradex.app") ? "AgoraDEX" : sources.info.url.includes("montramarkets.xyz") ? "Montra" : "GeckoTerminal", url: sources.info.url, description: sources.info.description.slice(0, 600), buybackBps: null, creatorShareBps: null, buyback: null } : null,
    };
    const identity = { name: evidence?.identity.name ?? resolved.target.name, symbol: evidence?.identity.symbol?.replace(/^\$+/, "") ?? resolved.target.symbol };
    const lore = detectLore([{ text: story.launch?.text ?? null, basis: "launch" }, { text: story.site?.text ?? null, basis: "site" }, { text: story.listing?.description ?? null, basis: "listing" }, { text: story.x?.bio ?? null, basis: "x" }, { text: story.telegram?.description ?? null, basis: "telegram" }], identity.name);
    story.lore = lore;
    const creator = launch?.creator?.toLowerCase() ?? null;
    const ledger = distribution.checkpoint && (distribution.status === "clear" || distribution.status === "flags") ? {
      block: distribution.checkpoint.block, creator,
      burnBps: distribution.excluded.filter((item) => item.label === "Burn address").reduce((sum, item) => sum + item.shareBps, 0),
      creatorBps: creator ? distribution.topHolders.find((item) => item.address.toLowerCase() === creator)?.shareBps ?? null : null,
      creatorBelowBps: distribution.topHolders.at(-1)?.shareBps ?? null,
    } : null;
    const { claims, findings } = assessNarrative({ pages: sources.pages, repositories: sources.repos, target: resolved.target.contract ? input.address : null, chain: facts, submitted: input.claim, lore, ledger, socials: { x: sources.x, telegram: sources.telegram, website: launch?.website ?? null, websites: [story.site?.url, ...sources.pages.map((page) => page.record.finalUrl ?? page.record.url)], identity }, launchpad: null });
    const summary = narrativeSummary(claims);
    const material = claims.filter((item) => item.material);
    say("verdict", `Weighed ${material.length} material claim(s): ${material.filter((item) => item.status === "supported").length} backed, ${material.filter((item) => item.status === "partly-supported").length} partly, ${material.filter((item) => item.status === "unverified").length} only said, ${material.filter((item) => item.status === "contradicted").length} contradicted.`);
    const missing: string[] = [];
    for (const page of sources.pages) if (page.record.status !== "captured") missing.push(`${host(page.record.url)}: ${page.record.error ?? page.record.status}`);
    for (const repo of sources.repos) if (repo.status === "unavailable") missing.push(`${repo.url}: ${repo.detail}`);
    if (!sources.pages.length) missing.push("No website or description was found, so the story was not checked against a page.");
    if (chain.status === "failed") missing.push(`Chain: ${chain.reason ?? "not read"}`);
    missing.push("Products are not run in a browser, and X posts are not read beyond the profile.");
    const allFindings = [
      ...findings.filter((item) => item.tone === "attention"),
      ...claims.filter((item) => item.material && item.status === "contradicted").map((item) => ({ tone: "attention" as const, text: `Contradicted: ${item.conclusion}`, ref: item.evidence[0] })),
      ...(distribution.flags ?? []).map((flag) => ({ tone: "attention" as const, text: flag.text })),
      ...claims.filter((item) => item.material && item.status === "supported").slice(0, 1).map((item) => ({ tone: "reassurance" as const, text: `Supported: ${item.conclusion}`, ref: item.evidence[0] })),
      ...findings.filter((item) => item.tone !== "attention"),
    ];
    const partial = chain.status === "failed" || sources.pages.some((page) => page.record.status !== "captured");
    const now = clock();
    return {
      rule: RULES.check, kind: input.claim ? "claim" as const : "token" as const, demo: false, network: resolved.network,
      target: { ...resolved.target, name: identity.name, symbol: identity.symbol },
      observedAt: new Date(now).toISOString(),
      narrative: { status: summary.status, derivation: NARRATIVE_DERIVATION, claims, unchecked: summary.unchecked, sources: [...sources.pages.map((page) => page.record), ...sources.repos.map((repo) => ({ url: repo.url, kind: "repository" as const, status: repo.status === "unavailable" ? "failed" as const : "captured" as const, capturedAt: repo.capturedAt, error: repo.status === "public" ? undefined : repo.detail }))] },
      distribution, controls: evidence ? controlsFrom(evidence) : null, onchain: evidence ? onchainSignals(evidence) : null, deployerLaunches: null,
      market: chain.market, story,
      log: log.map((item) => ({ at: new Date(item.at).toISOString(), text: item.text })),
      durationMs: now - started,
      findings: allFindings.slice(0, 8), missing, notes, state: partial ? "partial" as const : "complete" as const,
      dev: launch?.creator?.toLowerCase() ?? null,
    } satisfies CheckResult;
  });
  return result;
}
