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
- **Scores (changed 15 Dec 2026, owner asked for LarpCheck parity):** story 0–100 + seven words (Real, Mostly real, Half there, Just talk, Leans larp, Larp, Scam flag), holders 0–100 + four words (Fair, Okay, Bunched, Rigged), total = average. Rule elylarp-score-v1 in `src/check/score.ts`.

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

## Marketing kit (`marketing/`, 15 Dec 2026)

- Design (redone 15 Dec at the owner's request: more marketable, nothing that reads as AI-made): flat solid brand
  colours (basalt, bone, gold, verd, oxide), the slab mark redrawn as vector SVG, Inter Tight + JetBrains Mono, and
  real site screenshots cropped large so they bleed off the frame. No Gemini imagery. Official domain **elylarp.app** (owner, 15 Dec) is on every frame, caption and the video close (it was left out earlier while the site
  is not official yet). The site itself still uses the Gemini logo and hero.
- `node marketing/shoot.mjs https://elylarp.itstest.workers.dev <report-id> [coin]` → `shots/` (report iHkjZqSGLokLqO9b
  = $LEASH); `node marketing/render.mjs` → `exports/*.jpg`. Copy in `posts.mjs`, every claim taken from the docs.
- Video (`marketing/video/`): `voice.mjs` (edge-tts en-GB-RyanNeural) → `render.mjs` (flat scenes, colour-panel wipes)
  → `music.mjs` (original synth track, D Dorian 112 BPM) → `mux.mjs` → `elylarp.mp4` (70.4 s).
- Posted to @bullpostek with @TheWarpdBot (`TG_ENV_FILE=D:/Github-Cloudflare-Projects/threadsium/marketing/.env`,
  `TELEGRAM_CHAT=@bullpostek`): logo 1590, banner 1591, intro 1592 (pinned), bullposts 1594–1615, video 1616 (pinned).
  All photo posts were edited in place to the new design. Receipts in `marketing/receipts.json` (untracked).
  After any change: re-render, then `telegram.mjs --edit <ids>`.
- Rotate the bot token in @BotFather (it was pasted into chat in an earlier project).

## LarpCheck parity (15 Dec 2026, uncommitted)

Owner chose: Claude agent + browser investigator, free daily credits with no sign-in, board lists and filters, TG and X bots. Same functions as larpcheck.app, ElyLarp's own words and look.

- **Investigator** `src/agent/investigate.ts`: a Messages API tool loop (open_page, click, type_text, scroll, github_repo, finish) on `claude-opus-5-5` (override: var `ELYLARP_AGENT_MODEL`). It uses effort medium and server-side refusal fallbacks (`fallbacks: "default"`). It drives Cloudflare Browser Rendering (`BROWSER` binding, `@cloudflare/puppeteer`, needs `nodejs_compat`), streams a screenshot after each action, and opens public https only. Caps: 18 tool calls, 95 s, `ELYLARP_AGENT_DAILY_CAP` (default 150 runs a day). Off until the `ANTHROPIC_API_KEY` secret is set.
- **Credits** (`src/store.ts`): 3 free checks per visitor per UTC day (salted IP hash), at most 3 a minute, 300 for everyone per hour. Reuse within 10 min and opening reports are free. `GET /api/credits`.
- **Board** `/board`: lists latest / most checked / most real / least real. Search by name, $ticker, CA or dev wallet. Filters for story, holders, rank by and window. Table or cards. Side lists for most checked and devs. `GET /api/checks`.
- **Right now**: `GET /api/now/<ca>?since=<price>` for Rising/Flat/Falling and the move since the check. `GET /api/quick/<ca>` gives the pre-check holder word from AgoraDEX's index.
- **X bot** `src/xbot.ts`: cron `*/5 * * * *` reads mentions and replies with OAuth 1.0a. Off until `BRAND.x` and the secrets `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN` and `X_ACCESS_SECRET` are set. Needs a paid X API tier. Telegram replies now carry the scores.
- **Migration** `0002_scores_board.sql`: score, dev and price columns, plus a `kv` table. Run `npm run db:migrate` before deploying.
- Known: local `wrangler dev` logs "Uncaught Error: internal error" during the chain read. HEAD 80068c5 does the same and the check still finishes.
