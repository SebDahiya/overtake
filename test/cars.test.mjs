import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { CARS, TRAFFIC } from '../cars.js';
import { createWorld, random } from '../world.js';
import { createDrive } from '../drive.js';
const file = (p) => readFileSync(new URL('../' + p, import.meta.url));
const w = createWorld(), DT = 1 / 60;

for (const [id, c] of Object.entries(CARS)) test(`${c.name}: model, size and credit`, () => {
  const b = file(c.file), g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
  const names = g.nodes.map((n) => n.name);
  assert.ok(statSync(new URL('../' + c.file, import.meta.url)).size < 4.5e6, 'too heavy to load');
  assert.ok(c.by && c.from.startsWith('https://sketchfab.com/3d-models/') && c.license.length === 2);
  assert.ok(file('assets/LICENSE.txt').toString().includes(c.from), 'no credit in the licence file');
  if (id === 'porsche') return;
  if (id !== 'scorpio') { // built before the converter kept the shading of the source
    const parts = g.meshes.flatMap((m) => m.primitives), faces = parts.reduce((n, p) => n + g.accessors[p.indices].count / 3, 0);
    assert.ok(faces > 45000 && faces < 100000, 'faces ' + faces); assert.ok(parts.every((p) => !Object.keys(p.attributes).some((k) => k.startsWith('COLOR'))), 'unused colours in the file');
  }
  for (const [n, side, end] of [['front_left', -1, -1], ['front_right', 1, -1], ['rear_left', -1, 1], ['rear_right', 1, 1]]) {
    const o = g.nodes[names.indexOf('wheel_' + n)]; assert.ok(o, 'no wheel ' + n);
    const at = o.translation, m = g.meshes[o.mesh].primitives.map((p) => g.accessors[p.attributes.POSITION]);
    const top = Math.max(...m.map((a) => a.max[1])), low = Math.min(...m.map((a) => a.min[1])), r = (top - low) / 2;
    assert.ok(Math.sign(at[0]) === side && Math.sign(at[2]) === end, n + ' is at the wrong corner');
    assert.ok(r > 0.28 && r < 0.45, n + ' radius ' + r); assert.ok(Math.abs(at[1] - r) < 0.05, n + ' does not touch the ground');
  }
  const box = g.meshes[g.nodes[names.indexOf('body')].mesh].primitives.map((p) => g.accessors[p.attributes.POSITION]);
  const long = Math.max(...box.map((a) => a.max[2])) - Math.min(...box.map((a) => a.min[2]));
  assert.ok(Math.abs(long - c.length) < 0.25, 'length ' + long);
});
test('traffic models can be read', () => {
  for (const id in TRAFFIC) {
    const b = file(`assets/cars/${id}.far`), n = b.readUInt32LE(0), k = b.readUInt32LE(4), pad = (v) => Math.ceil(v / 4) * 4;
    assert.equal(b.length, 8 + pad(n * 6) + pad(n * 3) + pad(n * 3) + pad(n) + k * 2);
    let max = 0; for (let i = 0; i < k; i++) max = Math.max(max, b.readUInt16LE(b.length - k * 2 + i * 2)); assert.ok(max < n && k / 3 < 9000, id + ' ' + k / 3);
  }
});
test('each car feels like itself', () => {
  const out = {};
  for (const [id, c] of Object.entries(CARS)) {
    const s = createDrive(w, random(3)); s.car = c; s.start(); let to100 = 0;
    // Full gas from standing on the coast road
    const e = w.edges.filter((q) => q.kind === 'coast')[0], p = w.along(e, 20);
    s.x = p.x; s.z = p.z; s.h = Math.atan2(-p.tx, -p.tz); s.y = w.ground(s.x, s.z);
    for (let t = 0; t < 12 && !to100; t += DT) { s.cars = []; s.step(DT, { gas: 1 }); if (s.speed > 27.8) to100 = t; }
    out[id] = +to100.toFixed(1); assert.ok(to100 > 0.8, id + ' never reached 100 km/h');
  }
  console.log('0 to 100 km/h', out);
  assert.ok(out.sf26 < out['812comp'] && out['812comp'] < out.fortuner);
});
