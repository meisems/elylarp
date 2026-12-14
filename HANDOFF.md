# ElyLarp — handoff (private)

Started 14 Dec 2026 (Asia/Manila). Updated every ~15% of progress, as the owner asks.

## What it is

A larp checker for Elysium (chain 99901) only. Paste a coin (0x address, $TICKER, launchpad/explorer link, or an X post
that names it) and one check answers three questions — is the story real, are the holders fair, what is it doing right
now — while you watch each step run. Built fresh from Larpsium's `main` (round 57, cb90f74; copied with `git archive`,
the larpsium checkout was not touched) and LarpCheck's mechanism (not its wording, look or 0–100 score).

## Progress

- **~30% (14 Dec):** project skeleton, chain reader, narrative rules and an on-demand check runner; no UI yet.
- **~60% (14 Dec):** UI (touchstone design, streamed live check, board, report, docs), D1 store and quotas, Telegram webhook.
- **~95% (14 Dec):** Gemini hero background (D:\\Downloads\\GEMINI PHOTOS\\elylarp-touchstone-bg.jpeg; WebP 768/1344 in public/img);
  17 tests pass (11 rule tests carried over, 6 ElyLarp tests); live $LEASH check end to end on wrangler dev: 48,296
  transfers replayed, 1,394 holders, balances reconcile with totalSupply, 12/12 balanceOf match, report rendered.
  Logo: Gemini render (GEMINI PHOTOS\\elylarp-logo.jpeg), white cut out by edge flood fill; 96/192 px WebP mark,
  32 px favicon, 180 px touch icon. Checked at 320–1920 px, light and dark: no horizontal scroll. README with dashboard deploy steps written.

## Decisions (and why)

- **Kept from Larpsium:** chain reader (token-evidence-v2: checkpoint, holder ledger reconciled with totalSupply and
  balanceOf, controls, selector inventory, launch record from the first-mint tx, wallet links), distribution-flags-v1,
  narrative-v1 claim labels and assessment, lore-v1, socials-v1 (X profile via fxtwitter/oEmbed, Telegram page), the
  guarded page capture (HTTPS only, DNS-checked, 512 KB, no scripts), network gate (chain ID + pinned genesis).
- **Dropped:** Telegram job queue + cron, X replies (paid X API), community rooms (Durable Objects), swap desk, bridge,
  graves/lifecycle, launchpad rankings, stats, 9-language i18n, AI lore (needs paid keys), the LarpCheck API cross-check,
  the launchpad adapters (ELYXA, Kleos, Ascend, Stockium, Boxa index) — on 14 Dec ELYXA did not answer, kleos.fun has no
  DNS record, and the market now centres on new venues (Montra, Uniswap v4, Ramses) that GeckoTerminal covers.
  Their pinned infrastructure addresses were kept (src/lib/approvals.ts) so pool managers never count as holders.
- **New:** GeckoTerminal (network `elysium`) for the trending board, "Right now", $TICKER search and the coin's listed
  description (src/chain/gecko.ts), cached at the edge. Shared V4 pool managers are recognised on chain
  (extsload + protocolFeeController) instead of a hand list. The holder ledger halves log ranges when Kinetiq's official
  RPC caps an answer at 10,000 logs, and backs off when it rate-limits bursts.
- **Network record updated:** Kinetiq now documents 99901 as Elysium mainnet (docs: connecting-to-elysium), official RPC
  rpc.elysium.kinetiq.xyz (Conduit), explorer elysium.kinetiq.xyz/explorer. rpc.volta.family is closed.
- **No 0–100 score is shown** (the fairness number from Larpsium is kept in data only, not displayed).

## Environment notes (this machine)

- The local DNS resolver is a **Whalebone security sinkhole**: it intermittently answers crypto hosts (rpc.elysium.kinetiq.xyz,
  boxa.club, elyscan.live, kleos.fun) with a sinkhole address whose TLS certificate is "Whalebone Sinkhole Intermediate CA".
  Local runs then fail with "could not connect". This is the network, not the code; it was not bypassed. Cloudflare's
  network does not use this resolver.
- Kinetiq's public RPC (Conduit) answers "Rate Limit Exceeded" to bursts of eth_getLogs; the splitter sends 3 at a time.

## Open risks

- **Workers Free CPU limit (10 ms per request).** Replaying a large holder ledger (tens of thousands of logs) is CPU
  heavy; on the Free plan such checks may fail with error 1102. Owner decision needed (see "Owner must provide").
- Busy Montra coins (BLOB, HERMES) have over 60,000 Transfer events; their holder ledger is reported as incomplete.

- Kinetiq explorer link paths (/explorer/token/…, /explorer/address/…) are assumed: the explorer answered 429 to the probe.
- Not checked: Safari/Firefox, a real phone, field speed data, the Telegram bot against Telegram (no token).

## Owner must provide

Domain; X handle; Telegram bot username + token + webhook secret (optional); ELYLARP_HASH_SALT; creating the D1 database
and its ID; Workers Free vs Paid (CPU); the go-ahead to create a GitHub repo, push and deploy. Optional: an ElyLarp token
contract (none is linked).
