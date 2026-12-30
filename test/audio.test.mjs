// Runs audio.js against a stand-in for the browser's sound system: nothing is heard, but every value is checked.
import test from 'node:test';
import assert from 'node:assert/strict';

let made = 0, now = 0;
const all = [];
class Param {
  constructor(v = 0) { this.value = v; this.target = v; this.calls = 0; }
  setTargetAtTime(v, t, tau) { assert.ok(Number.isFinite(v) && Number.isFinite(t) && tau > 0, `bad value ${v} at ${t}`); this.target = v; this.calls++; }
  cancelScheduledValues() {}
}
const node = (kind) => { made++; const n = { kind, to: [], connect(x) { n.to.push(x); return x; }, disconnect() {}, start() {}, stop() {}, gain: new Param(1), frequency: new Param(350), Q: new Param(1), offset: new Param(1), playbackRate: new Param(1), threshold: new Param(), knee: new Param(), ratio: new Param(), attack: new Param(), release: new Param() }; all.push(n); return n; };
class FakeContext {
  constructor() { this.state = 'suspended'; this.destination = node('end'); FakeContext.last = this; }
  get currentTime() { return now; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
}
for (const k of ['Gain', 'BiquadFilter', 'BufferSource', 'ConstantSource', 'WaveShaper', 'DynamicsCompressor']) FakeContext.prototype[`create${k}`] = () => node(k);
globalThis.AudioBuffer = class { constructor({ length, numberOfChannels }) { this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length)); } copyToChannel(d, i) { assert.equal(d.length, this.data[i].length); this.data[i].set(d); } };
globalThis.AudioContext = FakeContext;
// True when a running loop reaches the speakers through gains that are not zero
const passes = (n) => (n.kind === 'Gain' && n.gain.target === 0 ? false : n.kind === 'end' || n.to.some((x) => x.to && passes(x)));
const sounds = () => all.some((n) => n.loop && passes(n));
let onHide;
globalThis.document = { hidden: false, addEventListener: (type, fn) => { if (type === 'visibilitychange') onHide = fn; } };
const audio = await import('../audio.js');
const state = (more) => ({ rpm: 4000, gear: 3, shift: 0, load: 0.8, gas: 0.8, speed: 30, slipF: 0.1, slipR: 0.4, surface: 'road', onRoad: true, air: 0, rain: 0.5, on: true, ...more });

test('nothing sounds or fails before the first click', () => {
  for (const name of ['crash', 'close', 'thud', 'splash', 'scrape', 'kerb', 'pickup', 'over', 'quiet']) audio[name]();
  audio.skid(0.5); audio.drive(10, true, true); audio.frame(state());
  assert.equal(made, 0);
});
test('every buffer holds sound that is finite and not too loud', () => {
  audio.wake();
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
