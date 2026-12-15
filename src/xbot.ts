// The X bot: someone posts "@<bot> check <coin>" (or replies to a coin's post with "@<bot> check") and the bot answers
// with the scores and the report link. X has no free push for mentions, so a cron trigger reads the bot's mentions every
// few minutes (GET /2/users/:id/mentions since the last one read) and replies with POST /2/tweets. Requests are signed
// with OAuth 1.0a as the bot's own account. Off until BRAND.x and the four X_* secrets exist. Each X user spends the
// same free daily checks as a website visitor.

import { BRAND } from "./brand.ts";
import { scoresOf } from "./check/score.ts";
import { checkFlow, type Env } from "./index.ts";
import { Store } from "./store.ts";

export const X_LIMITS = { mentionsPerRun: 5 } as const;
export const xReady = (env: Env) => Boolean(BRAND.x && env.X_API_KEY && env.X_API_SECRET && env.X_ACCESS_TOKEN && env.X_ACCESS_SECRET);

const enc = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** The OAuth 1.0a Authorization header (HMAC-SHA1) for one request; query parameters are part of the signature. */
export async function oauthHeader(method: string, url: string, keys: { key: string; secret: string; token: string; tokenSecret: string }, nonce = crypto.randomUUID().replace(/-/g, ""), timestamp = Math.floor(Date.now() / 1000).toString()): Promise<string> {
  const u = new URL(url);
  const oauth: Record<string, string> = { oauth_consumer_key: keys.key, oauth_nonce: nonce, oauth_signature_method: "HMAC-SHA1", oauth_timestamp: timestamp, oauth_token: keys.token, oauth_version: "1.0" };
  const params = [...u.searchParams.entries(), ...Object.entries(oauth)].map(([k, v]) => [enc(k), enc(v)]).sort(([a, x], [b, y]) => a === b ? (x < y ? -1 : 1) : a < b ? -1 : 1);
  const base = [method.toUpperCase(), enc(`${u.origin}${u.pathname}`), enc(params.map(([k, v]) => `${k}=${v}`).join("&"))].join("&");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`${enc(keys.secret)}&${enc(keys.tokenSecret)}`), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const signature = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(base)))));
  return `OAuth ${Object.entries({ ...oauth, oauth_signature: signature }).map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(", ")}`;
}

/** The coin asked about in a mention: the text after "@bot check", or after the mention itself. Null when not asked. */
export function mentionQuery(text: string, handle: string): string | null {
  const cleaned = text.replace(/https:\/\/t\.co\/\S+/g, "").trim();
  const match = new RegExp(`@${handle}\\b[\\s,:]*(?:check|scan|larp\\??)?\\s*(.*)$`, "is").exec(cleaned);
  if (!match) return null;
  const rest = match[1].replace(/@\w+/g, "").trim();
  return rest || null;
}

export async function runXBot(env: Env, origin: string, fetcher: typeof fetch = (i, init) => fetch(i, init)): Promise<void> {
  const keys = { key: env.X_API_KEY!, secret: env.X_API_SECRET!, token: env.X_ACCESS_TOKEN!, tokenSecret: env.X_ACCESS_SECRET! };
  const call = async (method: "GET" | "POST", url: string, body?: unknown) => {
    const response = await fetcher(url, { method, headers: { authorization: await oauthHeader(method, url, keys), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`X API ${method} ${new URL(url).pathname} answered ${response.status}`);
    return response.json() as Promise<Record<string, unknown>>;
  };
  const store = new Store(env.DB);
  let me = await store.getKv("x:me");
  if (!me) { const who = await call("GET", "https://api.x.com/2/users/me"); me = String((who.data as { id?: string } | undefined)?.id ?? ""); if (!me) return; await store.setKv("x:me", me); }
  const since = await store.getKv("x:since");
  const url = `https://api.x.com/2/users/${me}/mentions?max_results=${Math.max(5, X_LIMITS.mentionsPerRun)}&tweet.fields=author_id,referenced_tweets${since ? `&since_id=${since}` : ""}`;
  const page = await call("GET", url);
  const mentions = ((page.data ?? []) as { id: string; text: string; author_id?: string }[]).slice(0, X_LIMITS.mentionsPerRun).reverse();
  for (const mention of mentions) {
    await store.setKv("x:since", mention.id); // Advance first: a mention is answered at most once, even if the reply fails.
    if (mention.author_id === me) continue;
    const q = mentionQuery(mention.text, BRAND.x!); if (!q) continue;
    let failure = "";
    const done = await checkFlow(env, q, `x:${mention.author_id ?? mention.id}`, "x", origin, (event) => { if (event.t === "error") failure = event.message; if (event.t === "choose") failure = `${event.text} Reply with the contract address.`; }).catch(() => null);
    const text = done ? replyText(done.result, `${origin}/r/${done.id}`) : `${(failure || "No Elysium coin found in that post.").slice(0, 230)}`;
    await call("POST", "https://api.x.com/2/tweets", { text, reply: { in_reply_to_tweet_id: mention.id } }).catch((error: Error) => console.error("x reply", error.message));
  }
}

/** The reply: scores and words on two lines and the link, under 280 characters. */
export function replyText(r: Parameters<typeof scoresOf>[0], link: string): string {
  const sc = scoresOf(r); const sym = (r.target?.symbol ?? "?").replace(/^\$+/, "");
  return [`$${sym} on Elysium`, `Story ${sc.story}/100 · ${sc.storyWord}`, `Holders ${sc.holders ?? "—"}${sc.holders !== null ? "/100" : ""} · ${sc.holdersWord}`, `Total ${sc.total}`, link, "Evidence, not advice."].join("\n").slice(0, 280);
}
