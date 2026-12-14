// Rule narrative-v1: each material claim gets one label from a reproducible check, or stays Unverified. Checks used:
// the page names (or does not name) the checked contract; working versus planned wording on the project's own pages;
// a linked public repository exists (code being public never shows the product works); narrow contract assertions
// (renounced, no mint) against owner(), proxy slots, and the code's functions at the checkpoint; and
// what changed on a page since ElyLarp first captured it. Partnerships, audits, and team identity have no check here.

import { RULES } from "../../brand.ts";
import { isRecordUrl, type ChainCheckId, type ClaimRecord, type ClaimStatus, type Finding, type ResultStatus, type StatementKind } from "../check-result.ts";
import type { CapturedPage, RepoEvidence } from "./collect.ts";
import { classify, type Statement } from "./extract.ts";
import { addressesIn } from "../input.ts";
import type { Lore } from "./lore.ts";
import { bioFacts, xSentence, type Read, type TgPage, type XProfile } from "./socials.ts";

export interface ChainFacts {
  address: string; chainId: number; block: string;
  checks: Partial<Record<ChainCheckId, { status: ResultStatus; assessment: string }>>;
  sale?: { verdict?: string; transferTaxBps: number | null; buyExtraBps: number | null; sellExtraBps: number | null } | null;
}
export interface AssessInput {
  pages: CapturedPage[]; repositories: RepoEvidence[]; target: string | null; chain: ChainFacts | null;
  submitted: string | null;
  /** The story read from the creator's words, and what the holder ledger shows about burns and the creator wallet. */
  lore?: Lore | null;
  /** The X profile and Telegram page linked at launch (or by the listing), and the launch record's website. */
  socials?: { x?: Read<XProfile> | null; telegram?: Read<TgPage> | null; website?: string | null; websites?: (string | null | undefined)[]; identity?: { name: string | null; symbol: string | null } | null } | null;
  /** The coin's own launchpad listing: its fee split and whether it lists a buyback. */
  launchpad?: { venue: string; buybackBps: number | null; buyback: boolean | null } | null;
  ledger?: { block: string; burnBps: number; creatorBps: number | null; creatorBelowBps: number | null; creator: string | null } | null;
}

const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
const CONTRACT_CHECK: Partial<Record<StatementKind, ChainCheckId>> = { "ownership-renounced": "renounced", "zero-tax": "no-tax", "liquidity-locked": "liquidity-locked" };
const NO_CHECK: Partial<Record<StatementKind, string>> = {
  partnership: "A partnership needs the partner's own public record; ElyLarp does not contact or verify third parties.",
  audit: "An audit needs the report, the auditor's own listing, and a scope matching this deployed code; none is checked here.",
  "team-identity": "Identity claims (KYC, doxxed team) need the verifying party's own record. ElyLarp makes no identity findings.",
  "product-planned": "A plan or roadmap date cannot be checked until it is due.",
  other: "This rule version has no reproducible check for this kind of claim.",
};

