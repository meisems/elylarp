// ElyLarp's own pieces: paste reading, report storage and quotas, and the Worker's routes and headers.
// The report fixture is a real local check of $LEASH (14 Dec 2026), saved from /api/r on wrangler dev.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readIntake } from "../src/check/input.ts";
import { distributionFrom } from "../src/check/distribution.ts";
import { networkGate, resetGateCache } from "../src/check/network-gate.ts";
import { findDeployBlock, type TokenEvidence } from "../src/chain/evidence.ts";
import { elysiumMarketAndInfo, resetElysiumApiMemo, searchElysiumTokens } from "../src/chain/elysium-api.ts";
import { decodeBalances, ELYSIUM_GENESIS, encodeBalances, resetRpcState, Rpc } from "../src/chain/rpc.ts";
import { resolveText } from "../src/intake.ts";
import { networkWithRpc, parseRpcUrls, PRIMARY_NETWORK } from "../src/lib/network.ts";
import { FREE_CHECKS_PER_DAY, Store, QUOTAS, visitorKey } from "../src/store.ts";
import { scoresOf } from "../src/check/score.ts";
import type { CheckResult } from "../src/check/check-result.ts";
import { memoryD1 } from "./d1.ts";
import worker from "../src/index.ts";
import { finishXAuth, mentionQuery, resolveMentionQuery, runXBot, startXAuth, xReady } from "../src/xbot.ts";

const LEASH = "0x0d442948a8748f0296af853c85ec054d875c010f";
const fixture = JSON.parse(readFileSync(new URL("./fixtures/leash-report.json", import.meta.url), "utf8")).result as CheckResult;

test("paste reading: an address is a check, a $TICKER or bare word a lookup, an X post a post, several addresses a choice", () => {
  const one = readIntake(`look at ${LEASH.toUpperCase().replace("0X", "0x")} https://getleash.app`);
  assert.equal(one.type, "check");
  if (one.type === "check") { assert.equal(one.input.address, LEASH); assert.deepEqual(one.input.urls, ["https://getleash.app/"]); }
  assert.deepEqual(readIntake("$leash"), { type: "ticker", symbol: "LEASH", urls: [], claim: null, notes: [] });
  assert.equal(readIntake("leash").type, "ticker");
  const post = readIntake("https://x.com/someone/status/1234567890123");
  assert.equal(post.type, "post");
  assert.equal(readIntake(`${LEASH} 0x${"ab".repeat(20)}`).type, "choose");
  assert.equal(readIntake("").type, "refuse");
  assert.equal(readIntake("hello there friend how are you").type, "refuse");
});

test("paste reading: chart and launchpad pages give the address but are not read as story sources", () => {
  const intake = readIntake(`https://www.geckoterminal.com/elysium/pools/${LEASH}`);
  assert.equal(intake.type, "check");
  if (intake.type === "check") assert.deepEqual(intake.input.urls, []);
});

test("reports: saved, read back, newest listed per coin, unlisted never reused", async () => {
  let now = 1_800_000_000_000;
  const store = new Store(memoryD1().db, () => now);
  const listed = await store.save(fixture, { listed: true, via: "web" });
  now += 1000;
  await store.save(fixture, { listed: false, via: "web" });
  assert.equal((await store.report(listed))?.row.address, LEASH);
  assert.equal(await store.report("../etc"), null);
  assert.equal((await store.latestFor(LEASH, 60_000))?.id, listed);
  now += 120_000;
  assert.equal(await store.latestFor(LEASH, 60_000), null);
  assert.equal((await store.verdicts([LEASH])).get(LEASH)?.id, listed);
  assert.equal((await store.recent()).length, 1);
});

