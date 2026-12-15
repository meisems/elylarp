// Renders the ElyLarp video picture frame by frame from one HTML timeline (every CSS animation carries its absolute
// start as a delay; each frame seeks them all to its time), in the same flat style as the posts: solid brand colours,
// the vector mark, Inter Tight type and real site screenshots. Scenes arrive as colour panels sliding in from the right.
// Writes marketing/video/build/motion.mp4 (no audio) and marketing/video/thumb.jpg. Then music.mjs and mux.mjs.
// Usage: node marketing/video/render.mjs
import { mkdirSync, readFileSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { ROOT, CSS, THEMES, mark, wordmark, esc } from "../brand.mjs";
import { SCENES, FPS, W, H, TOTAL, starts } from "./scenes.mjs";
import { launch } from "../pw.mjs";

const DIR = ROOT + "marketing/video/";
const BUILD = DIR + "build/";
mkdirSync(BUILD, { recursive: true });
const shot = (n) => `data:image/png;base64,${readFileSync(`${ROOT}marketing/shots/${n}.png`).toString("base64")}`;
const S = Object.fromEntries(SCENES.map((s, i) => [s.id, { start: starts()[i], dur: s.dur, i }]));
const A = (id, name, dur, at = 0, ease = "cubic-bezier(.2,.8,.2,1)") => `${name} ${dur}s ${ease} ${(S[id].start + at).toFixed(3)}s both`;
const T = { "s1-open": "basalt", "s2-paste": "bone", "s3-run": "basalt", "s4-claims": "gold", "s5-holders": "verd", "s6-verdicts": "bone", "s7-larp": "oxide", "s8-private": "basalt", "s9-close": "gold" };
const vars = (t) => `--bg:${t.bg};--fg:${t.fg};--mut:${t.mut};--hl:${t.hl};--hlText:${t.hlText};--line:${t.line}`;
const sceneCss = SCENES.map((s, i) => `.sc-${s.id} { z-index: ${i + 1}; animation: ${i ? A(s.id, "slide", 0.55, 0, "cubic-bezier(.7,0,.2,1)") : "none"}; }`).join("\n");
const subCss = SCENES.map((s) => `.sub-${s.id} { animation: fade .3s ease-out ${(S[s.id].start + 0.35).toFixed(3)}s both, fadeout .25s ease-in ${(S[s.id].start + s.dur - 0.3).toFixed(3)}s forwards; }`).join("\n");
const seq = (id, cls, n, at, gap, anim = "rise") => Array.from({ length: n }, (_, k) => `.${cls}${k} { animation: ${A(id, anim, 0.55, at + k * gap)}; }`).join("\n");

const html = `<!doctype html><html><head><meta charset="utf-8"><style>:root{--w:${W}px;--h:${H}px}${CSS}
.sc { position: absolute; inset: 0; overflow: hidden; background: var(--bg); color: var(--fg); }
.brand { position: absolute; left: 96px; top: 72px; display: flex; gap: 14px; align-items: center; }
.copy { position: absolute; left: 96px; top: 230px; width: 860px; display: flex; flex-direction: column; gap: 30px; }
h2 { font-weight: 800; font-size: 118px; line-height: .98; letter-spacing: -0.035em; word-spacing: .04em; }
.lede { font-size: 40px; line-height: 1.3; color: var(--mut); font-weight: 450; }
.kick { font-size: 24px; letter-spacing: .16em; text-transform: uppercase; color: var(--mut); display: flex; gap: 14px; align-items: center; }
.kick i { width: 14px; height: 14px; border-radius: 3px; background: var(--hl); transform: rotate(-11deg); }
.screen { position: absolute; border-radius: 22px 0 0 22px; overflow: hidden; outline: 2px solid var(--line); background: #0b0c0f; box-shadow: 0 30px 80px rgba(0,0,0,.28); }
.screen img { display: block; width: 100%; height: auto; }
.chips { display: flex; flex-wrap: wrap; gap: 16px; }
.chips span { font-size: 34px; font-weight: 700; padding: 14px 26px; border-radius: 14px; border: 2px solid var(--line); background: rgba(0,0,0,.04); }
.stack { position: absolute; left: 96px; right: 96px; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; gap: 6px; }
.stack div { font-weight: 800; font-size: 150px; line-height: 1.02; letter-spacing: -0.04em; word-spacing: .04em; }
.center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 36px; text-align: center; }
.sub { position: absolute; left: 96px; bottom: 64px; max-width: 860px; z-index: 50; font-size: 32px; line-height: 1.35; font-weight: 550; color: #F2EEE6;
  background: #15171B; padding: 14px 24px; border-radius: 12px; opacity: 0; }
@keyframes slide { from { transform: translateX(100%); } to { transform: none; } }
@keyframes rise { from { opacity: 0; transform: translateY(46px); } to { opacity: 1; transform: none; } }
@keyframes inright { from { opacity: 0; transform: translateX(160px); } to { opacity: 1; transform: none; } }
@keyframes up { from { transform: translateY(0); } to { transform: translateY(-20%); } }
@keyframes pop { 0% { opacity: 0; transform: scale(.6) rotate(-14deg); } 70% { opacity: 1; transform: scale(1.04) rotate(1deg); } 100% { opacity: 1; transform: none; } }
@keyframes fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes fadeout { from { opacity: 1; } to { opacity: 0; } }
@keyframes band { from { background-size: 0% 78%; } to { background-size: 100% 78%; } }
@keyframes kb { from { transform: scale(1); } to { transform: scale(1.08); } }
${sceneCss}
${subCss}
.s1-mark { animation: ${A("s1-open", "pop", 0.8, 0.2)}; } .s1-wm { animation: ${A("s1-open", "rise", 0.6, 0.6)}; }
.s1-h { animation: ${A("s1-open", "rise", 0.7, 1.2)}; } .s1-h mark { animation: ${A("s1-open", "band", 0.6, 2.0)}; }
.s2-h { animation: ${A("s2-paste", "rise", 0.6, 0.45)}; } ${seq("s2-paste", "s2-c", 4, 0.9, 0.45)} .s2-shot { animation: ${A("s2-paste", "inright", 0.8, 0.6)}; }
.s3-shot { animation: ${A("s3-run", "inright", 0.8, 0.4)}; } .s3-h { animation: ${A("s3-run", "rise", 0.6, 0.5)}; }
.s4-shot { animation: ${A("s4-claims", "inright", 0.8, 0.5)}; } ${seq("s4-claims", "s4-w", 4, 0.6, 0.75)}
.s5-h { animation: ${A("s5-holders", "rise", 0.6, 0.45)}; } .s5-shot { animation: ${A("s5-holders", "inright", 0.8, 0.5)}; } .s5-img { animation: up ${S["s5-holders"].dur}s linear ${(S["s5-holders"].start + 1.2).toFixed(3)}s both; }
.s6-h { animation: ${A("s6-verdicts", "rise", 0.6, 0.45)}; } .s6-shot { animation: ${A("s6-verdicts", "rise", 0.8, 0.8)}; }s ease-out ${S["s6-verdicts"].start.toFixed(3)}s both; }
${seq("s7-larp", "s7-w", 4, 0.5, 0.85)} .s7-w3 mark { animation: ${A("s7-larp", "band", 0.5, 3.2)}; }
${seq("s8-private", "s8-w", 4, 0.45, 0.8)}
.s9-mark { animation: ${A("s9-close", "pop", 0.8, 0.45)}; } .s9-wm { animation: ${A("s9-close", "rise", 0.6, 0.85)}; } .s9-u { animation: ${A("s9-close", "rise", 0.6, 1.1)}; } .s9-t { animation: ${A("s9-close", "rise", 0.6, 1.5)}; }
</style></head><body>
${(() => { const t = THEMES[T["s1-open"]]; return `<div class="sc sc-s1-open" style="${vars(t)}"><div class="center">
  <div class="s1-mark">${mark(300, t)}</div><div class="s1-wm">${wordmark(150, t.fg)}</div>
  <h2 class="s1-h" style="font-size:80px">Is this Elysium coin's story <mark>real</mark>?</h2></div></div>`; })()}
${(() => { const t = THEMES[T["s2-paste"]]; return `<div class="sc sc-s2-paste" style="${vars(t)}"><div class="brand">${mark(56, t)}${wordmark(40, t.fg)}</div><div class="mono" style="position:absolute;z-index:20;right:96px;top:84px;font-size:24px;background:${t.bg};font-weight:700;color:${t.fg};border:2px solid ${t.line};border-radius:999px;padding:8px 20px">elylarp.app</div>
  <div class="copy"><div class="kick mono"><i></i>Step one</div><h2 class="s2-h">Paste a <mark>coin</mark>.</h2>
  <div class="chips">${["0x address", "$TICKER", "Launchpad link", "X post"].map((c, k) => `<span class="s2-c${k}">${c}</span>`).join("")}</div></div>
  <div class="screen s2-shot" style="left:1060px;top:330px;width:1100px"><img src="${shot("stone")}"></div></div>`; })()}
${(() => { const t = THEMES[T["s3-run"]]; return `<div class="sc sc-s3-run" style="${vars(t)}"><div class="brand">${mark(56, t)}${wordmark(40, t.fg)}</div><div class="mono" style="position:absolute;z-index:20;right:96px;top:84px;font-size:24px;background:${t.bg};font-weight:700;color:${t.fg};border:2px solid ${t.line};border-radius:999px;padding:8px 20px">elylarp.app</div>
  <div class="copy"><div class="kick mono"><i></i>Live</div><h2 class="s3-h">Watch the check <mark>run</mark>.</h2>
  <div class="lede s3-h">Find the coin, read its chain, read its story, weigh the claims.</div></div>
  <div class="screen s3-shot" style="left:1060px;top:90px;width:900px"><img src="${shot("run")}"></div></div>`; })()}
${(() => { const t = THEMES[T["s4-claims"]]; return `<div class="sc sc-s4-claims" style="${vars(t)}"><div class="brand">${mark(56, t)}${wordmark(40, t.fg)}</div><div class="mono" style="position:absolute;z-index:20;right:96px;top:84px;font-size:24px;background:${t.bg};font-weight:700;color:${t.fg};border:2px solid ${t.line};border-radius:999px;padding:8px 20px">elylarp.app</div>
  <div class="copy" style="top:210px">${["Shown.", "Partly shown.", "Only said.", "Does not hold."].map((w, k) => `<h2 class="s4-w${k}" style="font-size:104px">${w}</h2>`).join("")}</div>
  <div class="screen s4-shot" style="left:1000px;top:200px;width:1500px"><img src="${shot("claim")}"></div></div>`; })()}
${(() => { const t = THEMES[T["s5-holders"]]; return `<div class="sc sc-s5-holders" style="${vars(t)}"><div class="brand">${mark(56, t)}${wordmark(40, t.fg)}</div><div class="mono" style="position:absolute;z-index:20;right:96px;top:84px;font-size:24px;background:${t.bg};font-weight:700;color:${t.fg};border:2px solid ${t.line};border-radius:999px;padding:8px 20px">elylarp.app</div>
  <div class="copy"><div class="kick mono"><i></i>Holders</div><h2 class="s5-h">Every transfer, <mark>replayed</mark>.</h2>
  <div class="lede s5-h">From block 0, reconciled with totalSupply() and balanceOf().</div></div>
  <div class="screen s5-shot" style="left:1060px;top:120px;width:1150px;height:2000px;border-radius:22px 0 0 0"><img class="s5-img" src="${shot("holders")}"></div></div>`; })()}
${(() => { const t = THEMES[T["s6-verdicts"]]; return `<div class="sc sc-s6-verdicts" style="${vars(t)}"><div class="brand">${mark(56, t)}${wordmark(40, t.fg)}</div><div class="mono" style="position:absolute;z-index:20;right:96px;top:84px;font-size:24px;background:${t.bg};font-weight:700;color:${t.fg};border:2px solid ${t.line};border-radius:999px;padding:8px 20px">elylarp.app</div>
  <div class="center" style="gap:56px;padding-top:40px"><h2 class="s6-h">Three verdicts. <mark>No score.</mark></h2>
  <div class="screen s6-shot" style="position:relative;width:1240px;border-radius:22px"><img class="s6-img" src="${shot("verdicts")}"></div></div></div>`; })()}
${(() => { const t = THEMES[T["s7-larp"]]; return `<div class="sc sc-s7-larp" style="${vars(t)}"><div class="brand">${mark(56, t)}${wordmark(40, t.fg)}</div><div class="mono" style="position:absolute;z-index:20;right:96px;top:84px;font-size:24px;background:${t.bg};font-weight:700;color:${t.fg};border:2px solid ${t.line};border-radius:999px;padding:8px 20px">elylarp.app</div>
  <div class="stack">${["Holds up.", "Half there.", "Just talk.", "One lie? <mark>Larp.</mark>"].map((w, k) => `<div class="s7-w${k}">${w}</div>`).join("")}</div></div>`; })()}
${(() => { const t = THEMES[T["s8-private"]]; return `<div class="sc sc-s8-private" style="${vars(t)}"><div class="brand">${mark(56, t)}${wordmark(40, t.fg)}</div><div class="mono" style="position:absolute;z-index:20;right:96px;top:84px;font-size:24px;background:${t.bg};font-weight:700;color:${t.fg};border:2px solid ${t.line};border-radius:999px;padding:8px 20px">elylarp.app</div>
  <div class="stack">${["No wallet.", "No account.", "No cookies.", "Elysium <mark>only.</mark>"].map((w, k) => `<div class="s8-w${k}">${w}</div>`).join("")}</div></div>`; })()}
${(() => { const t = THEMES[T["s9-close"]]; return `<div class="sc sc-s9-close" style="${vars(t)}"><div class="center">
  <div class="s9-mark">${mark(280, t)}</div><div class="s9-wm">${wordmark(170, t.fg)}</div>
  <div class="mono s9-u" style="font-size:52px;font-weight:700;color:${t.fg};border:3px solid ${t.fg};border-radius:999px;padding:12px 40px">elylarp.app</div>
  <div class="kick mono s9-t" style="font-size:26px;color:${t.fg}">Evidence, not advice · Elysium 99901</div></div></div>`; })()}
${SCENES.map((s) => `<div class="sub sub-${s.id}">${esc(s.line)}</div>`).join("")}
</body></html>`;

const browser = await launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
const frames = Math.round(TOTAL * FPS);
const ff = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", BUILD + "motion.mp4"], { stdio: ["pipe", "inherit", "inherit"] });
const done = new Promise((ok, fail) => ff.on("close", (c) => (c === 0 ? ok() : fail(new Error(`ffmpeg exited ${c}`)))));
const thumbAt = Math.round((S["s1-open"].start + S["s1-open"].dur - 0.5) * FPS);
const probes = process.env.PROBE ? process.env.PROBE.split(",").map(Number) : null;
for (let f = 0; f < frames; f++) {
  if (probes && !probes.some((s) => Math.round(s * FPS) === f)) continue;
  await page.evaluate((ms) => document.getAnimations().forEach((a) => { a.currentTime = ms; }), (f / FPS) * 1000);
  const jpg = await page.screenshot({ type: "jpeg", quality: 92 });
  if (probes) { (await import("node:fs")).writeFileSync(`${BUILD}probe-${(f / FPS).toFixed(1)}.jpg`, jpg); continue; }
  if (!ff.stdin.write(jpg)) await new Promise((ok) => ff.stdin.once("drain", ok));
  if (f === thumbAt) await page.screenshot({ path: DIR + "thumb.jpg", type: "jpeg", quality: 85 });
  if (f % 300 === 0) console.log(`frame ${f}/${frames}`);
}
ff.stdin.end();
await done.catch((e) => { if (!probes) throw e; });
await browser.close();
if (!probes) { execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", DIR + "thumb.jpg", "-vf", "scale=320:-2", DIR + "thumb.jpg"]); console.log(`motion.mp4: ${frames} frames, ${TOTAL.toFixed(1)} s`); }
