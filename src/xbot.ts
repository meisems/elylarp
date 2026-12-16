// The X bot: someone posts "@<bot> check <coin>" (or replies to a coin's post with "@<bot> check") and the bot answers
// with the scores and the report link. X has no free push for mentions, so a cron trigger reads the bot's mentions every
// few minutes (GET /2/users/:id/mentions since the last one read) and replies with POST /2/tweets. Supports OAuth 2.0
// PKCE user context with rotating refresh tokens stored in D1 kv (required for X apps created on/after Dec 1, 2026)
// as well as legacy OAuth 1.0a. Off until BRAND.x and either OAuth 2.0 or OAuth 1.0a secrets exist.

import { BRAND } from "./brand.ts";
import { scoresOf } from "./check/score.ts";
import { checkFlow, type Env } from "./index.ts";
import { Store } from "./store.ts";

export const X_LIMITS = { mentionsPerRun: 5 } as const;
const oauth2Ready = (env: Env) => Boolean(env.X_CLIENT_ID && env.X_CLIENT_SECRET);
const oauth1Ready = (env: Env) => Boolean(env.X_API_KEY && env.X_API_SECRET && env.X_ACCESS_TOKEN && env.X_ACCESS_SECRET);
export const xReady = (env: Env) => Boolean(BRAND.x && (oauth2Ready(env) || oauth1Ready(env)));

const enc = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

interface StoredOAuth2 { accessToken: string; refreshToken: string; expiresAt: number }
interface StoredPkce { state: string; verifier: string; redirectUri: string; at: number }

async function exchangeOAuth2Token(env: Env, params: URLSearchParams, fetcher: typeof fetch): Promise<StoredOAuth2> {
  const basic = btoa(`${env.X_CLIENT_ID}:${env.X_CLIENT_SECRET}`);
  const response = await fetcher("https://api.x.com/2/oauth2/token", {
    method: "POST",
    headers: { authorization: `Basic ${basic}`, "content-type": "application/x-www-form-urlencoded" },
    body: params.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!response.ok || !body.access_token) {
    throw new Error(`X OAuth 2.0 token error (${response.status}): ${body.error_description || body.error || "no access token"}`);
  }
  const expiresIn = typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : 7200;
  return { accessToken: body.access_token, refreshToken: body.refresh_token ?? "", expiresAt: Date.now() + expiresIn * 1000 };
}

/** Starts OAuth 2.0 Authorization Code + PKCE for the bot account, storing verifier/state in D1 kv. */
export async function startXAuth(env: Env, redirectUri: string): Promise<string> {
  if (!oauth2Ready(env)) throw new Error("X_CLIENT_ID and X_CLIENT_SECRET must be configured.");
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  await new Store(env.DB).setKv("x:pkce", JSON.stringify({ state, verifier, redirectUri, at: Date.now() } satisfies StoredPkce));
  const url = new URL("https://x.com/i/oauth2/authorize");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", env.X_CLIENT_ID!);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", "tweet.read tweet.write users.read offline.access");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

/** Completes OAuth 2.0 PKCE callback, stores tokens in D1 kv, and caches the bot user ID. */
export async function finishXAuth(env: Env, code: string, state: string, fetcher: typeof fetch = (i, init) => fetch(i, init)): Promise<{ id: string; username: string | null }> {
  if (!oauth2Ready(env)) throw new Error("X_CLIENT_ID and X_CLIENT_SECRET must be configured.");
  const store = new Store(env.DB);
  const raw = await store.getKv("x:pkce");
  let pkce: StoredPkce | null = null;
  try { pkce = raw ? JSON.parse(raw) as StoredPkce : null; } catch { pkce = null; }
  if (!pkce || !pkce.state || pkce.state !== state || Date.now() - pkce.at > 15 * 60_000) {
    throw new Error("Invalid or expired OAuth state.");
  }
  await store.setKv("x:pkce", "");
  const token = await exchangeOAuth2Token(env, new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: pkce.redirectUri,
    code_verifier: pkce.verifier,
  }), fetcher);
  await store.setKv("x:oauth2", JSON.stringify(token));
  const meRes = await fetcher("https://api.x.com/2/users/me", {
    headers: { authorization: `Bearer ${token.accessToken}` },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  const meJson = meRes?.ok ? await meRes.json().catch(() => null) as { data?: { id?: string; username?: string } } | null : null;
  const id = String(meJson?.data?.id ?? "");
  if (id) await store.setKv("x:me", id);
  return { id, username: meJson?.data?.username ?? null };
}

async function getOAuth2AccessToken(env: Env, store: Store, fetcher: typeof fetch, forceRefresh = false): Promise<string | null> {
  const raw = await store.getKv("x:oauth2");
  let saved: StoredOAuth2 | null = null;
  try { saved = raw ? JSON.parse(raw) as StoredOAuth2 : null; } catch { saved = null; }
  if (!forceRefresh && saved?.accessToken && saved.expiresAt > Date.now() + 60_000) return saved.accessToken;
  const refresh = saved?.refreshToken || env.X_REFRESH_TOKEN;
  if (!refresh) return null;
  const next = await exchangeOAuth2Token(env, new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refresh,
  }), fetcher);
  const merged: StoredOAuth2 = { accessToken: next.accessToken, refreshToken: next.refreshToken || refresh, expiresAt: next.expiresAt };
  await store.setKv("x:oauth2", JSON.stringify(merged));
  return merged.accessToken;
}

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