test("free checks: a visitor gets the documented checks per UTC day, credits count down, and they come back after midnight", async () => {
  let now = Date.UTC(2026, 11, 15, 9, 0, 0);
  const store = new Store(memoryD1().db, () => now);
  const key = await visitorKey("203.0.113.7", "test-salt");
  assert.match(key, /^[0-9a-f]{32}$/);
  assert.deepEqual(await store.credits(key), { left: FREE_CHECKS_PER_DAY, of: FREE_CHECKS_PER_DAY, resetsAt: "2026-12-16T00:00:00.000Z" });
  for (let i = 0; i < FREE_CHECKS_PER_DAY; i++) { assert.deepEqual(await store.allow(key), { ok: true, left: FREE_CHECKS_PER_DAY - 1 - i }); now += QUOTAS.burst.windowMs + 1; }
  assert.equal((await store.credits(key)).left, 0);
  const refused = await store.allow(key);
  assert.equal(refused.ok, false);
  if (!refused.ok) { assert.equal(refused.scope, "day"); assert.ok(refused.retryAfter > 0 && refused.retryAfter <= 86_400); }
  now = Date.UTC(2026, 11, 16, 0, 0, 1);
  assert.deepEqual(await store.allow(key), { ok: true, left: FREE_CHECKS_PER_DAY - 1 });
  // The investigator's daily cap is separate from anyone's credits.
  assert.equal(await store.allowAgent(1), true);
  assert.equal(await store.allowAgent(1), false);
});

const env = () => ({ DB: memoryD1().db, ELYLARP_PUBLIC_URL: "https://elylarp.test", ELYLARP_HASH_SALT: "test-salt", ELYLARP_TELEGRAM_TOKEN: "", ELYLARP_TELEGRAM_SECRET: "" });
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const get = (path: string, init?: RequestInit, e = env()) => worker.fetch(new Request(`https://elylarp.test${path}`, init), e as never, ctx);

test("routes: docs are an allowlist, security headers are on every page, cross-site checks are refused, bot is off without its settings", async () => {
  const docs = await get("/docs/method");
  assert.equal(docs.status, 200);
  assert.match(docs.headers.get("content-security-policy") ?? "", /default-src 'none'.*frame-ancestors 'none'/);
  assert.equal(docs.headers.get("x-content-type-options"), "nosniff");
  assert.equal(docs.headers.get("cache-control"), "no-cache");
  assert.equal((await get("/docs/../wrangler.jsonc")).status, 404);
  assert.equal((await get("/docs/secrets")).status, 404);
  const cross = await get("/api/check", { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: JSON.stringify({ q: LEASH }) });
  assert.equal(cross.status, 403);
  assert.equal((await get("/api/telegram", { method: "POST", body: "{}" })).status, 404);
  const health = await get("/api/health");
  assert.equal(health.headers.get("cache-control"), "no-store");
  assert.match(await (await get("/robots.txt")).text(), /User-agent/);
});

test("report pages: a saved report renders its scores, words and total", async () => {
  const e = env();
  const id = await new Store(e.DB).save(fixture, { listed: true, via: "web" });
  const page = await get(`/r/${id}`, undefined, e);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /\$LEASH/);
  assert.match(html, /Story/);
  const sc = scoresOf(fixture);
  assert.match(html, new RegExp(`class="total-n"[^>]*>${sc.total}<`));
  assert.match(html, new RegExp(sc.storyWord));
  assert.match(html, /data-now="0x/);
  const api = await (await get(`/api/r/${id}`, undefined, e)).json() as { scores: { total: number } };
  assert.equal(api.scores.total, sc.total);
  assert.equal((await get("/r/nope-not-there", undefined, e)).status, 404);
});

test("home page and theme assets: boot overlay, dual theme marks, SVG favicons, and themed hero CSS are served", async () => {
  const homeRes = await get("/");
  assert.equal(homeRes.status, 200);
  const homeHtml = await homeRes.text();
  assert.match(homeHtml, /id="ely-boot"/);
  assert.match(homeHtml, /mark-light/);
  assert.match(homeHtml, /mark-dark/);
  assert.match(homeHtml, /id="ely-fav"/);

  for (const favPath of ["/favicon.svg", "/favicon-light.svg", "/favicon-dark.svg"]) {
    const res = await get(favPath);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /image\/svg\+xml/);
    assert.match(await res.text(), /<svg[^>]+viewBox="0 0 64 64"/);
  }

  const cssMatch = /href="(\/a\/site\.[^"]+\.css)"/.exec(homeHtml);
  assert.ok(cssMatch, "site.css link present");
  const css = await (await get(cssMatch[1])).text();
  assert.match(css, /touchstone-light-768/);
  assert.match(css, /touchstone-768/);
  assert.match(css, /boot-exit/);
  assert.match(css, /mark-dark/);

  const docsHtml = await (await get("/docs")).text();
  assert.doesNotMatch(docsHtml, /id="ely-boot"/);
});

