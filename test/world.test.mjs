import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, bed, HALF, BUILDINGS, FOUNDATION } from '../world.js';
import { building, roundTree, pineTree, palmTree, bush, rock, PUT, Kit } from '../scenery-models.js';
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
test('no building floats and no ground comes through its floor', () => {
  let deepest = 0;
  for (const b of w.buildings) for (let u = -1; u <= 1; u += 0.25) for (let v = -1; v <= 1; v += 0.25) {
    const c = Math.cos(b.turn), q = Math.sin(b.turn), h = w.land(b.x + u * b.hw * c + v * b.hd * q, b.z - u * b.hw * q + v * b.hd * c);
    deepest = Math.max(deepest, b.y - h);
    if (Math.abs(u) === 1 || Math.abs(v) === 1) assert.ok(h < b.y + 0.4, 'ground above the floor by ' + (h - b.y));
  }
  assert.ok(deepest < FOUNDATION - 0.3, 'a foundation is too short: ' + deepest);
  BUILDINGS.forEach((spec, type) => { for (let look = 0; look < spec.looks; look++) for (const far of [false, true]) {
    const g = building(spec, type, look, far); g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    assert.ok(Math.abs(min.y + FOUNDATION) < 0.01, 'the model does not reach down');
    assert.ok(max.x < spec.w / 2 + 0.9 && min.x > -spec.w / 2 - 0.9 && min.z > -spec.d / 2 - 0.9, 'the model is wider than its place');
    assert.ok([...g.attributes.position.array, ...g.attributes.normal.array, ...g.attributes.color.array].every(Number.isFinite));
    assert.ok(g.attributes.glow.array.some((v) => v > 0) && g.attributes.glow.array.every((v) => v >= 0 && v < 1), 'windows glow, but less than lamps');
  } });
});
test('small things: enough of them, off the road, and the solid ones can be hit', () => {
  const many = { fences: 60, benches: 80, bins: 50, bollards: 60, stops: 6, boards: 120, boats: 10, buoys: 30, bushes: 600 };
  for (const [name, least] of Object.entries(many)) assert.ok(w[name].length >= least, `${name}: ${w[name].length}`);
  for (const name of ['benches', 'bins', 'bollards', 'stops', 'boards']) for (const o of w[name]) {
    const r = w.road(o.x, o.z, 2); assert.ok(!r || r.d > (o.hd ?? o.r), name + ' on a road');
    assert.ok(w.solids(o.x, o.z).includes(o), name + ' is not solid');
    assert.ok(Number.isFinite(o.y + o.turn) && Math.abs(o.y - w.ground(o.x, o.z)) < 0.01);
  }
  for (const f of w.fences) f.points.forEach(([x, y, z], i) => {
    const r = w.road(x, z, 2); assert.ok(!r || r.d > 5, 'fence near a road');
    if (i) { const [px, , pz] = f.points[i - 1]; assert.ok(w.solids((x + px) / 2, (z + pz) / 2).some((o) => o.wall && o.x1 === x && o.z1 === z)); }
  });
  for (const o of w.boats) assert.ok(w.land(o.x, o.z) < -3, 'a boat on land');
  for (const o of w.buoys) assert.ok(w.land(o.x, o.z) < -2, 'a buoy on land');
  for (const o of w.bushes) { const r = w.road(o.x, o.z); assert.ok(!r || r.d > 0.3, 'a bush on a road'); }
  assert.ok(new Set(w.boards.map((b) => b.kind)).size >= 8);
  for (const b of w.boards) { const kit = new Kit(); PUT.boards(kit, b); assert.ok(kit.pos.length > 0); }
});
test('trees and rocks keep their size when they change to a simpler shape', () => {
  const size = (g) => { g.computeBoundingBox(); return g.boundingBox.max.clone().sub(g.boundingBox.min); };
  for (const make of [(l) => roundTree(0, l), (l) => roundTree(1, l), (l) => roundTree(2, l), (l) => pineTree(0, l), (l) => pineTree(1, l), palmTree]) {
    const a = size(make(0)); let count = Infinity;
    for (let l = 0; l < 4; l++) {
      const g = make(l), s = size(g); assert.ok(g.index.count < count); count = g.index.count;
      assert.ok(Math.abs(s.y / a.y - 1) < 0.12 && Math.abs(s.x / a.x - 1) < 0.22, `level ${l}: ${s.x / a.x} wide, ${s.y / a.y} high`);
    }
  }
  assert.ok(size(bush(2)).y / size(bush(0)).y > 0.8); assert.ok(size(rock(0, 1)).x / size(rock(0, 0)).x > 0.85);
});
test('the sea is all around', () => {
  for (let a = 0; a < 6.28; a += 0.05) assert.ok(w.land(1360 * Math.cos(a), 1360 * Math.sin(a)) < -5);
  assert.ok(w.land(HALF, HALF) < -5);
});