export function assessNarrative(input: AssessInput): { claims: ClaimRecord[]; findings: Finding[] } {
  const claims: ClaimRecord[] = []; const findings: Finding[] = [];
  let n = 0;
  const push = (claim: Omit<ClaimRecord, "id" | "rule">) => { claims.push({ ...claim, id: `c${++n}`, rule: RULES.narrative }); };
  const captured = input.pages.filter((page) => page.reading);
  const refOf = (page: CapturedPage) => `${page.record.finalUrl ?? page.record.url}#sha256=${page.record.sha256}`;
  const pageAt = (page: CapturedPage) => ({ sourceUrl: page.record.finalUrl ?? page.record.url, sourceHash: page.record.sha256 ?? null, capturedAt: page.record.capturedAt });

  // 1. Does each page name the checked contract?
  for (const page of captured) {
    const named = page.reading!.addresses;
    if (!named.length) continue;
    const example = page.reading!.statements.find((item) => item.kind === "token-address");
    if (input.target) {
      const matches = named.includes(input.target);
      push({ origin: "project", kind: "token-address", text: example?.text ?? named.join(", "), ...pageAt(page), material: true, assessed: true,
        status: matches ? "supported" : "contradicted",
        check: `Searched the captured page text for ${input.target}.`,
        conclusion: matches ? `The page names the checked contract${named.length > 1 ? `, and also ${named.length - 1} other address${named.length > 2 ? "es" : ""}` : ""}.` : `The page names ${named.slice(0, 3).map(short).join(", ")}, not the checked contract ${short(input.target)}.`,
        limitation: "Naming an address on a page shows what the page says, not who controls the page or the contract.", evidence: [refOf(page)] });
      if (matches && named.length > 1) findings.push({ tone: "attention", text: `${new URL(page.record.url).hostname} names ${named.length} different contract addresses; only one is the checked token.`, ref: refOf(page) });
    } else {
      for (const address of named.slice(0, 3)) push({ origin: "project", kind: "token-address", text: page.reading!.statements.find((item) => item.value === address)?.text ?? address, ...pageAt(page), material: true, assessed: false, status: "unverified",
        check: "Not run: this check has no token target.", conclusion: `The page names ${short(address)} as a contract. Its holders and controls were not checked.`, limitation: "Run a token check on the address to read it on chain.", evidence: [refOf(page)] });
      if (named.length > 1) findings.push({ tone: "attention", text: `The page names ${named.length} different addresses; pick one to check rather than assuming which is the token.`, ref: refOf(page) });
    }
  }

  // 2. Working versus planned wording, per page.
  for (const page of captured) {
    const live = page.reading!.statements.filter((item) => item.kind === "product-live").slice(0, 2);
    const planned = page.reading!.statements.filter((item) => item.kind === "product-planned").slice(0, 2);
    for (const item of live) push({ origin: "project", kind: "product-live", text: item.text, ...pageAt(page), material: true, assessed: true, status: "partly-supported",
      check: `Captured ${page.record.finalUrl ?? page.record.url} (HTTP ${page.record.httpStatus}) and read its working-product wording.`,
      conclusion: "The page answers and describes the product as working. Whether the product itself works was not executed or tested.", limitation: "Script-rendered apps and features behind sign-in are not run in this version.", evidence: [refOf(page)] });
    for (const item of planned) push({ origin: "project", kind: "product-planned", text: item.text, ...pageAt(page), material: false, assessed: true, status: "unverified",
      check: "Classified as planned or roadmap wording.", conclusion: "Recorded as the project's own plan, not as a working feature.", limitation: NO_CHECK["product-planned"]!, evidence: [refOf(page)] });
  }

  // 3. Linked repositories and "open source" wording.
  const sayOpen = captured.flatMap((page) => page.reading!.statements.filter((item) => item.kind === "repository").map((item) => ({ page, item })));
  for (const repo of input.repositories) push(repoClaim("project", `Linked repository ${repo.url}`, repo, null));
  if (sayOpen.length && !input.repositories.length) {
    const { page, item } = sayOpen[0];
    push({ origin: "project", kind: "repository", text: item.text, ...pageAt(page), material: true, assessed: false, status: "unverified", check: "No github.com repository link was found on the captured pages.", conclusion: "The page says the code is open source but links no repository ElyLarp could read.", limitation: "Repositories on other hosts are not read in this version.", evidence: [refOf(page)] });
  }

  // 4. Contract assertions the pages make, and claims with no check in this version.
  for (const page of captured) for (const item of page.reading!.statements) {
    if (CONTRACT_CHECK[item.kind] || item.kind === "tax-rate") push(contractClaim("project", item, input.chain, { ...pageAt(page), evidence: [refOf(page)] }));
    else if (item.kind === "partnership" || item.kind === "audit" || item.kind === "team-identity") push({ origin: "project", kind: item.kind, text: item.text, ...pageAt(page), material: true, assessed: false, status: "unverified", check: "Not run.", conclusion: "Not assessed.", limitation: NO_CHECK[item.kind]!, evidence: [refOf(page)] });
  }

  // 0. The core pitch: what the project says it is. Always assessed, so a story is never left unread: the checks are
  // whether its own site answers, whether it names the checked contract, and whether it describes a working product or
  // only plans. A coin with no website and no description has no public story, which is itself the finding.
  claims.unshift({ ...pitchClaim(input, captured, refOf, pageAt), id: "c0", rule: RULES.narrative });
  if (claims[0].status === "unverified" && !captured.length) findings.push({ tone: "attention", text: claims[0].conclusion });
  if (claims[0].status === "contradicted") findings.push({ tone: "attention", text: claims[0].conclusion });

  // 4b. What the story promises (lore-v1): each mechanic is a claim of its own. Burns and "no team tokens" can be read
  // from the holder ledger; the rest need records this version does not read, and say which.
  for (const pledge of input.lore?.pledges ?? []) {
    const claim = pledgeClaim(pledge, input); push(claim);
    if (claim.assessed && claim.material && claim.status !== "supported" && claim.status !== "partly-supported") findings.push({ tone: "attention", text: claim.conclusion });
  }

  // 4c. Its own accounts (socials-v1): does the X bio name this contract, do the X account and the Telegram group exist.
  for (const claim of socialClaims(input)) { push(claim); if (claim.status === "contradicted") findings.push({ tone: "attention", text: claim.conclusion }); }

  // 5. The claim the person asked about: a newly supplied claim, never a verified project statement.
  if (input.submitted) push(submittedClaim(input.submitted, input, captured));

  // 6. What changed since ElyLarp's first capture of the same URL (no history before that capture is implied).
  for (const page of captured) {
    if (!page.previous) continue;
    const before = new Set(page.previous.statements.filter((item) => item.kind === "token-address").map((item) => item.value));
    const after = new Set(page.reading!.addresses);
    const dropped = [...before].filter((item): item is string => Boolean(item) && !after.has(item!));
    const since = page.previous.firstSeenAt.slice(0, 10);
    if (dropped.length) findings.push({ tone: "attention", text: `Since ElyLarp first captured this page (${since}) it stopped naming ${dropped.map(short).join(", ")}${after.size ? ` and now names ${[...after].slice(0, 2).map(short).join(", ")}` : ""}.`, ref: refOf(page) });
    for (const kind of ["audit", "ownership-renounced", "liquidity-locked", "zero-tax", "product-live"] as StatementKind[]) {
      const had = page.previous.statements.some((item) => item.kind === kind); const has = page.reading!.statements.some((item) => item.kind === kind);
      if (had && !has) findings.push({ tone: "info", text: `Since ${since} the page no longer makes a "${kind.replace(/-/g, " ")}" statement it made then.`, ref: refOf(page) });
    }
    const plannedBefore = page.previous.statements.filter((item) => item.kind === "product-planned").map((item) => item.text);
    const plannedNow = new Set(page.reading!.statements.filter((item) => item.kind === "product-planned").map((item) => item.text));
    const roadmapEdits = plannedBefore.filter((item) => !plannedNow.has(item)).length;
    if (roadmapEdits) findings.push({ tone: "info", text: `${roadmapEdits} planned or roadmap line${roadmapEdits > 1 ? "s" : ""} changed since ${since}.`, ref: refOf(page) });
  }
  for (const page of input.pages) if (page.record.injectionText) findings.push({ tone: "info", text: `${new URL(page.record.url).hostname} contains text addressed to automated reviewers. It was treated as page content and changed nothing.`, ref: refOf(page) });
  return { claims, findings };
}

