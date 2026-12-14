// Hashed public images (Workers Static Assets, immutable). All are AI renders from Google Gemini (Nano Banana),
// 14 Dec 2026, not human-made art. Originals: brand/source/ and D:\Downloads\GEMINI PHOTOS (elylarp-*.jpeg).
// The marks were cut out of solid backgrounds by flood fill from the edges (brand/source/elylarp-logo*-cutout.png).
export const HERO = {
  light: { small: "/img/touchstone-light-768.b5ccf68e88.webp", large: "/img/touchstone-light-1344.1eaa94d768.webp" },
  dark: { small: "/img/touchstone-768.6c42d120ed.webp", large: "/img/touchstone-1344.cbf33fa2ea.webp" },
} as const;
export const MARK = {
  light: { x1: "/img/mark-96.366b3691ce.webp", x2: "/img/mark-192.b63aca685c.webp" },
  dark: { x1: "/img/mark-dark-96.f97a028baa.webp", x2: "/img/mark-dark-192.ab7097ef82.webp" },
  favicon: "/favicon.svg",
  faviconLight: "/favicon-light.svg",
  faviconDark: "/favicon-dark.svg",
  faviconPng: "/img/favicon-32.bca0799600.png",
  touch: "/img/touch-180.ff5ab364e2.png",
} as const;
