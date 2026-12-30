import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.min.js';
import { createCamera, spring, follow, settle, rushAt } from '../camera.js';
import { createParticles } from '../particles.js';
import { createWorld } from '../world.js';
import { createDrive } from '../drive.js';
const world = createWorld(), RATES = [30, 60, 144];
const flat = { ground: () => 0, land: () => 0, solids: () => [] };
const lens = () => new THREE.PerspectiveCamera(65, 16 / 9, 0.4, 5000);
const car = (more = {}) => ({ x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, ahead: 0, yaw: 0, ax: 0, ay: 0, steer: 0, pitch: 0, roll: 0, air: 0, rough: 0, onRoad: true, gas: 0, brake: 0, phase: 'playing', cars: [], car: { length: 4.6, tall: 1.3, top: 74, eye: [1.12, 0.55] }, ...more });
// Drives straight on with the given pull from a speed for some seconds
function pull(ax, from, seconds, fps, options = {}) {
  const camera = lens(), cam = createCamera({ camera, world: flat, settings: { fov: 70, distance: 1 }, ...options }), s = car({ speed: from, vz: -from, ahead: from }), dt = 1 / fps;
  cam.update(s, dt, 0); s.ax = ax; s.gas = ax > 0 ? 1 : 0;
  for (let i = 0; i < seconds * fps; i++) { s.speed = Math.max(0, s.speed + ax * dt); s.ahead = s.speed; s.vz = -s.speed; s.z -= s.speed * dt; cam.update(s, dt, 0); }
  return { back: camera.position.z - s.z, up: camera.position.y, fov: camera.fov, cam, camera, s };
}
const spread = (a) => Math.max(...a) - Math.min(...a);

