import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, random, bed } from '../world.js';
import { createDrive } from '../drive.js';
import { CARS } from '../cars.js';
const TOP = CARS.porsche.top;
const w = createWorld(), DT = 1 / 60;
const fresh = (seed) => { const s = createDrive(w, random(seed)); s.start(); return s; };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Follows the road it is on, in the right hand lane, and turns at crossings.
export function pilot(s, st, rand, top = 30) {
  const near = w.road(s.x, s.z, 3);
  if (!st.edge) { st.edge = near.edge; const p = w.along(st.edge, near.s); st.way = -Math.sin(s.h) * p.tx - Math.cos(s.h) * p.tz > 0 ? 1 : -1; }
  let e = st.edge, best = 0, bd = 1e9;
  for (let i = 0; i < e.n; i++) { const d = (e.x[i] - s.x) ** 2 + (e.z[i] - s.z) ** 2; if (d < bd) { bd = d; best = i; } }
  let d = best * e.step + st.way * (7 + s.speed * 0.45);
  if (d > e.len - 3 || d < 3) {
    const at = st.way > 0 ? e.b : e.a, go = w.nodes[at].edges.filter((i) => i !== e.id), n = w.edges[go[Math.floor(rand() * go.length)]];
    st.edge = e = n; st.way = n.a === at ? 1 : -1; d = st.way > 0 ? 10 : n.len - 10;
  }
  const p = w.along(e, d), o = (e.half / 2) * st.way, tx = p.x - p.tz * o - s.x, tz = p.z + p.tx * o - s.z;
  const turn = wrap(Math.atan2(-tx, -tz) - s.h);
  let want = Math.min(top, Math.abs(turn) > 0.5 ? 7 : Math.abs(turn) > 0.16 ? 15 : top);
  if (Math.min(d, e.len - d) < 45 && (st.way > 0 ? e.len - d : d) < 45) want = Math.min(want, 12);
  for (const c of s.cars) {
    const dx = c.x - s.x, dz = c.z - s.z, a = -dx * Math.sin(s.h) - dz * Math.cos(s.h), b = dx * Math.cos(s.h) - dz * Math.sin(s.h);
    if (a > 0 && a < 8 + s.speed * 1.4 && Math.abs(b) < 2.4) want = Math.min(want, Math.max(0, (a - 8) * 0.7));
  }
  return { steer: Math.max(-1, Math.min(1, -turn * 2.6)), gas: s.speed < want ? 1 : 0, brake: s.speed > want + 1.5 ? 1 : 0 };
}

