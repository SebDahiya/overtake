import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, bed, HALF, BUILDINGS, FOUNDATION } from '../world.js';
import { building, roundTree, pineTree, palmTree, bush, rock, PUT, Kit } from '../scenery-models.js';
// The better of two builds, because the other test files run at the same time
const timed = () => { const t = performance.now(), made = createWorld(); return [made, performance.now() - t]; }, [w, first] = timed(), took = first < 1500 ? first : Math.min(first, timed()[1]);
const EVERY = ['x', 'z', 'y'], kinds = (list, key = 'kind') => list.reduce((all, o) => ({ ...all, [o[key]]: (all[o[key]] ?? 0) + 1 }), {});
const across = [-1, -0.5, 0, 0.5, 1], fast = (e) => e.kind === 'highway' || e.kind === 'ramp';
const at = (e, i, o) => [e.x[i] - e.tz[i] * o * e.half, e.z[i] + e.tx[i] * o * e.half];
const turned = (o, x, z) => { const c = Math.cos(o.turn), q = Math.sin(o.turn), dx = x - o.x, dz = z - o.z; return [dx * c - dz * q, dx * q + dz * c]; };
const corner = (o, u, v) => [o.x + u * Math.cos(o.turn) + v * Math.sin(o.turn), o.z - u * Math.sin(o.turn) + v * Math.cos(o.turn)];
// Where a driver can go on: lanes as numbers, 2 * id along the edge and 2 * id + 1 against it
const onward = (q) => {
  const e = w.edges[q >> 1], n = w.nodes[q & 1 ? e.a : e.b];
  return n.edges.filter((id) => id !== e.id).map((id) => w.edges[id]).filter((o) => o.a === n.id || !o.oneway).map((o) => (o.a === n.id ? 2 * o.id : 2 * o.id + 1)).filter((o) => !(e.kind === 'highway' && w.edges[o >> 1].kind === 'highway' && (o & 1) !== (q & 1)));
};
const lanes = w.edges.flatMap((e) => (e.oneway ? [2 * e.id] : [2 * e.id, 2 * e.id + 1]));

