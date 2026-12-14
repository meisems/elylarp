// The page shell: head (pre-paint theme script, hashed CSS/JS), header with the mark and theme control, footer.
// The mark is ElyLarp's own: a touchstone slab with one streak rubbed across it. Assayers tell real gold from fake by
// the streak it leaves on a dark stone; ElyLarp tells a real story from a larp by what its claims leave on the evidence.

import { BRAND } from "../brand.ts";
import { assetPath } from "./assets.ts";
import { esc } from "./format.ts";

/** Runs before first paint: the saved theme, else the system's. Its SHA-256 is in the CSP (index.ts). */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("ely-theme");var d=t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches;var e=document.documentElement;e.dataset.theme=d?"dark":"light";e.classList.add("js")}catch(_){document.documentElement.dataset.theme="light"}})();`;

export function mark(size = 30, label: string | null = BRAND.name): string {
  return `<svg class="mark" width="${size}" height="${size}" viewBox="0 0 32 32" ${label ? `role="img" aria-label="${esc(label)}"` : `aria-hidden="true"`}><rect class="mark-slab" x="3.5" y="7.5" width="25" height="17" rx="4.5" transform="rotate(-9 16 16)"/><path class="mark-streak" d="M8.6 19.6c2.4-.9 5.1-2.4 7.6-3.4 2.1-.9 4.3-1.9 6.9-3.1"/><path class="mark-grain" d="M7.2 14.2l2.3-.6M21.6 20.4l2.6-.7"/></svg>`;
}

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
<meta name="theme-color" content="#f2eee6" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#121418" media="(prefers-color-scheme: dark)">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:type" content="website">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="${assetPath("site.css")}">
<script>${THEME_SCRIPT}</script><script src="${assetPath("app.js")}" defer></script></head>
<body><a class="skip" href="#main">Skip to content</a>
<header class="top"><a class="brand" href="/" aria-label="${BRAND.name} home">${mark(30, null)}<span class="word"><i>Ely</i>Larp</span></a>
<nav class="nav" aria-label="Main">${nav("/", "Check", "check")}${nav("/#board", "Board", "board")}${nav("/docs", "Docs", "docs")}</nav>${themeButton}</header>
<main id="main" tabindex="-1">${o.main}</main>
<footer class="foot"><p>${mark(18, null)} <b>${BRAND.name}</b> reads Elysium (chain 99901) only. A check is evidence at one moment, not advice and not a guarantee. <a href="/docs/limits">What it can't see</a>.</p>${social ? `<p class="social">${social}</p>` : ""}</footer>
</body></html>`;
}

export const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="3.5" y="7.5" width="25" height="17" rx="4.5" transform="rotate(-9 16 16)" fill="#1f2228"/><path d="M8.6 19.6c2.4-.9 5.1-2.4 7.6-3.4 2.1-.9 4.3-1.9 6.9-3.1" fill="none" stroke="#e0b450" stroke-width="3.2" stroke-linecap="round"/></svg>`;