test('the car speeds up, stops, and reverses', () => {
  const s = fresh(1); s.cars = [];
  const e = w.edges.find((q) => q.kind === 'coast');
  let to100 = 0, max = 0;
  const st = {}, r = random(1);
  for (let t = 0; t < 26; t += DT) { const p = pilot(s, st, r, 99); s.cars = []; s.step(DT, { ...p, gas: 1, brake: 0 }); if (!to100 && s.speed > 27.8) to100 = t; max = Math.max(max, s.speed); }
  console.log({ to100: +to100.toFixed(1), topKmh: Math.round(max * 3.6) });
  assert.ok(to100 > 1.2 && to100 < 5 && max > 50 && max <= TOP + 6);
  s.start(); for (let t = 0; t < 3; t += DT) s.step(DT, { gas: 1 });
  for (let t = 0; t < 6; t += DT) s.step(DT, { brake: 1 });
  assert.ok(s.ahead < -2, 'does not reverse');
});
test('steering right turns right, and the handbrake slides', () => {
  const s = fresh(2); s.cars = []; const h = s.h;
  for (let t = 0; t < 1; t += DT) s.step(DT, { gas: 1 });
  for (let t = 0; t < 0.4; t += DT) s.step(DT, { gas: 1, steer: 1 });
  assert.ok(wrap(s.h - h) < -0.05);
  let slip = 0;
  for (let t = 0; t < 0.9; t += DT) { s.step(DT, { steer: -1, hand: true }); slip = Math.max(slip, s.slip); }
  assert.ok(slip > 0.3, 'no slide ' + slip);
});
for (const seed of [1, 2, 3]) test(`a calm driver can tour the island, road ${seed}`, () => {
  const s = fresh(seed), st = {}, r = random(seed * 9);
  let crash = 0, off = 0, n = 0, stuck = 0, away = 0, moving = 0, all = 0; const seen = new Set();
  for (let t = 0; t < 150; t += DT, n++) {
    s.fuel = Math.max(s.fuel, 40);
    s.step(DT, pilot(s, st, r));
    crash += s.events.filter((e) => e.type === 'crash').length; s.events.length = 0;
    if (!s.onRoad) off++;
    seen.add(st.edge.id);
    for (const k of ['x', 'y', 'z', 'h', 'vx', 'vz', 'vy', 'score']) assert.ok(Number.isFinite(s[k]), k);
    if (n % 30 === 0) for (const c of s.cars) { all++; if (c.v > 1) moving++; const q = w.road(c.x, c.z); if (!c.loose && (!q || q.d > 0.5)) away++; if (!c.loose) assert.ok(Math.abs(c.y - bed(c.x, c.z)) < 0.01); }
    if (s.speed < 0.5) stuck++;
  }
  console.log({ seed, km: +(s.distance / 1000).toFixed(1), roads: seen.size, crash, offRoad: (100 * off / n).toFixed(1) + '%', stuck: (100 * stuck / n).toFixed(1) + '%', trafficMoving: (100 * moving / all).toFixed(0) + '%', trafficOffRoad: (100 * away / all).toFixed(1) + '%', cars: s.cars.length });
  assert.ok(s.distance > 1000 && crash <= 4);
  assert.ok(away / all < 0.02 && moving / all > 0.7);
});
test('hitting a house stops the car outside it, and the sea sends it back to a road', () => {
  const s = fresh(4), b = w.buildings[0];
  s.x = b.x + Math.sin(b.turn) * 14; s.z = b.z + Math.cos(b.turn) * 14; s.h = b.turn; s.cars = [];
  s.vx = -Math.sin(s.h) * 30; s.vz = -Math.cos(s.h) * 30;
  for (let t = 0; t < 2; t += DT) { s.cars = []; s.step(DT, { gas: 1 }); }
  const dx = s.x - b.x, dz = s.z - b.z, lx = dx * Math.cos(b.turn) - dz * Math.sin(b.turn), lz = dx * Math.sin(b.turn) + dz * Math.cos(b.turn);
  assert.ok(Math.abs(lx) > b.hw || Math.abs(lz) > b.hd, 'inside the house');
  s.x = 1300; s.z = 0; s.y = -2; s.vx = s.vz = 0;
  for (let t = 0; t < 2; t += DT) s.step(DT, {});
  assert.ok(w.road(s.x, s.z).d < 0);
});
test('the tank runs dry and the run ends, then a new one starts', () => {
  const s = fresh(5); s.fuel = 0.3;
  for (let t = 0; t < 40 && s.phase === 'playing'; t += DT) s.step(DT, { gas: 1 });
  assert.equal(s.phase, 'over'); s.start(); assert.equal(s.fuel, 100);
});
test('driving into another car sends it spinning and both keep sane numbers', () => {
  const s = fresh(6), c = s.cars[0]; s.cars = [c];
  s.h = c.h + Math.PI; s.x = c.x - Math.sin(c.h) * 14 + 0.5; s.z = c.z - Math.cos(c.h) * 14; s.y = c.y; s.vx = -Math.sin(s.h) * 45; s.vz = -Math.cos(s.h) * 45;
  let crash = 0;
  for (let t = 0; t < 1.5; t += DT) { s.step(DT, { gas: 1 }); crash += s.events.filter((e) => e.type === 'crash').length; s.events.length = 0; }
  assert.ok(crash >= 1 && c.loose > 0 && Number.isFinite(c.x + c.z + c.h) && s.speed < 45);
});
for (const seed of [11, 12, 13, 14]) test(`reckless random driving never breaks anything, run ${seed}`, () => {
  const s = fresh(seed), r = random(seed); let input = {}, inside = 0, lost = 0; const seen = {};
  for (let t = 0, next = 0; t < 120; t += DT) {
    if (t > next) { next = t + 0.3 + r() * 1.6; input = { steer: Math.round(r() * 2.6 - 1.3), gas: r() < 0.85 ? 1 : 0, brake: r() < 0.12 ? 1 : 0, hand: r() < 0.15 }; if (r() < 0.02) s.reset(); }
    s.fuel = 80; s.step(DT * (r() < 0.02 ? 3 : 1), input);
    for (const e of s.events.splice(0)) seen[e.type] = (seen[e.type] || 0) + 1;
    assert.ok(Number.isFinite(s.x + s.y + s.z + s.h + s.vx + s.vy + s.vz + s.pitch + s.roll + s.score));
    assert.ok(s.speed < TOP + 25, 'too fast ' + s.speed);
    if (s.y < w.ground(s.x, s.z) - 0.05) lost++;
    for (const b of w.solids(s.x, s.z)) if (b.box) { const c = Math.cos(b.turn), q = Math.sin(b.turn), dx = s.x - b.x, dz = s.z - b.z; if (Math.abs(dx * c - dz * q) < b.hw - 0.3 && Math.abs(dx * q + dz * c) < b.hd - 0.3) inside++; }
  }
  console.log(JSON.stringify({ seed, ...seen, inside, lost }));
  assert.equal(inside, 0); assert.equal(lost, 0);
});
