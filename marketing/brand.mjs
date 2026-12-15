// Shared look for every ElyLarp marketing frame (posts and video). Flat and vector only: no generated textures or
// renders. Solid brand colours from the site's palette, the slab mark redrawn as SVG, Inter Tight for display type and
// JetBrains Mono for labels (both from node_modules, OFL), and real site screenshots kept pixel-accurate.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
const font = (p) => `data:font/woff2;base64,${readFileSync(ROOT + "node_modules/" + p).toString("base64")}`;

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** *word* in copy becomes a flat highlighter band behind the word, in the theme's highlight colour. */
export const em = (s) => esc(s).replace(/\*([^*]+)\*/g, '<mark>$1</mark>');

/** Colour themes, all from the site's palette (src/web/site-css.ts). */
export const THEMES = {
  basalt: { bg: "#111317", fg: "#F2EEE6", mut: "#9C978C", hl: "#E3B653", hlText: "#15171B", line: "#2A2E35", slab: "#F2EEE6", streak: "#E3B653" },
  bone: { bg: "#F2EEE6", fg: "#15171B", mut: "#5D6068", hl: "#E3B653", hlText: "#15171B", line: "#D3CBBB", slab: "#15171B", streak: "#E3B653" },
  gold: { bg: "#E3B653", fg: "#15171B", mut: "#5A4414", hl: "#15171B", hlText: "#E3B653", line: "#C99B3A", slab: "#15171B", streak: "#F2EEE6" },
  verd: { bg: "#123A36", fg: "#F2EEE6", mut: "#9FC3BC", hl: "#5FBFAE", hlText: "#0D2B28", line: "#1F4F49", slab: "#F2EEE6", streak: "#E3B653" },
  oxide: { bg: "#7E2614", fg: "#F7EFE6", mut: "#E7B9A8", hl: "#F2EEE6", hlText: "#7E2614", line: "#9A3A26", slab: "#F2EEE6", streak: "#E2694C" },
};

/** The slab mark, redrawn flat: a tilted rounded slab with one tapered streak across it. */
export const mark = (size, t = THEMES.basalt) => `<svg class="mark" width="${size}" height="${size}" viewBox="0 0 120 120" aria-hidden="true">
  <g transform="rotate(-11 60 60)"><rect x="12" y="28" width="96" height="66" rx="13" fill="${t.slab}"/>
  <path d="M28 71 C 46 66, 70 59, 99 50 C 100 51.5, 100 53, 99.5 54 C 72 62.5, 50 69.5, 30 77.5 C 27 76.5, 26.5 73, 28 71 Z" fill="${t.streak}"/></g></svg>`;
export const wordmark = (size, color) => `<span class="wm" style="font-size:${size}px;color:${color}">ElyLarp</span>`;

export const CSS = `
@font-face { font-family: "IT"; font-weight: 100 900; src: url("${font("@fontsource-variable/inter-tight/files/inter-tight-latin-wght-normal.woff2")}") format("woff2"); }
@font-face { font-family: "JBM"; font-weight: 100 800; src: url("${font("@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2")}") format("woff2"); }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: var(--w); height: var(--h); font-family: "IT", system-ui, sans-serif; -webkit-font-smoothing: antialiased; font-feature-settings: "ss01", "cv11"; }
.wm { font-family: "IT"; font-weight: 800; letter-spacing: -0.035em; line-height: 1; }
.mark { display: block; flex: none; }
mark { background: none; color: inherit; padding: 0 .08em; margin: 0 -.04em; border-radius: .08em;
  background-image: linear-gradient(var(--hl), var(--hl)); background-size: 100% 78%; background-position: 0 62%; background-repeat: no-repeat; color: var(--hlText); }
.mono { font-family: "JBM", ui-monospace, monospace; }
`;