function pitchClaim(input: AssessInput, captured: CapturedPage[], refOf: (page: CapturedPage) => string, pageAt: (page: CapturedPage) => { sourceUrl: string; sourceHash: string | null; capturedAt: string }): Omit<ClaimRecord, "id" | "rule"> {
  const base = { origin: "project" as const, kind: "pitch" as const, material: true, assessed: true };
  const failed = input.pages.filter((page) => !page.reading && !isRecordUrl(page.record.url));
  const site = captured.find((page) => !isRecordUrl(page.record.url)) ?? null;
  const listing = captured.find((page) => isRecordUrl(page.record.url)) ?? null;
  const source = site ?? listing;
  if (!source) {
    if (failed.length) return { ...base, text: failed[0].record.url, sourceUrl: failed[0].record.url, sourceHash: null, capturedAt: failed[0].record.capturedAt, status: "contradicted", check: `Fetched the project's website ${failed[0].record.url}.`, conclusion: `The project's website does not answer: ${failed[0].record.error ?? failed[0].record.status}. A project whose own site is down cannot show its story.`, limitation: "A site can be down briefly; Refresh tries again.", evidence: [failed[0].record.url] };
    const bio = input.socials?.x?.status === "ok" ? input.socials.x.value : null;
    if (bio?.bio) return { ...base, text: bio.bio, sourceUrl: bio.url, sourceHash: null, capturedAt: null, status: "unverified", check: "Looked for a website and a launch description, then read the coin's X profile.", conclusion: `Unproven: no website or launch description; the story is only its X bio (@${bio.handle}).`, limitation: "A bio is the project's own claim; ElyLarp reads profiles, not posts.", evidence: [bio.url] };
    return { ...base, text: "No website or description is published for this coin.", sourceUrl: null, sourceHash: null, capturedAt: null, status: "unverified", check: "Looked for a project link in the request and in the token's launch record on chain.", conclusion: "No public story: the coin has no website or description anywhere ElyLarp can read, so nothing it claims can be checked.", limitation: "X posts and Telegram messages are not read; profiles and group pages are.", evidence: [] };
  }
  const pages = site ? [site] : [];
  const names = input.target ? pages.some((page) => page.reading!.addresses.includes(input.target!)) : false;
  const namesOther = input.target ? pages.some((page) => page.reading!.addresses.length > 0 && !page.reading!.addresses.includes(input.target!)) : false;
  const live = captured.some((page) => page.reading!.statements.some((item) => item.kind === "product-live"));
  const plannedOnly = !live && captured.some((page) => page.reading!.statements.some((item) => item.kind === "product-planned"));
  const text = source.reading!.pitch ?? source.reading!.title ?? source.record.title ?? source.record.url;
  const refused = failed[0] ? `the listed website ${new URL(failed[0].record.url).hostname} could not be read (${(failed[0].record.error ?? failed[0].record.status).replace(/\.$/, "")})` : null;
  // Plain words a holder can read at a glance: is the website up, does it show this contract, does it say the product works.
  const siteHost = site ? new URL(site.record.finalUrl ?? site.record.url).hostname.replace(/^www\./, "") : null;
  // The coin's own X account linking this same website ties the two together.
  const xp = input.socials?.x?.status === "ok" ? input.socials.x.value : null;
  const linkedByX = Boolean(site && xp && bioFacts(xp, { address: input.target, websites: [site.record.finalUrl ?? site.record.url] }).sameSite);
  const checks = [site ? `website ${siteHost} is online${linkedByX ? ` and its X account @${xp!.handle} links to it` : ""}` : refused ? `${refused}, so only the creator's launch description was read` : "there's no website, only the creator's launch description", input.target && site ? (names ? "it shows this contract address" : namesOther ? "it shows a different contract address" : "it doesn't show this contract address") : null, live ? "it says the product is live" : plannedOnly ? "it only describes plans" : "it doesn't say the product is live yet"].filter(Boolean).join("; ");
  const status: ClaimRecord["status"] = namesOther && !names ? "contradicted" : site && names && live ? "supported" : site && (names || live || linkedByX) ? "partly-supported" : "unverified";
  return { ...base, text, ...pageAt(source), status, check: "Read the project's own description and checked: is its site up, does it name the checked contract, does it describe a working product.",
    conclusion: `${status === "supported" ? "Backed so far" : status === "partly-supported" ? "Partly backed" : status === "contradicted" ? "Contradicted" : "Unproven"}: ${checks}.`,
    limitation: "ElyLarp does not run the product or read X; a site describing a product is not proof that it works.", evidence: [refOf(source)] };
}

