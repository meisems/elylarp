// Adds the sound to the ElyLarp video: each narrator line (voice/<scene>.mp3, Microsoft's en-GB-RyanNeural via
// voice.mjs) placed at its scene's start, over the background music (build/music.wav from music.mjs, an original
// synthesized track), which ducks under the voice; then mixed and loudness-normalised. Writes marketing/video/elylarp.mp4.
// Needs build/motion.mp4 (render.mjs) and build/music.wav (music.mjs). Usage: node marketing/video/mux.mjs
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { ROOT } from "../brand.mjs";
import { SCENES, TOTAL, starts } from "./scenes.mjs";

const DIR = ROOT + "marketing/video/";
const MOTION = DIR + "build/motion.mp4";
const MUSIC = DIR + "build/music.wav";
if (!existsSync(MOTION)) throw new Error("No build/motion.mp4: run node marketing/video/render.mjs first.");
if (!existsSync(MUSIC)) throw new Error("No build/music.wav: run node marketing/video/music.mjs first.");
const LEAD = 0.25; // seconds into each scene before the line starts, so the picture lands first
const t0 = starts();
const total = TOTAL.toFixed(3);

const args = ["-loglevel", "error", "-y", "-i", MOTION];
SCENES.forEach((s) => { const f = `${DIR}voice/${s.id}.mp3`; if (!existsSync(f)) throw new Error(`Missing voice/${s.id}.mp3: run voice.mjs`); args.push("-i", f); });
args.push("-i", MUSIC);
const nV = SCENES.length, music = 1 + nV;

const voice = SCENES.map((_, i) => { const ms = Math.round((t0[i] + LEAD) * 1000); return `[${i + 1}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[v${i}]`; });
const filter = [
  ...voice,
  `${SCENES.map((_, i) => `[v${i}]`).join("")}amix=inputs=${nV}:normalize=0,asplit=2[vo][key]`,
  // The music sits about 14 dB under the voice and dips a further few dB while someone is speaking.
  `[${music}:a]aresample=48000,aformat=channel_layouts=stereo,volume=0.32[mus]`,
  `[mus][key]sidechaincompress=threshold=0.04:ratio=5:attack=25:release=450:makeup=1[bed]`,
  `[vo][bed]amix=inputs=2:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,atrim=0:${total}[a]`,
].join(";");
args.push("-filter_complex", filter, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-t", total, "-movflags", "+faststart", DIR + "elylarp.mp4");
execFileSync("ffmpeg", args, { stdio: "inherit" });
console.log(`elylarp.mp4: ${TOTAL.toFixed(1)} s, ${nV} voice lines over the music`);
