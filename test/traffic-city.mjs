// How full the roads of the real city are, and that nobody sees cars come and go. Runs at the end of flow.test.mjs.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, random } from '../world.js';
import { createFlow } from '../flow.js';

let W; const DT = 1 / 30; before(() => { W = createWorld(); }); // not at once: another test measures how long the city takes
// The road straight on at the end of e
function onward(e, dir) {
  const n = W.nodes[dir > 0 ? e.b : e.a], i = dir > 0 ? e.n - 1 : 0, tx = e.tx[i] * dir, tz = e.tz[i] * dir; let best = null, most = -9;
  for (const id of n.edges) { const q = W.edges[id], w = q.a === n.id ? 1 : -1, k = w > 0 ? 0 : q.n - 1, c = (q.tx[k] * tx + q.tz[k] * tz) * w - (q.kind === e.kind ? 0 : 0.6); if (q !== e && !(q.oneway && w < 0) && c > most) { most = c; best = [q, w]; } }
  return best;
}
// Is there a building on the straight line from the eye to the place? Walks along it, one metre at a time.
function walled(ex, ez, x, z, y) {
  const l = Math.hypot(x - ex, z - ez);
  for (const b of W.buildings) {
    if (b.y1 < y + 4 || Math.hypot(b.x - ex, b.z - ez) > l + 60) continue;
    const c = Math.cos(b.turn), s = Math.sin(b.turn);
    for (let d = 0; d < l; d++) { const dx = ex + ((x - ex) * d) / l - b.x, dz = ez + ((z - ez) * d) / l - b.z; if (Math.abs(dx * c - dz * s) < b.hw && Math.abs(dx * s + dz * c) < b.hd) return true; }
  }
  return false;
}
function deep(a, b) { // how far two cars are in each other
  let least = 9;
  for (const h of [a.h, a.h + Math.PI / 2, b.h, b.h + Math.PI / 2]) { const x = -Math.sin(h), z = -Math.cos(h), half = (c) => (c.l / 2) * Math.abs(-Math.sin(c.h) * x - Math.cos(c.h) * z) + (c.w / 2) * Math.abs(Math.cos(c.h) * x - Math.sin(c.h) * z); least = Math.min(least, half(a) + half(b) - Math.abs((a.x - b.x) * x + (a.z - b.z) * z)); }
  return least;
}
// Drives along with a steady speed. The player is a ghost in its lane here, so only cars among themselves count.
function trip(kind, area, v, seconds, seed, night = 0) {
  const list = W.edges.filter((e) => e.kind === kind && (!area || e.area === area) && e.len > 100).sort((a, b) => b.len - a.len);
  let e = list[seed % list.length], dir = seed & 1 ? 1 : -1, s = 20; const p = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: v, night }, f = createFlow(W, random(seed));
  const put = () => { const c = W.along(e, dir > 0 ? s : e.len - s), o = W.laneAt(e, dir, Math.min(1, e.lanes - 1)) * dir; Object.assign(p, { x: c.x - c.tz * o, y: c.y, z: c.z + c.tx * o, h: Math.atan2(-c.tx * dir, -c.tz * dir), vx: c.tx * dir * v, vz: c.tz * dir * v }); };
  put(); f.fill(p); const out = { ahead: 0, wall: 0, seen: [], touch: 0, most: 0, stand: 0, came: 0, went: 0 }; let n = 0, k = 0, before = new Set(f.cars); const hits = new Map();
  const view = (c) => { const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz), a = (-dx * Math.sin(p.h) - dz * Math.cos(p.h)) / d; return a > 0.35 && d < 360 && !walled(p.x, p.z, c.x, c.z, p.y); };
  for (let t = 0; t < seconds; t += DT) {
    s += v * DT; while (s > e.len) { s -= e.len; [e, dir] = onward(e, dir); } put(); f.step(DT, p); out.most = Math.max(out.most, f.cars.length);
    const now = new Set(f.cars); for (const c of now) if (!before.has(c)) { out.came++; if (view(c)) out.seen.push(['came', c.x, c.z, p.x, p.z]); } for (const c of before) if (!now.has(c)) { out.went++; if (view(c)) out.seen.push(['went', c.x, c.z, p.x, p.z]); } before = now;
    if (k++ % 10) continue; n++;
    const lanes = new Map();
    for (const c of f.cars) {
      const dx = c.x - p.x, dz = c.z - p.z, a = -dx * Math.sin(p.h) - dz * Math.cos(p.h); out.stand = Math.max(out.stand, c.still);
      if (a > 0 && Math.hypot(dx, dz) < 150 && Math.abs(c.y - p.y) < 6) out.ahead++;
      if (c.path.way && c.path.way.edge === e && c.path.way.way === dir && c.v > 8 && a > 0 && a < 150) lanes.set(c, c);
      for (const q of f.cars) if (q.id < c.id && Math.abs(q.x - c.x) + Math.abs(q.z - c.z) < 14 && Math.abs(q.y - c.y) < 2) { const d = deep(c, q); if (d > 0.2) { const id = c.id + '/' + q.id; hits.set(id, (hits.get(id) ?? 0) + DT * 10); } }
    }
    for (const c of lanes.keys()) { const side = new Set([...lanes.keys()].filter((q) => q.d >= c.d && q.d < c.d + 16).map((q) => q.path.lane)); if (side.size === e.lanes && e.lanes > 1) { out.wall++; break; } } // no gap in any lane
  }
  out.ahead /= n; out.wall /= n; out.touch = Math.max(0, ...hits.values()); return out;
}
const many = (kind, area, v, night) => { const o = { ahead: 0, wall: 0, touch: 0, most: 0, stand: 0, came: 0, went: 0, seen: [] }, runs = 6; for (let s = 1; s <= runs; s++) { const r = trip(kind, area, v, 60, s, night); o.ahead += r.ahead / runs; o.wall += r.wall / runs; o.came += r.came; o.went += r.went; for (const k of ['touch', 'most', 'stand']) o[k] = Math.max(o[k], r[k]); o.seen.push(...r.seen); } console.log(kind, area ?? '', night ? 'night' : 'day', JSON.stringify({ ...o, seen: o.seen.length }, (_, x) => (typeof x === 'number' ? +x.toFixed(2) : x))); return o; };

