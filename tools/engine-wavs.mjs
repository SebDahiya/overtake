// Renders the engines without a browser. `node tools/engine-wavs.mjs <folder>` writes one sweep for each car, so people can listen.
// `node tools/engine-wavs.mjs trim` measures the loudness and prints the TRIM table of engines.js. Names after it limit it to those engines.
// The helpers are also used by test/audio.test.mjs.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ENGINES, EngineCore, realRpm } from '../engines.js';

export const SR = 48000;
// Steady running. rpm in real revs.
export function steady(id, rpm, load, seconds = 1, settle = 0.8) {
  const c = new EngineCore(SR, id), n = Math.round(seconds * SR), s = Math.round(settle * SR), L = new Float32Array(n + s), R = new Float32Array(n + s);
  c.render(L, R, 0, n + s, rpm, load, false);
  return [L.subarray(s), R.subarray(s)];
}
// drive(t) gives { rpm (900 to 7500), load, cut } 60 times a second, as the game does.
export function played(id, seconds, drive) {
  const c = new EngineCore(SR, id), n = Math.round(seconds * SR), L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i += 800) { const d = drive(i / SR); if (d.car) c.car(d.car); c.render(L, R, i, Math.min(800, n - i), realRpm(d.car ? ENGINES[d.car] : c.e, d.rpm), d.load, !!d.cut); }
  return [L, R];
}
// Loudness as ears hear it (K weighting of ITU-R BS.1770 at 48 kHz), in dB
export function loudness(...ears) {
  let sum = 0;
  for (const d of ears) {
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, s = 0;
    for (const x of d) {
      const y = 1.53512485958697 * x + a1; a1 = -2.69169618940638 * x + 1.69065929318241 * y + a2; a2 = 1.19839281085285 * x - 0.73248077421585 * y;
      const z = y + b1; b1 = -2 * y + 1.99004745483398 * z + b2; b2 = y - 0.99007225036621 * z; s += z * z;
    }
    sum += s / d.length;
  }
  return 10 * Math.log10(sum + 1e-20) - 0.691;
}
// Strength at each frequency (Hann window). Gives { hz per step, power }.
export function spectrum(d, size = 32768) {
  const re = new Float64Array(size), im = new Float64Array(size), out = new Float64Array(size / 2);
  let parts = 0;
  for (let from = 0; from + size <= d.length; from += size / 2, parts++) {
    for (let i = 0; i < size; i++) { re[i] = d[from + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)); im[i] = 0; }
    for (let i = 1, j = 0; i < size; i++) { let b = size >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
    for (let len = 2; len <= size; len <<= 1) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos((-2 * Math.PI * k) / len), s = Math.sin((-2 * Math.PI * k) / len);
      for (let i = k; i < size; i += len) { const j = i + len / 2, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; }
    }
    for (let i = 0; i < size / 2; i++) out[i] += re[i] * re[i] + im[i] * im[i];
  }
  return { step: SR / size, power: out };
}
export const near = ({ step, power }, hz, wide = 3) => { let m = 0; for (let i = Math.max(1, Math.round(hz / step) - wide); i <= Math.round(hz / step) + wide; i++) m = Math.max(m, power[i] ?? 0); return m; };
export const strongest = ({ step, power }) => { let b = 1; for (let i = 1; i < power.length; i++) if (power[i] > power[b]) b = i; return b * step; };
export const centre = ({ step, power }) => { let a = 0, b = 0; for (let i = 1; i < power.length; i++) { const w = Math.sqrt(power[i]); a += w * i * step; b += w; } return a / b; };
export function peakOf(...ears) { let m = 0; for (const d of ears) for (const v of d) m = Math.max(m, Math.abs(v)); return m; }

// The wished loudness from idle to the top: full load, and rolling along without gas
export const LOUD = [-25, -23, -21.5, -20.3, -19.3, -18.5, -18, -17.5, -17], REST = [-29, -28.5, -28, -27.4, -26.8, -26.2, -25.6, -25, -24.5];
export function wav([L, R]) {
  const b = Buffer.alloc(44 + L.length * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + L.length * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(L.length * 4, 40);
  for (let i = 0; i < L.length; i++) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4); b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4); }
  return b;
}
// Idle, two taps on the gas, one long pull, a lift with crackle, three gears, the limiter, coasting down
export function lap(t) {
  if (t < 2) return { rpm: 900, load: 0.05 };
  if (t < 4) { const q = (t - 2) % 1; return { rpm: 900 + 3200 * Math.sin(Math.PI * Math.min(1, q * 1.15)) ** 2, load: q < 0.42 ? 0.8 : 0 }; }
  if (t < 9) return { rpm: 1200 + 6250 * ((t - 4) / 5), load: 1 };
  if (t < 11.5) return { rpm: 7450 - 4700 * ((t - 9) / 2.5), load: 0 };
  if (t < 17.5) { const q = (t - 11.5) % 2; return q > 1.88 ? { rpm: 7300 - 14000 * (q - 1.88), load: 0.15 } : { rpm: 4900 + 2450 * (q / 1.88), load: 1 }; }
  if (t < 18.7) return { rpm: 7500, load: 1, cut: true };
  return { rpm: Math.max(900, 7400 - 2400 * (t - 18.7)), load: 0 };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const to = process.argv[2];
  if (to === 'trim') for (const id of process.argv.length > 3 ? process.argv.slice(3) : Object.keys(ENGINES)) {
    const e = ENGINES[id]; e.trim = Array(9).fill(1); e.rest = Array(9).fill(1);
    const row = (list, load) => list.map((want, i) => (10 ** ((want - loudness(...steady(id, e.idle + (e.max - e.idle) * (i / 8), load, 1.6))) / 20)).toFixed(3)).join(', ');
    console.log(`  '${id}': [[${row(LOUD, 1)}], [${row(REST, 0)}]],`);
  } else if (to) {
    mkdirSync(to, { recursive: true });
    for (const id in ENGINES) { const ears = played(id, 22.5, lap), k = 0.8 / peakOf(...ears); writeFileSync(join(to, `${id}.wav`), wav(ears.map((d) => d.map((v) => v * Math.min(k, 2.5))))); console.log(id, 'peak', (0.8 / k).toFixed(2)); }
  } else for (const id in ENGINES) for (const part of [0, 0.5, 1]) for (const load of [0, 1]) {
    const e = ENGINES[id], rpm = e.idle + (e.max - e.idle) * part, ears = steady(id, rpm, load, 1.4), s = spectrum(ears[0]), f = (rpm / 120) * e.cylinders, top = near(s, strongest(s));
    console.log(id.padEnd(11), String(rpm | 0).padStart(6), 'load', load, 'LU', loudness(...ears).toFixed(1).padStart(6), 'peak', peakOf(...ears).toFixed(2), 'fire', f.toFixed(0).padStart(4), 'strongest', strongest(s).toFixed(0).padStart(5), 'fire dB', (10 * Math.log10(near(s, f) / top)).toFixed(1).padStart(6), 'centre', centre(s).toFixed(0));
  }
}
