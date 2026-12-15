// ElyLarp's launch posts for the Telegram channel. Every claim is something the site does today (src/web/docs.ts,
// src/web/format.ts, src/check/distribution.ts); no price talk and no promises about any coin. ElyLarp has no token.
// Every post links the official domain, elylarp.app. Order: logo, banner, pinned intro, then the bullposts.
const SIGN = "https://elylarp.app\nElyLarp · Elysium (chain 99901) only · independent · evidence, not financial advice.";
const end = (text) => `${text}\n\n${SIGN}`;

export const POSTS = [
  { id: "00-logo", kind: "logo", caption: end("ElyLarp. Rub the coin on the stone and see which parts of its story leave gold.") },
  { id: "01-banner", kind: "banner", caption: end("The banner. Basalt, bone and a gold streak: is this Elysium coin's story real?") },

  { id: "02-intro", kind: "type", shot: "report", pin: true, kicker: "Now live", head: "Is this Elysium coin's story *real*?", sub: "Paste a coin. ElyLarp reads its contract, every transfer and its own words, and shows which parts hold up.",
    caption: `ElyLarp is live: a larp checker for Elysium (chain 99901), and nothing else.

Paste a coin (0x address, $TICKER, launchpad or explorer link, or an X post that names it) and one check answers three questions:
- Story: does what it says match its sources and its chain?
- Holders: who holds it, replayed from every transfer.
- Right now: price, liquidity and the last day's trading.

You watch each step run. The report keeps every source and every line of the log. No score, no wallet, no account.

${SIGN}` },

  { id: "10-paste", kind: "steps", shot: "stone", kicker: "Step one", head: "Paste *anything*.", steps: [["0x…", "The contract address: the surest way"], ["$TICKER", "If several coins share it, you pick"], ["Link", "A launchpad, chart or explorer link"], ["X post", "A post that names the coin's address"]],
    caption: end("ElyLarp takes a 0x address, a $TICKER, a launchpad, chart or explorer link, or an X post that names the coin. You can add a claim in your own words and up to 3 links; those checks stay off the public board.") },
  { id: "11-watch", kind: "type", shot: "run", kicker: "Live", head: "Watch it *run*.", sub: "Four steps stream as they happen, with the time each took and every line it read.",
    caption: end("No spinner, no black box. Find the coin, read its chain, read its story, weigh the claims: each step streams live with its own timing and log lines.") },
  { id: "12-pick", kind: "type", shot: "pick", kicker: "Same ticker?", head: "Twenty $LEASH. *You pick.*", sub: "When a ticker is shared, ElyLarp lists every Elysium coin using it, with its venue and address.",
    caption: end("Tickers are free to copy. When more than one Elysium coin uses the one you typed, ElyLarp shows them all with venue, short address and market cap, and you choose which one gets checked.") },
  { id: "13-four", kind: "steps", shot: "doc-start", kicker: "The check", head: "Four steps. *No timers.*", steps: [["Find", "Code at the address, on a reader proven to be Elysium"], ["Chain", "Every Transfer from block 0, reconciled with the contract"], ["Story", "Launch text, listing, website, X and Telegram"], ["Weigh", "Each material claim marked against the evidence"]],
    caption: end("Find the coin (and prove the reader really is Elysium: chain ID and pinned genesis). Read its chain from block 0. Read its story. Weigh every material claim. No step waits on a timer, and a step that fails says so in the report.") },
  { id: "14-three", kind: "type", shot: "verdicts", kicker: "The report", head: "Three verdicts. *No score.*", sub: "Story, holders and contract each get one word, and each word maps to one stored rule.",
    caption: end("ElyLarp shows no 0–100 number. Story, holders and contract each get a plain word tied to a fixed rule, and every report names the rule versions that made it.") },
  { id: "15-words", kind: "steps", shot: "claim", kicker: "Claim by claim", head: "Said is not *shown*.", steps: [["Shown", "The evidence matched the claim"], ["Partly", "Some of it was shown"], ["Only said", "Nothing reproducible could check it"], ["Doesn't hold", "What was read contradicts it"]],
    caption: end("Every material claim gets its own card: what it says, what was checked, what was found, the limits of that check, and the source. Shown, Partly shown, Only said or Does not hold.") },
  { id: "16-larp", kind: "steps", theme: "oxide", shot: "doc-method", kicker: "Story", head: "One lie is a *Larp*.", steps: [["Holds up", "Every checked material claim matched"], ["Half there", "Some shown, the rest only said"], ["Just talk", "Nothing could be shown"], ["Larp", "At least one claim is contradicted"]],
    caption: end("Story verdicts: Holds up, Half there, Just talk, Larp. A single material claim that the chain or the sources contradict makes the story a Larp.") },
  { id: "17-hype", kind: "type", shot: "claims", kicker: "No vouching", head: "Partners, audits, team: *only said*.", sub: "There is no reproducible check for them here, so ElyLarp never marks them shown.",
    caption: end("Partnerships, audits and team identity cannot be proven from a chain and a website. ElyLarp keeps them as \"Only said\" instead of pretending to verify them.") },
  { id: "18-holders", kind: "type", shot: "holders", kicker: "Holders", head: "Every transfer, *replayed*.", sub: "From block 0 to one checkpoint, reconciled with totalSupply() and balanceOf().",
    caption: end("The holder list is not scraped from a chart. ElyLarp replays every Transfer from block 0 and reconciles the result with the contract's own totalSupply() and balanceOf(). When RPC log limits block a full replay, indexed top wallets are verified on chain via Multicall3.") },
  { id: "19-flags", kind: "steps", shot: "findings", kicker: "Bunched?", head: "Three flags. *Fixed lines.*", steps: [["15%", "One wallet holds 15% or more of circulating"], ["50%", "The top ten hold 50% or more"], ["5%", "The first mint's receiver still holds 5% or more"]],
    caption: end("Holders read \"Spread out\" or \"Bunched\". Bunched means at least one fixed flag fired: one wallet with 15%+, the top ten with 50%+, or the first mint's receiver still holding 5%+. If the ledger can't be completed, it says \"Not read\" and draws no conclusion.") },
  { id: "20-pools", kind: "type", shot: "holders", kicker: "Fair shares", head: "Pools are not *holders*.", sub: "Pools, pool managers, launchpads, lockers and burn addresses are left out of shares and listed apart.",
    caption: end("A V4 pool manager holding half the supply is not a whale. ElyLarp recognises pools, launchpads, lockers and burn addresses on chain and leaves them out of the holder shares.") },
  { id: "21-levers", kind: "steps", shot: "controls", kicker: "Contract", head: "Who can *pull levers*?", steps: [["Hands off", "No live owner with mint or block powers"], ["Has levers", "Admin functions with a live owner, or a proxy"], ["Live levers", "Mint or block powers live, or an admin-held upgrade"]],
    caption: end("ElyLarp reads the owner, the proxy and its admin, and the administrative functions found in the deployed code. Hands off, Has levers or Live levers.") },
  { id: "22-market", kind: "type", shot: "market", kicker: "Right now", head: "Price never moves a *verdict*.", sub: "Price, liquidity and volume are shown with their source and time, and kept apart from the verdicts.",
    caption: end("Right now: price, liquidity, volume and 24h change, labelled with their source and timestamp. A coin pumping does not make its story truer: market figures never change a verdict.") },
  { id: "23-sources", kind: "type", shot: "sources", kicker: "Receipts", head: "Every source, *on the page*.", sub: "Each report keeps the sources it read and every line of its log.",
    caption: end("Nothing to take on faith: each report lists what it read (chain, listing, website, X, Telegram, GitHub) and keeps the full log, with the rule versions.") },
  { id: "24-board", kind: "type", shot: "board", kicker: "The board", head: "On Elysium *now*.", sub: "Trending Elysium coins, refreshed every 3 minutes, with ElyLarp's latest verdict beside each one.",
    caption: end("The board lists trending Elysium coins, refreshed every 3 minutes. Checked coins carry their story and holder chips; the rest have a Check button.") },
  { id: "25-recent", kind: "type", shot: "recent", kicker: "Public record", head: "Kept for *30 days*.", sub: "Recent checks stay on the record. Checks with your own claim or links stay off the list.",
    caption: end("Reports are public evidence about coins and are kept 30 days. A check you add your own claim or links to is not listed (anyone with its link can still open it).") },
  { id: "26-limits", kind: "type", theme: "oxide", shot: "doc-limits", kicker: "Honest limits", head: "What it *can't* see.", sub: "No product click-through, no sell simulation, no audit verification. The docs say so plainly.",
    caption: end("ElyLarp does not run the product, simulate a sale, read lock contracts or verify audits and teams. Coins with more than about 60,000 transfers get holders marked \"Not read\". It is all in ElyLarp's docs.") },
  { id: "27-privacy", kind: "type", shot: "doc-privacy", kicker: "Privacy", head: "No wallet. *No cookies.*", sub: "No account, no analytics, no third-party scripts. Coin logos are served from ElyLarp itself.",
    caption: end("No account, no wallet, no cookies, no analytics, no third-party scripts. Use limits rely on a salted hash that is deleted within the hour.") },
  { id: "28-elysium", kind: "type", shot: "doc-sources", kicker: "One chain", head: "Elysium. *Nothing else.*", sub: "Chain 99901 only, read from Kinetiq's official RPC first, with the reader proven by chain ID and genesis.",
    caption: end("ElyLarp checks Elysium (chain 99901) and nothing else. Before reading, it proves the RPC is really Elysium by its chain ID and pinned genesis block. All sources are public; no keys.") },
  { id: "29-phone", kind: "phone", shot: "phone", kicker: "Anywhere", head: "Check from your *phone*.", sub: "Same check, same report, any screen.",
    caption: end("Works on phones (laid out from 320 px wide up): paste from the chat you are in and get the same streamed check and full report.") },
  { id: "30-theme", kind: "type", shot: "report-light", kicker: "Two stones", head: "Bone or *basalt*.", sub: "A light and a dark theme. The check itself always runs on the dark stone.",
    caption: end("Light or dark, your choice is kept in your browser. Either way the check runs on the dark stone, and each verdict is a streak in gold, ochre, ash or oxide.") },
  { id: "31-evidence", kind: "type", shot: "report", kicker: "Read it right", head: "Evidence, *not advice*.", sub: "A check is evidence at one moment. Not financial advice, and never a guarantee.",
    caption: end("ElyLarp tells you which parts of a coin's story the evidence supports, at one block. It is not financial advice, and \"Holds up\" is not a promise about anyone's intentions.") },
  { id: "40-video", kind: "video", pin: true, caption: `ElyLarp in 70 seconds.

Paste an Elysium coin and one check answers three questions:
- Story: does what it says match its sources and its chain? Each claim is marked Shown, Partly shown, Only said or Does not hold.
- Holders: replayed from every transfer since block 0 and reconciled with the contract.
- Right now: price, liquidity and the last day's trading (never part of a verdict).

No score, no wallet, no account. Elysium (chain 99901) only.

${SIGN}` },
];
