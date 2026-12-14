// The page shell: head (pre-paint theme script, hashed CSS/JS), header with the mark and theme control, footer.
// The mark is ElyLarp's own: a touchstone slab with one streak rubbed across it. Assayers tell real gold from fake by
// the streak it leaves on a dark stone; ElyLarp tells a real story from a larp by what its claims leave on the evidence.

import { BRAND } from "../brand.ts";
import { assetPath } from "./assets.ts";
import { esc } from "./format.ts";
import { MARK } from "./images.ts";

/** Runs before first paint: the saved theme, else the system's, plus favicon/theme-color sync and boot flag. Its SHA-256 is in the CSP (index.ts). */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("ely-theme");var d=t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches;var e=document.documentElement;e.dataset.theme=d?"dark":"light";e.classList.add("js");var f=document.getElementById("ely-fav");if(f){var u=f.getAttribute(d?"data-dark":"data-light");if(u)f.setAttribute("href",u)}var m=document.getElementById("ely-tc");if(m)m.setAttribute("content",d?"#121418":"#f2eee6");var n=performance.getEntriesByType&&performance.getEntriesByType("navigation")[0];var ext=!document.referrer||new URL(document.referrer).origin!==location.origin;if(location.pathname==="/"&&!location.search&&!matchMedia("(prefers-reduced-motion: reduce)").matches&&(ext||(n&&n.type==="reload")))e.dataset.boot="1"}catch(_){document.documentElement.dataset.theme="light"}})();`;

export function mark(size = 30, label: string | null = BRAND.name): string {
  // Rendered at 1x/2x from 96/192 px WebP (the 96 covers 3x of the 30 px header size); dark and light swap via CSS.
  const alt = label ? esc(label) : "";
  const img = (cls: string, set: { readonly x1: string; readonly x2: string }) =>
    `<img class="mark ${cls}" src="${size > 48 ? set.x2 : set.x1}" srcset="${set.x1} 96w, ${set.x2} 192w" sizes="${size}px" width="${size}" height="${size}" alt="${alt}" decoding="async">`;
  return `<span class="mark-wrap">${img("mark-light", MARK.light)}${img("mark-dark", MARK.dark)}</span>`;
}

const bootOverlay = `<div id="ely-boot" class="boot" aria-hidden="true"><div class="boot-core"><div class="boot-stone-wrap"><svg class="boot-stage" viewBox="0 0 240 160" aria-hidden="true"><line class="boot-axis" x1="18" y1="80" x2="222" y2="80"/><line class="boot-axis" x1="120" y1="16" x2="120" y2="144"/><g class="boot-slab-g"><rect class="boot-slab-shadow" x="42" y="38" width="156" height="90" rx="14"/><rect class="boot-slab" x="42" y="34" width="156" height="90" rx="14"/><rect class="boot-slab-rim" x="48" y="40" width="144" height="78" rx="10"/><path class="boot-streak-ghost" d="M62 84 C 98 79, 138 78, 178 73"/><path class="boot-streak" pathLength="100" d="M62 84 C 98 79, 138 78, 178 73"/><path class="boot-glint" pathLength="100" d="M76 82 C 108 78, 138 77, 168 74"/></g><circle class="boot-spark sp1" cx="92" cy="79" r="2.2"/><circle class="boot-spark sp2" cx="116" cy="76" r="1.8"/><circle class="boot-spark sp3" cx="138" cy="78" r="2.4"/><circle class="boot-spark sp4" cx="158" cy="72" r="1.7"/><circle class="boot-spark sp5" cx="176" cy="73" r="2.1"/><circle class="boot-spark sp6" cx="185" cy="69" r="1.4"/></svg></div><div class="boot-title"><span class="boot-word"><i>Ely</i>Larp</span></div><div class="boot-sub"><span class="boot-meta"><span class="boot-dot"></span>CHAIN 99901 · TOUCHSTONE READY</span></div></div></div>`;

/** The theme control: a slab that turns over (bone face / basalt face). */
const themeButton = `<button class="theme" type="button" data-theme-toggle aria-label="Switch to dark theme"><svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><g class="theme-flip"><rect class="theme-face" x="3" y="6" width="20" height="14" rx="4" transform="rotate(-9 13 13)"/><path class="theme-half" d="M6.2 18.9 19.9 7.1a4 4 0 0 1 3.1 3.6l.2 2.4a4 4 0 0 1-3.6 4.3L7.8 19.6a4 4 0 0 1-1.6-.7Z"/></g></svg></button>`;

export interface PageOptions { title: string; description?: string; path: string; main: string; origin: string; noindex?: boolean; active?: "check" | "board" | "docs" }

export function page(o: PageOptions): string {
  const title = o.title === BRAND.name ? `${BRAND.name} — ${BRAND.tagline}` : `${o.title} · ${BRAND.name}`;
  const description = o.description ?? "Paste an Elysium coin. ElyLarp reads its chain and its own words, and shows which parts of the story hold up.";
  const nav = (href: string, label: string, key: PageOptions["active"]) => `<a href="${href}"${o.active === key ? ` aria-current="page"` : ""}>${label}</a>`;
  const social = [BRAND.x ? `<a href="https://x.com/${esc(BRAND.x)}" rel="noopener">X</a>` : "", BRAND.telegramBot ? `<a href="https://t.me/${esc(BRAND.telegramBot)}" rel="noopener">Telegram bot</a>` : "", BRAND.telegramGroup ? `<a href="${esc(BRAND.telegramGroup)}" rel="noopener">Community</a>` : ""].filter(Boolean).join("");
  return `<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}">${o.noindex ? `<meta name="robots" content="noindex">` : ""}
<meta id="ely-tc" name="theme-color" content="#f2eee6">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:type" content="website">
<link id="ely-fav" rel="icon" href="${MARK.favicon}" type="image/svg+xml" data-light="${MARK.faviconLight}" data-dark="${MARK.faviconDark}"><link rel="alternate icon" href="${MARK.faviconPng}" type="image/png" sizes="32x32"><link rel="apple-touch-icon" href="${MARK.touch}"><link rel="stylesheet" href="${assetPath("site.css")}">
<script>${THEME_SCRIPT}</script><script src="${assetPath("app.js")}" defer></script></head>
<body><a class="skip" href="#main">Skip to content</a>${o.path === "/" ? bootOverlay : ""}
<header class="top"><a class="brand" href="/" aria-label="${BRAND.name} home">${mark(30, null)}<span class="word"><i>Ely</i>Larp</span></a>
<nav class="nav" aria-label="Main">${nav("/", "Check", "check")}${nav("/#board", "Board", "board")}${nav("/docs", "Docs", "docs")}</nav>${themeButton}</header>
<main id="main" tabindex="-1">${o.main}</main>
<footer class="foot"><p>${mark(18, null)} <b>${BRAND.name}</b> reads Elysium (chain 99901) only. A check is evidence at one moment, not advice and not a guarantee. <a href="/docs/limits">What it can't see</a>.</p>${social ? `<p class="social">${social}</p>` : ""}</footer>
</body></html>`;
}

