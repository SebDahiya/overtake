// Runs audio.js against a stand-in for the browser's sound system: nothing is heard, but every value is checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS } from '../cars.js';
import { KINDS as FLOW } from '../flow.js';
import { ENGINES, TrafficCore, TRAFFIC_PARAMS, SEATS, KINDS, VOICES, firingHz } from '../engines.js';
import { SR, steady, played, loudness, spectrum, near, strongest, centre, peakOf, lap } from '../tools/engine-wavs.mjs';

let made = 0, now = 0;
const all = [];
class Param {
  constructor(v = 0) { this.value = v; this.target = v; this.calls = 0; }
  setTargetAtTime(v, t, tau) { assert.ok(Number.isFinite(v) && Number.isFinite(t) && tau > 0, `bad value ${v} at ${t}`); this.target = v; this.calls++; }
  cancelScheduledValues() {}
}
const node = (kind) => { made++; const n = { kind, to: [], connect(x) { n.to.push(x); return x; }, disconnect() {}, start() {}, stop() {}, gain: new Param(1), frequency: new Param(350), Q: new Param(1), offset: new Param(1), playbackRate: new Param(1), threshold: new Param(), knee: new Param(), ratio: new Param(), attack: new Param(), release: new Param(), pan: new Param() }; all.push(n); return n; };
class FakeContext {
  constructor() { this.state = 'suspended'; this.destination = node('end'); FakeContext.last = this; }
  get currentTime() { return now; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
}
for (const k of ['Gain', 'BiquadFilter', 'BufferSource', 'ConstantSource', 'WaveShaper', 'DynamicsCompressor', 'StereoPanner']) FakeContext.prototype[`create${k}`] = () => node(k);
globalThis.AudioBuffer = class { constructor({ length, numberOfChannels }) { this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length)); } copyToChannel(d, i) { assert.equal(d.length, this.data[i].length); this.data[i].set(d); } };
globalThis.AudioContext = FakeContext;
const plugs = {}; // the two parts on the audio thread
globalThis.AudioWorkletNode = class { constructor(c, name) { const n = node(name); n.parameters = { get: (k) => (n.set[k] ??= { value: 0 }) }; n.set = {}; n.sent = []; n.port = { postMessage: (m) => n.sent.push(m) }; n.loop = true; plugs[name] = n; return n; } };
FakeContext.prototype.audioWorklet = { addModule: () => Promise.resolve() };
// True when a running loop reaches the speakers through gains that are not zero
const passes = (n) => (n.kind === 'Gain' && n.gain.target === 0 ? false : n.kind === 'end' || n.to.some((x) => x.to && passes(x)));
const sounds = () => all.some((n) => n.loop && passes(n));
let onHide;
globalThis.document = { hidden: false, addEventListener: (type, fn) => { if (type === 'visibilitychange') onHide = fn; } };
const audio = await import('../audio.js');
const state = (more) => ({ rpm: 4000, gear: 3, shift: 0, load: 0.8, gas: 0.8, speed: 30, slipF: 0.1, slipR: 0.4, surface: 'road', onRoad: true, air: 0, rain: 0.5, on: true, ...more });

