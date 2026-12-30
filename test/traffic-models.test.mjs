// The shapes of the other vehicles and how they are drawn. Runs without a graphics card.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.min.js';
import { MODELS, CAST, createTraffic, wholeCar } from '../traffic.js';
import { KINDS } from '../flow.js';

const LAMP = { head: 1, tail: 2, stop: 3, blink: 4, sign: 5 };
const lampsOf = (g, id) => { const l = g.attributes.lamp.array, p = g.attributes.position.array, out = []; for (let i = 0; i < l.length; i++) if (l[i] === id) out.push([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]); return out; };
const setup = () => {
  const scene = new THREE.Scene(), traffic = createTraffic(scene, {}), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000);
  camera.position.set(0, 2, 0); camera.updateMatrixWorld();
  return { scene, traffic, camera, cars: scene.getObjectByName('cars'), shadows: scene.getObjectByName('car shadows') };
};
const make = (o) => ({ id: 0, type: 'sedan', x: 0, y: 0, z: -12, h: 0, pitch: 0, v: 0, vx: 0, vz: 0, braking: false, blink: 0, loose: false, ...o });
const shown = (mesh, most = 640) => { let n = 0; for (let i = 0; i < most; i++) if (mesh.getVisibleAt(i)) n++; return n; };
const extra = (mesh, i) => mesh.material.userData.look.slice(i * 8, i * 8 + 8);

test('every kind of the traffic has a look of the right size', () => {
  for (const [type, kind] of Object.entries(KINDS)) {
    assert.ok(CAST[type]?.length, type + ' has no look');
    for (const name of CAST[type]) {
      const m = MODELS[name], g = m.make(m.spec, 0).build(); g.computeBoundingBox(); const { min, max } = g.boundingBox;
      assert.ok(Math.abs(max.z - min.z - (kind.l)) < 0.35, `${name} is ${(max.z - min.z).toFixed(2)} long, not ${kind.l}`);
      assert.ok(max.x - min.x < kind.w + 0.36, `${name} is too wide`); // mirrors stand out
      assert.ok(Math.abs(max.y - kind.tall) < 0.2, `${name} is ${max.y.toFixed(2)} high, not ${kind.tall}`);
      assert.ok(m.paints.length >= 6 && m.paints.length <= 10, `${name} has ${m.paints.length} colours`);
    }
  }
  for (const type of ['sedan', 'suv', 'van']) assert.equal(CAST[type].length, 2);
});

test('models are sound, and get simpler further away', () => {
  for (const [name, m] of Object.entries(MODELS)) {
    const count = [0, 1, 2, 3].map((l) => {
      const g = m.make(m.spec, l).build(); for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite), `${name} ${l} has a broken number`);
      return g.index.count / 3;
    });
    assert.ok(count[0] < 5000 && count[1] < 2000 && count[2] < 750 && count[3] < 450, name + ' ' + count);
  }
});

test('lamps are where they belong', () => {
  for (const [name, m] of Object.entries(MODELS)) for (const level of [0, 1]) {
    const g = m.make(m.spec, level).build();
    assert.ok(lampsOf(g, LAMP.head).some((p) => p[2] < 0), name + ' has no head lamps');
    for (const id of [LAMP.tail, LAMP.stop]) { const l = lampsOf(g, id); assert.ok(l.length && l.every((p) => p[2] > 0), `${name} ${level}: lamp ${id}`); }
    const b = lampsOf(g, LAMP.blink); // one on every corner
    for (const x of [-1, 1]) for (const z of [-1, 1]) assert.ok(b.some((p) => p[0] * x > 0.1 && p[2] * z > 0.3), `${name} ${level}: no blinker at ${x} ${z}`);
    assert.equal(lampsOf(g, LAMP.sign).length > 0, name === 'taxi' || name === 'bus', name + ' sign');
  }
});

test('two meshes draw everything, and they stay in the scene', () => {
  const { scene, traffic, camera, cars, shadows } = setup();
  assert.equal(scene.children.length, 2); assert.ok(shadows.castShadow && cars.receiveShadow);
  traffic.update([], camera, 0.016); assert.ok(cars.visible && shadows.visible); assert.equal(shown(cars), 0);
  traffic.update([make(), make({ id: 1, type: 'scooter', x: 3 })], camera, 0.016); assert.equal(shown(cars), 1 + 4 + 1 + 2); assert.equal(shown(shadows, 160), 2);
  traffic.update([make({ z: -60 })], camera, 0.016); assert.equal(shown(cars), 1);
  traffic.update([make({ z: 400 })], camera, 0.016); assert.equal(shown(cars), 0); assert.equal(shown(shadows, 160), 0);
  traffic.update([make({ type: 'unknown' })], camera, 0.016); assert.equal(shown(cars), 0);
});

test('a crowd never breaks the limits', () => {
  const { traffic, camera, cars } = setup();
  traffic.setParked(Array.from({ length: 995 }, (_, i) => ({ x: (i % 30) - 15, z: -5 - (i % 25), y: 0, h: 0, type: 'hatch', seed: i })));
  traffic.update(Array.from({ length: 60 }, (_, i) => make({ id: i, x: (i % 6) * 3 - 8, z: -8 - i })), camera, 0.016);
  assert.ok(shown(cars) <= 640);
});

test('blinkers flash about 1.5 times a second on the right side, lamps of parked cars stay off', () => {
  const { traffic, camera, cars } = setup();
  for (const side of [-1, 1]) {
    let on = 0, starts = 0, last = 0; const c = make({ blink: side });
    for (let i = 0; i < 400; i++) { traffic.update([c], camera, 0.01); const b = extra(cars, 0)[4]; assert.ok(b === 0 || b === side); if (b) on++; if (b && !last) starts++; last = b; }
    assert.ok(starts >= 5 && starts <= 7, `${starts} flashes in 4 s`); assert.ok(on > 160 && on < 280);
  }
  traffic.update([make({ braking: true })], camera, 1); assert.ok(extra(cars, 0)[3] > 0.9); assert.equal(extra(cars, 0)[5], 1);
  traffic.setParked([{ x: 0, y: 0, z: -10, h: 0, type: 'kei', seed: 5 }]);
  traffic.update([], camera, 0.016); assert.equal(shown(cars), 5); assert.deepEqual([...extra(cars, 0).slice(3, 6)], [0, 0, 0]);
  traffic.setParked(null); traffic.update([], camera, 0.016); assert.equal(shown(cars), 0);
});

test('parked cars show only near the camera and never turn their wheels', () => {
  const { traffic, camera, cars } = setup();
  traffic.setParked([{ x: 0, y: 0, z: -10, h: 1, type: 'van', seed: 2 }, { x: 0, y: 0, z: -400, h: 0, type: 'suv', seed: 3 }]);
  const m = new THREE.Matrix4(), pose = () => { traffic.update([], camera, 0.1); cars.getMatrixAt(1, m); return m.toArray(); };
  assert.deepEqual(pose(), pose()); assert.equal(shown(cars), 5);
});

test('one car can be made as a plain mesh', () => {
  for (const name of ['sedan', 'suv', 'hatch', 'truck', 'coupe', 'sport']) { const g = wholeCar(name, '#808080', 1); assert.ok(g.attributes.glow && g.index.count > 900, name); }
});
