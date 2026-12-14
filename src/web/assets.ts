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

export function serveAsset(path: string): Response | null {
  const match = /^\/a\/([a-z]+)\.([a-z0-9]+)\.(css|js)$/.exec(path);
  if (!match) return null;
  const name = `${match[1]}.${match[3]}`; const file = FILES[name];
  if (!file) return null;
  const current = HASHES[name] === match[2];
  return new Response(file.body, { headers: { "content-type": file.type, "cache-control": current ? "public, max-age=31536000, immutable" : "no-cache", "x-content-type-options": "nosniff" } });
}
