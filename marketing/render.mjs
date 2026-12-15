// Renders every post in posts.mjs to marketing/exports/<id>.jpg. Bullposts are 1080x1350: a solid brand colour, the
// vector mark and wordmark, a heavy Inter Tight headline with one highlighted phrase, and the real site screenshot of
// what the post talks about, cropped large so it bleeds off the right and bottom edges. The logo is 1080x1080 (the mark
// alone), the banner 1500x500. No generated imagery; every frame carries the official domain, elylarp.app.
// Usage: node marketing/render.mjs [id-filter]     (shots from node marketing/shoot.mjs)
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { ROOT, CSS, THEMES, mark, wordmark, esc, em } from "./brand.mjs";
import { POSTS } from "./posts.mjs";
import { launch } from "./pw.mjs";

const FILTER = process.argv[2];
const OUT = ROOT + "marketing/exports/";
const SHOTS = ROOT + "marketing/shots/";
mkdirSync(OUT, { recursive: true });
const CYCLE = ["basalt", "bone", "gold", "basalt", "verd", "bone"];
const bullets = POSTS.filter((p) => !["logo", "banner", "video"].includes(p.kind));

const shotImg = (name) => {
  if (!existsSync(`${SHOTS}${name}.png`)) throw new Error(`Missing marketing/shots/${name}.png: run node marketing/shoot.mjs <base-url> <report-id>`);
  return `data:image/png;base64,${readFileSync(`${SHOTS}${name}.png`).toString("base64")}`;
};

const FRAME_CSS = `
.frame { position: relative; width: 100%; height: 100%; overflow: hidden; background: var(--bg); color: var(--fg); display: flex; flex-direction: column; padding: 56px 0 0 64px; }
.head { display: flex; align-items: center; justify-content: space-between; padding-right: 64px; }
.head .lock { display: flex; align-items: center; gap: 12px; }
.head .meta { font-size: 19px; letter-spacing: .06em; color: var(--mut); display: flex; align-items: center; gap: 10px; }
.head .url { font-weight: 700; font-size: 21px; letter-spacing: .02em; color: var(--fg); border: 2px solid var(--line); border-radius: 999px; padding: 7px 16px; }
.copy { padding: 64px 64px 0 0; display: flex; flex-direction: column; gap: 22px; }
.kick { font-size: 20px; letter-spacing: .14em; text-transform: uppercase; color: var(--mut); display: flex; align-items: center; gap: 12px; }
.kick i { width: 12px; height: 12px; border-radius: 3px; background: var(--hl); display: block; transform: rotate(-11deg); }
h1 { font-weight: 800; font-size: 90px; line-height: 1; letter-spacing: -0.034em; word-spacing: .04em; max-width: 950px; text-wrap: balance; }
.sub { font-size: 30px; line-height: 1.32; color: var(--mut); max-width: 880px; font-weight: 450; letter-spacing: -0.01em; text-wrap: pretty; }
.rows { list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: 0 36px; margin-top: 6px; max-width: 952px; }
.rows li { display: grid; grid-template-columns: 52px 1fr; padding: 14px 0; border-top: 2px solid var(--line); }
.rows .n { font-size: 18px; color: var(--mut); padding-top: 7px; }
.rows b { font-size: 31px; font-weight: 750; letter-spacing: -0.025em; line-height: 1.1; display: block; }
.rows span { font-size: 21px; line-height: 1.3; color: var(--mut); display: block; margin-top: 4px; }
.stage { flex: 1; min-height: 0; position: relative; margin-top: 52px; }
.screen { position: absolute; left: 0; top: 0; border-radius: 18px 0 0 0; overflow: hidden; outline: 2px solid var(--line); background: #0b0c0f;
  box-shadow: 0 24px 60px rgba(0,0,0,.22); }
.screen img { display: block; width: 100%; height: auto; }
.pair { position: absolute; left: 30px; top: 0; display: flex; gap: 40px; }
.pair .screen { position: relative; border-radius: 34px 34px 0 0; }
`;

