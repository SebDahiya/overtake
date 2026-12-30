import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../world.js';
import { fuelRoutes, fuelLabel } from '../places.js';
import { slab, border, PROPS, quay, parapet } from '../place-models.js';
import { trafficLight, fuelSign } from '../city-models.js';
const w = createWorld();
const at = (o, u, v) => [o.x + u * Math.cos(o.turn) + v * Math.sin(o.turn), o.z - u * Math.sin(o.turn) + v * Math.cos(o.turn)];
const wallGap = (q, x, z) => { const dx = q.x1 - q.x0, dz = q.z1 - q.z0, t = Math.min(1, Math.max(0, ((x - q.x0) * dx + (z - q.z0) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - q.x0 - dx * t, z - q.z0 - dz * t) - q.r; };

test('car parks, gardens and yards keep off the roads', () => {
  const count = {}; for (const s of w.slabs) count[s.look] = (count[s.look] ?? 0) + 1; console.log(count, w.borders.length, w.props.length);
  assert.ok(count.tar > 60 && count.lawn > 60 && count.yard > 100 && count.drive > 300 && w.props.length > 150);
  const off = (x, z, room, what, y) => { const r = w.road(x, z, 2, y); assert.ok(!r || r.d > room, `${what} on a road at ${x}, ${z}`); };
  for (const s of w.slabs) for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) off(...at(s, u * s.hw, v * s.hd), -0.05, s.look);
  for (const b of w.borders) for (const [x, , z] of b.points) off(x, z, 0.3, b.kind);
  for (const o of [...w.props, ...w.containers, ...w.parked.map((p) => ({ ...p, turn: p.h }))]) for (const u of [-1, 1]) for (const v of [-1, 0, 1]) off(...at(o, u * o.hw, v * o.hd), 0, o.kind ?? 'a car or container', o.y); // the highway may pass above
});
test('every driveway is open: no fence, lamp or tree on it, and the kerb is low', () => {
  for (const s of w.slabs) if (s.edge !== undefined) {
    const e = w.edges[s.edge]; assert.ok(e.gaps.some((g) => g.side === s.side && g.from < s.s - s.hw && g.to > s.s + s.hw));
    for (let v = -s.hd + 0.6; v < s.hd + e.walk; v += 0.5) for (const u of [-0.8, 0.8]) { const [x, z] = at(s, u, v); for (const q of w.solids(x, z)) {
      if (q.car) continue; if (q.wall) assert.ok(wallGap(q, x, z) > 0.1, 'a fence across a driveway'); else if (!q.box) assert.ok(Math.hypot(q.x - x, q.z - z) > q.r, `something round on a driveway at ${x}, ${z}`);
    } }
  }
});
test('the home has neighbours, and nothing right across from its driveway', () => {
  const h = w.home, close = w.buildings.filter((b) => b.kind === 'house' && Math.hypot(b.x - h.x, b.z - h.z) < 150); assert.ok(close.length >= 8, `${close.length} houses`);
  const [x, z] = at({ x: h.start.x, z: h.start.z, turn: h.turn }, 0, 32); assert.ok(!w.borders.some((b) => b.points.some((p) => Math.hypot(p[0] - x, p[2] - z) < 20)) && !w.buildings.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + 8));
});
test('stone banks: a level floor above the water, closed by a wall, open for bridges', () => {
  let n = 0; for (const p of w.quays) {
    const x = (p.a[0] + p.b[0] + p.c[0] + p.d[0]) / 4, z = (p.a[2] + p.b[2] + p.c[2] + p.d[2]) / 4; if (p.under !== null) continue; n++;
    const r = w.road(x, z, 2, 9); assert.ok(!r || r.d > r.edge.walk); assert.ok(w.ground(x, z) > 2.2); assert.ok(Math.abs(p.a[1] - p.b[1]) < 0.5);
    const mx = (p.a[0] + p.b[0]) / 2, mz = (p.a[2] + p.b[2]) / 2; assert.ok(w.solids(mx, mz).some((q) => q.wall && wallGap(q, mx, mz) < 0.3), 'no wall at the water');
  }
  assert.ok(n > 500 && w.rails.some((r) => r.look === 'parapet') && w.pillars.some((p) => p.y < -1), 'bridges over water have railings and pillars');
});
test('signs lead to the next petrol station', () => {
  const routes = fuelRoutes(w), kinds = new Set(); assert.ok(w.fuelSigns.length > 100);
  for (const o of w.fuelSigns) {
    const e = w.edges[o.edge], way = o.lane & 1 ? -1 : 1, s = way > 0 ? o.at : e.len - o.at, c = w.along(e, s); kinds.add(e.kind + ' ' + o.way); assert.equal(o.lane >> 1, o.edge);
    assert.ok(Math.sin(o.turn) * c.tx * way + Math.cos(o.turn) * c.tz * way < -0.97, 'a sign that faces away'); assert.ok(((o.x - c.x) * -c.tz + (o.z - c.z) * c.tx) * way > e.half, 'not on the right side');
    // Drive on as the signs say, crossing by crossing, and count the metres
    let lane = o.lane, here = o.at, sum = 0, go = routes.from(lane, here), steps = 0; assert.equal(go.way, o.way);
    while (go.next >= 0) {
      const a = w.edges[lane >> 1], b = w.edges[go.next >> 1], node = lane & 1 ? a.a : a.b; assert.ok(steps++ < 40, 'a way without end'); assert.equal(go.next & 1 ? b.b : b.a, node, 'the next road does not start here'); assert.ok(!(b.oneway && go.next & 1), 'against a one way road');
      const p = w.along(a, lane & 1 ? 0 : a.len), q = w.along(b, go.next & 1 ? b.len : 0), k = lane & 1 ? -1 : 1, j = go.next & 1 ? -1 : 1, cross = (p.tx * q.tz - p.tz * q.tx) * k * j;
      if (go.way === 'left') assert.ok(cross < 0); if (go.way === 'right' && a.kind !== 'highway') assert.ok(cross > 0); if (a.kind === 'highway' && b.kind === 'ramp') assert.equal(go.way, 'right');
      sum += a.len - here; lane = go.next; here = 0; go = routes.from(lane, 0);
    }
    const last = w.edges[lane >> 1]; assert.ok(w.stations.some((t) => t.edge === last.id && Math.abs((lane & 1 ? last.len - t.s : t.s) - here - go.far) < 0.01), 'no station at the end'); assert.ok(Math.abs(sum + go.far - o.metres) < 0.5, `${sum + go.far} instead of ${o.metres}`);
    const said = parseFloat(o.label) * (o.label.endsWith('km') ? 1000 : 1); assert.ok(Math.abs(said - o.metres) <= Math.max(60, o.metres * 0.18), `${o.label} for ${o.metres}`); assert.equal(o.label, fuelLabel(o.metres));
  }
  for (const k of ['highway right', 'avenue left', 'avenue right', 'avenue up']) assert.ok(kinds.has(k), 'no sign: ' + k);
});
test('traffic lights shine to both sides, and the sign has its letters', () => {
  for (const level of [0, 1]) { const g = trafficLight(6, level).geometry, l = g.attributes.lamp.array, n = g.attributes.normal.array; for (const lamp of [1, 2, 3]) for (const side of [1, -1]) assert.ok(l.some((v, i) => v === lamp && n[i * 3 + 2] * side > 0.9), `lamp ${lamp} to ${side}`); }
  for (const way of ['up', 'left', 'right']) { const m = fuelSign('600 m', way, true); assert.equal(m.signs.index.count, 12); }
});
test('the shapes are whole, and the places are the same on every start', () => {
  const pen = { n: 0, glow: [], at(c, s) { assert.ok(c && c.isColor && s >= 0); }, v(...a) { assert.ok(a.every(Number.isFinite)); return this.n++; }, quad(...a) { assert.ok(a.every((i) => i < this.n)); }, face(...a) { for (const p of a.slice(0, 4)) assert.ok(p.every(Number.isFinite)); this.n += 4; } };
  for (const s of w.slabs) slab(pen, s, w.ground); for (const b of w.borders.slice(0, 300)) border(pen, b.kind, b.points[0], b.points[1], b.tint); for (const o of w.props) PROPS[o.kind](pen, o); for (const q of w.quays) quay(pen, q); parapet(pen, [0, 0, 1], [10, 0, 2]);
  const v = createWorld(); for (const name of ['slabs', 'borders', 'props', 'fuelSigns', 'containers', 'parked', 'lamps', 'quays']) assert.deepEqual(v[name], w[name], name);
});

