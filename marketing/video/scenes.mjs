// The ElyLarp video: scenes in order, each with the line the narrator speaks (also shown on the caption slip). Scene
// lengths come from the recorded voice (voice/<id>.mp3, measured by voice.mjs into voice/durations.json) plus a breath,
// with a floor. Every line is true of the site today.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const FPS = 30;
export const W = 1920;
export const H = 1080;

export const SCENES = [
  { id: "s1-open", line: "Is this Elysium coin's story real? Rub it on the stone. This is ElyLarp.", min: 5.4 },
  { id: "s2-paste", line: "Paste a coin: its address, its ticker, a launchpad link, or an X post that names it.", min: 4.8 },
  { id: "s3-run", line: "Then watch the check run. Find the coin, read its chain, read its story, weigh the claims.", min: 5 },
  { id: "s4-claims", line: "Every claim gets a mark: shown, partly shown, only said, or does not hold. With the check that ran, and its limits.", min: 5.5 },
  { id: "s5-holders", line: "Holders are replayed from every transfer since block zero, and reconciled with the contract itself.", min: 5 },
  { id: "s6-verdicts", line: "Three verdicts: story, holders, contract. No score. And price never moves a verdict.", min: 5 },
  { id: "s7-larp", line: "Holds up. Half there. Just talk. And if one claim is contradicted, it's a larp.", min: 5 },
  { id: "s8-private", line: "No wallet. No account. No cookies. Elysium, and nothing else.", min: 4.4 },
  { id: "s9-close", line: "ElyLarp. Check a coin at elylarp.app.", min: 4.6 },
];

const DUR = fileURLToPath(new URL("./voice/durations.json", import.meta.url));
const spoken = existsSync(DUR) ? JSON.parse(readFileSync(DUR, "utf8")) : {};
for (const s of SCENES) s.dur = Math.max(s.min, (spoken[s.id] ?? 0) + 0.9);
export const TOTAL = SCENES.reduce((t, s) => t + s.dur, 0);
export const starts = () => { let t = 0; return SCENES.map((s) => { const at = t; t += s.dur; return at; }); };
