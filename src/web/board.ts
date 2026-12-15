// The board of checked coins: lists (latest, most checked, most real, least real), search (name, $ticker, contract or
// dev wallet), filters, rank and time window, as a table or as cards. Every control is a plain GET form or link, so it
// works without JavaScript and every view has its own URL. Beside it: the most-checked coins and the devs whose coins
// came out real.

import { holdersWord, storyWord, type HoldersWord, type StoryWord } from "../check/score.ts";
import type { BoardQuery, BoardRowChecked } from "../store.ts";
import { ago, esc, short, usd, type Tone } from "./format.ts";

const LISTS: { id: BoardQuery["list"]; label: string }[] = [{ id: "latest", label: "Latest" }, { id: "most", label: "Most checked" }, { id: "real", label: "Most real" }, { id: "larp", label: "Least real" }];

/** A score as a rubbed streak whose length is the score, in the word's colour. */
export function scoreMark(score: number | null, tone: Tone, label: string): string {
  if (score === null) return `<span class="score" data-tone="none" title="${esc(label)}: not read"><b>—</b></span>`;
  return `<span class="score" data-tone="${tone}" title="${esc(label)}: ${score} of 100"><b>${score}</b><svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect class="track" width="100" height="10" rx="5"/><rect class="fill" width="${Math.max(3, score)}" height="10" rx="5"/></svg></span>`;
}
export const storyChip = (score: number | null, word: string | null) => { const w = word === "Scam" ? storyWord(0, true) : storyWord(score ?? 0); return `<span class="chip" data-tone="${score === null ? "none" : w.tone}">${esc(word ?? w.word)}</span>`; };
export const holdersChip = (score: number | null, word: string | null) => `<span class="chip" data-tone="${holdersWord(score).tone}">${esc((word as HoldersWord | null) ?? holdersWord(score).word)}</span>`;

const link = (q: BoardQuery, change: Partial<BoardQuery> & { view?: string }, view: string) => {
  const next = { ...q, ...change }; const params = new URLSearchParams();
  if (next.list !== "latest") params.set("list", next.list); if (next.q) params.set("q", next.q);
  if (next.story !== "any") params.set("story", next.story); if (next.holders !== "any") params.set("holders", next.holders);
  if (next.rank !== "total") params.set("rank", next.rank); if (next.window !== "7d") params.set("window", next.window);
  const v = change.view ?? view; if (v !== "table") params.set("view", v);
  const text = params.toString(); return `/board${text ? `?${text}` : ""}`;
};
const logo = (address: string, symbol: string | null) => `<img class="logo" src="/logo/${esc(address)}" alt="" width="36" height="36" loading="lazy" decoding="async" data-fallback="${esc((symbol ?? "?").replace(/^\$+/, "").slice(0, 2).toUpperCase())}">`;
const sym = (row: BoardRowChecked) => `$${esc((row.symbol ?? short(row.address)).replace(/^\$+/, ""))}`;

