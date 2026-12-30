import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim } from '../sim.js';
import { seeded, driver, DT } from './driver.mjs';

test('vehicles do not drive through each other', () => {
  const s = createSim(seeded(5));
  s.start();
  const state = {};
  let overlaps = 0;
  for (let t = 0; t < 90; t += DT) {
    s.fuel = 100;
    s.step(DT, driver(s, state));
    s.events.length = 0;
    for (const a of s.cars) for (const b of s.cars) {
      if (a.id >= b.id || a.hit || b.hit) continue;
      if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.1 && Math.abs(a.z - b.z) < (a.l + b.l) / 2 - 0.3) overlaps++;
    }
  }
  assert.equal(overlaps, 0);
});

test('driving straight on ends in crashes, then an empty tank and game over', () => {
  const s = createSim(seeded(3));
  s.start();
  let crashes = 0;
  for (let t = 0; t < 400 && s.phase === 'playing'; t += DT) {
    s.step(DT, { steer: 0, gas: true, brake: false });
    crashes += s.events.filter((e) => e.type === 'crash').length;
    s.events.length = 0;
  }
  assert.ok(crashes > 0);
  assert.equal(s.phase, 'over');
  s.start();
  assert.equal(s.phase, 'playing');
  assert.equal(s.fuel, 100);
  assert.equal(s.score, 0);
});