test('nothing sounds or fails before the first click', () => {
  for (const name of ['crash', 'close', 'thud', 'splash', 'scrape', 'kerb', 'pickup', 'over', 'quiet', 'pump', 'tick', 'choose', 'traffic', 'car']) audio[name]();
  audio.skid(0.5); audio.drive(10, true, true); audio.frame(state());
  assert.equal(made, 0);
});
test('every buffer holds sound that is finite and not too loud', async () => {
  audio.wake(); await new Promise((r) => setTimeout(r, 5));
  assert.ok(plugs['overtake-engine'] && plugs['overtake-traffic']);
  for (const name of ['crash', 'close', 'thud', 'splash', 'kerb', 'pickup', 'over', 'tick', 'choose']) audio[name](); audio.pump(false, true); now += 5; // so that their buffers exist
  const buffers = [...new Set(all.map((n) => n.buffer).filter(Boolean))];
  assert.ok(buffers.length >= 10);
  for (const b of buffers) for (const d of b.data) { let peak = 0; for (const v of d) { if (!(Math.abs(v) < 4)) assert.fail(`sample ${v}`); peak = Math.max(peak, Math.abs(v)); } assert.ok(peak > 0.05); }
});
test('frames make no new nodes and survive odd input', () => {
  const before = made;
  for (let i = 0; i < 600; i++) { now += 1 / 60; audio.frame(state({ rpm: 900 + i * 11, gear: 1 + (i / 100 | 0), shift: i % 100 < 8 ? 0.1 : 0, slipR: (i % 50) / 50, surface: ['road', 'grass', 'sand'][i % 3] }), 1 / 60); }
  audio.frame({ on: true }, NaN); audio.frame(state({ rpm: NaN, load: undefined, gear: -1, surface: undefined, air: true }), 0); audio.frame(undefined, 0.016);
  for (let i = 0; i < 200; i++) { now += 1 / 60; audio.drive(i / 3, i < 150, true); audio.skid(0.5); }
  assert.equal(made, before);
});
test('pause, quiet() and a hidden tab close the loops', () => {
  audio.frame(state(), 1 / 60);
  const shut = () => !sounds();
  assert.ok(!shut());
  audio.frame(state({ on: false }), 1 / 60); assert.ok(shut(), 'pause');
  audio.frame(state(), 1 / 60); assert.ok(!shut());
  audio.quiet(); assert.ok(shut(), 'quiet');
  audio.frame(state(), 1 / 60); document.hidden = true; onHide(); assert.ok(shut(), 'hidden');
  const before = made;
  audio.frame(state(), 1 / 60); audio.crash(); audio.wake(); assert.ok(shut(), 'a hidden tab stays silent'); assert.equal(made, before);
  document.hidden = false; onHide(); assert.ok(shut(), 'silent until the next frame that is on');
  audio.frame(state(), 1 / 60); assert.ok(!shut());
});
test('the sound switch turns everything off and on', () => {
  assert.equal(audio.toggle(), true); assert.equal(audio.muted, true); assert.ok(!sounds());
  assert.equal(audio.toggle(), false); assert.equal(audio.muted, false); assert.ok(sounds());
});

test('the engine gets its real revs, its car and the limiter', () => {
  const { set, sent } = plugs['overtake-engine'], go = (more) => { for (let i = 0; i < 90; i++) { now += 1 / 60; audio.frame(state({ shift: 0, ...more }), 1 / 60); } };
  go({ car: 'sf26', rpm: 7500, load: 1 }); assert.equal(sent.at(-1), 'sf26'); assert.ok(Math.abs(set.rpm.value - 13000) < 40, String(set.rpm.value)); assert.equal(set.cut.value, 1);
  go({ car: 'fortuner', rpm: 7300, load: 1 }); assert.equal(sent.at(-1), 'fortuner'); assert.ok(set.rpm.value < 4600); assert.equal(set.cut.value, 0);
  const n = sent.length; go({ car: 'fortuner' }); go({ car: 'nothing' }); assert.equal(sent.length, n);
  audio.car('porsche'); assert.equal(sent.at(-1), 'porsche');
});
test('inside the car the outside gets dull', () => {
  const walls = all.filter((n) => n.kind === 'BiquadFilter' && n.type === 'lowpass' && n.frequency.value === 20000), pitch = () => walls.map((n) => n.frequency.target);
  assert.equal(walls.length, 2); audio.frame(state({ inside: 1 }), 1 / 60); assert.ok(pitch().every((hz) => hz < 2000)); audio.frame(state({ inside: 0 }), 1 / 60); assert.ok(pitch().every((hz) => hz === 20000));
});
test('traffic: six seats, Doppler, sides, fading before a change, horns, nothing new per frame', () => {
  const { set } = plugs['overtake-traffic'], me = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0 }, run = (cars, n = 60, who = me) => { for (let i = 0; i < n; i++) { now += 1 / 60; audio.traffic(cars, who, 1 / 60); } };
  const make = (id, x, z, more) => ({ id, type: KINDS[id % KINDS.length], x, y: 0, z, h: 0, v: 10, l: 4.5, braking: false, loose: 0, vx: 0, vz: -10, ...more });
  const cars = Array.from({ length: 30 }, (_, i) => make(i, 8 + i * 2, -10)), before = made;
  run(cars); assert.equal(made, before);
  const loud = () => Array.from({ length: SEATS }, (_, s) => set['left' + s].value + set['right' + s].value);
  assert.equal(loud().filter((v) => v > 0).length, SEATS); for (let s = 0; s < SEATS; s++) assert.ok(set['right' + s].value > set['left' + s].value, 'on the right');
  run([]); assert.ok(loud().every((v) => v === 0));
  const pitch = (z) => { run([], 30); run([make(1, 3, z, { v: 20 })], 90); const s = loud().findIndex((v) => v > 0); return set['rpm' + s].value; }; // drives towards -z
  const comes = pitch(30), goes = pitch(-30); assert.ok(Math.abs(comes / goes - (343 + 20) / (343 - 20)) < 0.02, 'Doppler ' + comes / goes);
  run([], 60); let was = made; run([make(1, 0, 6, { v: 0 })], 200); assert.ok(made > was, 'a blocked driver uses the horn'); // it stands behind the player and looks at him
  run([], 600); was = made; run([make(1, 12, 6, { v: 0 })], 200); assert.equal(made, was, 'nobody is blocked');
  was = made; const fast = make(3, 2.1, -40, { h: Math.PI, v: 60 }); for (let i = 0; i < 80; i++) { now += 1 / 60; fast.z++; audio.traffic([fast], me, 1 / 60); } assert.ok(made > was, 'shaved past');
  audio.traffic(null, null, NaN); audio.traffic([{}], me, 0);
  run([]); for (const k in set) assert.ok(Number.isFinite(set[k].value), k);
  for (const k in FLOW) assert.ok(VOICES[k], k);
});
test('pump and menu sounds', () => {
  let was = made; audio.pump(true); assert.ok(made > was); was = made; audio.pump(true); assert.equal(made, was); now += 1; audio.pump(false, true); assert.ok(made > was); was = made; audio.pump(false); assert.equal(made, was);
  now += 1; audio.tick(); audio.choose(); assert.ok(made > was);
});
test('frame and traffic are cheap', () => {
  const cars = Array.from({ length: 60 }, (_, i) => ({ id: i, type: 'sedan', x: i, y: 0, z: 5, h: 0, v: 10, l: 4.5 })), me = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0 }, s = state();
  const t = performance.now(); for (let i = 0; i < 3000; i++) { s.rpm = 900 + i; cars[i % 60].x += 0.1; audio.frame(s, 1 / 60); audio.traffic(cars, me, 1 / 60); } const each = (performance.now() - t) / 3000;
  assert.ok(each < 0.3, each.toFixed(3) + ' ms');
});

