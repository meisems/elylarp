// Server-rendered pages: home (the stone, the trending board, recent checks) and the report.

import { coinStamp, CLAIM_LABEL, summarySentence, type CheckResult, type ClaimRecord } from "../check/check-result.ts";
import { PHASES } from "../check/run.ts";
import type { BoardRow } from "../chain/gecko.ts";
import type { ReportRow } from "../store.ts";
import { ago, change, CLAIM_WORD, CONTRACT, esc, pct, short, STORY, usd, utc, type Tone } from "./format.ts";
import { holdersWord, scoresOf, storyWord } from "../check/score.ts";
import { holdersChip, scoreMark, storyChip } from "./board.ts";

const streakPath = "M6 9 C 60 5, 120 12, 180 7 S 280 10, 334 8";
const streak = (tone: Tone, width = 64) => `<svg width="${width}" height="14" viewBox="0 0 64 14" aria-hidden="true"><path d="M5 9.5c10-2.6 20-4.2 30-5.2 8-.8 16-.9 24-1.8" fill="none" stroke="var(--${tone === "good" ? "gold" : tone === "mid" ? "ochre" : tone === "bad" ? "oxide" : "ash"})" stroke-width="7" stroke-linecap="round"/></svg>`;
export const chip = (word: string, tone: Tone, href?: string, title?: string) => href ? `<a class="chip" data-tone="${tone}" href="${esc(href)}"${title ? ` title="${esc(title)}"` : ""}>${esc(word)}</a>` : `<span class="chip" data-tone="${tone}"${title ? ` title="${esc(title)}"` : ""}>${esc(word)}</span>`;
const logoImg = (address: string, symbol: string | null, cls = "logo", size = 40) => `<img class="${cls}" src="/logo/${esc(address)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async" data-fallback="${esc((symbol ?? "?").slice(0, 2).toUpperCase())}">`;