function repoClaim(origin: ClaimRecord["origin"], text: string, repo: RepoEvidence, claimText: string | null): Omit<ClaimRecord, "id" | "rule"> {
  const recent = repo.releases?.find((item) => item.publishedAt);
  const status: ClaimStatus = repo.status === "public" ? "partly-supported" : repo.status === "missing" ? "contradicted" : "unverified";
  return { origin, kind: "repository", text: claimText ?? text, sourceUrl: repo.url, sourceHash: null, capturedAt: repo.capturedAt, material: true, assessed: repo.status !== "unavailable", status,
    check: "Read the repository from GitHub's REST API (existence, last push, latest releases).",
    conclusion: repo.status === "public" ? `Public${repo.archived ? " but archived" : ""}; last push ${repo.pushedAt?.slice(0, 10) ?? "unknown"}${recent ? `; latest release ${recent.tag} (${recent.publishedAt!.slice(0, 10)})` : "; no releases"}.` : repo.detail,
    limitation: "Published code and commit activity do not show that the advertised product works or that this code is what is deployed.", evidence: [repo.url] };
}

const fromCheck = (status: ResultStatus): ClaimStatus => status === "verified" ? "supported" : status === "finding" ? "contradicted" : "unverified";
function contractClaim(origin: ClaimRecord["origin"], item: Statement, chain: ChainFacts | null, at: { sourceUrl: string | null; sourceHash: string | null; capturedAt: string | null; evidence: string[] }): Omit<ClaimRecord, "id" | "rule"> {
  const base = { origin, kind: item.kind, text: item.text, ...at, material: true };
  if (!chain) return { ...base, assessed: false, status: "unverified", check: "Not run: this check has no token target on chain.", conclusion: "Not assessed.", limitation: "Contract assertions need a token check of the contract address." };
  const sale = chain.sale;
  if (item.kind === "zero-tax" && sale && ((sale.transferTaxBps ?? 0) > 50 || (sale.buyExtraBps ?? 0) > 50 || (sale.sellExtraBps ?? 0) > 50)) {
    return { ...base, assessed: true, status: "contradicted", check: `Simulated a buy, a transfer, and a sale at block ${chain.block} (sell-check-v1).`, conclusion: `The simulation measured a tax: transfer ${((sale.transferTaxBps ?? 0) / 100).toFixed(2)}%, buy beyond quote ${((sale.buyExtraBps ?? 0) / 100).toFixed(2)}%, sell beyond quote ${((sale.sellExtraBps ?? 0) / 100).toFixed(2)}%.`, limitation: "One wallet, one amount, one block.", evidence: [`chain:${chain.chainId}:${chain.address}@${chain.block}#sell-check`] };
  }
  const id = CONTRACT_CHECK[item.kind];
  const check = id ? chain.checks[id] : undefined;
  if (!check) return { ...base, assessed: false, status: "unverified", check: item.kind === "tax-rate" ? "Tax rates are compared with observed transfers only on the full review." : "No chain check covers this claim.", conclusion: "Not assessed.", limitation: "Only owner/admin, no-tax, and simulated taxes are compared in this version." };
  return { ...base, assessed: check.status !== "unsupported", status: fromCheck(check.status), check: `Chain check "${id}" at block ${chain.block} (token-evidence-v2).`, conclusion: check.assessment, limitation: "Chain readings cover supported getters and code patterns; other control paths are not ruled out.", evidence: [`chain:${chain.chainId}:${chain.address}@${chain.block}#${id}`] };
}