test("network config: includes all 10 Elysium RPCs and parses RPC_URLS overrides", () => {
  assert.equal(PRIMARY_NETWORK.publicRpcUrls.length, 10);
  assert.ok(PRIMARY_NETWORK.publicRpcUrls.includes("https://rpc.elysium.kinetiq.xyz"));
  assert.ok(PRIMARY_NETWORK.publicRpcUrls.includes("https://rpc.montramarkets.xyz"));
  assert.ok(PRIMARY_NETWORK.publicRpcUrls.includes("https://rpc.agoradex.app"));
  assert.ok(PRIMARY_NETWORK.publicRpcUrls.includes("https://rpc.betweenquotes.xyz"));
  assert.ok(PRIMARY_NETWORK.publicRpcUrls.includes("https://rpc.ascendlaunch.xyz"));
  assert.ok(PRIMARY_NETWORK.publicRpcUrls.includes("https://rpc.chainzy.io"));
  assert.deepEqual(
    parseRpcUrls(" https://rpc.a.test , http://insecure.test , https://rpc.b.test , https://rpc.a.test "),
    ["https://rpc.a.test", "https://rpc.b.test"],
  );
  const custom = networkWithRpc("https://rpc.custom.test,https://rpc.boxa.club");
  assert.deepEqual(custom.publicRpcUrls, ["https://rpc.custom.test", "https://rpc.boxa.club"]);
  assert.equal(custom.postedViewRpc, "https://rpc.boxa.club");
  assert.equal(networkWithRpc("https://rpc.custom.test").postedViewRpc, undefined);
});

test("rpc failover: verifies chain/genesis, rests rate-limited nodes, and avoids pruned nodes on archive reads", async () => {
  resetRpcState();
  try {
    const calls: string[] = [];
    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      const reqs = JSON.parse(String(init?.body ?? "[]")) as { id: number; method: string; params: unknown[] }[];
      const reply = (items: unknown[]) => new Response(JSON.stringify(items), { status: 200, headers: { "content-type": "application/json" } });
      if (reqs[0]?.method === "eth_chainId") {
        if (url === "https://wrong.test") return reply([{ id: 0, result: "0x1" }, { id: 1, result: { hash: ELYSIUM_GENESIS } }]);
        return reply([{ id: 0, result: "0x1863d" }, { id: 1, result: { hash: ELYSIUM_GENESIS } }]);
      }
      if (url === "https://limited.test") return reply(reqs.map((r) => ({ id: r.id, error: { code: -32005, message: "Rate Limit Exceeded" } })));
      if (url === "https://pruned.test") {
        const isHist = reqs.some((r) => r.method === "eth_getCode" && r.params[1] === "0x100");
        if (isHist) return reply(reqs.map((r) => ({ id: r.id, error: { code: -32000, message: "missing trie node" } })));
        return reply(reqs.map((r) => ({ id: r.id, result: "0x6000" })));
      }
      return reply(reqs.map((r) => ({ id: r.id, result: "0x1234" })));
    }) as typeof fetch;

    const net = { ...PRIMARY_NETWORK, publicRpcUrls: ["https://wrong.test", "https://limited.test", "https://pruned.test", "https://archive.test"] };
    const rpc = Rpc.for(net, mockFetch);

    // 1. Latest call skips wrong.test (wrong chain), skips limited.test (rate limit), succeeds on pruned.test
    const latest = await rpc.call<string>("eth_getCode", ["0x0000000000000000000000000000000000000001", "latest"]);
    assert.equal(latest, "0x6000");

    // 2. Historical hex block call auto-detects archive need; pruned.test fails with missing trie node -> fails over to archive.test
    calls.length = 0;
    const hist1 = await rpc.call<string>("eth_getCode", ["0x0000000000000000000000000000000000000001", "0x100"]);
    assert.equal(hist1, "0x1234");
    assert.ok(!calls.includes("https://wrong.test"), "wrong-chain RPC is skipped");
    assert.ok(!calls.includes("https://limited.test"), "rested rate-limited RPC is skipped");
    assert.ok(calls.includes("https://pruned.test") && calls.includes("https://archive.test"));

    // 3. Subsequent historical call goes straight to archive.test (skipping pruned.test)
    calls.length = 0;
    const hist2 = await rpc.call<string>("eth_getBalance", ["0x0000000000000000000000000000000000000001", "0x100"]);
    assert.equal(hist2, "0x1234");
    assert.deepEqual(calls, ["https://archive.test"]);
  } finally {
    resetRpcState();
  }
});

