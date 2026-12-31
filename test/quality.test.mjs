import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuality, TIERS } from '../quality.js';
// A pretend graphics card that needs ms(settings, scale) for a frame
function rig(ms, options = {}) {
  let now = null, saved = null, changes = [];
  const gl = { getExtension: () => ({ TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 }), createQuery: () => ({}), beginQuery() {}, endQuery() {}, deleteQuery() {}, getParameter: () => false, QUERY_RESULT_AVAILABLE: 3, QUERY_RESULT: 4, getQueryParameter: (_, k) => (k === 3 ? true : ms(...now) * 1e6) };
  const q = createQuality(gl, { ...options, save: (t) => { saved = t; }, apply: (s, scale, all) => { now = [s, scale]; changes.push(all); } }); q.start();
  return { q, changes, get saved() { return saved; }, get scale() { return now[1]; }, run(seconds, driving) { for (let t = 0; t < seconds; t += 1 / 60) { q.before(); q.after(1 / 60, driving); } } };
}
const cost = (base) => (s, scale) => base * scale * scale * (1 + 0.3 * s.ao + 0.15 * s.samples);
test('a slow card gets fewer pixels while driving, and a lower step only in the menu', () => {
  const r = rig(cost(28)); r.run(12, true); // slower than a smaller picture alone can help
  assert.equal(r.q.tier, 'medium'); assert.ok(r.scale < TIERS.medium.scale); assert.ok(r.changes.slice(1).every((all) => all === false));
  r.q.settle(); assert.equal(r.q.tier, 'low'); assert.equal(r.saved, 'low');
  r.run(6, false); r.q.settle(); assert.equal(r.q.tier, 'low'); // and does not go back and forth
});
test('a fast card climbs one step at a time', () => { const r = rig(cost(2)); for (const want of ['high', 'ultra', 'ultra']) { r.run(5, false); r.q.settle(); assert.equal(r.q.tier, want); } });
test('a card that is just right is left alone', () => { const r = rig(cost(13)); r.run(20, true); r.q.settle(); assert.equal(r.q.tier, 'medium'); assert.equal(r.changes.length, 1); });
test('your own choice is never changed', () => { const r = rig(cost(90), { choice: 'high' }); r.run(20, true); r.q.settle(); assert.equal(r.q.tier, 'high'); assert.equal(r.scale, 1); r.q.choose('auto'); r.run(5, true); assert.ok(r.q.trim < 1); });
test('a hard place makes the picture smaller for a while, and it grows back without changing the step', () => {
  let hard = true; const r = rig((s, scale) => (hard ? 26 : 12) * scale * scale); r.run(8, true); const small = r.q.trim; assert.ok(small < 1 && small > 0.8);
  hard = false; r.run(5, true); assert.equal(r.q.trim, small, 'grows back too soon'); r.run(40, true); assert.equal(r.q.trim, 1); r.q.settle(); assert.equal(r.q.tier, 'medium');
  const n = r.changes.length; r.run(60, true); assert.equal(r.changes.length, n, 'goes back and forth');
});
// A real screen shows a frame late when the graphics card needs more than about 10.5 ms, because Windows and our own code need time too
const screen = (r, ms, seconds) => { let n = 0; for (let t = 0; t < seconds; ) { const late = ms() > 10.5 && n++ % 2, gap = late ? 0.0208 : 0.0139; r.q.before(); r.q.after(gap, true); t += gap; } };
test('late frames make the picture smaller even when the card alone looks quick enough', () => {
  let base = 12.6; const ms = (s, scale) => base * (scale / TIERS.medium.scale) ** 2, r = rig(ms), now = () => ms(null, r.scale);
  screen(r, now, 12); assert.ok(now() <= 10.5, `still late at ${now()} ms`); assert.ok(r.q.trim > 0.8, 'smaller than needed');
  const n = r.changes.length; screen(r, now, 60); assert.equal(r.changes.length, n, 'goes back and forth'); base = 7; screen(r, now, 60); assert.equal(r.q.trim, 1, 'does not grow back');
});
test('late frames that the graphics card did not cause leave the picture alone', () => { const r = rig(() => 6); screen(r, () => 20, 20); assert.equal(r.q.trim, 1); });
