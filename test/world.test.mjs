import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, bed, HALF, BUILDINGS } from '../world.js';
const t0 = performance.now(), w = createWorld(), took = performance.now() - t0;

test('the island is made in reasonable time and has enough on it', () => {
  console.log({ ms: Math.round(took), roadKm: +(w.edges.reduce((s, e) => s + e.len, 0) / 1000).toFixed(1), buildings: w.buildings.length, types: BUILDINGS.map((_, i) => w.buildings.filter((b) => b.type === i).length).join(), trees: [0, 1, 2].map((k) => w.trees.filter((t) => t.kind === k).length).join(), rocks: w.rocks.length, cans: w.cans.length, lamps: w.lamps.length, top: Math.round(w.height.reduce((a, b) => Math.max(a, b))) });
  assert.ok(took < 3000);
  assert.ok(w.buildings.length > 120 && w.trees.length > 2500 && w.cans.length > 30);
});
test('roads are drivable: no steep slopes, dry, and the ground never pokes through', () => {
  let steep = 0;
  for (const e of w.edges) for (let i = 1; i < e.n; i++) {
    steep = Math.max(steep, Math.abs(bed(e.x[i], e.z[i]) - bed(e.x[i - 1], e.z[i - 1])) / e.step);
    for (const o of [-e.half, -e.half / 2, 0, e.half / 2, e.half]) {
      const x = e.x[i] - e.tz[i] * o, z = e.z[i] + e.tx[i] * o, y = bed(x, z);
      assert.ok(y > 2, 'road under water');
      assert.ok(w.land(x, z) < y - 0.05, `ground above ${e.kind} road by ${w.land(x, z) - y}`);
    }
  }
  console.log({ steepest: +steep.toFixed(3) });
  assert.ok(steep < 0.17);
});
test('nothing solid stands on a road', () => {
  for (const o of [...w.trees, ...w.rocks, ...w.lamps, ...w.signs]) { const r = w.road(o.x, o.z); assert.ok(!r || r.d > o.r, 'on a road'); }
  for (const b of w.buildings) { const r = w.road(b.x, b.z); assert.ok(!r || r.d > 4); }
});
test('the sea is all around', () => {
  for (let a = 0; a < 6.28; a += 0.05) assert.ok(w.land(1360 * Math.cos(a), 1360 * Math.sin(a)) < -5);
  assert.ok(w.land(HALF, HALF) < -5);
});