function submittedClaim(text: string, input: AssessInput, captured: CapturedPage[]): Omit<ClaimRecord, "id" | "rule"> {
  const kind = classify(text);
  const base = { origin: "submitted" as const, kind, text, sourceUrl: null, sourceHash: null, capturedAt: null, material: true };
  const refs = captured.map((page) => `${page.record.finalUrl ?? page.record.url}#sha256=${page.record.sha256}`);
  if (kind === "token-address") {
    const address = addressesIn(text)[0]; const naming = captured.filter((page) => page.reading!.addresses.length);
    if (!naming.length) return { ...base, assessed: captured.length > 0, status: "unverified", check: "Searched the captured pages for contract addresses.", conclusion: captured.length ? "The captured pages name no contract address." : "No page could be read.", limitation: "Script-rendered text is not read.", evidence: refs };
    const named = naming.some((page) => page.reading!.addresses.includes(address));
    return { ...base, assessed: true, status: named ? "supported" : "contradicted", check: `Searched the captured pages for ${address}.`, conclusion: named ? "The project's page names this address." : `The project's pages name ${naming[0].reading!.addresses.slice(0, 2).map(short).join(", ")} instead.`, limitation: "A page naming an address shows what the page says, not who controls either.", evidence: refs };
  }
  if (kind === "product-live") {
    const live = captured.flatMap((page) => page.reading!.statements.filter((item) => item.kind === "product-live"));
    const planned = captured.flatMap((page) => page.reading!.statements.filter((item) => item.kind === "product-planned"));
    if (!captured.length) return { ...base, assessed: false, status: "unverified", check: "No source could be read.", conclusion: "Not assessed.", limitation: "Unreachable sources are missing coverage.", evidence: [] };
    if (planned.length && !live.length) return { ...base, assessed: true, status: "contradicted", check: "Compared the claim with the working and planned wording on the project's own pages.", conclusion: `The project's own page describes it as planned: “${planned[0].text.slice(0, 160)}”.`, limitation: "Pages may lag the product; a page update would change this.", evidence: refs };
    if (live.length) return { ...base, assessed: true, status: "partly-supported", check: "Compared the claim with the working and planned wording on the project's own pages.", conclusion: `The project's page also says it is working${planned.length ? ", alongside planned items" : ""}. The product itself was not run.`, limitation: "ElyLarp does not execute products in this version.", evidence: refs };
    return { ...base, assessed: true, status: "unverified", check: "Compared the claim with the project's pages.", conclusion: "The captured pages say neither that it works nor that it is planned.", limitation: "Script-rendered text is not read.", evidence: refs };
  }
  if (kind === "repository") {
    const repo = input.repositories[0];
    return repo ? repoClaim("submitted", text, repo, text) : { ...base, assessed: false, status: "unverified", check: "No repository link was supplied or found.", conclusion: "Not assessed.", limitation: "Add the github.com link to check it.", evidence: refs };
  }
  if (CONTRACT_CHECK[kind] || kind === "tax-rate") return contractClaim("submitted", { kind, text }, input.chain, { sourceUrl: null, sourceHash: null, capturedAt: null, evidence: [] });
  return { ...base, assessed: false, status: "unverified", check: "Not run.", conclusion: "Not assessed.", limitation: NO_CHECK[kind] ?? NO_CHECK.other!, evidence: refs };
}