test("networkGate: fails over across RPCs when an endpoint rate-limits genesis block in the batch", async () => {
  resetGateCache();
  try {
    const mockFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "https://partial.test") {
        return new Response(JSON.stringify([
          { id: 1, result: "0x1863d" },
          { id: 2, error: { code: -32017, message: "Rate Limit Exceeded" } },
        ]), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify([
        { id: 1, result: "0x1863d" },
        { id: 2, result: { hash: ELYSIUM_GENESIS } },
      ]), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;

    const net = { ...PRIMARY_NETWORK, publicRpcUrls: ["https://partial.test", "https://full.test"] };
    const gate = await networkGate(net, mockFetch);
    assert.equal(gate.validated, true);
    assert.match(gate.detail, /99901/);
  } finally {
    resetGateCache();
  }
});

test("findDeployBlock: narrows a 24M-block span in <= 6 batched eth_getCode calls", async () => {
  resetRpcState();
  try {
    const deployAt = BigInt(18_432_109);
    let batches = 0;
    const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      batches++;
      const reqs = JSON.parse(String(init?.body ?? "[]")) as { id: number; method: string; params: string[] }[];
      return new Response(JSON.stringify(reqs.map((r) => {
        if (r.method !== "eth_getCode") return { id: r.id, result: "0x" };
        const blk = BigInt(r.params[1]);
        return { id: r.id, result: blk >= deployAt ? "0x60806040" : "0x" };
      })), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;

    const rpc = new Rpc(["https://archive.test"], mockFetch);
    const found = await findDeployBlock(rpc, ["https://archive.test"], "0x0000000000000000000000000000000000000001", BigInt(24_000_000));
    assert.ok(found !== null);
    assert.ok(found! <= deployAt && deployAt - found! <= BigInt(100), `expected ${found} near ${deployAt}`);
    assert.ok(batches <= 6, `expected <= 6 batches, got ${batches}`);
  } finally {
    resetRpcState();
  }
});

test("Multicall3 encodeBalances / decodeBalances roundtrip", () => {
  const token = "0x0d442948a8748f0296af853c85ec054d875c010f";
  const holders = ["0x1111111111111111111111111111111111111111", "0x2222222222222222222222222222222222222222"];
  const calldata = encodeBalances(token, holders);
  assert.ok(calldata.startsWith("0x82ad56cb"));
  assert.ok(calldata.includes(holders[0].slice(2)));
  assert.ok(calldata.includes(holders[1].slice(2)));

  // Encode an aggregate3 return payload: Result[] where item 0 succeeds with 500n and item 1 fails
  const w = (n: number | bigint) => n.toString(16).padStart(64, "0");
  // offset to array (32), length (2), elem0 offset (64), elem1 offset (192),
  // elem0: success(1), bytes offset(64), bytes len(32), word(500)
  // elem1: success(0), bytes offset(64), bytes len(0)
  const payload = "0x" + w(32) + w(2) + w(64) + w(192) + w(1) + w(64) + w(32) + w(500) + w(0) + w(64) + w(0);
  assert.deepEqual(decodeBalances(payload, 2), [BigInt(500), null]);
});

test("AgoraDEX search & resolveText('elysight'): resolves by name/ticker without GeckoTerminal", async () => {
  resetElysiumApiMemo();
  try {
    const mockFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("geckoterminal.com")) throw new Error("GeckoTerminal unreachable");
      if (/^https:\/\/www\.agoradex\.app\/api\/tokens\?q=elysight/i.test(url)) {
        return new Response(JSON.stringify({
          hypeUsd: 60,
          kntqHype: 0.003,
          tokens: [
            { address: "0x7c13b5542fef19b69301d88b53ace5fdea9bea31", name: "Elysight", symbol: "ELYSIGHT", launchpad: "kleos", base: "HYPE", stats: { mcap: 40 } },
            { address: "0x6f2e13074f8289473fa2108f2ed4d4bfd347b6d3", name: "elysight.app", symbol: "ELYS", launchpad: "boxa", base: "HYPE", stats: { mcap: 60 } },
          ],
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    const direct = await searchElysiumTokens("elysight", mockFetch);
    assert.ok(direct && direct.length === 2);
    assert.equal(direct[0].symbol, "ELYSIGHT");
    assert.equal(direct[0].mcapUsd, 2400);

    const resolved = await resolveText("elysight", mockFetch);
    assert.equal(resolved.type, "choose");
    if (resolved.type === "choose") {
      assert.equal(resolved.options.length, 2);
      assert.match(resolved.options[0].label, /\$ELYSIGHT/);
      assert.match(resolved.options[1].label, /elysight\.app/);
    }
  } finally {
    resetElysiumApiMemo();
  }
});

test("elysiumMarketAndInfo & indexed-verified distribution: converts HYPE stats to USD and records Multicall3 coverage", async () => {
  resetElysiumApiMemo();
  try {
    const mockFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "https://www.agoradex.app/api/tokens?limit=1") {
        return new Response(JSON.stringify({ hypeUsd: 50, kntqHype: 0.002 }), { status: 200 });
      }
      if (url === `https://www.agoradex.app/api/tokens/${LEASH}`) {
        return new Response(JSON.stringify({
          base: "HYPE", name: "Leash", symbol: "LEASH", address: LEASH,
          stats: { price: 0.00001, mcap: 100, volume: { "24h": 10 }, change: { "1h": 0.05, "6h": 0.1, "24h": -0.2 }, buys24h: 12, trades24h: 20 },
          links: { website: "https://getleash.app", x: "https://x.com/getleash_app", telegram: "https://t.me/getleash" },
          description: "The trust-first AI gateway.", venues: [{ label: "Uniswap v4", pool: "0xabc" }],
        }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    const info = await elysiumMarketAndInfo(LEASH, mockFetch, 1_800_000_000_000);
    assert.ok(info?.market);
    assert.equal(info!.market!.source, "AgoraDEX");
    assert.equal(info!.market!.priceUsd, 0.0005);
    assert.equal(info!.market!.volume24Usd, 500);
    assert.equal(info!.market!.buys24, 12);
    assert.equal(info!.market!.sells24, 8);
    assert.equal(info!.info?.x, "https://x.com/getleash_app");

    const ev: TokenEvidence = {
      rule: "token-evidence-v2", chainId: 99901, address: LEASH, observedAt: "2026-12-14T00:00:00.000Z",
      checkpoint: { block: "100", hash: "0x1", basis: "head-minus-64", detail: "64 below head." },
      identity: { name: "Leash", symbol: "LEASH", decimals: 18, totalSupply: "1000" },
      controls: { owner: "0x0000000000000000000000000000000000000000", ownerReadable: true, implementation: null, proxyKind: null, admin: null, paused: null, selectors: [], delegatecall: false, scanned: true, codeBytes: 10, codeHash: "0x1" },
      ledger: {
        status: "complete", reason: null, source: "indexed-verified", indexSource: "AgoraDEX", fallbackNote: "Conduit rate limit",
        toBlock: "100", transfers: 0, holderCount: 25, supply: "1000", supplyMatches: null,
        holders: [{ address: "0x1111111111111111111111111111111111111111", balance: "200", kind: "eoa", label: null, infrastructure: false }],
        balanceChecks: { attempted: 1, verified: 1, unavailable: 0 }, firstMint: null,
      },
      requests: 3,
    };
    const dist = distributionFrom(ev);
    assert.equal(dist.status, "flags");
    assert.match(dist.coverage[0], /AgoraDEX.*Multicall3/);
  } finally {
    resetElysiumApiMemo();
  }
});

test("X bot OAuth 2.0: xReady, PKCE auth start/finish, and token refresh rotation in D1 kv", async () => {
  const e = { ...env(), X_CLIENT_ID: "cid-1", X_CLIENT_SECRET: "csec-1" };
  assert.equal(xReady(env() as never), false);
  assert.equal(xReady(e as never), true);

  const authUrl = new URL(await startXAuth(e as never, "https://elylarp.app/api/x/callback"));
  assert.equal(authUrl.origin + authUrl.pathname, "https://x.com/i/oauth2/authorize");
  const state = authUrl.searchParams.get("state")!;
  assert.ok(state && authUrl.searchParams.get("code_challenge"));

  const seenCalls: string[] = [];
  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    seenCalls.push(`${init?.method ?? "GET"} ${u}`);
    if (u === "https://api.x.com/2/oauth2/token") {
      const body = String(init?.body ?? "");
      if (body.includes("grant_type=authorization_code")) {
        return new Response(JSON.stringify({ access_token: "acc-1", refresh_token: "ref-1", expires_in: 7200 }), { status: 200 });
      }
      if (body.includes("grant_type=refresh_token")) {
        assert.match(body, /refresh_token=ref-1/);
        return new Response(JSON.stringify({ access_token: "acc-2", refresh_token: "ref-2", expires_in: 7200 }), { status: 200 });
      }
    }
    if (u === "https://api.x.com/2/users/me") {
      return new Response(JSON.stringify({ data: { id: "999", username: "ElyLarp" } }), { status: 200 });
    }
    if (u.startsWith("https://api.x.com/2/users/999/mentions")) {
      assert.equal((init?.headers as Record<string, string>)?.authorization, "Bearer acc-2");
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    return new Response("unexpected", { status: 404 });
  }) as typeof fetch;

  const user = await finishXAuth(e as never, "auth-code-1", state, mockFetch);
  assert.deepEqual(user, { id: "999", username: "ElyLarp" });
  const store = new Store(e.DB);
  assert.equal(await store.getKv("x:pkce"), "");
  assert.equal(await store.getKv("x:me"), "999");

  // Expire accessToken in kv to exercise refresh_token rotation
  await store.setKv("x:oauth2", JSON.stringify({ accessToken: "acc-1", refreshToken: "ref-1", expiresAt: Date.now() - 1000 }));
  await runXBot(e as never, "https://elylarp.app", mockFetch);
  const rotated = JSON.parse((await store.getKv("x:oauth2"))!);
  assert.equal(rotated.accessToken, "acc-2");
  assert.equal(rotated.refreshToken, "ref-2");
  assert.ok(seenCalls.some((c) => c.includes("/2/users/999/mentions")));
});

test("X bot mentions: reads other projects' contracts from post/mention, ignores casual chatter, and skips replies on own posts", async () => {
  assert.equal(mentionQuery(`${LEASH} @ElyLarp`, "ElyLarp"), LEASH);
  assert.equal(mentionQuery("hey @ElyLarp", "ElyLarp"), null);
  assert.equal(resolveMentionQuery({ id: "1", text: "@ElyLarp nice thread!" }, null, "ElyLarp"), null);

  const projectPost = { id: "100", author_id: "777", text: `New launch on Elysium! CA: ${LEASH} https://t.co/abc`, entities: { urls: [{ url: "https://t.co/abc", expanded_url: "https://getleash.app" }] } };
  const q1 = resolveMentionQuery({ id: "101", author_id: "555", text: "@ElyLarp check" }, projectPost, "ElyLarp");
  assert.ok(q1 && q1.includes(LEASH) && q1.includes("https://getleash.app"));

  const q2 = resolveMentionQuery({ id: "102", author_id: "555", text: "@ElyLarp" }, projectPost, "ElyLarp");
  assert.ok(q2 && q2.includes(LEASH));

  // Own-post skip test in runXBot: mentions replying to me (in_reply_to_user_id === "999" or parent author_id === "999") never trigger POST /2/tweets
  const e = { ...env(), X_CLIENT_ID: "cid-1", X_CLIENT_SECRET: "csec-1" };
  const store = new Store(e.DB);
  await store.setKv("x:me", "999");
  await store.setKv("x:oauth2", JSON.stringify({ accessToken: "acc-ok", refreshToken: "ref-ok", expiresAt: Date.now() + 3_600_000 }));
  let posted = 0;
  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    if (u.startsWith("https://api.x.com/2/users/999/mentions")) {
      return new Response(JSON.stringify({
        data: [
          { id: "m2", author_id: "555", text: `@ElyLarp check ${LEASH}`, referenced_tweets: [{ type: "replied_to", id: "p1" }] },
          { id: "m1", author_id: "555", in_reply_to_user_id: "999", text: `@ElyLarp check ${LEASH}` },
        ],
        includes: { tweets: [{ id: "p1", author_id: "999", text: "Our own post on ElyLarp" }] },
      }), { status: 200 });
    }
    if (u === "https://api.x.com/2/tweets" && init?.method === "POST") {
      posted++;
      return new Response(JSON.stringify({ data: { id: "r1" } }), { status: 200 });
    }
    return new Response("unexpected", { status: 404 });
  }) as typeof fetch;

  await runXBot(e as never, "https://elylarp.app", mockFetch);
  assert.equal(posted, 0, "must never reply to mentions on own posts");
  assert.equal(await store.getKv("x:since"), "m2");
});
