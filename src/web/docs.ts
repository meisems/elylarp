// Public documentation. Only the pages in DOCS are served (an explicit allowlist, R06); operator procedures, secrets,
// storage identifiers and deployment notes live in HANDOFF.md and README.md, which are never served.

import { BRAND } from "../brand.ts";
import { FLAG_THRESHOLDS } from "../check/distribution.ts";
import { NARRATIVE_DERIVATION } from "../check/check-result.ts";
import { PRIMARY_NETWORK } from "../lib/network.ts";
import { QUOTAS, RETENTION_DAYS } from "../store.ts";
import { CONTRACT, esc, HOLDERS, STORY } from "./format.ts";

interface Doc { slug: string; title: string; body: () => string }
const table = (rows: [string, string][], head: [string, string]) => `<table><thead><tr><th>${head[0]}</th><th>${head[1]}</th></tr></thead><tbody>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</tbody></table>`;
const words = (set: Record<string, { word: string; means: string }>) => table([...new Map(Object.values(set).map((v) => [v.word, v.means])).entries()].map(([w, m]) => [`<b>${esc(w)}</b>`, esc(m)]), ["Word", "What it means"]);

export const DOCS: Doc[] = [
  { slug: "", title: "Start here", body: () => `<p>${BRAND.name} checks coins on Elysium (chain ${BRAND.chainId}) and nothing else. Paste a coin and one check answers three questions: is the story real, are the holders fair, and what is the coin doing right now. You watch each step run, and the finished report keeps every source and every line of the log.</p>
<h2>What you can paste</h2><ul><li>The coin’s <b>0x contract address</b> (the surest way).</li><li>Its <b>$TICKER</b>. If more than one Elysium coin uses it, you pick which one.</li><li>A <b>launchpad, chart or explorer link</b> that contains the address.</li><li>An <b>X post</b> that names the coin’s address; ${BRAND.name} reads the post through X’s public embed data.</li><li>Optionally, a <b>claim</b> in your own words and up to 3 links. Such checks are reachable by their link only and are never listed on the board.</li></ul>
<h2>The four steps</h2><ol><li><b>Find the coin</b>: contract code at the address on Elysium, and proof the reader is really Elysium (chain ID and the pinned genesis block).</li><li><b>Read its chain</b>: every Transfer from block 0, replayed and reconciled with the contract’s own totalSupply and balanceOf; the owner, proxy and administrative functions; the creator’s launch metadata recorded on chain.</li><li><b>Read its story</b>: the launch description, the coin’s listed description, its website, X profile and Telegram page.</li><li><b>Weigh the claims</b>: each material claim is marked Shown, Partly shown, Only said or Does not hold, with the check that ran and its limits.</li></ol>
<p>No step waits on a timer, and a step that fails says so in the report. Next: <a href="/docs/method">how the verdicts are decided</a>.</p>` },
  { slug: "method", title: "How verdicts are decided", body: () => `<p>There is no overall score. Each verdict word maps to one stored rule outcome, and every report names its rule versions.</p>
<h2>Story (narrative-v1)</h2>${words(STORY)}<p>${esc(NARRATIVE_DERIVATION)}</p><p>Material claims include what the coin says it is, the contract it names, a working product, public code, renounced ownership, no tax, locked liquidity and promised mechanics (burns, buybacks, airdrops, staking). Partnerships, audits and team identity have no reproducible check here; they stay “Only said”.</p>
<h2>Holders (distribution-flags-v1)</h2>${words(HOLDERS)}<p>A conclusion is published when the ledger is verified: either every Transfer from block 0 to the checkpoint replayed and reconciled with totalSupply() and balanceOf(), or—when public RPC log limits block full replay—indexed top wallets verified directly on chain at the checkpoint via Multicall3. Pools, pool managers, launchpads, lockers and burn addresses are left out of shares and listed separately. Flags: one wallet with ${FLAG_THRESHOLDS.largestBps / 100}% or more of circulating supply, the top ten with ${FLAG_THRESHOLDS.topTenBps / 100}% or more, or the first mint’s receiver still holding ${FLAG_THRESHOLDS.firstMintBps / 100}% or more.</p>
<h2>Contract (elylarp-verdict-v1)</h2>${words(CONTRACT)}
<h2>Right now</h2><p>Price, liquidity, volume and 24-hour change are GeckoTerminal’s figures, labelled with their time. The fully diluted value uses the supply read on chain. Market figures never change a verdict.</p>
<h2>Checkpoint</h2><p>Chain reads use one block: the last block posted to HyperEVM when a posted-view reader confirms it within 15 minutes, otherwise 64 blocks below the head (which may not be posted yet). The report says which.</p>` },
  { slug: "sources", title: "Sources", body: () => `<p>Every outside source ${BRAND.name} reads, what it is used for, and how it is labelled. All are public endpoints; no account or key is used.</p>
${table([
  ["Elysium RPC readers", `Chain reads (read-only JSON-RPC). In order: ${PRIMARY_NETWORK.publicRpcUrls.map((u) => esc(new URL(u).hostname)).join(", ")}. The first is Kinetiq’s official endpoint.`],
  ["AgoraDEX & Montra APIs", "Primary Elysium token search (by name or $TICKER), trending board fallback, market figures, listed descriptions/links, coin logos, and indexed holder sets verified on chain via Multicall3."],
  ["GeckoTerminal API", "Trending pools, pool liquidity, $TICKER search fallback, coin logos, and listed descriptions."],
  ["The coin’s website", "Fetched once per check: HTTPS only, public addresses only, up to 512 KB of text, no scripts run, redirects re-checked."],
  ["X profiles and posts", "Profiles through the public fxtwitter mirror, confirmed with X’s oEmbed; posts through X’s public embed data. No login."],
  ["Telegram pages", "The public t.me page of a linked group or channel: title, description, member count."],
  ["GitHub", "Public repository existence and releases, through GitHub’s REST API without a token."],
  ["Cloudflare DNS over HTTPS", "Checks that a website’s name does not point to a private network before it is fetched."],
], ["Source", "Use"])}` },
  { slug: "limits", title: "Limits", body: () => `<h2>What a check can’t see</h2><ul><li>It does not run the product or click through the website; a site describing a product is not proof it works.</li><li>It does not simulate selling, read liquidity-lock contracts or verify audits, partnerships or team identity.</li><li>It reads an X profile and one named post, not the account’s history.</li><li>Holder shares cover one block. A coin with more than about 60,000 transfers is too large for one check, and its holders are marked “Not read”.</li><li>Contract powers are found by function signatures in the deployed code; unusual proxies (diamond, beacon) are not resolved.</li></ul>
<h2>Use limits</h2><ul><li>${QUOTAS.perVisitor.count} checks per visitor every ${QUOTAS.perVisitor.windowMs / 60000} minutes, and ${QUOTAS.global.count} for everyone per hour. A check of a coin checked in the last 3 minutes opens that report instead of reading again.</li><li>Reports are kept ${RETENTION_DAYS} days.</li><li>GeckoTerminal limits free use; when it does not answer, the board and “Right now” say so and checks continue without them.</li></ul>
<p>A check is evidence at one moment. It is not financial advice and not a guarantee about anyone’s intentions.</p>` },
  { slug: "privacy", title: "Privacy", body: () => `<ul><li>No account, no cookies, no analytics, no third-party scripts.</li><li>To enforce the use limits, ${BRAND.name} stores a salted hash of your connection’s address with a counter; it is deleted within the hour. The address itself is not stored or logged by ${BRAND.name}.</li><li>Reports are public evidence about coins and are kept ${RETENTION_DAYS} days. A check with your own claim or links is not listed, but anyone with its link can open it.</li><li>Coin logos are fetched by ${BRAND.name} and served from its own address, so your browser does not contact GeckoTerminal.</li><li>The theme you choose is kept in your browser’s local storage.</li></ul>` },
  { slug: "bot", title: "Telegram bot", body: () => BRAND.telegramBot ? `<p>Message <a href="https://t.me/${esc(BRAND.telegramBot)}" rel="noopener">@${esc(BRAND.telegramBot)}</a> a coin, or in a group use <code>/check &lt;coin&gt;</code> or mention the bot with <code>check &lt;coin&gt;</code>. It answers with the three verdicts and a link to the full report. The same use limits apply.</p>` : `<p>A Telegram bot is built but not switched on yet: its username and token have not been set. This page will say how to use it once it is live.</p>` },
  { slug: "help", title: "Troubleshooting", body: () => `<table><thead><tr><th>You see</th><th>What it means</th></tr></thead><tbody>
<tr><td>“No contract code at this address”</td><td>The address is a wallet, or the coin is on another chain. ${BRAND.name} reads Elysium only.</td></tr>
<tr><td>“The Elysium readers did not answer”</td><td>Every RPC reader failed or timed out. Try again in a minute.</td></tr>
<tr><td>Holders “Not read”</td><td>The ledger could not be completed (too many transfers, a non-standard token, or a reader limit). The reason is under Holders.</td></tr>
<tr><td>“Too many checks”</td><td>The use limit was reached; the message says when to retry.</td></tr>
<tr><td>Board empty</td><td>GeckoTerminal did not answer; checks still work.</td></tr></tbody></table>
<p>${BRAND.x ? `Questions: <a href="https://x.com/${esc(BRAND.x)}" rel="noopener">@${esc(BRAND.x)}</a> on X.` : "A support contact will be listed here once it is set."}</p>` },
];

export function docPage(slug: string): { title: string; html: string } | null {
  const doc = DOCS.find((item) => item.slug === slug);
  if (!doc) return null;
  const nav = DOCS.map((item) => `<li><a href="/docs${item.slug ? `/${item.slug}` : ""}"${item.slug === slug ? ` aria-current="page"` : ""}>${esc(item.title)}</a></li>`).join("");
  return { title: doc.title, html: `<div class="docs"><nav aria-label="Docs"><ul>${nav}</ul></nav><article class="prose"><h1>${esc(doc.title)}</h1>${doc.body()}</article></div>` };
}