test('the city is made quickly and has enough in it', () => {
  console.log({ ms: Math.round(took), roadKm: +(w.edges.reduce((s, e) => s + e.len, 0) / 1000).toFixed(1), buildings: kinds(w.buildings), areas: kinds(w.buildings, 'area'), trees: kinds(w.trees), stations: w.stations.length, parked: w.parked.length, lamps: w.lamps.length, rocks: w.rocks.length, top: Math.round(w.height.reduce((a, b) => Math.max(a, b))) });
  assert.ok(took < 1500, 'takes ' + took); assert.deepEqual(w.problems, []);
  assert.ok(w.buildings.length >= 900 && w.buildings.length <= 1500, 'buildings ' + w.buildings.length);
  const models = new Set(w.buildings.map((b) => [b.kind, b.w, b.d, b.floors, b.look].join())); console.log({ differentModels: models.size }); assert.ok(models.size < 110, 'too many different models');
  assert.ok(w.trees.length > 5000 && w.trees.length <= 9000); assert.equal(w.cans.length, 0);
  for (const kind of ['house', 'shop', 'block', 'hotel', 'office', 'tower', 'warehouse', 'tank', 'crane', 'barn']) assert.ok(w.buildings.some((b) => b.kind === kind), 'no ' + kind);
});
test('the same seed gives the same city', () => {
  const v = createWorld(); assert.equal(v.buildings.length, w.buildings.length); assert.deepEqual(v.buildings.at(-1), w.buildings.at(-1)); assert.deepEqual(v.trees.at(-1), w.trees.at(-1)); assert.deepEqual(v.height, w.height);
});
test('roads are in order: kinds, widths, lanes, ends at their crossings', () => {
  const lanesOf = { highway: 3, avenue: 2, coast: 2, street: 1, country: 1, ramp: 1 };
  assert.deepEqual(new Set(w.edges.map((e) => e.kind)), new Set(Object.keys(lanesOf)));
  for (const e of w.edges) {
    assert.equal(e.lanes, lanesOf[e.kind]); assert.equal(e.oneway, e.kind === 'ramp'); assert.equal(w.edges[e.id], e);
    for (const key of ['x', 'y', 'z', 'tx', 'tz']) assert.ok(e[key].length === e.n && e[key].every(Number.isFinite));
    assert.ok(Math.abs(e.step * (e.n - 1) - e.len) < 1e-3 && e.len > 25);
    const a = w.nodes[e.a], b = w.nodes[e.b], far = e.kind === 'ramp' ? 11 : 1;
    assert.ok(Math.hypot(a.x - e.x[0], a.z - e.z[0]) < far && Math.hypot(b.x - e.x[e.n - 1], b.z - e.z[e.n - 1]) < far); assert.ok(a.edges.includes(e.id) && b.edges.includes(e.id));
    assert.ok(Math.abs(a.y - e.y[0]) < 0.02 && Math.abs(b.y - e.y[e.n - 1]) < 0.02, 'a step at the crossing');
    if (e.oneway) { assert.equal(w.laneAt(e, 1, 0), 0); continue; }
    for (let l = 0; l < e.lanes; l++) { const o = w.laneAt(e, 1, l); assert.equal(o, w.laneAt(e, -1, l)); assert.ok(o - 1.6 > e.median && o + 1.6 < e.half); if (l) assert.ok(o - w.laneAt(e, 1, l - 1) > 3); }
  }
});
test('the network hangs together and no lane is a dead end', () => {
  const back = new Map(); for (const q of lanes) { const next = onward(q); assert.ok(next.length, `lane ${q} ends at a dead end`); for (const o of next) (back.get(o) ?? back.set(o, []).get(o)).push(q); }
  for (const go of [onward, (q) => back.get(q) ?? []]) { const seen = new Set([0]), list = [0]; for (const q of list) for (const o of go(q)) if (!seen.has(o)) { seen.add(o); list.push(o); } assert.equal(seen.size, lanes.length, 'some lanes cannot be reached'); }
});
test('roads are smooth in height and direction', () => {
  let steep = 0, bend = 0; const tight = {};
  for (const e of w.edges) for (let i = 1; i < e.n; i++) {
    steep = Math.max(steep, Math.abs(e.y[i] - e.y[i - 1]) / e.step); assert.ok(e.y[i] > 2.5, 'road under water');
    if (i < e.n - 1) bend = Math.max(bend, Math.abs(e.y[i + 1] - 2 * e.y[i] + e.y[i - 1]) / e.step);
    if (i > 2 && i < e.n - 3) { const a = Math.atan2(e.tx[i - 2] * e.tz[i + 2] - e.tz[i - 2] * e.tx[i + 2], e.tx[i - 2] * e.tx[i + 2] + e.tz[i - 2] * e.tz[i + 2]); tight[e.kind] = Math.min(tight[e.kind] ?? 1e9, (4 * e.step) / Math.abs(a)); }
  }
  // Straight on through a crossing of the highway
  for (const n of w.nodes) { const own = n.edges.map((id) => w.edges[id]).filter((e) => e.kind === 'highway'); if (own.length === 2) { const [p, q] = own.map((e) => (e.a === n.id ? [e.tx[0], e.tz[0]] : [-e.tx[e.n - 1], -e.tz[e.n - 1]])); assert.ok(p[0] * q[0] + p[1] * q[1] < -0.999); } }
  console.log({ steepest: +steep.toFixed(3), gradeStep: +bend.toFixed(3), tightest: Object.fromEntries(Object.entries(tight).map(([k, r]) => [k, Math.round(r)])) });
  assert.ok(steep < 0.09, 'steep ' + steep); assert.ok(bend < 0.015, 'a crease of ' + bend);
  assert.ok(tight.highway > 440 && tight.ramp > 70 && tight.coast > 300 && tight.avenue > 120 && tight.country > 40 && tight.street > 20);
});
test('the wheels touch the road: ground() is the road, at each level, also where roads meet', () => {
  let worst = 0, poke = -9, meet = 0;
  for (const e of w.edges) for (let i = 0; i < e.n; i++) for (const o of across) {
    const [x, z] = at(e, i, o), g = w.ground(x, z, e.y[i]), off = Math.abs(g - e.y[i]), joint = Math.min(i, e.n - 1 - i) * e.step < 32;
    if (joint) meet = Math.max(meet, off); else worst = Math.max(worst, off);
    poke = Math.max(poke, w.land(x, z) - e.y[i]);
  }
  console.log({ worst: +worst.toFixed(3), atCrossings: +meet.toFixed(3), landBelow: +poke.toFixed(3) });
  assert.ok(worst < 0.14 && meet < 0.3, 'ground differs from the road'); assert.ok(poke < -0.04, 'land above a road');
});
test('no steps for the wheels on the way along any lane, through crossings too', () => {
  let most = 0;
  for (const e of w.edges) for (const way of e.oneway ? [1] : [1, -1]) for (let l = 0; l < e.lanes; l++) {
    let y = null; for (let s = 0; s <= e.len; s += 1) { const p = w.along(e, s), o = w.laneAt(e, way, l) * way, g = w.ground(p.x - p.tz * o, p.z + p.tx * o, y ?? p.y); if (y !== null) most = Math.max(most, Math.abs(g - y)); y = g; }
  }
  console.log({ biggestStep: +most.toFixed(3) }); assert.ok(most < 0.17, 'a step of ' + most);
});
test('bridges: enough of them, and two levels that ground() and road() tell apart', () => {
  let levels = 0; const crossings = new Set();
  for (const e of w.edges) if (e.kind === 'highway') for (let i = 0; i < e.n; i++) {
    const top = e.y[i], x = e.x[i] - e.tz[i] * 5, z = e.z[i] + e.tx[i] * 5, low = w.road(x, z, 1, top - 4);
    if (!low || low.d > -1) continue;
    levels++; crossings.add(low.edge.id); const under = low.y;
    assert.ok(top - under > 6, `only ${top - under} m of room`);
    assert.ok(Math.abs(w.ground(x, z, top) - top) < 0.2 && Math.abs(w.ground(x, z, under) - under) < 0.2 && Math.abs(w.ground(x, z) - top) < 0.2, 'levels are mixed up');
    assert.equal(w.road(x, z, 1, top).edge.kind, 'highway'); assert.ok(e.bridge.some(([a, b]) => i * e.step >= a && i * e.step <= b), 'a bridge that is not marked');
    for (const o of w.solids(x, z)) if (o.pillar) assert.ok(o.y1 < top - 0.8);
  }
  const water = w.edges.filter((e) => !fast(e) && e.bridge.some(([a, b]) => w.land(w.along(e, (a + b) / 2).x, w.along(e, (a + b) / 2).z) < 0)).length;
  console.log({ levels, flyovers: crossings.size, overWater: water, bridgeKm: +(w.edges.reduce((s, e) => s + e.bridge.reduce((t, [a, b]) => t + b - a, 0), 0) / 1000).toFixed(1), pillars: w.pillars.length });
  assert.ok(crossings.size >= 6 && water >= 2);
});
test('nothing solid stands on a road', () => {
  const seen = new Set();
  for (const list of [w.trees, w.rocks, w.lamps, w.signs, w.lights, w.boards, w.benches, w.bins, w.bollards, w.stops, w.billboards, w.parked, w.buildings]) for (const o of list) seen.add(o);
  for (const o of seen) { const r = w.road(o.x, o.z, 2, o.y); assert.ok(!r || r.d > 0.1 || (o.twin && r.d + r.edge.half < r.edge.median), `${JSON.stringify(o)} on a road`); }
  // Every lane swept with a car 2 m wide, against all that solids() knows
  let hits = 0;
  for (const e of w.edges) for (const way of e.oneway ? [1] : [1, -1]) for (let l = 0; l < e.lanes; l++) for (let s = 0; s <= e.len; s += 2) {
    const p = w.along(e, s), o = w.laneAt(e, way, l) * way, x = p.x - p.tz * o, z = p.z + p.tx * o;
    for (const q of w.solids(x, z)) {
      if ((q.y0 ?? -99) > p.y + 1.5 || (q.y1 ?? 99) < p.y + 0.1) continue;
      let d;
      if (q.wall) { const dx = q.x1 - q.x0, dz = q.z1 - q.z0, t = Math.min(1, Math.max(0, ((x - q.x0) * dx + (z - q.z0) * dz) / (dx * dx + dz * dz))); d = Math.hypot(x - q.x0 - dx * t, z - q.z0 - dz * t) - q.r; }
      else if (q.box) { const [u, v] = turned(q, x, z); d = Math.hypot(Math.max(0, Math.abs(u) - q.hw), Math.max(0, Math.abs(v) - q.hd)); }
      else d = Math.hypot(x - q.x, z - q.z) - q.r;
      if (d < 1) { if (!hits++) console.log('hit', e.kind, e.id, s, l, way, d, q); }
    }
  }
  assert.equal(hits, 0);
});
test('buildings: on firm ground, off the pavement, not in each other', () => {
  let deepest = 0;
  for (const b of w.buildings) {
    for (let u = -1; u <= 1; u += 0.25) for (let v = -1; v <= 1; v += 0.25) {
      const [x, z] = corner(b, u * b.hw, v * b.hd), h = w.land(x, z); deepest = Math.max(deepest, b.y - h);
      if (Math.abs(u) === 1 || Math.abs(v) === 1) { assert.ok(h < b.y + 0.6, `ground above the floor of a ${b.kind} by ${h - b.y}`); if (w.clear(x, z) < 20) { const r = w.road(x, z, 2); assert.ok(!r || r.d > r.edge.walk - 0.5, `a ${b.kind} on the pavement ${r?.d}`); } }
    }
    assert.ok(b.w === b.hw * 2 && b.d === b.hd * 2 && b.floors >= 1 && Number.isInteger(b.look) && b.type < BUILDINGS.length && typeof b.area === 'string' && w.solids(b.x, b.z).includes(b));
  }
  assert.ok(deepest < FOUNDATION - 0.3, 'a foundation is too short: ' + deepest);
  const list = [...w.buildings].sort((a, b) => a.x - b.x);
  list.forEach((a, i) => { for (let k = i + 1; k < list.length && list[k].x - a.x < a.r + 30; k++) for (const [p, q] of [[a, list[k]], [list[k], a]]) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const [x, z] = corner(p, u * p.hw, v * p.hd), [c, d] = turned(q, x, z); assert.ok(Math.abs(c) > q.hw || Math.abs(d) > q.hd, 'two buildings in one place'); } });
});
test('stations: at least 14, flat, with open entrances, and none is far away', () => {
  assert.ok(w.stations.length >= 14); assert.deepEqual(new Set(w.stations.map((s) => s.layout)), new Set([0, 1, 2]));
  const far = new Map(), list = [];
  for (const s of w.stations) {
    const e = w.edges[s.edge], road = w.along(e, s.s); assert.ok(!fast(e));
    for (let u = -1; u <= 1; u += 0.125) for (let v = -1; v <= 1; v += 0.125) { const [x, z] = corner(s, u * s.hw * 0.99, v * s.hd * 0.99); assert.ok(Math.abs(w.ground(x, z) - s.y) < (v > 0.9 ? 0.25 : 1e-6) && w.land(x, z) < s.y && s.y - w.land(x, z) < 0.5, 'a slope at a station'); const r = w.road(x, z, 2); assert.ok(!r || r.d > 0); }
    assert.ok(Math.abs(road.y - s.y) < 0.05); assert.equal(s.entrances.length, 2);
    const block = (x, z, wide) => w.solids(x, z).some((o) => { if (o.wall) { const dx = o.x1 - o.x0, dz = o.z1 - o.z0, t = Math.min(1, Math.max(0, ((x - o.x0) * dx + (z - o.z0) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - o.x0 - dx * t, z - o.z0 - dz * t) < o.r + wide; } if (o.box) { const [u, v] = turned(o, x, z); return Math.abs(u) < o.hw + wide && Math.abs(v) < o.hd + wide; } return Math.hypot(x - o.x, z - o.z) < o.r + wide; });
    for (const p of s.entrances) for (let t = -6; t < e.walk + e.half * 1.5; t += 1) { const x = p.x + Math.sin(s.turn) * t, z = p.z + Math.cos(s.turn) * t; assert.ok(!block(x, z, 1.1), 'an entrance is blocked'); if (t > 0) assert.ok(Math.abs(w.ground(x, z, s.y) - s.y) < 0.3, 'a step at an entrance ' + (w.ground(x, z, s.y) - s.y)); }
    assert.ok(s.pumps.length >= 2); for (const p of s.pumps) { assert.ok(block(p.x, p.z, 0)); const [u, v] = turned(s, p.x, p.z), side = (k) => (s.way === 'x' ? corner(s, u, v + 3 * k) : corner(s, u + 3 * k, v)); for (const k of [-1, 1]) assert.ok(!block(...side(k), 0.98), 'no room beside a pump'); }
    for (const o of [s.shop, s.sign]) assert.ok(w.solids(o.x, o.z).length); assert.ok(Math.abs(turned(s, s.canopy.x, s.canopy.z)[0]) < s.hw);
    for (const [q, d] of [[2 * e.id, s.s], [2 * e.id + 1, e.len - s.s]]) if (!(e.oneway && q & 1) && d < (far.get(q) ?? 1e9)) { far.set(q, d); list.push(q); }
  }
  // Metres by road from the start of each lane, without turning round
  const back = new Map(); for (const q of lanes) for (const o of onward(q)) (back.get(o) ?? back.set(o, []).get(o)).push(q);
  for (const q of list) for (const p of back.get(q) ?? []) { const d = far.get(q) + w.edges[p >> 1].len; if (d < (far.get(p) ?? 1e9) - 1e-6) { far.set(p, d); list.push(p); } }
  let worst = 0; for (const q of lanes) worst = Math.max(worst, far.get(q) ?? 1e9);
  // Just past a station the next one counts
  for (const s of w.stations) for (const way of [0, 1]) { const e = w.edges[s.edge], left = way ? s.s : e.len - s.s; worst = Math.max(worst, left + Math.min(...onward(2 * e.id + way).map((q) => far.get(q)))); }
  console.log({ stations: w.stations.length, farthestByRoad: Math.round(worst) }); assert.ok(worst <= 1600, 'a station is ' + worst + ' m away');
});
test('home: a flat floor, a garage you can drive into, and a way to the road', () => {
  const h = w.home, g = h.garage; assert.equal(w.start, h.start); assert.ok(h.parking.length >= 2);
  const hit = (x, z) => w.solids(x, z).some((o) => o.box && (() => { const [u, v] = turned(o, x, z); return Math.hypot(Math.max(0, Math.abs(u) - o.hw), Math.max(0, Math.abs(v) - o.hd)) < 0.98; })());
  const into = [-Math.sin(g.h), -Math.cos(g.h)], r = w.road(w.start.x, w.start.z, 3); assert.ok(r.d > 1 && r.d < 14);
  // From the road over the driveway into the garage, all of it flat and free
  const [, v] = turned(h, g.x, g.z); for (let t = -0.5; t < h.hd - v + r.edge.half; t += 0.5) { const x = g.x - into[0] * t, z = g.z - into[1] * t; assert.ok(!hit(x, z), 'the way out is blocked at ' + t); assert.ok(Math.abs(w.ground(x, z) - h.y) < 0.25); }
  assert.ok(hit(g.x + into[0] * (g.hd + 0.5), g.z + into[1] * (g.hd + 0.5)), 'no wall at the back');
  assert.ok(Math.abs(turned(h, w.start.x, w.start.z)[0] - turned(h, g.x, g.z)[0]) < 0.01); const out = [-Math.sin(w.start.h), -Math.cos(w.start.h)]; assert.ok(out[0] * into[0] + out[1] * into[1] < -0.999, 'start faces the road');
  for (const p of [...h.parking, w.start]) assert.ok(!hit(p.x, p.z) && w.ground(p.x, p.z) === h.y);
});
test('traffic lights never let crossing roads go together, and each road gets its turn', () => {
  const lit = w.nodes.filter((n) => n.signal); assert.ok(lit.length > 25);
  for (const n of lit) {
    assert.deepEqual(n.signal.groups.flat().sort(), [...n.edges].sort()); const green = new Set();
    for (let t = 0; t < 80; t += 0.25) { const go = n.signal.groups.map((g) => g.map((id) => w.signalOf(n, id, t))); for (const g of go) assert.equal(new Set(g).size, 1); if (go[0][0] !== 'red') assert.equal(go[1][0], 'red'); if (go[1][0] !== 'red') assert.equal(go[0][0], 'red'); go.forEach((g, i) => { if (g[0] === 'green') green.add(i); }); }
    assert.equal(green.size, 2);
  }
  for (const l of w.lights) assert.ok(w.nodes[l.node].signal && w.nodes[l.node].edges.includes(l.edge));
  for (const n of lit) for (const id of n.edges) if (!w.edges[id].oneway) assert.ok(w.lights.some((l) => l.node === n.id && l.edge === id), 'a road without its light');
});
test('small things: enough of them, off the road, and the solid ones can be hit', () => {
  const many = { fences: 60, benches: 200, bins: 100, bollards: 100, stops: 40, boards: 120, boats: 10, buoys: 30, bushes: 600, rails: 40, dividers: 60, parked: 300, lights: 100, poles: 20, billboards: 12, arches: 8 };
  for (const [name, least] of Object.entries(many)) assert.ok(w[name].length >= least, `${name}: ${w[name].length}`);
  for (const name of ['benches', 'bins', 'bollards', 'stops', 'boards', 'lamps', 'lights']) for (const o of w[name]) {
    if (o.twin) continue; const r = w.road(o.x, o.z, 2, o.y); assert.ok(!r || r.d > (o.hd ?? o.r), name + ' on a road');
    assert.ok(w.solids(o.x, o.z).includes(o), name + ' is not solid'); for (const k of [...EVERY, 'turn']) assert.ok(Number.isFinite(o[k]));
    assert.ok(Math.abs(o.y - w.ground(o.x, o.z, o.y)) < 0.01);
  }
  for (const f of w.fences) f.points.forEach(([x, y, z], i) => {
    const r = w.road(x, z, 2); assert.ok(!r || r.d > 5, 'fence near a road');
    if (i) { const [px, , pz] = f.points[i - 1]; assert.ok(w.solids((x + px) / 2, (z + pz) / 2).some((o) => o.wall && o.x1 === x && o.z1 === z)); }
  });
  for (const o of w.boats) assert.ok(w.land(o.x, o.z) < -2, 'a boat on land');
  for (const o of w.buoys) assert.ok(w.land(o.x, o.z) < -2, 'a buoy on land');
  for (const o of w.bushes) { const r = w.road(o.x, o.z); assert.ok(!r || r.d > 0.3, 'a bush on a road'); }
  assert.ok(new Set(w.boards.map((b) => b.kind)).size >= 8);
  for (const b of w.boards) { const kit = new Kit(); PUT.boards(kit, b); assert.ok(kit.pos.length > 0); }
});
test('the first building models still fit the old list of footprints', () => {
  BUILDINGS.forEach((spec, type) => { for (let look = 0; look < spec.looks; look++) for (const far of [false, true]) {
    const g = building(spec, type, look, far); g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    assert.ok(Math.abs(min.y + FOUNDATION) < 0.01, 'the model does not reach down');
    assert.ok(max.x < spec.w / 2 + 0.9 && min.x > -spec.w / 2 - 0.9 && min.z > -spec.d / 2 - 0.9, 'the model is wider than its place');
    assert.ok([...g.attributes.position.array, ...g.attributes.normal.array, ...g.attributes.color.array].every(Number.isFinite));
    assert.ok(g.attributes.glow.array.some((v) => v > 0) && g.attributes.glow.array.every((v) => v >= 0 && v < 1), 'windows glow, but less than lamps');
  } });
});
test('trees and rocks keep their size when they change to a simpler shape', () => {
  const size = (g) => { g.computeBoundingBox(); return g.boundingBox.max.clone().sub(g.boundingBox.min); };
  for (const make of [(l) => roundTree(0, l), (l) => roundTree(1, l), (l) => roundTree(2, l), (l) => pineTree(0, l), (l) => pineTree(1, l), palmTree]) {
    const a = size(make(0)); let count = Infinity;
    for (let l = 0; l < 4; l++) {
      const g = make(l), s = size(g); assert.ok(g.index.count < count); count = g.index.count;
      assert.ok(Math.abs(s.y / a.y - 1) < 0.12 && Math.abs(s.x / a.x - 1) < 0.22, `level ${l}: ${s.x / a.x} wide, ${s.y / a.y} high`);
    }
  }
  assert.ok(size(bush(2)).y / size(bush(0)).y > 0.8); assert.ok(size(rock(0, 1)).x / size(rock(0, 0)).x > 0.85);
});
test('the sea is all around, and each area is where it should be', () => {
  for (let a = 0; a < 6.28; a += 0.05) assert.ok(w.land(2360 * Math.cos(a), 2360 * Math.sin(a)) < -5, 'land at the edge');
  assert.ok(w.land(HALF, HALF) < -5); assert.equal(w.area(2300, 0), 'sea');
  assert.deepEqual(new Set(w.edges.map((e) => w.area(e.x[e.n >> 1], e.z[e.n >> 1]))), new Set(['beach', 'downtown', 'homes', 'harbour', 'country', 'hills']));
  for (const e of w.edges.filter((q) => !fast(q)).slice(0, 50)) { const p = w.along(e, e.len / 2), b = bed(p.x, p.z); assert.ok(Number.isFinite(b)); }
});
test('looking things up is quick', () => {
  const places = Array.from({ length: 2000 }, (_, i) => { const e = w.edges[(i * 7) % w.edges.length], p = w.along(e, (i * 13) % e.len); return [p.x + (i % 9) - 4, p.z + (i % 7) - 3, p.y]; });
  const time = (f) => { const t = performance.now(); for (let k = 0; k < 20; k++) for (const [x, z, y] of places) f(x, z, y); return (performance.now() - t) / 40; }; // microseconds each
  const ground = time((x, z, y) => w.ground(x, z, y)), road = time((x, z, y) => w.road(x, z, 1, y)); console.log({ groundMicros: +ground.toFixed(2), roadMicros: +road.toFixed(2) });
  assert.ok(ground < 12 && road < 12);
});