const PLEDGE_LIMIT: Record<string, string> = {
  buyback: "Buybacks would show as buys from a project wallet; this version does not identify project wallets or follow trades over time.",
  airdrop: "An airdrop would show as transfers from one wallet to many; this version does not classify transfers by pattern.",
  staking: "Staking or rewards need the staking contract's address and its payouts; none is read in this version.",
  vault: "A vault or treasury needs its contract address and balance history; none is read in this version.",
  fees: "Fee routing is set in the launchpad pool's configuration, which this version does not read.",
  charity: "Donations need the recipient's own public receipt; none is read.",
  burn: "No complete holder ledger was read, so burn-address balances are unknown.",
  fair: "The creator wallet or the holder ledger was not available.",
};
const bpsText = (bps: number) => `${(bps / 100).toFixed(bps < 100 ? 2 : 1)}%`;
/** One promised mechanic as a claim. Only what the holder ledger shows at the checkpoint is assessed. */
function pledgeClaim(pledge: Lore["pledges"][number], input: AssessInput): Omit<ClaimRecord, "id" | "rule"> {
  const base = { origin: "project" as const, kind: "mechanic" as const, title: pledge.label, text: pledge.text, sourceUrl: null, sourceHash: null, capturedAt: null, material: true };
  const ledger = input.ledger;
  if (classify(pledge.text) === "product-planned") return { ...base, material: false, assessed: true, status: "unverified", check: "Classified as planned wording.", conclusion: `${pledge.label}: described as a plan, so it is not expected on chain yet.`, limitation: NO_CHECK["product-planned"]!, evidence: [] };
  if (pledge.id === "burn" && ledger && !/\b(?:lp|liquidity)\b/i.test(pledge.text)) {
    const check = `Read the zero and dead burn addresses' balances in the holder ledger at block ${ledger.block}.`;
    const evidence = [`chain:${input.chain?.chainId ?? ""}:${input.target ?? ""}@${ledger.block}#burn`];
    return ledger.burnBps > 0
      ? { ...base, assessed: true, status: "partly-supported", check, conclusion: `${bpsText(ledger.burnBps)} of total supply sits at a burn address at block ${ledger.block}.`, limitation: "Whether burns keep happening was not followed over time.", evidence }
      : { ...base, assessed: true, status: "unverified", check, conclusion: `It says it burns supply, but nothing sits at a burn address at block ${ledger.block}.`, limitation: "A burn() that lowers totalSupply leaves no burn-address balance; this version reads balances only.", evidence };
  }
  if (pledge.id === "buyback" && input.launchpad && (input.launchpad.buybackBps !== null || input.launchpad.buyback !== null)) {
    const lp = input.launchpad; const set = (lp.buybackBps ?? 0) > 0 || lp.buyback === true;
    return { ...base, assessed: true, status: set ? "partly-supported" : "unverified", check: `Read the coin's ${lp.venue} listing for its launch fee settings.`,
      conclusion: set ? (lp.buybackBps ? `${lp.venue}'s launch settings route ${(lp.buybackBps / 100).toFixed(0)}% of the creator's fees to buybacks.` : `${lp.venue} lists a buyback for this coin.`) : `It promises buybacks, but its ${lp.venue} listing shows none set up.`,
      limitation: "Settings show where fees are meant to go, not that buys happened; trades are not followed over time.", evidence: [] };
  }
  if (pledge.id === "fair" && ledger?.creator) {
    const check = `Looked up the launch transaction's sender ${short(ledger.creator)} in the holder ledger at block ${ledger.block}.`;
    const evidence = [`chain:${input.chain?.chainId ?? ""}:${input.target ?? ""}@${ledger.block}#creator`];
    const limitation = "Other wallets the creator controls are not linked in this version.";
    const share = ledger.creatorBps;
    if (share !== null && share >= 1000) return { ...base, assessed: true, status: "contradicted", check, conclusion: `The creator wallet holds ${bpsText(share)} of circulating supply.`, limitation, evidence };
    if (share !== null && share > 200) return { ...base, assessed: true, status: "partly-supported", check, conclusion: `The creator wallet holds ${bpsText(share)} of circulating supply.`, limitation, evidence };
    return { ...base, assessed: true, status: "supported", check, conclusion: share !== null ? `The creator wallet holds only ${bpsText(share)} of circulating supply.` : `The creator wallet is not among the top holders${ledger.creatorBelowBps !== null ? ` (each of those holds at least ${bpsText(ledger.creatorBelowBps)})` : ""}.`, limitation, evidence };
  }
  return { ...base, assessed: false, status: "unverified", check: "Not run.", conclusion: `Promised in its own words; nothing on chain shows ${pledge.id === "airdrop" ? "an airdrop" : pledge.id === "vault" ? "a vault or treasury" : pledge.id === "staking" ? "staking or rewards" : pledge.id === "fees" ? "fee sharing" : pledge.id === "charity" ? "a donation" : pledge.id === "buyback" ? "a buyback" : "it"} yet.`, limitation: PLEDGE_LIMIT[pledge.id] ?? NO_CHECK.other!, evidence: [] };
}

