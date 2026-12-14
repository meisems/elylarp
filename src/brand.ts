// ElyLarp's brand config: the one place for its name, links and rule versions. Every value the owner has not given yet
// is `null` and marked UNSET; pages and bots hide what is unset instead of inventing it. Nothing here is a secret:
// the Telegram bot token lives only in the Worker secret ELYLARP_TELEGRAM_TOKEN.

export const BRAND = {
  name: "ElyLarp",
  tagline: "Is this Elysium coin's story real?",
  /** Chain 99901 is the only network ElyLarp reads. */
  chainId: 99901,
  /** UNSET: the public domain (e.g. "https://elylarp.example"). Until then, the request's own origin is used. */
  domain: null as string | null,
  /** UNSET: X handle without "@". */
  x: null as string | null,
  /** UNSET: Telegram bot username without "@" (the bot is off until this and its token secret exist). */
  telegramBot: null as string | null,
  /** UNSET: Telegram community link. */
  telegramGroup: null as string | null,
  /** UNSET: ElyLarp's own token on Elysium, if the owner launches one. ElyLarp never assumes it has one. */
  token: null as { address: string; symbol: string } | null,
} as const;

/** Rule versions every stored result carries, so an old result is always read under the rules that made it. */
export const RULES = {
  check: "elylarp-check-v1",
  narrative: "narrative-v1",
  distribution: "distribution-flags-v1",
  input: "elylarp-input-v1",
  verdict: "elylarp-verdict-v1",
} as const;
