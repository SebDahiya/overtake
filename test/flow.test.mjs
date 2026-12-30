import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { random, clamp } from '../world.js';
import { createFlow, KINDS } from '../flow.js';
import { createDrive } from '../drive.js';

/* ---------- A small world by hand: a town with lights, a ring highway with ramps, bridges over it, a station and a home ---------- */
function city() {
  const nodes = [], edges = [];
  const node = (x, z, r) => nodes.push({ id: nodes.length, x, z, y: 0, edges: [], signal: null, r }) - 1;
  function edge(a, b, kind, dense, more = {}) { // dense: [x, y, z] points
    const cum = [0]; for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][2] - dense[i - 1][2]));
    const len = cum.at(-1), n = Math.round(len / 5) + 1, f = () => new Float32Array(n), e = { id: edges.length, a, b, n, x: f(), y: f(), z: f(), tx: f(), tz: f(), len, step: len / (n - 1), kind, oneway: false, median: 0, walk: 0, bridge: [], ...more };
    e.lanes = { highway: 3, avenue: 2 }[kind] ?? 1; if (kind === 'highway') e.median = 1.2; if (kind === 'street') e.walk = 2;
    e.half = kind === 'ramp' ? 2.8 : e.median + e.lanes * 3.5 + 0.8; e.limit = { highway: 28, avenue: 16, street: 11, country: 17, ramp: 15 }[kind];
    for (let i = 0, k = 1; i < n; i++) { const s = (len * i) / (n - 1); while (k < cum.length - 1 && cum[k] < s) k++; const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1]); for (const [j, q] of [[0, e.x], [1, e.y], [2, e.z]]) q[i] = dense[k - 1][j] + (dense[k][j] - dense[k - 1][j]) * t; }
    for (let i = 0; i < n; i++) { const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1), l = Math.hypot(e.x[q] - e.x[p], e.z[q] - e.z[p]); e.tx[i] = (e.x[q] - e.x[p]) / l; e.tz[i] = (e.z[q] - e.z[p]) / l; }
    edges.push(e); nodes[a].edges.push(e.id); nodes[b].edges.push(e.id); return e;
  }
  const flat = (a, b) => [[nodes[a].x, 0, nodes[a].z], [nodes[b].x, 0, nodes[b].z]];
  const G = 5, grid = []; // 5 by 5, every second road is an avenue
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) grid.push(node((i - 2) * 120, (j - 2) * 120, 12));
  const wide = (k) => (k % 2 ? 'avenue' : 'street');
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = grid[j * G + i]; if (i < G - 1) edge(a, grid[j * G + i + 1], wide(j), flat(a, grid[j * G + i + 1])); if (j < G - 1) edge(a, grid[j * G + G + i], wide(i), flat(a, grid[j * G + G + i])); }
  const cross = (id) => { const g = [[], []]; for (const i of nodes[id].edges) g[Math.abs(edges[i].tx[0]) > 0.7 ? 0 : 1].push(i); return g; };
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) if (i % 2 || j % 2) nodes[grid[j * G + i]].signal = { offset: (i * 7 + j * 5) % 40 };
  // The ring. Cars going round with rising angle have the town on their right.
  const at = (a) => [640 * Math.cos(a), 0, 470 * Math.sin(a)], stops = [-2.2, -1.1, 0.3, 1.9], ring = stops.map((a) => { const p = at(a); return node(p[0], p[2], 14); });
  for (let i = 0; i < 4; i++) { const a = stops[i], b = i < 3 ? stops[i + 1] : stops[0] + 2 * Math.PI; edge(ring[i], ring[(i + 1) % 4], 'highway', Array.from({ length: 200 }, (_, k) => at(a + ((b - a) * k) / 199))); }
  const bend = (p, d, q, e) => Array.from({ length: 80 }, (_, k) => { const t = k / 79, u = 1 - t, l = 0.45 * Math.hypot(p[0] - q[0], p[1] - q[1]), f = (i) => u ** 3 * p[i] + 3 * u * u * t * (p[i] + d[i] * l) + 3 * u * t * t * (q[i] - e[i] * l) + t ** 3 * q[i]; return [f(0), 0, f(1)]; });
  const dir = (a) => { const x = -640 * Math.sin(a), z = 470 * Math.cos(a), l = Math.hypot(x, z); return [x / l, z / l]; }, turnIn = (d, k) => { const c = Math.cos(k), s = Math.sin(k); return [d[0] * c - d[1] * s, d[0] * s + d[1] * c]; };
  const xz = (id) => [nodes[id].x, nodes[id].z];
  edge(ring[0], grid[1], 'ramp', bend(xz(ring[0]), turnIn(dir(stops[0]), 0.2), xz(grid[1]), [0, 1]), { oneway: true });
  edge(grid[3], ring[1], 'ramp', bend(xz(grid[3]), [0, -1], xz(ring[1]), turnIn(dir(stops[1]), -0.2)), { oneway: true });
  // Two avenues cross the highway on bridges and meet outside
  const outA = node(-120, 720, 12), outB = node(860, 120, 12);
  const over = (a, b) => { const p = nodes[a], q = nodes[b], l = Math.hypot(q.x - p.x, q.z - p.z); return Array.from({ length: 100 }, (_, k) => { const t = k / 99, s = t * l; return [p.x + (q.x - p.x) * t, 7 * Math.min(1, Math.max(0, (s - 60) / 90), Math.max(0, (l - 60 - s) / 90)), p.z + (q.z - p.z) * t]; }); };
  const bridges = [edge(grid[21], outA, 'avenue', over(grid[21], outA)), edge(grid[19], outB, 'avenue', over(grid[19], outB))];
  for (const b of bridges) b.bridge = [[60, b.len - 60]];
  edge(outB, outA, 'country', bend(xz(outB), [0, 1], xz(outA), [-1, 0]));

  const along = (e, s) => { const f = clamp(s / e.step, 0, e.n - 1.0001), i = Math.floor(f), t = f - i, m = (a) => a[i] + (a[i + 1] - a[i]) * t; return { x: m(e.x), y: m(e.y), z: m(e.z), tx: m(e.tx), tz: m(e.tz) }; };
  const cells = new Map(), C = 25, key = (x, z) => Math.floor(x / C) * 4096 + Math.floor(z / C);
  for (const e of edges) for (let i = 0; i < e.n - 1; i++) { const k = key((e.x[i] + e.x[i + 1]) / 2, (e.z[i] + e.z[i + 1]) / 2); cells.has(k) || cells.set(k, []); cells.get(k).push(e, i); }
  function road(x, z, reach = 1, y = 1e9) {
    let best = null, near = Infinity, high = -1e9;
    for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) { const list = cells.get(key(x + a * C, z + b * C)); if (list) for (let k = 0; k < list.length; k += 2) {
      const e = list[k], i = list[k + 1], dx = e.x[i + 1] - e.x[i], dz = e.z[i + 1] - e.z[i], t = clamp(((x - e.x[i]) * dx + (z - e.z[i]) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(x - e.x[i] - dx * t, z - e.z[i] - dz * t) - e.half, h = e.y[i] + (e.y[i + 1] - e.y[i]) * t;
      if (h > y + 1.5) continue;
      if (d <= 0 && near <= 0 && Math.abs(h - high) > 1 ? h > high : d < near) { near = d; high = h; best = { edge: e, i, t, d, y: h, s: (i + t) * e.step }; }
    } }
    return best;
  }
  const ground = (x, z, y = 1e9) => { const r = road(x, z, 1, y); return r && r.d <= 0.5 ? r.y : 0; };
  const signalOf = (n, id, time) => { const side = Math.abs(edges[id].a === n.id ? edges[id].tx[0] : edges[id].tx.at(-1)) > 0.7 ? 0 : 1, t = (((time + n.signal.offset + side * 20) % 40) + 40) % 40; return t < 15 ? 'green' : t < 18 ? 'yellow' : 'red'; };
  const wall = { box: true, x: 60, z: 30, turn: 0, hw: 2, hd: 2, y: 0 };
  const station = { id: 0, x: -60, z: -150, y: 0, turn: 0, pumps: [{ x: -62, z: -150 }, { x: -58, z: -150 }] };
  const home = { x: 50, z: -40, y: 0, turn: 0, hw: 6, hd: 5, garage: { x: 40, z: -40, h: Math.PI / 2, hw: 2, hd: 3.5 }, start: { x: 20, z: -40, h: Math.PI / 2 }, parking: [] };
  return { nodes, edges, along, road, ground, signalOf, land: () => 0, clear: () => 0, solids: (x, z) => (Math.abs(x - 60) + Math.abs(z - 30) < 20 ? [wall] : []), area: () => 'downtown', laneAt: (e, way, lane) => (e.kind === 'ramp' ? 0 : e.median + 1.75 + lane * 3.5), stations: [station], home, start: home.start, cans: [], bridges, grid, ring, wall };
}
const W = city(), DT = 1 / 30;
const still = (x, z, h = 0, y = 0) => ({ x, y, z, h, vx: 0, vz: 0, speed: 0 });
const far = still(20, -40);
// How deep two cars are in each other, 0 when they do not touch
function overlap(a, b) {
  let least = 9;
  for (const h of [a.h, a.h + Math.PI / 2, b.h, b.h + Math.PI / 2]) {
    const x = -Math.sin(h), z = -Math.cos(h), half = (c) => (c.l / 2) * Math.abs(-Math.sin(c.h) * x - Math.cos(c.h) * z) + (c.w / 2) * Math.abs(Math.cos(c.h) * x - Math.sin(c.h) * z);
    least = Math.min(least, half(a) + half(b) - Math.abs((a.x - b.x) * x + (a.z - b.z) * z));
  }
  return Math.max(0, least);
}
export function minutes(world, seed, seconds, player, dt = DT) {
  const flow = createFlow(world, random(seed)), out = { most: 0, red: [], hits: new Map(), kinds: new Set(), changes: 0, dark: 0, jumps: 0, wait: 0, ramps: 0, speed: {}, turns: 0 }, was = new Map(); flow.fill(player);
  for (let t = 0; t < seconds; t += dt) {
    flow.step(dt, player); out.most = Math.max(out.most, flow.cars.length);
    for (const c of flow.cars) {
      const p = was.get(c.id), room = c.path.turn ? -1 : c.path.len - c.d - c.l / 2, w = c.path.turn ? c.path.from.way : c.path.way;
      if (c.still > out.wait) { out.wait = c.still; out.slowest = { t, id: c.id, type: c.type, edge: w.edge.id, kind: w.edge.kind, room, turn: c.path.turn, booked: !!c.booked, hold: c.hold, wait: c.wait, light: world.nodes[w.joint.node.id].signal ? world.signalOf(w.joint.node, w.edge.id, flow.time) : '-' }; }
      if (p) {
        if (p.room > 0 && room <= 0 && p.path && w.joint.node.signal && (c.path === p.path || c.path.from === p.path) && world.signalOf(w.joint.node, w.edge.id, flow.time) === 'red') out.red.push({ t, id: c.id, v: c.v });
        if (Math.hypot(c.x - p.x, c.z - p.z) > c.v * dt * 1.6 + 0.12) { out.jumps++; out.jump ??= { t, id: c.id, d: Math.hypot(c.x - p.x, c.z - p.z), v: c.v, turn: c.path.turn, off: c.off }; }
        if (!c.path.turn && !p.path.turn && c.path !== p.path) { out.changes++; if (!p.blink) out.dark++; }
        if (c.path.turn && !p.path.turn) { out.turns++; if (c.path.from.way.edge.kind === 'ramp' || c.path.next.way.edge.kind === 'ramp') out.ramps++; }
      }
      const e = c.path.turn ? null : c.path.way.edge.kind; if (e) { const q = (out.speed[e] ??= { sum: 0, n: 0, max: 0 }); q.sum += c.v; q.n++; q.max = Math.max(q.max, c.v); }
      out.kinds.add(c.type); was.set(c.id, { x: c.x, z: c.z, room, path: c.path, blink: c.blink });
    }
    for (let i = 0; i < flow.cars.length; i++) for (let k = i + 1; k < flow.cars.length; k++) {
      const a = flow.cars[i], b = flow.cars[k]; if (Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 14 || Math.abs(a.y - b.y) > 2) continue;
      const d = overlap(a, b); if (d > 0.15) { const id = a.id + '/' + b.id, h = out.hits.get(id) ?? { s: 0, deep: 0, t, a: a.type + (a.path.turn ? ' turn' : ' lane'), b: b.type + (b.path.turn ? ' turn' : ' lane'), x: a.x, z: a.z }; h.s += dt; h.deep = Math.max(h.deep, d); out.hits.set(id, h); }
    }
  }
  out.flow = flow; out.touch = Math.max(0, ...[...out.hits.values()].map((h) => h.s));
  return out;
}
export { city, W, still };