for (const [kind, area, v] of [['highway', null, 30], ['avenue', 'downtown', 13.9]]) test(`${kind}: 6 to 9 cars within 150 m ahead, gaps to overtake, nobody comes or goes in view`, () => {
  const day = many(kind, area, v, 0), dark = many(kind, area, v, 1);
  assert.ok(day.ahead > 6 && day.ahead < 9.5, 'day ' + day.ahead); assert.ok(dark.ahead > 5 && dark.ahead < day.ahead + 0.3, 'night ' + dark.ahead);
  for (const o of [day, dark]) {
    assert.ok(o.most <= 60 && o.came > 60 && o.went > 60); assert.deepEqual(o.seen, []);
    assert.ok(o.wall < 0.12, 'all lanes are full side by side ' + o.wall); assert.ok(o.touch < 1.5, 'cars drive through each other for ' + o.touch); assert.ok(o.stand < 60, 'a jam ' + o.stand);
  }
});
test('the player stays beside a wreck on a crossing: the others find a way past it', () => {
  const places = W.nodes.filter((n) => n.edges.length >= 3 && W.area(n.x, n.z) === 'downtown');
  for (let k = 0; k < 6; k++) {
    const n = places[(k * 7) % places.length], a = k * 2.4, r = Math.min(n.r * 0.35, 4), p = { x: n.x + Math.cos(a) * r + 4, y: n.y, z: n.z + Math.sin(a) * r + 1, h: a, vx: 0, vz: 0, speed: 0 }, f = createFlow(W, random(k)); f.fill(p); f.step(DT, p);
    const c = f.cars.find((q) => !q.path.turn); Object.assign(c, { loose: 0.01, booked: null, x: n.x + Math.cos(a) * r, z: n.z + Math.sin(a) * r, y: n.y, vx: 0, vz: 0, spin: 0 }); const past = new Set(), hits = new Map(); let stand = 0;
    for (let t = 0; t < 180; t += DT) { f.step(DT, p); assert.ok(f.cars.includes(c), 'the wreck beside the player is gone'); for (const q of f.cars) if (q !== c) { stand = Math.max(stand, q.still); if (Math.hypot(q.x - n.x, q.z - n.z) < 14) { past.add(q); if (deep(q, c) > 0.35) hits.set(q, (hits.get(q) ?? 0) + DT); } } }
    console.log('wreck', k, 'passed', past.size, 'longest stand', Math.round(stand), 'through it', Math.max(0, ...hits.values()).toFixed(1)); assert.ok(past.size > 20 && stand < 90, `${past.size} ${stand}`); assert.ok(Math.max(0, ...hits.values()) < 1.5);
  }
});
