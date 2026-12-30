import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { guests, GUESTS, readLight } from '../driveway.js';
import { CARS } from '../cars.js';
test('two other cars stand at home, never the one being driven', () => {
  for (const id of Object.keys(CARS)) { const g = guests(id); assert.equal(g.length, 2); assert.ok(!g.includes(id) && g[0] !== g[1]); }
  assert.deepEqual(guests('porsche', ['xuv700', 'porsche', 'sf26', 'xuv700', '599xx']), ['xuv700', '599xx']);
});
test('the light models read well and have the size of a car', () => {
  for (const id of GUESTS) {
    const f = readFileSync(new URL(`../assets/cars/${id}.far`, import.meta.url)), g = readLight(f.buffer.slice(f.byteOffset, f.byteOffset + f.length), '#204060'); g.computeBoundingBox();
    const { min, max } = g.boundingBox; assert.ok(max.z - min.z > 3.8 && max.z - min.z < 5.5 && max.x - min.x < 2.6 && Math.abs(min.y) < 0.1, `${id} ${JSON.stringify(g.boundingBox)}`);
  }
});
test('a parking place is free until a car stands there', async () => {
  const { createWorld } = await import('../world.js'), w = createWorld(), p = w.home.parking[0], solid = () => w.solids(p.x, p.z).some((o) => o.box && Math.hypot(o.x - p.x, o.z - p.z) < 0.5);
  assert.equal(solid(), false); w.occupy(p); assert.equal(solid(), true);
});
