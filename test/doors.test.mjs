import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, random } from '../world.js';
import { createDrive } from '../drive.js';
import { createWalker } from '../people.js';
import { CARS, DOORS } from '../cars.js';
import { sides, carve } from '../doors.js';
const W = createWorld(), DT = 1 / 60;
const area = (p) => { let n = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; n += a[2] * b[1] - a[1] * b[2]; } return Math.abs(n) / 2; };

test('every car has a door or is open, and the outlines are convex', () => {
  for (const id of Object.keys(CARS)) {
    const d = DOORS[id]; assert.ok(d?.seat && d.out, id); if (CARS[id].open) { assert.ok(!d.lower); continue; }
    for (const part of [d.lower, d.window]) for (const [a, b, c] of sides(part)) for (const [z, y] of part) assert.ok(a * z + b * y + c > -0.012, `${id}: ${z}, ${y} makes a dent`);
  }
});
test('cutting out the door loses nothing and leaves nothing double', () => {
  const r = random(3), outlines = [sides(DOORS.porsche.lower), sides(DOORS.porsche.window)], within = (z, y) => outlines.some((l) => l.every(([a, b, c]) => a * z + b * y + c >= -1e-6)); let cut = 0;
  for (let i = 0; i < 3000; i++) {
    const z = r() * 2.4 - 1.2, y = r() * 1.3, size = i % 3 ? 0.15 : 0.9, t = Array.from({ length: 3 }, () => [-0.9, y + (r() - 0.5) * size, z + (r() - 0.5) * size, r()]), { door, rest } = carve(t, outlines);
    const whole = area(t), sum = [...door, ...rest].reduce((n, p) => n + area(p), 0); assert.ok(Math.abs(whole - sum) < 1e-9 + whole * 1e-6, `${whole} became ${sum}`); if (door.length && rest.length) cut++;
    for (const p of door) { const m = p.reduce((n, q) => [n[0] + q[2] / p.length, n[1] + q[1] / p.length], [0, 0]); assert.ok(within(...m)); }
  }
  assert.ok(cut > 300);
});
const wide = (id) => { const s = createDrive(W, random(1)), e = W.edges.filter((q) => q.area === 'downtown' && q.kind === 'avenue').sort((a, b) => b.len - a.len)[0], p = W.along(e, e.len * 0.4), o = W.laneAt(e, 1, 1); s.traffic = false; s.car = CARS[id]; s.start(); s.place(p.x - p.tz * o, p.z + p.tx * o, Math.atan2(-p.tx, -p.tz)); s.walker = createWalker(W); return s; };
const NONE = { x: 0, y: 0, run: false, jump: false };
test('getting out opens and shuts the door, and getting in works from every side of every car', () => {
  for (const id of Object.keys(CARS)) {
    const s = wide(id), w = s.walker; assert.ok(w.leave(s, true) && w.trip); let most = 0, time = 0, last = [w.x, w.z], jump = 0;
    const step = (input = NONE) => { s.step(DT, { hand: true }); w.step(DT, input, s); most = Math.max(most, w.door); jump = Math.max(jump, Math.hypot(w.x - last[0], w.z - last[1])); last = [w.x, w.z]; time += DT; };
    while (w.trip && time < 5) step({ x: 1, y: 1 }); assert.ok(w.on && !w.trip && w.door === 0 && w.sit === 0 && time < 2 && w.gap(s) > 0.2 && w.gap(s) < 1, id); if (!CARS[id].open) assert.equal(most, 1); assert.ok(jump < 0.12, 'jumps ' + jump);
    for (const [right, back] of [[-1.6, 0], [1.5, 0.5], [1.5, -1.5], [0, 3.2], [0, -3.2]]) {
      if (!w.on) assert.ok(w.leave(s)); const c = Math.cos(s.h), q = Math.sin(s.h); Object.assign(w, { x: s.x + right * c + back * q, z: s.z - right * q + back * c }); last = [w.x, w.z]; most = time = jump = 0;
      assert.ok(w.board(s)); while (w.on && time < 7) { step(); if (w.trip?.path.length) assert.ok(w.gap(s) > 0.15, `${id}: walks through the car`); } assert.ok(!w.on && w.door === 0 && time < 5, `${id} from ${right}, ${back}: ${time}`); if (!CARS[id].open) assert.equal(most, 1); assert.ok(jump < 0.12);
    }
  }
});
test('walking away stops getting in', () => {
  const s = wide('porsche'), w = s.walker; w.leave(s); const c = Math.cos(s.h), q = Math.sin(s.h); w.x = s.x + 1.5 * c; w.z = s.z - 1.5 * q; assert.ok(w.board(s)); for (let i = 0; i < 20; i++) w.step(DT, NONE, s); for (let i = 0; i < 20; i++) w.step(DT, { x: 0, y: 1 }, s); assert.ok(w.on && !w.trip);
});
test('the feet stay above the ground while the player rises from the seat', async () => {
  const { legFor, THIGH, SHIN, SOLE } = await import('../people-models.js'), stand = THIGH + SHIN + SOLE;
  for (const id of Object.keys(CARS)) for (let sit = 0.02; sit <= 1; sit += 0.02) { const high = stand + (DOORS[id].seat[1] - stand) * sit, [hip, knee] = legFor(high, 1.32 * sit, -1.05 * sit); assert.ok(knee <= 0 && THIGH * Math.cos(hip) + SHIN * Math.cos(hip + knee) + SOLE <= high + 0.001, `${id} ${sit.toFixed(2)}`); }
});