const host = (url: string | null | undefined) => { try { return url ? new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "") : null; } catch { return null; } };
const year = (joined: string | null) => joined ? /\b(20\d\d)\b/.exec(joined)?.[1] ?? null : null;
/** Claims about the coin's own accounts: its X profile and its Telegram page. */
function socialClaims(input: AssessInput): Omit<ClaimRecord, "id" | "rule">[] {
  const out: Omit<ClaimRecord, "id" | "rule">[] = []; const x = input.socials?.x; const tg = input.socials?.telegram;
  const base = { origin: "project" as const, kind: "social" as const, sourceHash: null, capturedAt: null };
  if (x?.status === "ok" && x.value.bio === null && x.value.followers === null) {
    // Only X's embed service answered: the account exists, nothing more is known this time.
    out.push({ ...base, title: "X account", text: `@${x.value.handle}`, sourceUrl: x.value.url, material: false, assessed: false, status: "unverified", check: "Confirmed the account with X's embed service; the profile itself could not be read.", conclusion: `@${x.value.handle} exists on X; its profile could not be read this time.`, limitation: "Refresh reads the profile again.", evidence: [x.value.url] });
  } else if (x?.status === "ok") {
    const p = x.value; const target = input.target; const id = input.socials?.identity;
    const facts2 = bioFacts(p, { address: target, symbol: id?.symbol, name: id?.name, websites: [input.socials?.website, ...(input.socials?.websites ?? [])] });
    const named = facts2.names;
    const facts = [p.followers !== null ? `${p.followers.toLocaleString("en-US")} followers` : null, p.posts !== null ? `${p.posts.toLocaleString("en-US")} posts` : null, year(p.joined) ? `joined ${year(p.joined)}` : null].filter(Boolean).join(", ");
    const sameSite = host(p.website) && host(input.socials?.website) && host(p.website) === host(input.socials?.website);
    // The contract in the bio decides it; otherwise the rest of the bio (ticker, name, the coin's website) ties the
    // account to the coin or does not.
    const status: ClaimStatus = target && facts2.namesThis ? "supported" : target && named.length ? "contradicted" : facts2.related || sameSite ? "partly-supported" : "unverified";
    out.push({ ...base, title: "X account", text: p.bio ?? `@${p.handle}`, sourceUrl: p.url, material: true, assessed: true, status,
      check: `Read @${p.handle}'s public profile (bio, followers, posts, join date, website).`,
      conclusion: status === "supported" ? `${xSentence(p.handle, facts2, id?.symbol)} (${facts}).` : status === "contradicted" ? `@${p.handle}'s bio names ${named.slice(0, 2).map(short).join(", ")}, not this contract.`
        : status === "partly-supported" ? `${facts2.related ? xSentence(p.handle, facts2, id?.symbol) : `@${p.handle}'s profile links the same website as the launch record (${host(p.website)})`} (${facts}); it does not name the contract.`
        : `@${p.handle} is a live X account (${facts}), but its bio says nothing that ties it to this coin.`,
      limitation: "A profile shows who claims the coin, not that the claims are true; posts are not read.", evidence: [p.url] });
  } else if (x?.status === "missing") out.push({ ...base, title: "X account", text: "The X account linked at launch", sourceUrl: null, material: true, assessed: true, status: "contradicted", check: "Read the linked X profile.", conclusion: "The X account linked at launch does not exist.", limitation: "An account can be renamed; the launch record keeps the old name.", evidence: [] });
  if (tg?.status === "ok") {
    const g = tg.value;
    out.push({ ...base, title: "Telegram", text: g.description ?? g.title ?? g.url, sourceUrl: g.url, material: true, assessed: true, status: "partly-supported", check: `Read the public Telegram page ${g.url}.`,
      conclusion: `Its Telegram (${g.title ?? g.name}${g.members ? `, ${g.members}` : ""}) exists.`, limitation: "Group messages are not read; a group existing says nothing about the product.", evidence: [g.url] });
  } else if (tg?.status === "missing") out.push({ ...base, title: "Telegram", text: "The Telegram link given at launch", sourceUrl: null, material: true, assessed: true, status: "contradicted", check: "Opened the linked t.me page.", conclusion: "The Telegram link given at launch leads to no group or channel.", limitation: "A group can be renamed after launch.", evidence: [] });
  return out;
}