/* ---------- Traffic ---------- */
for (const seed of [1, 2, 3]) test(`five minutes of city traffic, run ${seed}: it flows, keeps apart and stops at red`, () => {
  const o = minutes(W, seed, 300, far), mean = (k) => o.speed[k].sum / o.speed[k].n;
  console.log(JSON.stringify({ seed, cars: o.most, longestStand: Math.round(o.wait), throughRed: o.red.length, touching: +o.touch.toFixed(2), touches: o.hits.size, laneChanges: o.changes, crossings: o.turns, ramps: o.ramps, highway: +mean('highway').toFixed(1), street: +mean('street').toFixed(1) }));
  assert.ok(o.most === 60 && o.turns > 400 && o.changes > 30 && o.ramps > 10);
  assert.ok(o.wait < 60, 'stands for ' + JSON.stringify(o.slowest)); assert.equal(o.red.length, 0);
  assert.ok(o.touch < 1.5 && o.hits.size < 12, JSON.stringify([...o.hits.values()])); // the tail of a long bus may brush a car in the queue
  assert.equal(o.dark, 0, 'changed lanes without a blinker'); assert.equal(o.jumps, 0, JSON.stringify(o.jump));
  assert.ok(mean('highway') > 20 && o.speed.highway.max < 36 && o.speed.street.max < 14);
});
test('kinds: no player car in traffic, every kind has its size', () => {
  assert.deepEqual(Object.keys(KINDS).sort(), ['bus', 'hatch', 'kei', 'pickup', 'scooter', 'sedan', 'suv', 'taxi', 'truck', 'van']);
  for (const k of Object.values(KINDS)) assert.ok(k.l > 1.5 && k.w > 0.5 && k.v > 0.8 && k.tall > 1);
  const f = createFlow(W, random(4)); f.fill(far);
  for (const c of f.cars) { assert.ok(KINDS[c.type] && c.l === KINDS[c.type].l); for (const k of ['id', 'x', 'y', 'z', 'h', 'pitch', 'v', 'braking', 'loose', 'vx', 'vz', 'spin', 'blink']) assert.ok(k in c, k); }
});
test('cars drive on the right, on the road, at its height, bridges too', () => {
  const f = createFlow(W, random(5)), p = still(400, 120); f.fill(p); let up = 0, n = 0;
  for (let t = 0; t < 60; t += DT) { f.step(DT, p); if (n++ % 15 === 0) for (const c of f.cars) {
    const r = W.road(c.x, c.z, 1, c.y); assert.ok(r && r.d < (c.path.turn ? 1 : 0.1) && Math.abs(r.y - c.y) < 0.15, `${c.type} ${r?.d} ${r?.y} ${c.y}`); if (c.y > 5) up++;
    if (!c.path.turn && !r.edge.oneway && r.edge === c.path.way.edge) { const q = W.along(r.edge, r.s), side = -(c.x - q.x) * q.tz + (c.z - q.z) * q.tx, way = -Math.sin(c.h) * q.tx - Math.cos(c.h) * q.tz; assert.ok(side * way > 0, 'on the wrong side'); }
  } }
  assert.ok(up > 20, 'nobody on the bridge');
});
test('a queue starts one car after the other when the light turns green', () => {
  const o = minutes(W, 7, 1, far), f = o.flow, start = new Map(); let found = 0;
  for (let t = 0; t < 120 && found < 3; t += DT) {
    const before = new Map(f.cars.map((c) => [c, c.v])); f.step(DT, far);
    for (const c of f.cars) if (before.get(c) < 0.05 && c.v >= 0.05 && !c.path.turn) { start.set(c, t); const list = c.path.cars, a = list[list.indexOf(c) - 1]; if (a && start.has(a) && t - start.get(a) < 6 && t - start.get(a) > 0) { assert.ok(t - start.get(a) > 0.15, 'all at once'); found++; } }
  }
  assert.ok(found >= 3);
});
// Puts the player in front of a car that is under way
function meet(f, p, kind, room = 60) {
  for (let t = 0; t < 60; t += DT) { f.step(DT, p); const c = f.cars.find((q) => !q.path.turn && q.path.way.edge.kind === kind && !q.was && q.path.len - q.d > room + 25 && q.v > 5 && q.path.cars[0] === q); if (c) return c; }
  assert.fail('no car on ' + kind);
}
test('traffic stops behind a player who stands in the lane, and later goes round', () => {
  for (const kind of ['street', 'highway', 'avenue']) for (const seed of [1, 2]) {
    const f = createFlow(W, random(seed)), p = still(20, -40); f.fill(p); const c = meet(f, p, kind, kind === 'highway' ? 150 : 55), lane = c.path, way = lane.way;
    let i = c.i; const goal = c.d + (kind === 'highway' ? 130 : 45); while (lane.cum[i] < goal) i++;
    Object.assign(p, { x: lane.x[i], z: lane.z[i], y: lane.y[i], h: c.h, l: 4.6 }); let slow = 99, touch = 0, passed = 0;
    for (let t = 0; t < 45 && !passed; t += DT) { f.step(DT, p); slow = Math.min(slow, c.v); for (const q of f.cars) if (Math.abs(q.y - p.y) < 2 && Math.hypot(q.x - p.x, q.z - p.z) < 10) touch = Math.max(touch, overlap(q, { ...p, w: 1.9 })); if (c.path.way !== way || c.d > lane.cum[i] + 8) passed = t; }
    console.log(JSON.stringify({ kind, type: c.type, slowest: +slow.toFixed(1), passedAfter: +passed.toFixed(1), touch: +touch.toFixed(2) }));
    assert.ok(touch < 0.35, `${kind}: drove into the player, ${touch}`); assert.ok(passed, kind + ': never went on');
  }
});
test('traffic brakes when the player cuts in and brakes', () => {
  const f = createFlow(W, random(3)), p = still(20, -40); f.fill(p); const c = meet(f, p, 'highway', 260); let d = c.d + 24, v = c.v, touch = 0, lit = 0;
  for (let t = 0; t < 7; t += DT) { v = Math.max(8, v - 6 * DT); d += v * DT; let i = c.path.turn ? 0 : c.i; const lane = c.path.turn ? c.path.from : c.path; while (i < lane.n - 2 && lane.cum[i + 1] < d) i++; const l = lane.cum[i + 1] - lane.cum[i], tx = (lane.x[i + 1] - lane.x[i]) / l, tz = (lane.z[i + 1] - lane.z[i]) / l, k = d - lane.cum[i]; Object.assign(p, { x: lane.x[i] + tx * k, z: lane.z[i] + tz * k, h: Math.atan2(-tx, -tz), vx: tx * v, vz: tz * v, speed: v, l: 4.6 }); f.step(DT, p); lit += c.braking; touch = Math.max(touch, overlap(c, { ...p, w: 1.9 })); }
  assert.ok(lit > 10 && touch === 0, `${lit} ${touch}`);
});
test('cars appear and go only where the player cannot see it', () => {
  const f = createFlow(W, random(6)), p = still(0, 0); let old = new Set(), made = 0, lost = 0, a = 0; const see = (c) => { const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz); return (-dx * Math.sin(p.h) - dz * Math.cos(p.h)) / d > 0.4 ? d : d + 230; };
  for (let t = 0; t < 120; t += DT) { a += (22 / 640) * DT; Object.assign(p, { x: 630 * Math.cos(a), z: 460 * Math.sin(a) }); const tx = -630 * Math.sin(a), tz = 460 * Math.cos(a), l = Math.hypot(tx, tz); Object.assign(p, { h: Math.atan2(-tx, -tz), vx: (tx / l) * 22, vz: (tz / l) * 22, speed: 22 }); if (!t) f.fill(p); const before = f.cars.slice(); f.step(DT, p);
    const now = new Set(f.cars); for (const c of f.cars) if (t && !old.has(c)) { made++; assert.ok(see(c) > 340, 'appeared at ' + see(c)); } for (const c of before) if (!now.has(c)) { lost++; assert.ok(see(c) > 340, 'vanished at ' + see(c)); } old = now; assert.ok(f.cars.length <= 60); }
  assert.ok(made > 15 && lost > 15, `${made} ${lost}`);
});
test('60 cars cost less than 0.8 ms per step and hardly any memory', () => {
  const f = createFlow(W, random(8)); f.fill(far); for (let i = 0; i < 1500; i++) f.step(1 / 60, far);
  let ms = 9, kb = 1e9, worst = 0;
  for (let round = 0; round < 3; round++) { // the best of three, other tests run at the same time
    const m = process.memoryUsage().heapUsed, from = performance.now(); for (let i = 0; i < 1500; i++) { const t = performance.now(); f.step(1 / 60, far); worst = Math.max(worst, performance.now() - t); }
    ms = Math.min(ms, (performance.now() - from) / 1500); kb = Math.min(kb, Math.abs(process.memoryUsage().heapUsed - m) / 1500 / 1024);
  } console.log({ cars: f.cars.length, msPerStep: +ms.toFixed(4), worst: +worst.toFixed(2), kbPerStep: +kb.toFixed(2) });
  assert.ok(ms < 0.8 && kb < 2);
});