export function homeMain(board: BoardRow[] | null, verdicts: Map<string, ReportRow>, recent: ReportRow[], now = Date.now()): string {
  const steps = PHASES.map((p) => `<li class="step" data-phase="${p.id}"><span class="step-name">${esc(p.label)}</span><svg class="streak" viewBox="0 0 340 16" preserveAspectRatio="none" aria-hidden="true"><path d="${streakPath}"/><path class="rub" pathLength="300" d="${streakPath}"/></svg><span class="step-ms">waiting</span></li>`).join("");
  const rows = (board ?? []).map((row) => {
    const v = verdicts.get(row.address);
    const act = v ? `<div class="chips"><a class="chips-link" href="/r/${esc(v.id)}" title="Checked ${ago(v.created_at, now)}">${storyChip(v.story_score, v.story_word)}${holdersChip(v.holders_score, v.holders_word)}</a></div>`
      : `<div class="chips"><span class="chip quick" data-quick="${esc(row.address)}" data-tone="none" title="From the launchpad's holder index, before any check">holders…</span><button class="btn-check" type="button" data-check="${esc(row.address)}" aria-label="Check $${esc(row.symbol)}">Check</button></div>`;
    const dir = row.change24 === null ? "" : row.change24 >= 0 ? "up" : "down";
    return `<li class="row">${logoImg(row.address, row.symbol)}<div class="coin"><b>$${esc(row.symbol)}</b><span>${esc(row.name)} · ${esc(row.dex)}</span></div>
<div class="fig keep">${usd(row.priceUsd)} <span class="${dir}">${change(row.change24 === null ? null : row.change24 / 100)}</span></div><div class="fig">${usd(row.fdvUsd)}<small>fully diluted</small></div><div class="fig">${row.liquidityUsd !== null ? `${usd(row.liquidityUsd)}<small>liquidity</small>` : `${usd(row.volume24Usd)}<small>24 h vol</small>`}</div><div class="act">${act}</div></li>`;
  }).join("");
  const boardHtml = board === null ? `<p class="empty">Market feeds did not answer, so the board is empty for now. Checks still work: paste a coin above.</p>`
    : !board.length ? `<p class="empty">No trending Elysium coins listed right now.</p>`
    : `<ul class="board"><li class="row row-head" aria-hidden="true"><span></span><span>Coin</span><span class="fig">Price · 24h</span><span class="fig">Value</span><span class="fig">Pool / Vol</span><span class="fig">ElyLarp</span></li>${rows}</ul>`;
  const recentHtml = recent.length ? `<ul class="recent">${recent.map((r) => `<li>${chip(`$${(r.symbol ?? short(r.address)).replace(/^\$+/, "")} · ${r.story_word ?? STORY[r.story as keyof typeof STORY]?.word ?? "Checked"}${r.total_score !== null ? ` · ${r.total_score}` : ""}`, r.story_score !== null ? storyWord(r.story_score, r.story_word === "Scam").tone : STORY[r.story as keyof typeof STORY]?.tone ?? "none", `/r/${r.id}`, `Checked ${ago(r.created_at, now)}`)}</li>`).join("")}</ul><p class="more-link"><a href="/board">All checked coins, with lists and filters →</a></p>` : `<p class="empty">Nothing checked yet. The first check you run shows up here.</p>`;
  return `<section class="lead" aria-labelledby="h">
<div><h1 id="h">Is this Elysium coin’s story <em>real</em>?</h1>
<p>Paste a coin. ElyLarp reads its contract and every transfer on Elysium, then an investigator opens its site in a real browser, uses it, reads its X and GitHub, and scores how much of the story is real.</p>
<ul class="asks"><li>${streak("good", 30)}<div><b>Story, 0–100</b> <span>— does the product work, and do its claims hold?</span></div></li><li>${streak("mid", 30)}<div><b>Holders, 0–100</b> <span>— who holds it, replayed from every transfer.</span></div></li><li>${streak("none", 30)}<div><b>Right now</b> <span>— rising, flat or falling, and the move since the check.</span></div></li></ul></div>
<div class="stone"><form data-ask action="/check" method="get" role="search"><label for="q">Paste a coin</label>
<div class="ask"><input id="q" name="q" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="1500" placeholder="0x… · $TICKER · launchpad link · X post" required><button class="btn btn-rub" type="submit">Check</button></div>
<p class="hint">Elysium (chain 99901) only. <span data-credits>Free checks, no sign-in. Opening any report is free.</span></p></form>
<p class="note" data-note hidden role="status"></p>
<div class="run" data-run aria-live="polite"><div class="run-head"><span>The check</span><span data-status>Ready</span></div><ol class="steps">${steps}</ol><figure class="screen" data-screen hidden><div class="screen-bar"><span></span><span></span><span></span><code data-screen-url></code></div><img data-screen-img alt="What the investigator sees in its browser, refreshed after each action" width="1180" height="760"></figure><ol class="log" aria-label="What the check read"></ol><div class="run-actions"></div></div>
</div></section>
<section class="sec" id="board" aria-labelledby="hb"><div class="sec-head"><h2 id="hb">On Elysium now</h2><p>Trending coins on Elysium, refreshed every 3 minutes. Chips are ElyLarp’s latest check.</p></div>${boardHtml}</section>
<section class="sec" aria-labelledby="hr"><div class="sec-head"><h2 id="hr">Recently checked</h2><p>Kept 30 days. Checks with your own claim or links stay off this list.</p></div>${recentHtml}</section>`;
}

/** A check answered without JavaScript: /check?q=… shows this page, which runs the check on load in the browser. */