const head = (i, t) => `<div class="head"><span class="lock">${mark(54, t)}${wordmark(36, t.fg)}</span><span class="meta mono"><b class="url">elylarp.app</b> · ${String(i).padStart(2, "0")}/${String(bullets.length).padStart(2, "0")}</span></div>`;
const kick = (p) => `<div class="kick mono"><i></i>${esc(p.kicker)}</div>`;
const frame = (t, inner) => `<div class="frame" style="--bg:${t.bg};--fg:${t.fg};--mut:${t.mut};--hl:${t.hl};--hlText:${t.hlText};--line:${t.line}">${inner}</div>`;
const stage = (name) => `<div class="stage"><div class="screen" data-fit><img src="${shotImg(name)}"></div></div>`;
const KINDS = {
  type: (p, i, t) => frame(t, `${head(i, t)}<div class="copy">${kick(p)}<h1>${em(p.head)}</h1><p class="sub">${esc(p.sub)}</p></div>${stage(p.shot)}`),
  steps: (p, i, t) => frame(t, `${head(i, t)}<div class="copy">${kick(p)}<h1>${em(p.head)}</h1><ol class="rows">${p.steps.map(([k, v], n) => `<li><span class="n mono">${String(n + 1).padStart(2, "0")}</span><div><b>${esc(k)}</b><span>${esc(v)}</span></div></li>`).join("")}</ol></div>${stage(p.shot)}`),
  phone: (p, i, t) => frame(t, `${head(i, t)}<div class="copy">${kick(p)}<h1>${em(p.head)}</h1><p class="sub">${esc(p.sub)}</p></div><div class="stage"><div class="pair"><div class="screen" style="width:430px"><img src="${shotImg("phone")}"></div><div class="screen" style="width:430px;margin-top:70px"><img src="${shotImg("phone-light")}"></div></div></div>`),
  logo: (p, i, t) => frame(THEMES.basalt, `<div style="position:absolute;inset:0;display:grid;place-items:center">${mark(760, THEMES.basalt)}</div>`),
  banner: () => { const t = THEMES.basalt; return frame(t, `<div style="position:absolute;left:84px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;gap:22px;z-index:2">
      <div style="display:flex;align-items:center;gap:22px">${mark(132, t)}${wordmark(132, t.fg)}</div>
      <div style="font-size:38px;font-weight:600;letter-spacing:-0.025em;color:${t.fg}">Is this Elysium coin's story <mark>real</mark>?</div>
      <div class="mono" style="font-size:19px;letter-spacing:.14em;color:${t.mut}">STORY · HOLDERS · RIGHT NOW</div>
      <div class="mono" style="margin-top:6px;font-size:26px;font-weight:700;color:${t.fg};border:2px solid ${t.line};border-radius:999px;padding:9px 22px;align-self:flex-start">elylarp.app</div></div>
    <div class="screen" style="left:1010px;top:120px;width:720px;border-radius:18px 0 0 0"><img src="${shotImg("verdicts")}"></div>`); },
};

const browser = await launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
let i = 0;
for (const p of POSTS.filter((p) => p.kind !== "video")) {
  const isBullet = !["logo", "banner"].includes(p.kind); if (isBullet) i++;
  if (FILTER && !p.id.includes(FILTER)) continue;
  const t = THEMES[p.theme ?? CYCLE[(i - 1) % CYCLE.length]];
  const [w, h] = p.kind === "logo" ? [1080, 1080] : p.kind === "banner" ? [1500, 500] : [1080, 1350];
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>:root{--w:${w}px;--h:${h}px}${CSS}${FRAME_CSS}</style></head><body>${KINDS[p.kind](p, i, t)}</body></html>`, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  // Crop each screenshot large: at least 112% of the stage width (so it bleeds off the right edge), big enough to reach
  // the bottom, but never cropping more than about a third of it sideways. A short one is centred in the stage.
  await page.evaluate(() => {
    for (const s of document.querySelectorAll("[data-fit]")) {
      const img = s.querySelector("img"), box = s.parentElement.getBoundingClientRect();
      const nw = img.naturalWidth, nh = img.naturalHeight;
      let width = Math.max(box.width * 1.12, (box.height * 1.06) * nw / nh);
      width = Math.min(width, box.width * 1.5);
      s.style.width = `${width}px`;
      const hgt = width * nh / nw;
      if (hgt < box.height) { s.style.top = `${Math.max(0, (box.height - hgt) / 2 - 20)}px`; s.style.borderRadius = "18px 0 0 18px"; }
    }
  });
  const spill = await page.evaluate(() => [...document.querySelectorAll(".copy > *")].filter((e) => e.getBoundingClientRect().right > innerWidth - 30).map((e) => e.className || e.tagName));
  if (spill.length) console.warn("  overflow in", p.id, spill.join(", "));
  const stageH = await page.evaluate(() => document.querySelector(".stage")?.getBoundingClientRect().height ?? 999);
  if (stageH < 260) console.warn("  small screenshot area in", p.id, Math.round(stageH));
  await page.screenshot({ path: `${OUT}${p.id}.png` });
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", `${OUT}${p.id}.png`, "-q:v", "2", `${OUT}${p.id}.jpg`]);
  console.log("rendered", p.id);
}
await browser.close();
