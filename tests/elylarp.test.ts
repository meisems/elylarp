// ElyLarp's own pieces: paste reading, report storage and quotas, and the Worker's routes and headers.
// The report fixture is a real local check of $LEASH (14 Dec 2026), saved from /api/r on wrangler dev.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readIntake } from "../src/check/input.ts";
import { Store, QUOTAS, visitorKey } from "../src/store.ts";
import type { CheckResult } from "../src/check/check-result.ts";
import { memoryD1 } from "./d1.ts";
import worker from "../src/index.ts";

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

test("quotas: a visitor gets the documented number of checks per window, then a retry time; the window resets", async () => {
  let now = 1_800_000_000_000;
  const store = new Store(memoryD1().db, () => now);
  const key = await visitorKey("203.0.113.7", "test-salt");
  assert.match(key, /^[0-9a-f]{32}$/);
  for (let i = 0; i < QUOTAS.perVisitor.count; i++) assert.deepEqual(await store.allow(key), { ok: true });
  const refused = await store.allow(key);
  assert.equal(refused.ok, false);
  if (!refused.ok) { assert.equal(refused.scope, "visitor"); assert.ok(refused.retryAfter > 0); }
  now += QUOTAS.perVisitor.windowMs + 1;
  assert.deepEqual(await store.allow(key), { ok: true });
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

test("report pages: a saved report renders with its verdict words and no 0–100 score", async () => {
  const e = env();
  const id = await new Store(e.DB).save(fixture, { listed: true, via: "web" });
  const page = await get(`/r/${id}`, undefined, e);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /\$LEASH/);
  assert.match(html, /Story/);
  assert.doesNotMatch(html, /\/100\b|score/i);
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
