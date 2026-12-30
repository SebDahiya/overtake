import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.min.js';
import { CARS } from '../cars.js';
import { light } from '../light.js';
import { createCockpit, carsBehind, turnOf, scaleOf, MIRROR_CARS } from '../cockpit.js';

const words = [], pen = new Proxy({}, { get: (o, k) => (k === 'fillText' ? (t) => words.push(t) : k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : o[k] ?? (() => {})), set: (o, k, v) => { o[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: () => pen }) };
const sim = (more) => ({ x: 0, y: 0, z: 0, h: 0, steer: 0, wheelAngle: 0, rpm: 4000, speed: 20, gear: 3, onRoad: true, cars: [], ...more });

test('the needles show the real speed and engine speed, for every car', () => {
  const c = createCockpit(light), needles = []; c.group.traverse((o) => { if (o.isGroup && o.parent?.geometry?.type === 'CircleGeometry') needles.push(o); }); assert.equal(needles.length, 2);
  for (const spec of Object.values(CARS)) {
    const most = scaleOf(spec.top); assert.ok(most >= spec.top * 3.6 + 15, spec.id); c.fit(spec, new THREE.Color('#fff')); words.length = 0; c.update(sim({ speed: spec.top / 2, rpm: 6000 }));
    assert.ok(Math.abs(needles[0].rotation.z - turnOf(6000, 8000)) < 1e-9 && Math.abs(needles[1].rotation.z - turnOf(spec.top * 1.8, most)) < 1e-9);
    if (!spec.open) assert.ok(words.includes(String(Math.round(spec.top * 1.8))) && words.includes('3'), words.join());
  }
  assert.ok(turnOf(0, 8) > 0 && turnOf(8, 8) === -turnOf(0, 8) && turnOf(99, 8) === turnOf(8, 8));
});
test('all of the inside is whole numbers and cheap', () => {
  const c = createCockpit(light); let calls = 0, triangles = 0;
  c.group.traverse((o) => { if (!o.isMesh) return; calls++; triangles += (o.geometry.index ?? o.geometry.attributes.position).count / 3; for (const a of Object.values(o.geometry.attributes)) for (const v of a.array) assert.ok(Number.isFinite(v)); });
  console.log({ calls, triangles }); assert.ok(calls <= 16 && triangles < 60000);
});
test('the mirror holds the nearest cars behind: right is right, the farthest first, lamps by direction', () => {
  const into = Array.from({ length: MIRROR_CARS }, () => new THREE.Vector4()), car = (x, z, h = 0, more) => ({ id: 1, x, y: 0, z, h, l: 4.5, ...more });
  assert.equal(carsBehind(sim({ cars: [car(3, 20), car(-3, 50, Math.PI), car(0, -20), car(0, 30, 0, { y: 9 }), car(80, 20)] }), into), 2);
  assert.ok(into[0].y === 50 && into[0].x === -3 && into[0].w < 0 && into[1].y === 20 && into[1].x === 3 && into[1].w > 0 && into[2].y < 0);
  const turned = sim({ h: Math.PI / 2, cars: [car(20, -3)] }); carsBehind(turned, into); assert.ok(Math.abs(into[0].y - 20) < 1e-6 && Math.abs(into[0].x - 3) < 1e-6, `${into[0].x} ${into[0].y}`);
  const many = Array.from({ length: 30 }, (_, i) => car(0, 5 + ((i * 7) % 30) * 4)); assert.equal(carsBehind(sim({ cars: many }), into), MIRROR_CARS);
  assert.deepEqual(into.map((v) => v.y), Array.from({ length: MIRROR_CARS }, (_, i) => 5 + (MIRROR_CARS - 1 - i) * 4));
});
