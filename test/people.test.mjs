import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, random } from '../world.js';
import { createDrive } from '../drive.js';
import { createPeople, createWalker, BODY } from '../people.js';
const W = createWorld(), DT = 1 / 60, away = { x: 1e5, z: 1e5, y: 0, h: 0, vx: 0, vz: 0, speed: 0, car: { length: 4.6 }, cars: [] };
const middle = (area, kind) => { const e = W.edges.filter((q) => q.area === area && q.kind === kind && q.walk).sort((a, b) => b.len - a.len)[0], p = W.along(e, e.len / 2); return { e, x: p.x, y: p.y, z: p.z, h: Math.atan2(-p.tx, -p.tz) }; };
const inside = (x, z, y, r) => W.solids(x, z).some((o) => { if ((o.y1 !== undefined && y > o.y1 - 0.1) || (o.y0 !== undefined && y + 1.75 < o.y0) || !o.box) return false; const c = Math.cos(o.turn), q = Math.sin(o.turn), dx = x - o.x, dz = z - o.z; return Math.abs(dx * c - dz * q) < o.hw - r && Math.abs(dx * q + dz * c) < o.hd - r; });

for (const [area, kind] of [['downtown', 'avenue'], ['beach', 'coast'], ['homes', 'street']]) test(`people walk on the pavement and never on the road: ${area}`, () => {
  const people = createPeople(W, random(3)), eye = middle(area, kind); people.fill(eye); const start = people.list.length, from = new Map(people.list.map((p) => [p.id, [p.x, p.z]]));
  let road = 0, wall = 0, all = 0, still = 0, fast = 0; const bad = new Set();
  for (let i = 0; i < 60 * 90; i++) {
    const was = i % 30 ? null : people.list.map((p) => [p, p.x, p.z]); people.step(DT, eye, away);
    if (was) for (const [p, x, z] of was) { if (!people.list.includes(p)) continue; all++; const r = W.road(p.x, p.z, 2, p.y); if (r && r.d < -0.65) { road++; /* the strip beside the lane counts as edge */ bad.add(p.id); } if (inside(p.x, p.z, p.y, 0.1)) wall++; if (p.v < 0.3) still++; if (Math.hypot(p.x - x, p.z - z) > 0.12) fast++; assert.ok(Math.abs(p.y - W.ground(p.x, p.z, p.y)) < 0.4 && Number.isFinite(p.h + p.phase)); }
  }
  const moved = people.list.filter((p) => from.has(p.id)).map((p) => Math.hypot(p.x - from.get(p.id)[0], p.z - from.get(p.id)[1]));
  console.log(JSON.stringify({ area, start, end: people.list.length, onRoad: (100 * road / all).toFixed(2) + '%', inWall: wall, standing: (100 * still / all).toFixed(0) + '%', middle: Math.round(moved.sort((a, b) => a - b)[moved.length >> 1] ?? 0) + ' m' }));
  assert.ok(area === 'homes' ? start >= 8 && start <= 20 : start >= 25, 'there are ' + start); assert.ok(moved[moved.length >> 1] > 35, 'they walk to and fro'); assert.ok(road / all < 0.005 && wall === 0 && fast === 0 && still / all < 0.3);
});
test('nobody is touched by a car on the pavement, and nobody appears in view', () => {
  const people = createPeople(W, random(5)), at = middle('downtown', 'avenue'), e = at.e; people.fill(at); let hits = 0, jumps = 0, near = 99;
  for (const v of [6, 16, 30]) for (const hand of [1, -1]) {
    people.fill(at);
    for (let s = 10; s < e.len - 10; s += v * DT) {
      const p = W.along(e, s), o = (e.half + e.walk * 0.55) * hand, car = { ...away, x: p.x - p.tz * o, z: p.z + p.tx * o, y: p.y, h: Math.atan2(-p.tx, -p.tz), vx: p.tx * v, vz: p.tz * v, speed: v }; const old = new Set(people.list.map((q) => q.id));
      people.step(DT, car, car);
      for (const q of people.list) { const dx = q.x - car.x, dz = q.z - car.z, long = dx * p.tx + dz * p.tz, side = Math.abs(-dx * p.tz + dz * p.tx); if (Math.abs(q.y - car.y) < 2 && Math.abs(long) < 2.25 && side < 0.9) hits++; if (q.scare > 0.5) jumps++; if (!old.has(q.id) && long > 0) near = Math.min(near, Math.hypot(dx, dz)); }
    }
  }
  console.log({ hits, jumps, near: Math.round(near) }); assert.equal(hits, 0); assert.ok(jumps > 0 && near > 40);
});
test('people cost under 0.6 ms a step', () => {
  const people = createPeople(W, random(8)), eye = middle('downtown', 'avenue'); people.fill(eye); for (let i = 0; i < 600; i++) people.step(DT, eye, away);
  const t = performance.now(); for (let i = 0; i < 1200; i++) people.step(DT, eye, away); const ms = (performance.now() - t) / 1200; console.log({ people: people.list.length, ms: +ms.toFixed(3) }); assert.ok(ms < 0.6);
});
const ready = (seed = 1) => { const s = createDrive(W, random(seed)); s.traffic = false; s.start(); s.walker = createWalker(W); return s; };
test('the player gets out, walks, runs, jumps, does not go through the car or houses, and gets in again', () => {
  const s = ready(), w = s.walker; assert.ok(w.leave(s)); assert.ok(w.on && w.gap(s) > 0.2 && w.gap(s) < 1.2);
  const go = (seconds, input) => { for (let t = 0; t < seconds; t += DT) { s.step(DT, { hand: true }); w.step(DT, { x: 0, y: 0, ...input }, s); assert.ok(Number.isFinite(w.x + w.y + w.z + w.h) && !inside(w.x, w.z, w.y, 0.1)); } };
  const x = s.x, z = s.z; go(1, {}); assert.ok(w.speed < 0.01); go(0.3, { y: 1 }); go(1, { y: 1 }); assert.ok(w.v > 1.9 && w.v < 2.3, 'walks ' + w.v);
  let top = 0; const y = w.y; go(0.02, { jump: true }); for (let t = 0; t < 0.9; t += DT) { w.step(DT, { x: 0, y: 0, jump: true }, s); top = Math.max(top, w.y - y); } assert.ok(top > 0.5 && top < 1.2 && !w.air, 'jumps ' + top);
  assert.ok(Math.hypot(s.x - x, s.z - z) < 0.05, 'the car stays');
  Object.assign(w, { x: s.x + Math.cos(s.h) * 2.4, z: s.z - Math.sin(s.h) * 2.4, h: s.h + Math.PI / 2, view: s.h + Math.PI / 2 }); go(2, { y: 1 }); assert.ok(w.gap(s) >= BODY - 0.05, 'walked into the car: ' + w.gap(s)); assert.ok(w.gap(s) < 1.6);
  w.enter(); assert.ok(!w.on && !w.left); for (let t = 0; t < 1.5; t += DT) s.step(DT, { gas: 1 }); assert.ok(s.speed > 5);
});
test('on foot nobody walks into the sea, and a wild walk stays on the ground', () => {
  for (const seed of [1, 2, 3, 4]) {
    const s = ready(seed), w = s.walker, r = random(seed * 7), at = middle(['downtown', 'beach', 'homes', 'harbour'][seed - 1], ['avenue', 'coast', 'street', 'street'][seed - 1]); s.place(at.x, at.z, at.h); assert.ok(w.leave(s)); let input = {}, far = 0;
    for (let i = 0; i < 60 * 120; i++) { if (i % 80 === 0) input = { x: r() * 2 - 1, y: r() * 1.4 - 0.4, run: r() < 0.7, jump: r() < 0.2 }; w.step(DT, input, s); far = Math.max(far, Math.hypot(w.x - at.x, w.z - at.z)); const g = W.ground(w.x, w.z, w.y); assert.ok(g > -0.6 && w.y > g - 0.3 && w.y < g + 12, `${w.y} over ${g}`); assert.ok(!inside(w.x, w.z, w.y, 0.12)); }
    assert.ok(far > 15, 'stuck: ' + far);
  }
});
test('traffic stops for the player on foot, and goes round the car left on the road', () => {
  const s = createDrive(W, random(4)), e = middle('downtown', 'avenue').e, p = W.along(e, e.len * 0.6), o = W.laneAt(e, 1, 0), w = s.walker = createWalker(W); s.start(); s.place(p.x - p.tz * o, p.z + p.tx * o, Math.atan2(-p.tx, -p.tz)); assert.ok(w.leave(s)); let touch = 0, most = 0;
  for (let i = 0; i < 60 * 60; i++) { s.step(DT, { hand: true }); w.step(DT, { x: 0, y: 0 }, s); most = Math.max(most, s.cars.length); for (const c of s.cars) { const dx = c.x - w.x, dz = c.z - w.z, a = Math.abs(dx * Math.sin(c.h) + dz * Math.cos(c.h)), b = Math.abs(dx * Math.cos(c.h) - dz * Math.sin(c.h)); if (Math.abs(c.y - w.y) < 2 && a < c.l / 2 && b < 0.8 && c.v > 1) touch++; } }
  console.log({ cars: most, touch }); assert.ok(most > 10 && touch === 0);
});
