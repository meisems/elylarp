// Speaks every scene line with a Microsoft neural voice (the edge-tts Python package; it sends only these lines to
// Microsoft's speech service) into marketing/video/voice/<scene>.mp3, then measures each with ffprobe into
// voice/durations.json for scenes.mjs. Existing files are kept unless --force; delete one file to redo one line.
// Setup once: py -m pip install --user edge-tts
// Usage: node marketing/video/voice.mjs [--voice en-GB-RyanNeural] [--rate +0%] [--force]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SCENES } from "./scenes.mjs";

const DIR = fileURLToPath(new URL("./voice/", import.meta.url));
mkdirSync(DIR, { recursive: true });
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const VOICE = arg("--voice", "en-GB-RyanNeural");
const RATE = arg("--rate", "+0%");
const force = process.argv.includes("--force");
const PY = process.platform === "win32" ? "py" : "python3";

const durations = {};
for (const s of SCENES) {
  const out = `${DIR}${s.id}.mp3`;
  if (force || !existsSync(out)) {
    execFileSync(PY, ["-m", "edge_tts", "--voice", VOICE, `--rate=${RATE}`, "--text", s.line, "--write-media", out], { stdio: "inherit" });
    console.log("spoke", s.id);
  }
  durations[s.id] = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString().trim());
}
writeFileSync(`${DIR}durations.json`, JSON.stringify(durations, null, 2));
console.log(durations);