/* ---------- outskirts.js: what lies around the downtown ---------- */
// Metres from a place to a solid thing at this height, a car's half width not taken off
const gap = (x, z, y) => {
  let least = 99; for (const o of w.solids(x, z)) {
    if ((o.y0 ?? -99) > y + 1.4 || (o.y1 ?? 99) < y + 0.1) continue; let d;
    if (o.wall) { const dx = o.x1 - o.x0, dz = o.z1 - o.z0, t = Math.min(1, Math.max(0, ((x - o.x0) * dx + (z - o.z0) * dz) / (dx * dx + dz * dz))); d = Math.hypot(x - o.x0 - dx * t, z - o.z0 - dz * t) - o.r; }
    else if (o.box) { const c = Math.cos(o.turn), q = Math.sin(o.turn), dx = x - o.x, dz = z - o.z; d = Math.hypot(Math.max(0, Math.abs(dx * c - dz * q) - o.hw), Math.max(0, Math.abs(dx * q + dz * c) - o.hd)); } else d = Math.hypot(x - o.x, z - o.z) - o.r;
    least = Math.min(least, d);
  } return least;
};
const kinds = w.props.reduce((all, o) => ({ ...all, [o.kind]: (all[o.kind] ?? 0) + 1 }), {});

test('there is something to look at: the coast, the country and the highway have their things', () => {
  const least = { tower: 8, volley: 10, beds: 40, kiosk: 60, rack: 8, tiki: 4, terrace: 20, pier: 15, pierhead: 1, goal: 12, hoop: 8, fountain: 3, salon: 2, works: 6, vines: 25, wheat: 15, lavender: 10, bale: 40, crossing: 4, letterbox: 200, hydrant: 150 };
  for (const [kind, n] of Object.entries(least)) assert.ok((kinds[kind] ?? 0) >= n, `${kind}: ${kinds[kind]}`);
  for (const kind of ['lighthouse', 'watertower', 'mast', 'wheel']) assert.ok(w.buildings.some((b) => b.kind === kind), 'no ' + kind); assert.ok(w.views.length >= 6 && w.borders.some((b) => b.kind === 'noise'));
  const h = w.home, close = (list, r) => list.filter((o) => Math.hypot(o.x - h.x, o.z - h.z) < r).length; assert.ok(close(w.views, 450) >= 1 && close(w.buildings.filter((b) => b.kind === 'lighthouse'), 300) === 1, 'near home');
});
test('fields, sports grounds and props keep off every road, over their whole size', () => {
  for (const o of w.props) for (let u = -1; u <= 1; u += 0.25) for (let v = -1; v <= 1; v += 0.25) { const [x, z] = at(o, u * o.hw, v * o.hd), r = w.road(x, z, 2); assert.ok(!r || r.d > 0, `${o.kind} on a road at ${x}, ${z}`); }
  for (const b of w.borders) if (b.kind === 'noise') for (const [x, , z] of b.points) { const r = w.road(x, z, 2); assert.ok(!r || r.d > 1.5, 'a noise wall too close'); }
});
test('foot bridges leave room for lorries', () => {
  for (const o of w.props) if (o.kind === 'crossing' && o.span) for (let v = 0; v <= o.span; v += 2) { const [x, z] = at(o, 0, v), r = w.road(x, z, 1); if (r && r.d < 0) assert.ok(o.y + o.deck - 0.45 - r.y > 5.2, `${o.y + o.deck - r.y} m`); }
});
test('the pier can be driven from the road to its end, and one can walk under it', () => {
  const j = w.pier, e = w.edges[j.edge], from = e.half + e.walk + 15 + 6; let y = null;
  for (let t = -from + 6; t < j.long + 3; t += 0.5) for (const u of [0, 2, -2]) { const [x, z] = at(j, u, -t), g = w.ground(x, z, y ?? undefined); if (u) { assert.ok(gap(x, z, g) > 1.2, `something in the way ${t} m from the start: ${gap(x, z, g)}`); continue; } if (y !== null) assert.ok(Math.abs(g - y) < 0.2, `a step of ${g - y} at ${t}`); y = g; }
  const [x, z] = at(j, 0, -j.long + 10); assert.ok(w.land(x, z) < -3 && w.ground(x, z) === j.deck && w.ground(x, z, 0) < -3); for (const s of [-1, 1]) { const [a, b] = at(j, s * 4.2, -j.long / 2); assert.ok(gap(a, b, j.deck) < 0.3, 'no railing'); }
});
test('viewpoints are flat and open to the road, and look at the sea', () => {
  for (const o of w.views) {
    const e = w.edges[o.edge]; for (let v = 0; v < o.hd + 4; v += 0.5) for (const u of [-7, 0, 7]) { const [x, z] = at(o, u, v); assert.ok(gap(x, z, o.y) > 1, 'the way in is blocked'); assert.ok(Math.abs(w.ground(x, z, o.y) - o.y) < 0.3); }
    const [x, z] = at(o, 0, -90); assert.ok(e.kind === 'country' && w.land(x, z) < o.y - 1, 'no view');
  }
});
test('nothing of this stands downtown, where the picture is full already', () => {
  const NEW = new Set(['vines', 'wheat', 'lavender', 'bale', 'goal', 'hoop', 'fountain', 'salon', 'works', 'swing', 'slide', 'terrace', 'crossing', 'tiki', 'letterbox']);
  for (const o of w.props) if (NEW.has(o.kind)) assert.notEqual(w.area(o.x, o.z), 'downtown', o.kind);
});
test('every shape is whole and light, and all is the same on every start', () => {
  let n = 0; const good = (p) => p.every(Number.isFinite), pen = { n: 0, glow: [], at(c, s) { assert.ok(c?.isColor && s >= 0); }, v(...a) { assert.ok(good(a)); return this.n++; }, quad() { n += 2; }, face(...a) { for (const p of a.slice(0, 4)) assert.ok(good(p)); n += 2; this.n += 4; } };
  for (const o of w.props) { n = 0; PROPS[o.kind](pen, o); assert.ok(n > 5 && n < 1100, `${o.kind}: ${n} triangles`); }
  for (const kind of ['mesh', 'noise']) { n = 0; border(pen, kind, [0, 0, 0], [4, 0, 1], 0.4); assert.ok(n < 60); }
  const v = createWorld(); for (const name of ['props', 'views', 'pier', 'rocks', 'billboards', 'umbrellas', 'borders', 'slabs', 'bushes']) assert.deepEqual(v[name], w[name], name);
});