export function boardMain(q: BoardQuery, rows: BoardRowChecked[], devs: { dev: string; coins: number; real: number; larp: number }[], most: BoardRowChecked[], view: "table" | "cards", now = Date.now()): string {
  const select = (name: string, value: string, options: [string, string][], label: string) => `<label><span>${label}</span><select name="${name}">${options.map(([v, l]) => `<option value="${v}"${v === value ? " selected" : ""}>${l}</option>`).join("")}</select></label>`;
  const tabs = `<nav class="tabs" aria-label="Lists">${LISTS.map((l) => `<a href="${link(q, { list: l.id }, view)}"${q.list === l.id ? ` aria-current="page"` : ""}>${l.label}</a>`).join("")}</nav>`;
  const filters = `<form class="filters" method="get" action="/board" role="search">${q.list !== "latest" ? `<input type="hidden" name="list" value="${q.list}">` : ""}${view === "cards" ? `<input type="hidden" name="view" value="cards">` : ""}
<label class="grow"><span>Search</span><input name="q" type="search" value="${esc(q.q)}" placeholder="Name, $TICKER, contract or dev wallet" maxlength="64" autocomplete="off" spellcheck="false"></label>
${select("story", q.story, [["any", "Any story"], ["real", "Real or mostly"], ["larp", "Larp or leaning"], ["scam", "Scam"]], "Story")}
${select("holders", q.holders, [["any", "Any holders"], ["fair", "Fair or okay"], ["hide-rigged", "Hide rigged"]], "Holders")}
${select("rank", q.rank, [["total", "Total"], ["story", "Story"], ["holders", "Holders"]], "Rank by")}
${select("window", q.window, [["24h", "Last 24 h"], ["7d", "Last 7 days"], ["all", "All (30 days)"]], "Checked")}
<button class="btn" type="submit">Show</button></form>`;
  const views = `<p class="views">View: <a href="${link(q, { view: "table" }, view)}"${view === "table" ? ` aria-current="true"` : ""}>Table</a> · <a href="${link(q, { view: "cards" }, view)}"${view === "cards" ? ` aria-current="true"` : ""}>Cards</a></p>`;
  const empty = `<p class="empty">${q.q || q.story !== "any" || q.holders !== "any" ? "No checked coin matches. Loosen a filter, or widen the time window." : "Nothing checked in this window yet. Paste a coin on the <a href=\"/\">check page</a> and it shows up here."}</p>`;
  const table = `<div class="scroll" tabindex="0" role="region" aria-label="Checked coins"><table class="checks"><thead><tr><th>Coin</th><th>Story</th><th>Holders</th><th class="n">Total</th><th class="n">Value at check</th><th class="n">Checks</th><th>Checked</th></tr></thead><tbody>${rows.map((row) => {
    const sw = storyWord(row.story_score ?? 0, row.story_word === "Scam"); const hw = holdersWord(row.holders_score);
    return `<tr><td><a class="coinlink" href="/r/${esc(row.id)}">${logo(row.address, row.symbol)}<span><b>${sym(row)}</b><small>${esc(row.name ?? short(row.address))}</small></span></a></td>
<td>${scoreMark(row.story_score, sw.tone, "Story")} ${storyChip(row.story_score, row.story_word)}${row.investigated ? ` <small class="inv" title="The investigator used the product">used</small>` : ""}</td><td>${scoreMark(row.holders_score, hw.tone, "Holders")} ${holdersChip(row.holders_score, row.holders_word)}</td>
<td class="n"><b>${row.total_score ?? "—"}</b></td><td class="n">${usd(row.fdv_usd)}</td><td class="n">${row.checks}</td><td>${ago(row.created_at, now)}</td></tr>`;
  }).join("")}</tbody></table></div>`;
  const cards = `<ul class="cards">${rows.map((row) => {
    const sw = storyWord(row.story_score ?? 0, row.story_word === "Scam"); const hw = holdersWord(row.holders_score);
    return `<li><a class="card" href="/r/${esc(row.id)}"><span class="card-top">${logo(row.address, row.symbol)}<span><b>${sym(row)}</b><small>${esc(row.name ?? "")}</small></span><span class="total" title="Total score">${row.total_score ?? "—"}</span></span>
<span class="card-row"><span>Story</span>${scoreMark(row.story_score, sw.tone, "Story")}<span class="word" data-tone="${sw.tone}">${esc(row.story_word ?? sw.word)}</span></span>
<span class="card-row"><span>Holders</span>${scoreMark(row.holders_score, hw.tone, "Holders")}<span class="word" data-tone="${hw.tone}">${esc(row.holders_word ?? hw.word)}</span></span>
${row.summary ? `<span class="card-sum">${esc(row.summary)}</span>` : ""}<span class="card-foot">${usd(row.fdv_usd)} at check · ${row.checks} check${row.checks === 1 ? "" : "s"} · ${ago(row.created_at, now)}</span></a></li>`;
  }).join("")}</ul>`;
  const side = `<aside class="side" aria-label="More">
<section><h2>Most checked</h2>${most.length ? `<ol class="mini">${most.map((row) => `<li><a href="/r/${esc(row.id)}">${sym(row)}</a><span>${row.checks}×</span>${storyChip(row.story_score, row.story_word as StoryWord | null)}</li>`).join("")}</ol>` : `<p class="empty">None yet.</p>`}</section>
<section><h2>Devs whose coins checked out</h2>${devs.length ? `<ol class="mini">${devs.map((d) => `<li><a href="${link({ ...q, q: d.dev, list: "latest" }, {}, view)}"><code>${esc(short(d.dev))}</code></a><span>${d.real} real / ${d.coins}</span>${d.larp ? `<small>${d.larp} larp</small>` : ""}</li>`).join("")}</ol><p class="src">The launching wallet from each coin's launch record; the latest check of each coin counts.</p>` : `<p class="empty">No launching wallet known yet.</p>`}</section></aside>`;
  return `<section class="sec board-page" aria-labelledby="hb"><div class="sec-head"><h1 id="hb">Checked coins</h1><p>Every coin anyone checked on ElyLarp, its latest check, kept 30 days. <a href="/docs/method">How scores work</a>.</p></div>
${tabs}${filters}${views}
<div class="board-grid"><div>${rows.length ? (view === "cards" ? cards : table) : empty}</div>${side}</div></section>`;
}