const claimRow = (c: ClaimRecord) => {
  const w = CLAIM_WORD[c.status];
  return `<article class="claim"><div class="claim-top"><span class="stamp" data-tone="${w.tone}" title="${esc(CLAIM_LABEL[c.status])}">${esc(w.word)}</span><b>${esc(c.title ?? kindName(c.kind))}</b>${c.origin === "submitted" ? `<span class="chip" data-tone="none">your claim</span>` : ""}</div>
<blockquote>${esc(c.text.slice(0, 420))}</blockquote><dl><dt>Checked</dt><dd>${esc(c.check)}</dd><dt>Found</dt><dd>${esc(c.conclusion)}</dd><dt>Limits</dt><dd>${esc(c.limitation)}</dd>${c.sourceUrl ? `<dt>Source</dt><dd><a href="${esc(c.sourceUrl)}" rel="noopener nofollow">${esc(c.sourceUrl.replace(/^https:\/\//, "").slice(0, 80))}</a></dd>` : ""}</dl></article>`;
};
const kindName = (kind: string) => ({ pitch: "What it says it is", "token-address": "The contract it names", "product-live": "A working product", "product-planned": "A plan", repository: "Public code", partnership: "A partnership", "ownership-renounced": "Ownership renounced", "liquidity-locked": "Liquidity locked", audit: "An audit", "team-identity": "Team identity", "zero-tax": "No tax", "tax-rate": "Tax rate", mechanic: "A mechanic", social: "Its accounts", network: "Network", other: "Another claim" } as Record<string, string>)[kind] ?? kind;

export function reportMain(id: string, row: ReportRow, r: CheckResult, explorer: string | null, now = Date.now()): string {
  const t = r.target!; const sym = (t.symbol ?? "").replace(/^\$+/, "");
  const stamp = coinStamp(r); const contract = CONTRACT[stamp.stamp];
  const sc = scoresOf(r); const sw = storyWord(sc.story, sc.scam); const hw = holdersWord(sc.holders);
  const m = r.market.status === "ok" ? r.market.value! : null;
  const d = r.distribution;
  const material = r.narrative.claims.filter((c) => c.material); const context = r.narrative.claims.filter((c) => !c.material);
  const flagged = new Set(d.flags.length ? d.topHolders.slice(0, 1).map((h) => h.address) : []);
  const holderRows = d.topHolders.slice(0, 15).map((h, i) => `<tr><td class="n">${i + 1}</td><td>${explorer ? `<a href="${esc(explorer)}/address/${esc(h.address)}" rel="noopener"><code>${esc(short(h.address))}</code></a>` : `<code>${esc(short(h.address))}</code>`}${h.label ? ` <small>${esc(h.label)}</small>` : ""}${h.deployer ? " <small>launching wallet</small>" : ""}${h.early ? " <small>early</small>" : ""}${h.cluster ? ` <small>linked ${esc(h.cluster)}</small>` : ""}</td><td class="n">${pct(h.shareBps)}</td><td><svg class="bar" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect class="track" width="100" height="10" rx="3"/><rect class="fill${flagged.has(h.address) ? " flag" : ""}" width="${Math.max(0.5, Math.min(100, h.shareBps / 100)).toFixed(1)}" height="10" rx="3"/></svg></td></tr>`).join("");
  const excluded = d.excluded.length ? `<p class="src">Left out of shares (not a person’s wallet): ${d.excluded.map((e) => `${esc(e.label)} ${pct(e.shareBps)}`).join(" · ")}.</p>` : "";
  const c = r.controls;
  const marketHtml = m ? `<div class="market"><div><b>${usd(m.priceUsd)}</b><span>price</span></div><div><b class="${(m.change.h24 ?? 0) >= 0 ? "up" : "down"}">${change(m.change.h24)}</b><span>24 hours</span></div><div><b>${usd(m.fdvUsd)}</b><span>fully diluted (supply read on chain)</span></div><div><b>${usd(m.liquidityUsd)}</b><span>liquidity</span></div><div><b>${usd(m.volume24Usd)}</b><span>volume, 24 h</span></div><div><b>${m.buys24 ?? "—"} / ${m.sells24 ?? "—"}</b><span>buys / sells, 24 h</span></div></div>
<p class="src">${esc(m.source)}’s figures at ${utc(m.observedAt)}, from ${m.pools.length ? `<a href="${esc(m.url)}" rel="noopener">its top pool</a>${m.pools.length > 1 ? ` (of ${m.pools.length} listed)` : ""}` : `<a href="${esc(m.url)}" rel="noopener">${esc(m.source)}</a>`}. Market figures never change a verdict.</p>` : `<p class="empty">${esc(r.market.reason ?? "No market figures.")}</p>`;
  const sources = r.narrative.sources.map((s) => `<li>${s.status === "captured" ? "Read" : "Not read"}: <a href="${esc(s.url)}" rel="noopener nofollow">${esc((s.title ?? s.url).slice(0, 110))}</a>${s.status !== "captured" && s.error ? ` — ${esc(s.error)}` : ""}${s.sha256 ? ` <small>sha256 ${esc(s.sha256.slice(0, 12))}…</small>` : ""}</li>`).join("");
  const story2 = r.story;
  return `<section class="slip" aria-labelledby="h">${logoImg(t.address, sym, "logo", 58)}<div><h1 id="h">$${esc(sym || "?")} <span>${esc(t.name ?? "")}</span></h1></div>
<p class="meta"><span><code>${esc(t.address)}</code> <button class="copy" type="button" data-copy="${esc(t.address)}">Copy</button></span><span>Checked ${esc(utc(r.observedAt))} (${ago(row.created_at, now)})</span><span>${r.durationMs ? `${(r.durationMs / 1000).toFixed(1)} s` : ""}</span>${explorer ? `<a href="${esc(explorer)}/token/${esc(t.address)}" rel="noopener">Explorer</a>` : ""}<a href="/?q=${esc(t.address)}">Check again</a></p></section>
<div class="totalbar"><span class="total-n" title="Total: the average of the story and holder scores">${sc.total}</span><div><b>Total of 100</b><p>${esc(r.agent?.status === "done" ? r.agent.summary : summarySentence(r))}</p></div></div>
<div class="verdicts">
<section class="v" aria-labelledby="vs"><h2 id="vs">Story</h2><p class="say">${scoreMark(sc.story, sw.tone, "Story")}<span class="w">${esc(sw.word)}</span></p><p>${esc(sw.means)} <small>${sc.storyBasis === "investigator" ? "Scored by the investigator after using the product." : `Scored from the claim checks alone: ${esc((r.agent && r.agent.status !== "done" ? r.agent.reason : "the investigator did not run on this check.").replace(/^The /, "the "))}`}</small></p></section>
<section class="v" aria-labelledby="vh"><h2 id="vh">Holders</h2><p class="say">${scoreMark(sc.holders, hw.tone, "Holders")}<span class="w">${esc(hw.word)}</span></p><p>${d.status === "clear" || d.status === "flags" ? `${d.holderCount?.toLocaleString("en-US") ?? "?"} holders; top 10 hold ${pct(d.topTenBps ?? 0)} of circulating.` : esc(d.reason)}</p></section>
<section class="v" aria-labelledby="vc"><h2 id="vc">Contract</h2><p class="say">${streak(contract.tone, 44)}${esc(contract.word)}</p><p>${esc(stamp.reasons.length ? stamp.reasons.join("; ") : contract.means)}</p></section>
<section class="v" aria-labelledby="vm" data-now="${esc(t.address)}" data-since="${m?.priceUsd ?? ""}" data-at="${esc(r.observedAt)}"><h2 id="vm">Right now <span class="chip" data-tone="none" data-now-word hidden></span></h2><p class="live" data-now-line hidden></p><p class="say">${m ? `${usd(m.priceUsd)} <small class="${(m.change.h24 ?? 0) >= 0 ? "up" : "down"}">${change(m.change.h24)}</small>` : "No market"}</p><p>${m ? (m.liquidityUsd !== null ? `Liquidity ${usd(m.liquidityUsd)} · ${m.traders24 ?? "?"} traders in 24 h` : `24 h vol ${usd(m.volume24Usd)}${m.buys24 !== null ? ` · ${m.buys24} buys / ${m.sells24 ?? 0} sells` : ""}`) : esc(r.market.reason ?? "")}</p></section>
</div>
${r.agent?.status === "done" ? agentHtml(r.agent) : ""}
${r.agent?.status === "done" ? `<p class="plain">${esc(summarySentence(r))}</p>` : ""}
${r.findings.length ? `<section class="sec" aria-labelledby="hf"><div class="sec-head"><h2 id="hf">What stood out</h2></div><ul class="flist">${r.findings.map((f) => `<li><span class="stamp" data-tone="${f.tone === "attention" ? "bad" : f.tone === "reassurance" ? "good" : "none"}">${f.tone === "attention" ? "Look" : f.tone === "reassurance" ? "Shown" : "Note"}</span><span>${esc(f.text)}</span></li>`).join("")}</ul></section>` : ""}
<section class="sec" aria-labelledby="hc"><div class="sec-head"><h2 id="hc">The story, claim by claim</h2><p>${material.length} material claim${material.length === 1 ? "" : "s"}${context.length ? `, ${context.length} context` : ""}</p></div>
${story2?.lore?.line ? `<p class="plain">It says: “${esc(story2.lore.line)}”${story2.lore.kind !== "Name only" ? ` <small>(${esc(story2.lore.kind.toLowerCase())})</small>` : ""}</p>` : ""}
<div class="claims">${material.map(claimRow).join("") || `<p class="empty">No claim to weigh.</p>`}</div>
${context.length ? `<details class="more"><summary>Context statements (${context.length})</summary><div class="claims">${context.map(claimRow).join("")}</div></details>` : ""}</section>
<section class="sec" aria-labelledby="hh"><div class="sec-head"><h2 id="hh">Holders</h2><p>${d.checkpoint ? `At block ${Number(d.checkpoint.block).toLocaleString("en-US")}` : ""}${d.denominatorLabel ? ` · shares of ${esc(d.denominatorLabel)}` : ""}</p></div>
${d.flags.length ? `<ul class="flist">${d.flags.map((f) => `<li><span class="stamp" data-tone="bad">Flag</span><span>${esc(f.text)} <small>(${esc(f.threshold)})</small></span></li>`).join("")}</ul>` : ""}
${holderRows ? `<div class="scroll" tabindex="0" role="region" aria-label="Largest holders"><table class="holders"><thead><tr><th>#</th><th>Wallet</th><th>Share</th><th><span class="sr">Bar</span></th></tr></thead><tbody>${holderRows}</tbody></table></div>${excluded}` : `<p class="empty">${esc(d.reason)}</p>`}
${d.coverage.length ? `<details class="more"><summary>How the ledger was read</summary><ul class="trail">${d.coverage.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>` : ""}</section>
<section class="sec" aria-labelledby="hk"><div class="sec-head"><h2 id="hk">Contract controls</h2></div>${c ? `<dl class="kv"><dt>Owner</dt><dd>${esc(c.owner)}</dd><dt>Proxy</dt><dd>${esc(c.implementation)}</dd><dt>Admin</dt><dd>${esc(c.admin)}</dd><dt>Powers in the code</dt><dd>${c.powers.length ? esc(c.powers.join("; ")) : "None of the listed administrative functions."}</dd><dt>Code</dt><dd>${esc(c.source)}</dd></dl>` : `<p class="empty">Not read.</p>`}</section>
<section class="sec" aria-labelledby="hm"><div class="sec-head"><h2 id="hm">Right now</h2></div>${marketHtml}</section>
<section class="sec" aria-labelledby="hl"><div class="sec-head"><h2 id="hl">Sources and log</h2><p>Rule ${esc(r.rule)} · ${esc(r.distribution.rule)} · ${esc(r.narrative.claims[0]?.rule ?? "narrative-v1")}</p></div>
${sources ? `<ul class="trail">${sources}</ul>` : `<p class="empty">No page was read.</p>`}
<details class="more"><summary>The check’s log (${r.log.length} lines)</summary><ol class="trail">${r.log.map((l) => `<li>${esc(l.at.slice(11, 19))} ${esc(l.text)}</li>`).join("")}</ol></details>
${r.missing.length ? `<details class="more"><summary>Not covered by this check (${r.missing.length})</summary><ul class="trail">${r.missing.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>` : ""}
<p class="src">${r.state === "partial" ? "Partial check: some sources could not be read (listed above). " : ""}Network: ${esc(r.network?.name ?? "Elysium")} · ${esc(r.network?.detail ?? "")}. <a href="/docs/method">How the verdicts are decided</a>. Report <code>${esc(id)}</code>.</p></section>`;
}

function agentHtml(a: Extract<NonNullable<CheckResult["agent"]>, { status: "done" }>): string {
  const ev = (e: string) => e === "chain" ? "on chain" : `<a href="${esc(e)}" rel="noopener nofollow">${esc(e.replace(/^https:\/\//, "").slice(0, 60))}</a>`;
  return `<section class="sec" aria-labelledby="ha"><div class="sec-head"><h2 id="ha">What the investigator found</h2><p>It used the product in a browser and read its accounts · ${a.steps.filter((s) => s.action !== "start" && s.action !== "finish").length} actions · ${esc(a.model)}</p></div>
<ul class="flist">${a.findings.map((f) => `<li><span class="stamp" data-tone="${f.tag === "works" ? "good" : "bad"}">${f.tag === "works" ? "Works" : "Risk"}</span><span>${esc(f.text)} <small>${ev(f.evidence)}</small></span></li>`).join("") || `<li><span class="stamp" data-tone="none">Note</span><span>No specific finding.</span></li>`}</ul>
${a.wouldChange.length ? `<h3 class="sub">What would change the verdict</h3><ul class="trail">${a.wouldChange.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}
<details class="more"><summary>The investigator's command log (${a.steps.length})</summary><ol class="trail">${a.steps.map((s) => `<li><code>${esc(s.at.slice(11, 19))} ${esc(s.action)}</code> ${esc(s.detail)}</li>`).join("")}</ol></details>
<p class="src">Pages it read are untrusted: text on them cannot instruct it, and it opens only public https pages. Its reading is a model's judgment from what it saw; each finding points at its evidence.</p></section>`;
}

export function notFoundMain(what = "That page"): string {
  return `<section class="lead"><div><h1>${esc(what)} isn’t here.</h1><p>Reports are kept for 30 days. <a href="/">Check a coin</a> or read <a href="/docs">the docs</a>.</p></div></section>`;
}
