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
  function road(x, z, reach = 1, y = 1e9, top = false) {
    let best = null, near = Infinity, high = -1e9;
    for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) { const list = cells.get(key(x + a * C, z + b * C)); if (list) for (let k = 0; k < list.length; k += 2) {
      const e = list[k], i = list[k + 1], dx = e.x[i + 1] - e.x[i], dz = e.z[i + 1] - e.z[i], t = clamp(((x - e.x[i]) * dx + (z - e.z[i]) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(x - e.x[i] - dx * t, z - e.z[i] - dz * t) - e.half, h = e.y[i] + (e.y[i + 1] - e.y[i]) * t;
      if (h > y + 1.5) continue;
      if (top ? d <= 0 && h > high : d < near) { near = d; high = h; best = { edge: e, i, t, d, y: h, s: (i + t) * e.step }; }
    } }
    return best;
  }
  const ground = (x, z, y = 1e9) => road(x, z, 1, y, true)?.y ?? 0;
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