/* ---------- Rules in drive.js on the same world ---------- */
const sim = (mode = 'fuel') => { const s = createDrive(W, random(9)); s.mode = mode; s.traffic = false; s.start(); return s; };
const drive = (s, seconds, input = {}) => { const seen = []; for (let t = 0; t < seconds; t += 1 / 60) { s.step(1 / 60, input); seen.push(...s.events.splice(0).map((e) => e.type)); } return seen; };
test('infinite mode never ends and never uses fuel', () => {
  const s = sim('infinite'); assert.equal(createDrive(W, random(1)).mode, 'infinite'); s.fuel = 0; const seen = drive(s, 3);
  assert.ok(s.fuel === 100 && s.phase === 'playing' && !seen.includes('over') && s.station === null && s.filling === 0);
});
test('a full tank lasts about 8 minutes, and empty and standing ends the run', () => {
  const s = sim(); s.x = 0; s.z = 0; let t = 0; for (; s.fuel > 0 && t < 900; t += DT) { s.x = 0; s.z = 0; s.vx = s.vz = 0; s.step(DT, { gas: Math.floor(t) % 2 }); }
  console.log({ minutesOnATank: +(t / 60).toFixed(1) }); assert.ok(t > 420 && t < 560); assert.ok(drive(s, 3).includes('over') || s.phase === 'over');
});
test('a petrol station: the way there, 3 seconds for a full tank, one event each', () => {
  const s = sim(); s.step(DT, {}); assert.equal(s.station.station, W.stations[0]); assert.ok(Math.abs(s.station.far - Math.hypot(80, 110)) < 1);
  assert.ok(Math.abs(Math.sin(s.station.angle) * -s.station.far - (-60 - s.x)) < 1e-6 && Math.abs(Math.cos(s.station.angle) * -s.station.far - (-150 - s.z)) < 1e-6);
  s.place(-60, -150, 0); s.fuel = 0.05; const seen = []; let t = 0, most = 0; for (; t < 6 && !seen.includes('filled'); t += 1 / 60) { s.step(1 / 60, {}); most = Math.max(most, s.filling); seen.push(...s.events.splice(0).map((e) => e.type)); }
  assert.ok(t > 2.8 && t < 3.3 && s.fuel === 100 && most > 0.9 && s.filling === 0); assert.deepEqual(seen, ['pump', 'filled']); assert.deepEqual(drive(s, 5), []); assert.equal(s.fuel, 100);
  s.fuel = 40; s.place(-60, -140, 0); drive(s, 1); assert.ok(s.filling === 0 && s.fuel < 40, 'fills from far away'); assert.equal(s.surface, 'road');
});
test('an empty car that rolls to a pump is filled and the run goes on', () => {
  const s = sim(); s.place(-60, -150, 0); s.fuel = 0; s.vz = -1.1; s.speed = 1.1; const seen = drive(s, 5);
  assert.ok(!seen.includes('over') && seen.includes('pump') && s.phase === 'playing' && s.fuel > 50);
});
test('the garage opens once for each visit, and place keeps score, fuel and phase', () => {
  const s = sim(); assert.equal(s.garage, false); s.score = 70; s.fuel = 55;
  s.x = 40; s.z = -40; s.vx = 5; s.speed = 5; s.step(1 / 60, {}); assert.equal(s.garage, false); s.x = 40; s.vx = 0;
  assert.deepEqual(drive(s, 2).filter((e) => e === 'garage'), ['garage']); assert.equal(s.garage, true);
  s.place(20, -40, Math.PI / 2); assert.ok(!s.garage && s.speed === 0 && s.score === 70 && s.fuel < 56 && s.fuel > 54 && s.phase === 'playing' && s.x === 20); assert.deepEqual(drive(s, 1), []);
  s.place(40, -40, 0); assert.deepEqual(drive(s, 2), [], 'came again without leaving'); s.x = 20; drive(s, 0.1); s.x = 40; assert.deepEqual(drive(s, 0.5), ['garage']);
});
test('the traffic switch works at once, and place makes room', () => {
  const s = createDrive(W, random(2)); s.start(); assert.ok(s.cars.length > 40); s.traffic = false; assert.equal(s.cars.length, 0); drive(s, 3); assert.equal(s.cars.length, 0);
  s.traffic = true; drive(s, 20); assert.ok(s.cars.length > 5); const c = s.cars[0]; s.place(c.x + 5, c.z, 0); assert.ok(!s.cars.includes(c) && s.cars.every((q) => Math.hypot(q.x - s.x, q.z - s.z) >= 14)); assert.ok(s.clock > 20);
});
test('on a bridge and under it: ground, walls and cars of the other level do not count', () => {
  const b = W.bridges[0], p = W.along(b, 150), s = sim(); assert.ok(p.y > 6.5);
  s.x = p.x; s.z = p.z; s.y = p.y + 0.3; drive(s, 0.5); assert.ok(Math.abs(s.y - W.ground(s.x, s.z)) < 0.1 && s.y > 6);
  const m = W.along(b, 221), cross = W.road(m.x, m.z, 1, 0.5); assert.equal(cross.edge.kind, 'highway'); const q = m;
  Object.assign(s, { x: q.x, z: q.z, y: 0, vy: 0 }); s.heave = 0; drive(s, 0.5); assert.ok(Math.abs(s.y) < 0.1, 'jumped up to the bridge');
  const near = (y0, y1) => { Object.assign(W.wall, { y0, y1 }); s.place(60, 40, 0); s.vz = -20; drive(s, 0.8); return s.z; };
  assert.ok(near(undefined, undefined) > 32 && near(0, 3) > 32 && near(4, 9) < 30 && near(-9, -1) < 30); delete W.wall.y0; delete W.wall.y1;
  const t = createDrive(W, random(3)); t.start(); const c = t.cars[0]; t.cars = [c]; for (const y of [7, 0]) { c.loose = 0.01; c.vx = c.vz = c.spin = 0; Object.assign(c, { x: q.x, z: q.z, y }); Object.assign(t, { x: q.x, z: q.z + 1, y: 0, h: 0, vx: 0, vz: -20 }); const x = t.vz; t.step(1 / 60, {}); if (y) assert.ok(Math.abs(t.vz - x) < 1, 'hit a car on the bridge above'); else assert.ok(t.vz > -14, 'went through the car'); }
});
test('a car that was hit slides, stops and stays, and the others get past it', () => {
  const s = createDrive(W, random(5)); s.start(); const c = s.cars.find((q) => !q.path.turn && q.path.way.edge.kind === 'street' && q.path.len - q.d > 50 && q.d > 30 && Math.hypot(q.x - s.x, q.z - s.z) < 120); // near enough that it is not cleared away
  c.loose = 0.01; c.vx = 3; c.vz = 2; c.spin = 1; const v = [c.x, c.z]; drive(s, 8); assert.ok(Math.hypot(c.x - v[0], c.z - v[1]) > 1 && Math.hypot(c.vx, c.vz) < 0.01 && c.loose > 7);
  let deep = 0; for (let t = 0; t < 60; t += DT) { s.step(DT, {}); s.events.length = 0; for (const q of s.cars) if (q !== c && !q.loose) deep = Math.max(deep, Math.hypot(q.x - c.x, q.z - c.z) < 9 ? overlap(q, c) : 0); } assert.ok(s.cars.includes(c)); assert.ok(deep < 0.6, 'drove through it ' + deep);
});
test('lights in the display: help and brakes show for a moment, the red part starts below the red line', () => {
  const s = sim(); s.place(-90, 600, 0); assert.ok(s.rpmMax > 7000 && s.rpmMax < 7500 && !s.tc && !s.abs);
  s.vz = -40; let abs = 0, tc = 0, run = 0, least = 99; for (let t = 0; t < 1.6; t += 1 / 60) { s.step(1 / 60, { brake: 1, steer: t > 0.6 ? 1 : 0 }); if (s.abs) { abs++; run++; } else if (run) { least = Math.min(least, run); run = 0; } }
  s.place(-90, 600, 0); s.grip = 0.6; for (let t = 0; t < 1; t += 1 / 60) { s.step(1 / 60, { gas: 1 }); tc += s.tc; }
  assert.ok(abs > 10 && tc > 10 && least >= 7, `${abs} ${tc} ${least}`);
  s.assists.abs = s.assists.traction = s.assists.stability = false; s.place(-90, 600, 0); s.vz = -40; for (let t = 0; t < 1; t += 1 / 60) { s.step(1 / 60, { brake: 1, steer: 1 }); assert.ok(!s.abs && !s.tc); }
});

await import('./traffic-city.mjs'); // the real city