test('springs give the same answer at every frame rate, also when the goal moves', () => {
  const run = (fps) => { const s = spring(); settle(s, 0); for (let i = 1; i <= fps; i++) follow(s, (i / fps) * 5, 8, 0.8, 1 / fps); return s.x; };
  assert.ok(spread(RATES.map(run)) < 1e-9);
});
test('the camera falls back under gas, comes close and low under the brakes', () => {
  const rest = pull(0, 30, 1, 60), gas = pull(12, 30, 0.8, 60), brake = pull(-18, 40, 0.8, 60);
  console.log({ rest: rest.back.toFixed(2), gas: gas.back.toFixed(2), brake: brake.back.toFixed(2), up: [rest.up, brake.up].map((v) => v.toFixed(2)), fov: [rest.fov, gas.fov, brake.fov].map((v) => v.toFixed(1)) });
  assert.ok(gas.back > rest.back + 0.4 && brake.back < rest.back - 0.5 && brake.up < rest.up - 0.1);
  assert.ok(gas.fov > rest.fov + 4);
});
test('30, 60 and 144 frames a second show the same picture', () => {
  for (const [ax, from] of [[12, 20], [-18, 50]]) {
    const all = RATES.map((f) => pull(ax, from, 1, f, { calm: false }));
    assert.ok(spread(all.map((r) => r.back)) < 0.06, 'distance ' + all.map((r) => r.back)); assert.ok(spread(all.map((r) => r.up)) < 0.03); assert.ok(spread(all.map((r) => r.fov)) < 0.7);
  }
});
test('rush is small up to 120 km/h and rises quickly after', () => {
  const at = (kmh) => rushAt(kmh / 3.6, 74); console.log({ rush: [100, 120, 160, 200, 260].map((v) => +at(v).toFixed(2)) });
  assert.ok(at(100) < 0.01 && at(120) < 0.08 && at(200) > 0.5 && at(260) > 0.95);
});
test('in a slide the side of the car shows, and in a bend the view turns into it', () => {
  const camera = lens(), cam = createCamera({ camera, world: flat }), s = car({ speed: 20, ahead: 16, vx: -12, vz: -16 });
  for (let i = 0; i < 90; i++) cam.update(s, 1 / 60, 0);
  assert.ok(cam.h > 0.35, 'looks along the way of the car');
  const b = car({ speed: 30, ahead: 30, vz: -30, yaw: 0.6 }), way = new THREE.Vector3(), c2 = createCamera({ camera, world: flat, calm: false });
  for (let i = 0; i < 90; i++) c2.update(b, 1 / 60, 0);
  camera.getWorldDirection(way); assert.ok(way.x < -0.04);
});
test('reduced motion keeps still: no shaking, no roll, no swinging', () => {
  const camera = lens(), cam = createCamera({ camera, world: flat, calm: { matches: true } }), s = car({ speed: 60, ahead: 60, vz: -60, ax: 10, ay: 12, yaw: 0.3, rough: 1, onRoad: false }), seen = [];
  cam.kick = 1; for (let i = 0; i < 240; i++) { cam.update(s, 1 / 60, 0); if (i > 180) seen.push(camera.position.y); }
  assert.ok(spread(seen) < 1e-4); assert.ok(Math.abs(new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').z) < 1e-6);
});
test('the camera is never inside a building, and slides along walls without a jump', () => {
  const o = { box: true, x: 0, z: 12, hw: 6, hd: 5, turn: 0.4, y: 0, type: 1 }, near = { ...flat, solids: () => [o] }, camera = lens(), cam = createCamera({ camera, world: near }), s = car(); let was = null, most = 0;
  for (let i = 0; i < 600; i++) {
    s.h = i / 100; cam.update(s, 1 / 60, 0); const p = camera.position, c = Math.cos(o.turn), q = Math.sin(o.turn), dx = p.x - o.x, dz = p.z - o.z;
    assert.ok(!(Math.abs(dx * c - dz * q) < o.hw + 0.2 && Math.abs(dx * q + dz * c) < o.hd + 0.2), 'inside at ' + i);
    if (was) most = Math.max(most, p.distanceTo(was)); was = p.clone();
  }
  assert.ok(most < 0.6, 'jumped by ' + most);
});
test('a real drive: over the ground, no jumps, no jitter', () => {
  for (const fps of RATES) for (const view of [0, 1, 2]) {
    const sim = createDrive(world, () => 0.4), camera = lens(), cam = createCamera({ camera, world, calm: true }), dt = 1 / fps; sim.start(); sim.cars = [];
    let was = null, last = null, rough = 0, n = 0;
    for (let i = 0; i < 10 * fps; i++) {
      sim.cars.length = 0; sim.step(dt, { steer: Math.sin(i * dt * 0.9) * 0.4, gas: i * dt < 7 ? 1 : 0, brake: i * dt < 7 ? 0 : 1, hand: false }); if (sim.events.some((e) => e.type === 'back')) cam.cut(); sim.events.length = 0; cam.update(sim, dt, view);
      const p = camera.position; assert.ok([p.x, p.y, p.z, camera.fov].every(Number.isFinite)); if (view < 2) assert.ok(p.y > world.land(p.x, p.z) + 0.5, 'in the ground');
      const d = [p.x - sim.x, p.y - sim.y, p.z - sim.z]; if (was) { const step = d.map((v, k) => (v - was[k]) / dt); if (last) { rough += Math.hypot(...step.map((v, k) => v - last[k])); n++; } last = step; } was = d;
    }
    assert.ok(rough / n < 1, `view ${view} at ${fps}: the camera trembles against the car by ${(rough / n).toFixed(2)} m/s`);
  }
});
test('particles: only new ones are written, and nothing is sent when none are alive', () => {
  const scene = new THREE.Scene(), p = createParticles(scene, { quality: { detail: 0.5 } }), mesh = p.clouds.children[0], buffer = mesh.geometry.attributes.birth.data;
  p.update(0.016); assert.equal(p.cloudy, false);
  buffer.onUploadCallback(); p.emit('smoke', 1, 2, 3, 0, 0, 0, 5); p.emit('spark', 1, 2, 3, 0, 0, 0, 5); p.update(0.016);
  assert.equal(p.cloudy, true); assert.equal(buffer.updateRanges.reduce((n, r) => n + r.count, 0), 60);
  for (const k of ['dust', 'spray', 'leaf', 'exhaust']) p.emit(k, 0, 0, 0, 0, 0, 0, 200);
  p.update(0.016); assert.ok(buffer.updateRanges.length <= 2 && buffer.array.every(Number.isFinite));
  p.update(5); assert.equal(p.cloudy, false);
});
