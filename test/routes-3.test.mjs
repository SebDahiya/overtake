import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, X_LIMIT, TOP } from '../sim.js';
import { seeded, driver, DT } from './driver.mjs';

test('a careful driver can last three minutes on roads 9 to 12', () => {
  const lines = [];
  for (let seed = 9; seed <= 12; seed++) {
    const s = createSim(seeded(seed));
    s.start();
    let crashes = 0;
    const state = {};
    for (let t = 0; t < 180 && s.phase === 'playing'; t += DT) {
      s.step(DT, driver(s, state));
      crashes += s.events.filter((e) => e.type === 'crash').length;
      s.events.length = 0;
      for (const k of ['x', 'v', 'fuel', 'score']) assert.ok(Number.isFinite(s[k]), k);
      assert.ok(Math.abs(s.x) <= X_LIMIT && s.v <= TOP + 0.01);
    }
    lines.push({ seed, km: +(s.distance / 1000).toFixed(1), crashes, fuel: Math.round(s.fuel), passed: s.passed, end: s.phase });
  }
  console.table(lines);
  assert.ok(lines.every((l) => l.end === 'playing'), 'a run ended early');
});

