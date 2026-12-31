import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, random, bed, HALF } from '../world.js';
import { createDrive } from '../drive.js';
import { CARS } from '../cars.js';
const TOP = CARS.porsche.top;
const w = createWorld(), DT = 1 / 60;
const fresh = (seed) => { const s = createDrive(w, random(seed)); s.start(); return s; };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Follows the road it is on, in the right hand lane, and turns at crossings.
export function pilot(s, st, rand, top = 30) {
  const near = w.road(s.x, s.z, 3, s.y);
  if (!st.edge) { st.edge = near.edge; const p = w.along(st.edge, near.s); st.way = -Math.sin(s.h) * p.tx - Math.cos(s.h) * p.tz > 0 ? 1 : -1; }
  let e = st.edge, best = 0, bd = 1e9;
  for (let i = 0; i < e.n; i++) { const d = (e.x[i] - s.x) ** 2 + (e.z[i] - s.z) ** 2; if (d < bd) { bd = d; best = i; } }
  let d = best * e.step + st.way * (7 + s.speed * 0.45);
  if (d > e.len - 3 || d < 3) {
    const at = st.way > 0 ? e.b : e.a, go = w.nodes[at].edges.filter((i) => i !== e.id && !(w.edges[i].oneway && w.edges[i].a !== at)), n = w.edges[go[Math.floor(rand() * go.length)]];
    st.edge = e = n; st.way = n.a === at ? 1 : -1; d = st.way > 0 ? 10 : n.len - 10;
  }
  const p = w.along(e, d), o = (w.laneAt ? w.laneAt(e, st.way, e.lanes - 1) : e.half / 2) * st.way, tx = p.x - p.tz * o - s.x, tz = p.z + p.tx * o - s.z;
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
  const e = w.edges.find((q) => q.kind === 'highway'); // the city has one, there the car can reach its top speed
  if (e) { const p = w.along(e, 20), o = w.laneAt(e, 1, 1); s.place(p.x - p.tz * o, p.z + p.tx * o, Math.atan2(-p.tx, -p.tz)); }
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
  let idle = 0, crash = 0, off = 0, n = 0, stuck = 0, away = 0, moving = 0, all = 0; const seen = new Set();
  for (let t = 0; t < 150; t += DT, n++) {
    s.fuel = Math.max(s.fuel, 40);
    s.step(DT, pilot(s, st, r));
    crash += s.events.filter((e) => e.type === 'crash').length; s.events.length = 0;
    if (!s.onRoad) off++;
    seen.add(st.edge.id);
    for (const k of ['x', 'y', 'z', 'h', 'vx', 'vz', 'vy', 'score']) assert.ok(Number.isFinite(s[k]), k);
    if (n % 30 === 0) for (const c of s.cars) { all++; if (c.v > 1) moving++; const q = w.road(c.x, c.z, 1, c.y); if (!c.loose && (!q || q.d > 0.5)) away++; if (!c.loose) assert.ok(w.edges[0].y ? Math.abs(c.y - w.ground(c.x, c.z, c.y)) < 0.2 : Math.abs(c.y - bed(c.x, c.z)) < 0.01); }
    if (s.speed < 0.5) stuck++;
    idle = s.speed < 0.5 ? idle + DT : 0; if (idle > 12) { s.reset(); st.edge = null; idle = 0; } // this driver cannot go round a wreck, so it does what a player does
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
  s.x = HALF - 100; s.z = 0; s.y = -2; s.vx = s.vz = 0;
  for (let t = 0; t < 2; t += DT) s.step(DT, {});
  assert.ok(w.road(s.x, s.z).d < 0);
});
test('the tank runs dry and the run ends, then a new one starts', () => {
  const s = createDrive(w, random(5)); s.mode = 'fuel'; s.start(); s.fuel = 0.3;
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

/* ---------- The car by itself, on a plain where the numbers can be compared ---------- */
const far = { id: 0, a: 0, b: 0, n: 2, x: [1e5, 1e5], z: [1e5, 1e5 + 50], tx: [0, 0], tz: [1, 1], len: 50, step: 50, lanes: 1, half: 4, kind: 'street' };
const plain = (over = {}) => ({ nodes: [], edges: [far], cans: [], buildings: [], start: { x: 0, z: 0, h: 0 }, clear: () => 0, road: () => ({ edge: far, i: 0, t: 0, d: -3, s: 0 }), along: (e, s) => ({ x: 1e5, z: 1e5 + s, tx: 0, tz: 1 }), land: () => 0, ground: () => 0, solids: () => [], ...over });
const deg = (s) => (Math.atan2(s.side, Math.max(3, Math.abs(s.ahead))) * 180) / Math.PI;
const rolling = (v, over) => { const s = createDrive(plain(over), () => 0.5); s.start(); s.vz = -v; s.speed = s.ahead = v; return s; };
function run(s, seconds, input, each) {
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) { s.fuel = 90; s.step(DT, typeof input === 'function' ? input(i * DT, s) : input); each?.(s, i * DT); if (Math.abs(s.x) + Math.abs(s.z) > 900) s.x = s.z = 0; }
  return s;
}
const stopping = (s) => { let d = 0; while (s.speed > 0.3 && d < 300) { s.step(DT, { brake: 1 }); d += s.speed * DT; } return d; };

test('100 to 0 takes 18 to 25 m, longer when wet, and 0 to 100 takes 2.5 to 4 s', () => {
  const dry = stopping(rolling(27.78)), s = rolling(27.78); s.grip = 0.7; const wet = stopping(s);
  let to100 = 0, top = 0; run(rolling(0), 40, { gas: 1 }, (q, t) => { if (!to100 && q.speed > 27.78) to100 = t; top = q.speed; });
  console.log({ brakeDry: +dry.toFixed(1), brakeWet: +wet.toFixed(1), to100: +to100.toFixed(2), topKmh: Math.round(top * 3.6) });
  assert.ok(dry > 18 && dry < 25 && wet > dry * 1.15 && wet < 50); assert.ok(to100 > 2.5 && to100 < 4 && top > 66 && top < TOP);
});
test('turning is quick at every speed, tight above 120 km/h, a tap stays small, it swings in at most 1.35 times too far, and stops without wobble', () => {
  for (const kmh of [30, 50, 80, 120, 160, 220]) {
    const v = kmh / 3.6, s = rolling(v), yaw = []; let most = 0; const keep = (q) => (q.speed < v ? 1 : 0);
    run(s, 3, (t, q) => ({ steer: 1, gas: keep(q) }), (q) => { yaw.push(-q.yaw); most = Math.max(most, Math.abs(deg(q))); });
    const end = yaw.at(-1), t90 = yaw.findIndex((y) => y > 0.9 * end) * DT, over = Math.max(...yaw) / end, pull = (end * s.speed) / 9.81;
    let back = 0; run(s, 1.2, (t, q) => ({ gas: keep(q) }), (q, t) => { if (t > 0.35) back = Math.max(back, Math.abs(q.yaw)); });
    const tap = rolling(v); run(tap, 1.5, (t, q) => ({ steer: t < 0.1 ? 1 : 0, gas: keep(q) })); const nudge = (-tap.h * 180) / Math.PI;
    console.log(JSON.stringify({ kmh, radius: +(s.speed / end).toFixed(1), g: +pull.toFixed(2), t90: +t90.toFixed(2), overshoot: +over.toFixed(2), slide: +most.toFixed(1), tapDegrees: +nudge.toFixed(1) }));
    assert.ok(over <= 1.35 && pull > (kmh >= 160 ? 2 : kmh >= 120 ? 1.7 : 1.1) && pull < (kmh >= 200 ? 3.9 : kmh >= 120 ? 2.5 : 1.7) && most < 12); assert.ok(back < 0.1 * end);
    // A player found the old response above 80 km/h too sharp: a tap moved the car 2 m sideways. Now a tap is a small correction there.
    // Later the player found a held key too slow at 120 and 160 km/h, so holding it has to turn the car at once.
    const aside = Math.sin((nudge * Math.PI) / 180) * v * 1.4;
    if (kmh <= 50) assert.ok(t90 < 0.3 && nudge > 2 && nudge < 8); else assert.ok(t90 > 0.1 && t90 < 0.2 && aside > 0.3 && aside < 1.5, `${kmh} km/h: ${t90} s, ${aside} m`);
  }
});
test('from 160 km/h up every car turns in about 100 m with full gas, and gets through a bend of 50 degrees', () => {
  for (const c of Object.values(CARS)) for (const kmh of [160, 200, 250, 300]) {
    if (kmh / 3.6 > c.top) continue;
    const s = rolling(kmh / 3.6), r = []; s.car = c; let done = 0, most = 0;
    run(s, 2.6, { steer: 1, gas: 1 }, (q, t) => { if (t > 0.6 && t < 1.2) r.push(q.speed / -q.yaw); if (!done && -q.h > (50 * Math.PI) / 180) done = t; most = Math.max(most, Math.abs(deg(q))); });
    const radius = r.reduce((a, b) => a + b) / r.length;
    assert.ok(radius > 80 && radius < 120 && done > 0 && done < 2.3 && most < 12, `${c.name} at ${kmh} km/h: ${radius.toFixed(0)} m, 50 degrees after ${done.toFixed(2)} s, ${most.toFixed(1)} degrees sideways`);
  }
});
test('G-Turn: the Fortuner spins on the spot with the handbrake and steering, other cars and a moving car do not', () => {
  for (const way of [1, -1]) {
    const s = rolling(0); s.car = CARS.fortuner; run(s, 0.5, {}); let far = 0, turned = 0, last = s.h;
    run(s, 4, { hand: true, steer: way, gas: 1 }, (q) => { far = Math.max(far, Math.hypot(q.x, q.z)); turned -= wrap(q.h - last); last = q.h; });
    assert.ok(turned * way > 2 * Math.PI && far < 0.3, `turned ${turned}, moved ${far}`);
    assert.ok(s.wheels[0].spin * way > 3 && s.wheels[2].spin * way > 3 && s.wheels[1].spin * way < -3 && s.wheels[3].spin * way < -3, 'the two sides must turn against each other');
    run(s, 0.5, {}); assert.ok(Math.abs(s.yaw) < 0.01 && s.pivot === 0 && s.speed < 0.05); run(s, 1, { gas: 1 }); assert.ok(s.speed > 3, 'does not drive off afterwards');
  }
  const other = rolling(0); run(other, 3, { hand: true, steer: 1 }); assert.ok(Math.abs(other.h) < 0.01);
  const quick = rolling(20); quick.car = CARS.fortuner; run(quick, 0.6, { hand: true, steer: 1 }); assert.equal(quick.pivot, 0);
  const still = rolling(0); still.car = CARS.fortuner; run(still, 2, { hand: true }); run(still, 1, { steer: 1 }); assert.ok(Math.abs(still.h) < 0.01);
});
test('a parked car never creeps or turns, and reversing steers the right way', () => {
  const s = run(rolling(0), 3, { steer: 1 }); assert.ok(s.speed < 1e-6 && Math.abs(s.yaw) < 1e-6 && s.gear === 0);
  const slope = rolling(0, { ground: (x, z) => -z * 0.15 }); run(slope, 4, {}); assert.ok(slope.speed < 0.01, 'rolls down a hill by itself');
  run(s, 2.5, { brake: 1, steer: 1 }); assert.ok(s.ahead < -2 && s.gear === -1 && s.yaw > 0.1);
});
test('a handbrake slide holds 20 to 39 degrees for 5 s and is easy to leave', () => {
  for (const v of [15, 25, 40]) for (const way of [1, -1]) {
    const s = rolling(v), b = []; run(s, 0.6, { steer: way, hand: true, gas: 1 }); run(s, 5.5, { steer: way, gas: 1 }, (q, t) => { if (t > 0.5) b.push(-deg(q) * way); });
    const end = s.speed; let out = 0, back = 0; run(s, 3, { gas: 1 }, (q, t) => { const d = -deg(q) * way; if (d > 4) out = t; back = Math.max(back, -d); });
    if (way > 0) console.log(JSON.stringify({ v, least: +Math.min(...b).toFixed(1), most: +Math.max(...b).toFixed(1), speedAfter: +end.toFixed(1), leave: +out.toFixed(2), swingBack: +back.toFixed(1) }));
    assert.ok(Math.min(...b) > 20 && Math.max(...b) < 39); assert.ok(out < 1.2 && back < 6 && end > v * 0.75);
  }
});
test('changing sides, and braking in a bend, never spin the car', () => {
  let most = 0; const see = (s) => { most = Math.max(most, Math.abs(deg(s))); };
  run(rolling(40), 5, (t) => ({ gas: 1, steer: Math.floor(t / 0.5) % 2 ? 1 : -1 }), see); assert.ok(most < 10);
  run(rolling(40), 2.4, { brake: 1, steer: 1 }, see); assert.ok(most < 20);
});
test('no car spins when it brakes in a bend, and steering the other way swings a slide over', () => {
  for (const c of Object.values(CARS)) {
    let most = 0; for (const v of [15, 25, 40]) { const s = rolling(v); s.car = c; run(s, 2.4, (t, q) => ({ steer: 1, brake: q.speed > 3 ? 1 : 0 }), (q) => { most = Math.max(most, Math.abs(deg(q))); }); }
    const s = rolling(20); s.car = c; run(s, 2, (t) => ({ gas: 1, steer: 1, hand: t < 0.3 })); const one = deg(s); run(s, 2, { gas: 1, steer: -1 }); const two = deg(s); run(s, 2, { gas: 1 });
    assert.ok(most < 18, c.name + ' turns ' + most); assert.ok(one < -20 && two > 20 && Math.abs(deg(s)) < 3, c.name + ' slides ' + [one, two, deg(s)]);
  }
});
test('each help can be switched off alone, and does something', () => {
  const swing = (name, plan, over) => { const s = rolling(30, over); if (name) s.assists[name] = false; let most = 0, slip = 0, abs = 0; run(s, 3, plan, (q) => { most = Math.max(most, Math.abs(deg(q))); slip = Math.max(slip, q.slipF, q.slipR); abs += q.abs ? 1 : 0; assert.ok(Number.isFinite(q.x + q.z + q.h + q.yaw)); }); return { s, most, slip, abs }; };
  const lift = (t) => ({ steer: 1, brake: t > 0.6 ? 1 : 0 }), slide = (t) => ({ steer: 1, gas: 1, hand: t < 0.6 }), grass = { road: () => null, clear: () => 50, land: () => 10, ground: () => 10 };
  assert.ok(swing('stability', lift).most > swing(null, lift).most * 1.5);
  const on = swing(null, { brake: 1, steer: 0.5 }, grass), off = swing('abs', { brake: 1, steer: 0.5 }, grass); assert.ok(on.abs > 10 && off.abs === 0 && off.slip === 1);
  assert.ok(Math.abs(off.s.h) < Math.abs(on.s.h) * 0.8, 'locked wheels should not steer');
  assert.ok(swing('drift', slide).s.sliding > 0 && Math.abs(deg(swing('drift', slide).s) - deg(swing(null, slide).s)) > 5);
  const go = (help) => { const s = rolling(0, grass); s.assists.traction = help; let slip = 0; run(s, 2, { gas: 1 }, (q) => { slip = Math.max(slip, q.slipR); }); return [slip, s.speed]; };
  assert.ok(go(false)[0] > go(true)[0]);
});
test('30 to 240 pictures per second drive the same way', () => {
  const ends = [30, 45, 60, 90, 120, 144, 240].map((hz) => { const s = rolling(30); for (let i = 0; i < 4 * hz; i++) { const t = i / hz; s.step(1 / hz, { gas: 1, steer: t < 1 ? 1 : t < 2 ? -1 : 0, hand: t >= 0.5 && t < 1 }); } return [s.x, s.z, s.h, s.speed]; });
  const spreadOf = (k) => { const v = ends.map((e) => e[k]); return Math.max(...v) - Math.min(...v); };
  console.log({ metres: +Math.hypot(spreadOf(0), spreadOf(1)).toFixed(2), of: 145, degrees: +((spreadOf(2) * 180) / Math.PI).toFixed(2), speed: +spreadOf(3).toFixed(2) });
  assert.ok(Math.hypot(spreadOf(0), spreadOf(1)) < 3 && spreadOf(2) < 0.03 && spreadOf(3) < 0.6);
});
test('six gears go up and down in order, with a short gap in the pull', () => {
  const s = rolling(0), up = []; run(s, 40, { gas: 1 }, (q) => { if (q.gear !== up.at(-1)) up.push(q.gear); assert.ok(q.rpm >= 880 && q.rpm <= 7700 && q.load >= 0 && q.load <= 1 && q.shift >= 0 && q.shift <= 0.15); });
  assert.deepEqual(up, [1, 2, 3, 4, 5, 6]);
  const down = []; run(s, 7, { brake: 1 }, (q) => { if (q.gear !== down.at(-1)) down.push(q.gear); }); assert.deepEqual(down, [6, 5, 4, 3, 2, 1, 0, -1]);
  let changes = 0, last = 0; const c = rolling(28.5); run(c, 10, (t, q) => ({ gas: q.speed < 28.5 ? 1 : 0 }), (q, t) => { if (t > 0.5 && q.gear !== last) changes++; last = q.gear; }); assert.ok(changes <= 2, 'hunts between gears ' + changes);
});
test('a kerb is soft, a crest gives air, and the body leans', () => {
  const step = (a) => Math.min(1, Math.max(0, a)), kerb = { ground: (x, z) => 0.13 * step((-20 - z) / 0.3) * step((z + 60) / 0.3) };
  for (const v of [6, 14, 25]) {
    const s = rolling(v, { ...kerb, road: () => ({ edge: far, i: 0, t: 0, d: -1, s: 0 }) }); let y = 0, vy = 0, jolt = 0, kerbs = 0, air = 0;
    run(s, 90 / v, (t, q) => ({ gas: q.speed < v ? 1 : 0 }), (q) => { const now = q.y + q.heave, w1 = (now - y) / DT; jolt = Math.max(jolt, Math.abs(w1 - vy) / DT); y = now; vy = w1; kerbs += q.events.splice(0).filter((e) => e.type === 'kerb').length; air = Math.max(air, q.air); });
    console.log(JSON.stringify({ kerbAt: v, jolt: +jolt.toFixed(0), kerbs })); assert.ok(jolt < 25 && kerbs >= 2 && kerbs <= 4 && air < 0.25);
  }
  const hill = { ground: (x, z) => (z < -100 && z > -160 ? 1 - Math.cos(((-100 - z) / 60) * 2 * Math.PI) : 0) };
  const flight = (v) => { const s = rolling(v, hill); let air = 0, points = 0; run(s, 240 / v, (t, q) => ({ gas: q.speed < v ? 1 : 0 }), (q) => { air = Math.max(air, q.air); for (const e of q.events.splice(0)) if (e.type === 'jump') points += e.points; }); return [air, points]; };
  console.log({ crestAir: [15, 45, 60].map((v) => +flight(v)[0].toFixed(2)) });
  assert.ok(flight(15)[0] === 0 && flight(45)[0] > 0.4 && flight(45)[0] < 1.2 && flight(45)[1] > 0);
  const s = run(rolling(25), 0.8, { brake: 1 }); assert.ok(s.leanPitch < -0.02 && s.ax < -10 && s.wheels[0].load > 1.2 && s.wheels[2].load < 0.8 && s.wheels[0].travel > s.wheels[2].travel);
  const b = run(rolling(25), 1, { steer: 1, gas: 1 }); assert.ok(b.leanRoll > 0.03 && b.ay > 8 && b.wheels[0].load > b.wheels[1].load && b.wheelAngle > 0);
});
test('grass and sand grip less and slow the car', () => {
  const on = (h) => { const s = rolling(0, { road: () => null, clear: () => 50, land: () => h, ground: () => h }); s.y = h; run(s, 25, { gas: 1 }); const top = s.speed * 3.6; return { surface: s.surface, top: Math.round(top), brake: (s.vz = -20, s.vx = 0, s.h = 0, +stopping(s).toFixed(1)) }; };
  const grass = on(10), sand = on(2); console.log(grass, sand);
  assert.ok(grass.surface === 'grass' && sand.surface === 'sand' && grass.top > 110 && grass.top < 160 && sand.top < grass.top);
});
test('analog steering skips the ramp for keys, and sensitivity changes the ramp', () => {
  const after = (input, sensitivity = 1) => { const s = rolling(30); s.sensitivity = sensitivity; run(s, 0.1, input); return s.steer; };
  assert.ok(after({ steer: 0.5, analog: true }) > 0.45 && after({ steer: 1 }) < 0.6); assert.ok(after({ steer: 1 }, 0.5) < after({ steer: 1 }) && after({ steer: 1 }) < after({ steer: 1 }, 1.5));
});
test('going back to a road clears everything the car was doing', () => {
  const s = fresh(8), first = {}, keep = new Set(['cars', 'events', 'can', 'id', 'canFar', 'phase', 'fuel', 'score', 'distance', 'passed', 'hurt', 'assists']);
  const copy = () => JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(s).filter(([k, v]) => !keep.has(k) && typeof v !== 'function'))));
  Object.assign(first, copy());
  for (let t = 0; t < 3; t += DT) { s.cars = []; s.step(DT, { gas: 1, steer: t > 2 ? 1 : 0, hand: t > 2 }); }
  assert.ok(s.sliding > 0 && s.rpm > 1000 && s.wheels[0].spin); s.start(); assert.deepEqual(copy(), first);
});
test('a long slide earns more than a short one, but not without end', () => {
  const points = (hold) => { const s = rolling(25); let p = 0; run(s, hold + 3, (t) => ({ gas: 1, hand: t < 0.5, steer: t < hold ? 1 : 0 }), (q) => { for (const e of q.events.splice(0)) if (e.type === 'drift') p += e.points; }); return p; };
  const got = [1, 2, 5, 15].map(points); console.log({ driftPoints: got });
  assert.ok(got[2] >= 60 && got[2] <= 130 && got[1] < got[2] && got[3] > got[2] && got[3] < got[2] * 3);
});