/* ---------- The engines themselves, rendered as numbers ---------- */
const ids = Object.keys(ENGINES), at = (id, part) => ENGINES[id].idle + (ENGINES[id].max - ENGINES[id].idle) * part, made2 = {};
for (const id of ids) made2[id] = [0, 0.5, 1].map((p) => [0, 1].map((load) => steady(id, at(id, p), load, 1.4)));
test('every player car has an engine that makes sense', () => {
  for (const c of Object.values(CARS)) assert.ok(ENGINES[c.engine], c.name);
  for (const id of ids) { const e = ENGINES[id]; assert.ok(e, id); assert.equal(e.fire.length, e.cylinders); assert.equal(new Set(e.order).size, e.cylinders); assert.equal(e.bank.length, e.cylinders); assert.ok(e.fire.every((a, i) => a < 720 && (!i || a > e.fire[i - 1]))); assert.ok(e.idle < e.max); }
});
test('the firing frequency is right and dominates', () => {
  for (const id of ids) [0, 0.5, 1].forEach((p, i) => [0, 1].forEach((load) => {
    const s = spectrum(made2[id][i][load][0]), f = firingHz(ENGINES[id], at(id, p)), top = near(s, strongest(s)), here = 10 * Math.log10(near(s, f) / top);
    assert.ok(here > (p ? -0.5 : -6), `${id} at ${at(id, p)} load ${load}: ${f.toFixed(0)} Hz is ${here.toFixed(1)} dB, strongest ${strongest(s).toFixed(0)} Hz`);
  }));
});
test('all cars are equally loud, never clip, and brighten with load', () => {
  [0, 0.5, 1].forEach((p, i) => [0, 1].forEach((load) => { const l = ids.map((id) => loudness(...made2[id][i][load])); assert.ok(Math.max(...l) - Math.min(...l) < 3, l.map((v) => v.toFixed(1)).join(' ')); }));
  for (const id of ids) {
    for (const row of made2[id]) for (const ears of row) assert.ok(peakOf(...ears) < 0.6, id);
    for (const i of ENGINES[id].knock ? [1, 2] : [0, 1, 2]) { const [a, b] = made2[id][i].map((x) => centre(spectrum(x[0]))); assert.ok(ENGINES[id].knock ? b > a * 0.9 : b > a * 1.4, `${id} ${a} ${b}`); }
  }
});
test('the cars sound different, V12 high and diesel low', () => {
  // Strength in third octaves at two thirds of the revs, full load
  const shape = Object.fromEntries(ids.map((id) => { const s = spectrum(steady(id, at(id, 0.66), 1, 1.4)[0]), v = []; for (let hz = 40; hz < 10000; hz *= 1.26) { let sum = 0; for (let k = Math.ceil(hz / s.step); k * s.step < hz * 1.26; k++) sum += s.power[k]; v.push(10 * Math.log10(sum + 1e-9)); } return [id, v]; }));
  for (const a of ids) for (const b of ids) if (a < b) { const d = shape[a].map((v, i) => v - shape[b][i]), m = d.reduce((x, y) => x + y) / d.length, far = Math.sqrt(d.reduce((x, y) => x + (y - m) ** 2, 0) / d.length); assert.ok(far > 2, `${a} and ${b}: ${far.toFixed(1)} dB`); }
  const high = (id) => centre(spectrum(made2[id][2][1][0]));
  for (const v of ['812comp', '599xx', 'sf26']) for (const d of ['fortuner']) assert.ok(high(v) > high(d) * 1.3, v + ' ' + d);
});
// The biggest jump between two samples, against the biggest of steady running: a click stands out
const jump = (d, from = 0, to = d.length) => { let m = 0; for (let i = Math.max(2, from); i < to; i++) m = Math.max(m, Math.abs(d[i] - 2 * d[i - 1] + d[i - 2])); return m; };
test('no clicks: sweeps, sudden load, pause and a change of car', () => {
  for (const id of ids) {
    const ref = Math.max(...made2[id].flat().map((e) => jump(e[0])));
    const [L, R] = played(id, 21.5, lap); assert.ok(peakOf(L, R) < 0.9, id + ' peak'); for (const v of L) if (!Number.isFinite(v)) assert.fail(id);
    const sweep = jump(L, 4 * SR, 9 * SR); assert.ok(sweep < ref * 1.6, `${id} sweep ${sweep} ${ref}`);
    const [q] = played(id, 1.5, (t) => ({ rpm: 5000, load: t > 0.7 && t < 1 ? 1 : 0.3 })); assert.ok(jump(q) < ref * 1.6, id + ' load');
  }
  const [c] = played('porsche', 2, (t) => (t < 1 ? { rpm: 5000, load: 1 } : { rpm: 5000, load: 1, car: 'fortuner' })), ref = Math.max(jump(steady('porsche', 4850, 1)[0]), jump(steady('fortuner', 3140, 1)[0]));
  assert.ok(jump(c) < ref * 1.6, 'change of car'); assert.ok(loudness(c.subarray(SR * 1.3)) > -26);
});
test('the loudness does not jump along the revs', () => {
  for (const id of ids) { const [L] = played(id, 7, (t) => ({ rpm: Math.min(7450, 900 + 6550 * Math.max(0, t - 0.5) / 6), load: 1 })); let was = null; for (let i = SR * 0.4; i + 4800 < L.length; i += 4800) { const l = loudness(L.subarray(i, i + 4800)); if (was !== null) assert.ok(Math.abs(l - was) < 2.5, `${id} ${(i / SR).toFixed(1)} s: ${was.toFixed(1)} to ${l.toFixed(1)}`); was = l; } }
});
test('the small voices of the traffic', () => {
  for (const k of KINDS) {
    const V = VOICES[k], c = new TrafficCore(SR), n = SR * 1.5, L = new Float32Array(n), R = new Float32Array(n), set = new Float32Array(SEATS * TRAFFIC_PARAMS.length), rpm = V.idle + (V.max - V.idle) * 0.5; set.set([KINDS.indexOf(k), rpm, 0.6, 0.1, 0.7, 0.7, 1]);
    for (let i = 0; i < n; i += 128) c.render(L.subarray(i, i + 128), R.subarray(i, i + 128), Math.min(128, n - i), set);
    const d = L.subarray(SR * 0.5), s = spectrum(d), f = (rpm / 120) * V.n, l = loudness(d, d); assert.ok(10 * Math.log10(near(s, f) / near(s, strongest(s))) > -3, `${k} ${f} ${strongest(s)}`); assert.ok(peakOf(L) < 1.6 && l > -26 && l < -5, `${k} ${l} ${peakOf(L)}`);
  }
});
test('six small voices and one engine cost little', () => {
  const n = SR * 2, L = new Float32Array(n), R = new Float32Array(n), c = new TrafficCore(SR), set = new Float32Array(SEATS * TRAFFIC_PARAMS.length); for (let s = 0; s < SEATS; s++) set.set([s, 2500, 0.6, 0.3, 0.5, 0.5, 1], s * TRAFFIC_PARAMS.length);
  const t = performance.now(); for (let i = 0; i + 128 <= n; i += 128) c.render(L.subarray(i, i + 128), R.subarray(i, i + 128), 128, set); steady('sf26', 11000, 1, 1.2); const part = (performance.now() - t) / 2000;
  assert.ok(part < 0.12, `${(part * 100).toFixed(1)} % of real time`);
});
