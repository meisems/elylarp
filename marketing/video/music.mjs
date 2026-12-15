// An original background track for the ElyLarp video, synthesized here from oscillators and noise (nothing sampled):
// D Dorian at 112 BPM, Dm9 – G7 – Bbmaj7 – C (one bar each). A soft house groove: electric-piano stabs on the off-beats,
// a plucked eighth-note bass, a mallet motif from bar 5, four-on-the-floor kick from bar 3, claps on 2 and 4, shaker
// sixteenths; it drops out for the last bars and fades. Writes marketing/video/build/music.wav (48 kHz stereo, 16-bit).
// Usage: node marketing/video/music.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { ROOT } from "../brand.mjs";
import { TOTAL } from "./scenes.mjs";

const SR = 48000, BPM = 112, BEAT = 60 / BPM, BAR = BEAT * 4;
const N = Math.ceil((TOTAL + 0.5) * SR);
const L = new Float32Array(N), R = new Float32Array(N);
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const CHORDS = [
  { root: 38, keys: [53, 57, 60, 64] }, // Dm9: F A C E over D
  { root: 43, keys: [53, 55, 59, 62] }, // G7
  { root: 46, keys: [53, 57, 58, 62] }, // Bbmaj7
  { root: 48, keys: [52, 55, 60, 64] }, // C
];
const chordAt = (t) => CHORDS[Math.floor(t / BAR) % 4];
const bars = Math.floor(TOTAL / BAR);
const tail = (t) => Math.max(0, Math.min(1, (TOTAL - t) / 3.5));
let seed = 11; const noise = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 31 - 1; };
const add = (i, l, r) => { if (i >= 0 && i < N) { L[i] += l; R[i] += r; } };
const lastBars = bars - 2;

// Electric piano: on the "and" of every beat, a sine with a bell partial and slow tremolo, short decay.
for (let b = 0; b < bars; b++) for (let beat = 0; beat < 4; beat++) {
  const t0 = b * BAR + beat * BEAT + BEAT / 2; if (t0 > TOTAL - 1) continue;
  const keys = chordAt(t0).keys, s0 = Math.floor(t0 * SR), len = Math.floor(0.55 * SR);
  for (let k = 0; k < len; k++) {
    const t = k / SR, env = Math.min(1, t / 0.006) * Math.exp(-t * 5.5), trem = 1 + 0.15 * Math.sin(2 * Math.PI * 5 * t);
    let v = 0; keys.forEach((m, n) => { const f = hz(m); v += (Math.sin(2 * Math.PI * f * t) + 0.22 * Math.sin(2 * Math.PI * f * 4.01 * t) * Math.exp(-t * 14)) * (n % 2 ? 0.9 : 1); });
    v *= 0.03 * env * trem * tail(t0 + t);
    add(s0 + k, v * 1.1, v * 0.9);
  }
}
// Bass: plucked eighths on the root, octave jump on the last eighth of the bar, from bar 2.
for (let b = 1; b < lastBars; b++) for (let e = 0; e < 8; e++) {
  const t0 = b * BAR + e * BEAT / 2, f = hz(chordAt(t0).root - 12 + (e === 7 ? 12 : 0)), s0 = Math.floor(t0 * SR), len = Math.floor(BEAT * 0.48 * SR);
  for (let k = 0; k < len; k++) { const t = k / SR, env = Math.min(1, t / 0.004) * Math.exp(-t * 7); const v = (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t)) * 0.13 * env * (e % 2 ? 0.7 : 1); add(s0 + k, v, v); }
}
// Mallet motif from bar 5: a four-note figure per bar from the chord, with a quarter-note echo.
const MOTIF = [[0, 3], [0.75, 2], [1.5, 1], [2.5, 3], [3, 2]];
for (let b = 4; b < lastBars; b++) for (const [at, idx] of MOTIF) {
  const t0 = b * BAR + at * BEAT, f = hz(chordAt(t0).keys[idx] + 12);
  for (const [d, g, pan] of [[0, 1, 0.45], [BEAT, 0.3, 0.8]]) {
    const s0 = Math.floor((t0 + d) * SR), len = Math.floor(0.45 * SR);
    for (let k = 0; k < len; k++) { const t = k / SR, env = Math.min(1, t / 0.002) * Math.exp(-t * 11); const v = (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 3.9 * t) * Math.exp(-t * 30)) * 0.05 * g * env * tail(t0 + d + t); add(s0 + k, v * (1 - pan) * 1.6, v * pan * 1.6); }
  }
}
// Drums from bar 3 to the drop: kick on every beat, clap on 2 and 4, shaker sixteenths.
for (let b = 2; b < lastBars; b++) for (let beat = 0; beat < 4; beat++) {
  const t0 = b * BAR + beat * BEAT;
  { const s0 = Math.floor(t0 * SR), len = Math.floor(0.3 * SR); let ph = 0; for (let k = 0; k < len; k++) { const t = k / SR, f = 48 + 80 * Math.exp(-t * 35); ph += f / SR; const v = Math.sin(2 * Math.PI * ph) * Math.exp(-t * 11) * 0.3; add(s0 + k, v, v); } }
  if (beat % 2 === 1) { const s0 = Math.floor(t0 * SR), len = Math.floor(0.16 * SR); let lp = 0; for (let k = 0; k < len; k++) { const t = k / SR, n = noise(); lp += (n - lp) * 0.35; const bp = n - lp; const env = Math.exp(-t * 28) * (t < 0.012 ? 1 + Math.sin(t * 2000) * 0.5 : 1); const v = bp * env * 0.09; add(s0 + k, v * 0.9, v * 1.1); } }
  for (let s = 0; s < 4; s++) { const th = t0 + s * BEAT / 4, s1 = Math.floor(th * SR), len = Math.floor(0.04 * SR); let prev = 0; for (let k = 0; k < len; k++) { const t = k / SR, n = noise(), hp = n - prev; prev = n; const v = hp * Math.exp(-t * 90) * (s % 2 ? 0.02 : 0.012); add(s1 + k, v * 1.2, v * 0.8); } }
}
for (let i = 0; i < Math.min(N, SR); i++) { const g = i / SR; L[i] *= g; R[i] *= g; }
let peak = 0; for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const kf = peak ? 0.708 / peak : 1, data = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) { data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * kf)) * 32767), i * 4); data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * kf)) * 32767), i * 4 + 2); }
const head = Buffer.alloc(44);
head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVE", 8); head.write("fmt ", 12);
head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(SR, 24);
head.writeUInt32LE(SR * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(data.length, 40);
mkdirSync(ROOT + "marketing/video/build", { recursive: true });
writeFileSync(ROOT + "marketing/video/build/music.wav", Buffer.concat([head, data]));
console.log(`music.wav: ${(N / SR).toFixed(1)} s, ${BPM} BPM, D Dorian`);
