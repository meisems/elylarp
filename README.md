# ElyLarp

Paste an Elysium coin (chain 99901) and ElyLarp runs one check you can watch step by step: is its story real, are its
holders spread out, and what is it doing right now. It reads the contract and replays every Transfer on chain, reads the
coin's own website, X profile, Telegram page and listed description, and says which claims the chain or the pages
show and which are only said. An AI investigator then uses the product in a real browser. Each check gets a story score and a holder score (0–100, each with a word), a total, and the evidence behind them.

- **Story:** Holds up · Half there · Just talk · Larp
- **Holders:** Spread out · Bunched · Not read (when the full transfer history could not be read)
- **Contract:** Hands off · Has levers · Live levers · Not read
- **Right now:** price, fully diluted value, liquidity, 24 h change (GeckoTerminal; ElyLarp recomputes FDV from on-chain supply)

Public method, sources, limits and privacy pages are served at `/docs`.

## Run locally

```powershell
npm install
copy .dev.vars.example .dev.vars
npm run db:migrate:local
npm run dev
```

Then open http://127.0.0.1:8811. `npm run check` runs the typecheck and the tests.

## Cloudflare services (one role each)

| Service | Role | Free-plan boundary to watch |
|---|---|---|
| Workers | Pages, the streamed check, the report API, the optional Telegram webhook | 100,000 requests/day; **10 ms CPU per request** (see below) |
| Workers Static Assets | Hashed images in `public/img` (immutable cache) | Static asset requests are free and unlimited |
| D1 (`elylarp`) | Saved reports (kept 30 days), check quotas, first-seen page captures | 5 GB, 5 M rows read / 100 k rows written per day |
| Cache API | GeckoTerminal answers (60 s–10 min) and coin logos at the edge | Per data centre; not shared globally |

No cron triggers, no Durable Objects, no queues: every check runs only when someone asks for one. Limits from
Cloudflare's docs as of 14 Dec 2026; check the current pages before relying on them.

**CPU:** replaying a big coin's ledger (tens of thousands of transfers) can exceed the Free plan's 10 ms CPU per
request, and such checks would fail with error 1102. Workers Paid (5 USD/month, 30 s CPU by default) removes that.
Not decided yet: owner's call.

## Deploy (Cloudflare dashboard, Git)

Not done yet: this needs the owner's go-ahead.

1. Push this repository to GitHub (private or public).
2. Cloudflare dashboard → **Storage & Databases → D1 → Create** a database named `elylarp`; copy its ID into
   `wrangler.jsonc` (`d1_databases[0].database_id`, currently a zero placeholder) and commit.
3. Run the migration once: `npx wrangler d1 migrations apply elylarp --remote` (or paste `migrations/0001_elylarp.sql`
   into the D1 console).
4. **Workers & Pages → Create → Import a repository**, pick the repo. Build command: none. Deploy command:
   `npx wrangler deploy`. Leave non-production branch builds on if you want preview builds (preview URLs are off in
   `wrangler.jsonc`; turn `preview_urls` on to get them).
5. **Settings → Variables and secrets**: `ELYLARP_PUBLIC_URL` (text, e.g. `https://your-domain`), and secrets
   `ELYLARP_HASH_SALT` (any long random string). For the Telegram bot only: `ELYLARP_TELEGRAM_TOKEN` and
   `ELYLARP_TELEGRAM_SECRET`, plus `telegramBot` in `src/brand.ts`.
6. **Settings → Domains & Routes**: add the custom domain.
7. Telegram (optional): `https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<domain>/api/telegram&secret_token=<SECRET>`.
8. Watch **Workers → elylarp → Metrics** (requests, CPU time, errors) and **D1 → Metrics**. Roll back from
   **Deployments → previous version → Rollback**.

## Brand placeholders

All public handles live in `src/brand.ts` and are `null` until the owner sets them: domain, X handle, Telegram bot and
group, and an optional token contract. Nothing is linked while they are unset.

## Credits

The logo and the hero background are AI renders (Google Gemini, Nano Banana, 14 Dec 2026), not human-made art.
Market data: GeckoTerminal public API. Chain data: Elysium public RPCs (Kinetiq, elyscan, agoradex, boxa).
