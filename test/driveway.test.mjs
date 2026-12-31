import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { guests, GUESTS, readLight, createDriveway } from '../driveway.js';
import * as THREE from '../vendor/three.min.js';
import { CARS } from '../cars.js';
test('two other cars stand at home, never the one being driven', () => {
  for (const id of Object.keys(CARS)) { const g = guests(id); assert.equal(g.length, 2); assert.ok(!g.includes(id) && g[0] !== g[1]); }
  assert.deepEqual(guests('porsche', ['purosangue', 'porsche', 'sf26', 'purosangue', '599xx', 'scorpio']), ['purosangue', '599xx']);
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
test('from close by a parked car is the whole model, from far away the light one', async () => {
  const real = globalThis.fetch, asked = []; globalThis.fetch = async (p) => { const f = readFileSync(new URL('../' + p, import.meta.url)); return { ok: true, arrayBuffer: async () => f.buffer.slice(f.byteOffset, f.byteOffset + f.length) }; };
  try {
    const world = { home: { parking: [{ x: 0, z: 0, h: 0 }, { x: 4, z: 0, h: 0 }] }, ground: () => 2, occupy() {} }, models = {}, scene = new THREE.Scene();
    const whole = async (id) => { asked.push(id); return { model: models[id] ??= new THREE.Group(), up: 0.05 }; }, d = createDriveway(scene, world, new THREE.MeshBasicMaterial(), whole);
    await d.show('porsche', ['porsche', 'purosangue', '812comp']); await d.done;
    assert.deepEqual(asked, ['purosangue', '812comp']); assert.ok(d.stand.every((s) => s.full.children[0] === models[s.id] && s.full.position.y === 0.05));
    d.update(new THREE.Vector3(5, 3, 5)); assert.ok(d.stand.every((s) => s.full.visible && !s.light.visible));
    d.update(new THREE.Vector3(200, 3, 5)); assert.ok(d.stand.every((s) => !s.full.visible && s.light.visible));
    // The player takes the first one: its model leaves, the other stays as it is or moves over, and nothing is left behind
    new THREE.Group().add(models.purosangue); await d.show('purosangue', ['purosangue', 'porsche', '812comp']); await d.done;
    assert.ok(!d.stand.some((s) => s.id === 'purosangue')); assert.equal(scene.children.length, 2); assert.ok(d.stand.every((s) => s.full.children.length === 1));
    // Changing cars quickly: the first one is taken and given back before the light models of the change are there
    await d.show('porsche', ['porsche', 'purosangue', '812comp']); await d.done;
    const shell = new THREE.Group(); shell.add(models.purosangue); const first = d.show('purosangue', ['purosangue', 'porsche', '812comp']);
    shell.clear(); await d.show('porsche', ['porsche', 'purosangue', '812comp']); await first; await d.done;
    assert.ok(d.stand.every((s) => s.full?.children[0] === models[s.id]), 'an empty parking place'); assert.equal(scene.children.length, 2);
  } finally { globalThis.fetch = real; }
});
