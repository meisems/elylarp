// Content-hashed CSS and JS served by the Worker: /a/<name>.<hash>.<ext>, immutable for a year. A request for an older
// hash gets the current file with no-cache, so a page cached before a deploy still renders.

import { APP_JS } from "./app-js.ts";
import { SITE_CSS } from "./site-css.ts";

/** FNV-1a, 32-bit: a stable short fingerprint of a file's text (cache-busting, not security). */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
  return (hash >>> 0).toString(36);
}
const minify = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "").trim();
const FILES: Record<string, { body: string; type: string }> = {
  "site.css": { body: minify(SITE_CSS), type: "text/css; charset=utf-8" },
  "app.js": { body: APP_JS.trim(), type: "text/javascript; charset=utf-8" },
};
const HASHES = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, fingerprint(file.body)]));

export const assetPath = (name: keyof typeof FILES | string) => { const [base, ext] = name.split("."); return `/a/${base}.${HASHES[name]}.${ext}`; };

function faviconSvg(mode: "light" | "dark" | "auto"): string {
  const lightSlab = "#1e2128", lightEdge = "#363b46", lightG1 = "#c89328", lightG2 = "#f5cf6b", lightG3 = "#d49e32";
  const darkSlab = "#ede7da", darkEdge = "#cbc2af", darkG1 = "#b37d16", darkG2 = "#ecc14e", darkG3 = "#c79022";
  const isDark = mode === "dark";
  const slab = isDark ? darkSlab : lightSlab;
  const edge = isDark ? darkEdge : lightEdge;
  const g1 = isDark ? darkG1 : lightG1;
  const g2 = isDark ? darkG2 : lightG2;
  const g3 = isDark ? darkG3 : lightG3;
  const autoStyle = mode === "auto"
    ? `<style>.s{fill:${lightSlab}}.e{stroke:${lightEdge}}@media(prefers-color-scheme:dark){.s{fill:${darkSlab}}.e{stroke:${darkEdge}}}</style>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${autoStyle}<defs><linearGradient id="g" x1="0%" y1="50%" x2="100%" y2="40%"><stop offset="0%" stop-color="${g1}"/><stop offset="52%" stop-color="${g2}"/><stop offset="100%" stop-color="${g3}"/></linearGradient></defs><g transform="rotate(-9 32 32)"><rect class="s" x="4" y="12" width="56" height="40" rx="7" fill="${slab}"/><rect class="e" x="6" y="14" width="52" height="36" rx="5.5" fill="none" stroke="${edge}" stroke-width="1.6"/><path d="M12 34.8Q29 30.8 49 28.6L55 29.8L48.5 32.8Q30 35.6 13.2 39.2Z" fill="url(#g)"/><path d="M12.5 34.4L10.8 35.4L12.6 35.9L11.2 37.3L13.5 37.4L12.1 38.9L14.8 38.6" fill="none" stroke="${g1}" stroke-width="1.2" stroke-linecap="round"/></g></svg>`;
}

const FAVICONS: Record<string, string> = {
  "/favicon.svg": faviconSvg("auto"),
  "/favicon-light.svg": faviconSvg("light"),
  "/favicon-dark.svg": faviconSvg("dark"),
};

export function serveFavicon(path: string): Response | null {
  const body = FAVICONS[path];
  if (!body) return null;
  return new Response(body, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
}

export function serveAsset(path: string): Response | null {
  const match = /^\/a\/([a-z]+)\.([a-z0-9]+)\.(css|js)$/.exec(path);
  if (!match) return null;
  const name = `${match[1]}.${match[3]}`; const file = FILES[name];
  if (!file) return null;
  const current = HASHES[name] === match[2];
  return new Response(file.body, { headers: { "content-type": file.type, "cache-control": current ? "public, max-age=31536000, immutable" : "no-cache", "x-content-type-options": "nosniff" } });
}
