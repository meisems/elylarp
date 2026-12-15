// Takes the site screens the ElyLarp posts carry, from a running ElyLarp (local or deployed), into
// marketing/shots/<name>.png at 2x. Dark theme unless stated; the boot animation is let run out before each shot.
// Usage: node marketing/shoot.mjs <base-url> <report-id> [coin-to-run-live]
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { launch } from "./pw.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BASE = (process.argv[2] ?? "").replace(/\/+$/, "");
const REPORT = process.argv[3];
const LIVE = process.argv[4] ?? "$LEASH";
if (!/^https?:\/\//.test(BASE) || !REPORT) throw new Error("Usage: node marketing/shoot.mjs <base-url> <report-id> [coin]");
const OUT = ROOT + "marketing/shots/";
mkdirSync(OUT, { recursive: true });
const ONLY = process.env.SHOTS?.split(",");

const browser = await launch();
async function shoot(name, path, { width = 1440, height = 1000, theme = "dark", mobile = false, el = null, wait = "main", pause = 1800, act = null, clipH = 0 } = {}) {
  if (ONLY && !ONLY.includes(name)) return;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  await ctx.addInitScript((t) => { try { localStorage.setItem("ely-theme", t); } catch {} }, theme);
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: "load" });
  await page.waitForSelector(wait, { timeout: 90_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(pause);
  if (act) await act(page);
  if (el && clipH) { const b = await page.locator(el).first().boundingBox(); await page.screenshot({ path: `${OUT}${name}.png`, fullPage: true, clip: { x: b.x, y: b.y, width: b.width, height: Math.min(b.height, clipH) } }); }
  else if (el) await page.locator(el).first().screenshot({ path: `${OUT}${name}.png` });
  else await page.screenshot({ path: `${OUT}${name}.png` });
  await ctx.close();
  console.log("shot", name);
}

const R = `/r/${REPORT}`;
await shoot("home", "/", { wait: ".lead" });
await shoot("home-light", "/", { theme: "light", wait: ".lead" });
await shoot("hero", "/", { wait: ".lead", el: ".lead > div:first-child", width: 1280 });
await shoot("stone", "/", { wait: ".stone", el: ".stone", width: 1280 });
await shoot("board", "/", { wait: "#board .row", el: "#board", width: 1100, height: 1400, clipH: 900 });
await shoot("recent", "/", { wait: ".recent", el: "section:has(#hr)", width: 640 });
await shoot("phone", R, { width: 390, height: 844, mobile: true, wait: ".slip" });
await shoot("phone-light", R, { width: 390, height: 844, mobile: true, theme: "light", wait: ".slip" });
await shoot("report", R, { wait: ".slip", height: 1100 });
await shoot("report-light", R, { theme: "light", wait: ".slip", height: 1100 });
await shoot("verdicts", R, { wait: ".v", el: ".verdicts", width: 720 });
await shoot("findings", R, { wait: ".slip", el: "section:has(#hf)", width: 760 });
await shoot("claims", R, { wait: ".claim", el: "section:has(#hc)", width: 1000, height: 1600, clipH: 1150 });
await shoot("claim", R, { wait: ".claim", el: ".claim", width: 1000 });
await shoot("holders", R, { wait: ".slip", el: "section:has(#hh)", width: 1100, height: 2000 });
await shoot("controls", R, { wait: ".slip", el: "section:has(#hk)", width: 760 });
await shoot("market", R, { wait: ".slip", el: "section:has(#hm)", width: 720 });
await shoot("sources", R, { wait: ".slip", el: "section:has(#hl)", width: 760, height: 1400 });
for (const [name, slug] of [["doc-start", ""], ["doc-sources", "sources"], ["doc-limits", "limits"], ["doc-privacy", "privacy"]])
  await shoot(name, `/docs${slug ? "/" + slug : ""}`, { wait: ".prose", el: ".prose", width: 1280, height: 1600 });
await shoot("doc-method", "/docs/method", { wait: ".prose", el: ".prose", width: 1100, height: 1400, clipH: 1000 });
// A live check, caught while the steps run, then finished.
await shoot(LIVE.startsWith("0x") ? "run" : "pick", "/", { wait: ".stone", el: ".stone", width: 1280, pause: 2200, act: async (page) => {
  await page.fill("#q", LIVE); await page.click(".ask button");
  await page.waitForSelector('.log li:nth-child(4)', { timeout: 60_000 }).catch(() => undefined);
  await page.waitForTimeout(1500);
} });
await browser.close();
