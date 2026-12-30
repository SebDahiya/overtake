// Small synth: engine hum, crash, pickup and passing whoosh. No sound files.
let ctx, out, engine, sub, filter, engineGain, noise;
export let muted = false;

export function wake() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  out = ctx.createGain();
  out.gain.value = muted ? 0 : 0.7;
  out.connect(ctx.destination);
  filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  filter.connect(engineGain).connect(out);
  engine = ctx.createOscillator(); engine.type = 'sawtooth';
  sub = ctx.createOscillator(); sub.type = 'square';
  for (const o of [engine, sub]) { o.connect(filter); o.start(); }
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function toggle() {
  muted = !muted;
  if (ctx) out.gain.setTargetAtTime(muted ? 0 : 0.7, ctx.currentTime, 0.02);
  return muted;
}
export function drive(speed, boosting, on, car = { top: 74, note: 1 }) {
  if (!ctx) return;
  // Six gears, so the pitch climbs and drops
  const gear = Math.min(5, Math.floor(speed / (car.top / 5.7))), rev = speed / (car.top / 5.7) - gear;
  const hz = (44 + gear * 7 + Math.min(1.1, rev) * 46) * car.note, t = ctx.currentTime;
  engine.frequency.setTargetAtTime(hz, t, 0.05);
  sub.frequency.setTargetAtTime(hz / 2, t, 0.05);
  filter.frequency.setTargetAtTime(boosting ? 900 : 480, t, 0.1);
  engineGain.gain.setTargetAtTime(on ? (boosting ? 0.1 : 0.065) : 0, t, 0.08);
}
function burst(length, from, to, gain) {
  if (!ctx) return;
  const t = ctx.currentTime, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  n.buffer = noise; f.type = 'bandpass'; f.Q.value = 0.7;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + length);
  n.connect(f).connect(g).connect(out);
  n.start(t); n.stop(t + length);
}
function note(hz, delay, length, gain) {
  if (!ctx) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'square'; o.frequency.value = hz;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + length);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + length);
}
export const crash = () => { burst(0.7, 900, 90, 0.9); note(70, 0, 0.35, 0.2); };
export const close = () => { burst(0.28, 900, 300, 0.22); note(880, 0, 0.09, 0.05); };
export const skid = (k) => burst(0.16, 1250, 950, 0.1 * k);
export const thud = (k) => burst(0.25, 220, 60, 0.7 * k);
export const splash = () => burst(0.9, 1800, 200, 0.6);
export const scrape = () => burst(0.12, 2600, 1800, 0.1);
export const pickup = () => { note(523, 0, 0.1, 0.08); note(784, 0.08, 0.1, 0.08); note(1047, 0.16, 0.2, 0.08); };
export const over = () => { note(392, 0, 0.18, 0.08); note(311, 0.18, 0.18, 0.08); note(233, 0.36, 0.45, 0.08); };