export interface MentionTweet {
  id: string;
  text: string;
  author_id?: string;
  in_reply_to_user_id?: string;
  referenced_tweets?: { type: "replied_to" | "quoted" | "retweeted"; id: string }[];
  entities?: { urls?: { url?: string; expanded_url?: string }[] };
}

const HAS_COIN_HINT = /0x[0-9a-fA-F]{40}|\$[A-Za-z][A-Za-z0-9]{0,14}\b|https?:\/\/\S+/;

function expandTweetText(tweet: Pick<MentionTweet, "text" | "entities">): string {
  let text = tweet.text;
  for (const u of tweet.entities?.urls ?? []) {
    const exp = u.expanded_url;
    if (!exp || /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[^/]+\/status\//i.test(exp)) continue;
    if (u.url && text.includes(u.url)) text = text.replace(u.url, exp);
    else if (!text.includes(exp)) text += ` ${exp}`;
  }
  return text.replace(/https:\/\/t\.co\/\S+/g, "").trim();
}

/** The coin asked about in a mention: text after "@bot check" / "@bot", or coin text before "@bot". Null when none. */
export function mentionQuery(text: string, handle: string): string | null {
  const cleaned = text.replace(/https:\/\/t\.co\/\S+/g, "").trim();
  const re = new RegExp(`@${handle}\\b[\\s,:]*(?:check|scan|larp\\??)?\\s*(.*)$`, "is");
  const match = re.exec(cleaned);
  if (!match) return null;
  const rest = match[1].replace(/@\w+/g, "").trim();
  if (rest) return rest;
  const before = cleaned.slice(0, match.index).replace(/@\w+/g, "").trim();
  return HAS_COIN_HINT.test(before) ? before : null;
}

/** Resolves a check query from the mention itself, or from a replied-to/quoted project post when the mention tags @bot. */
export function resolveMentionQuery(mention: MentionTweet, ref: MentionTweet | null, handle: string): string | null {
  const mText = expandTweetText(mention);
  const direct = mentionQuery(mText, handle);
  if (direct && HAS_COIN_HINT.test(direct)) return direct;
  if (ref) {
    const rText = expandTweetText(ref);
    if (HAS_COIN_HINT.test(rText)) return direct ? `${rText} ${direct}` : rText;
  }
  if (!direct) return null;
  const explicitCmd = new RegExp(`@${handle}\\b[\\s,:]*(?:check|scan|larp)\\b`, "i").test(mText);
  const singleTicker = /^[A-Za-z][A-Za-z0-9]{1,14}$/.test(direct);
  return explicitCmd || singleTicker ? direct : null;
}

export async function runXBot(env: Env, origin: string, fetcher: typeof fetch = (i, init) => fetch(i, init)): Promise<void> {
  const store = new Store(env.DB);
  const useOAuth2 = oauth2Ready(env);
  let bearer = useOAuth2 ? await getOAuth2AccessToken(env, store, fetcher) : null;
  if (useOAuth2 && !bearer) return;
  const keys = !useOAuth2 ? { key: env.X_API_KEY!, secret: env.X_API_SECRET!, token: env.X_ACCESS_TOKEN!, tokenSecret: env.X_ACCESS_SECRET! } : null;
  const call = async (method: "GET" | "POST", url: string, body?: unknown, retried = false): Promise<Record<string, unknown>> => {
    const auth = useOAuth2 ? `Bearer ${bearer}` : await oauthHeader(method, url, keys!);
    const response = await fetcher(url, { method, headers: { authorization: auth, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
    if (useOAuth2 && response.status === 401 && !retried) {
      bearer = await getOAuth2AccessToken(env, store, fetcher, true);
      if (bearer) return call(method, url, body, true);
    }
    if (!response.ok) throw new Error(`X API ${method} ${new URL(url).pathname} answered ${response.status}`);
    return response.json() as Promise<Record<string, unknown>>;
  };
  let me = await store.getKv("x:me");
  if (!me) { const who = await call("GET", "https://api.x.com/2/users/me"); me = String((who.data as { id?: string } | undefined)?.id ?? ""); if (!me) return; await store.setKv("x:me", me); }
  const since = await store.getKv("x:since");
  const url = `https://api.x.com/2/users/${me}/mentions?max_results=${Math.max(5, X_LIMITS.mentionsPerRun)}&tweet.fields=author_id,in_reply_to_user_id,referenced_tweets,entities&expansions=referenced_tweets.id${since ? `&since_id=${since}` : ""}`;
  const page = await call("GET", url) as { data?: MentionTweet[]; includes?: { tweets?: MentionTweet[] } };
  const byId = new Map((page.includes?.tweets ?? []).map((tweet) => [tweet.id, tweet]));
  const mentions = (page.data ?? []).slice(0, X_LIMITS.mentionsPerRun).reverse();
  for (const mention of mentions) {
    await store.setKv("x:since", mention.id); // Advance first: a mention is answered at most once, even if the reply fails.
    if (mention.author_id === me || mention.in_reply_to_user_id === me) continue;
    const parentId = mention.referenced_tweets?.find((r) => r.type === "replied_to")?.id;
    const parent = parentId ? byId.get(parentId) : undefined;
    if (parent?.author_id === me) continue;
    const quotedId = mention.referenced_tweets?.find((r) => r.type === "quoted")?.id;
    const quoted = quotedId ? byId.get(quotedId) : undefined;
    const ref = (parent && parent.author_id !== me ? parent : null) ?? (quoted && quoted.author_id !== me ? quoted : null);
    const q = resolveMentionQuery(mention, ref, BRAND.x!); if (!q) continue;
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
