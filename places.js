// What fills the plots of the city: rows of neighbours, driveways and gardens, car parks and small parks downtown, yards in the
// harbour, stone banks along the water, and signs that lead to petrol. Pure data like world.js, which calls these functions with its
// own tools. Everything is placed only where fit() finds room, so nothing ends up on a road, on a driveway or in something else.
const { min, max, abs, floor, ceil, round, hypot, PI } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - floor(v); };
const slow = (e) => e.kind !== 'highway' && e.kind !== 'ramp';

/* ---------- More buildings ---------- */
const MOST = 1476; // all buildings together
export function infill(k) {
  const { edges, nodes, beside, toRoad, build, buildings, SIZES, area, uptown, home, rand, park, land, entrance } = k;
  const whole = (a, b) => floor(a + rand() * (b + 1 - a));
  // One row along one side of a road. what() gives kind, first and last size, room to the pavement, room to the next one
  const row = (e, hand, what, from = 0, to = e.len) => {
    for (let s = max(from, nodes[e.a].r + 5); s < min(to, e.len - nodes[e.b].r - 5);) {
      if (buildings.length >= MOST) return;
      const [kind, a, b, back, gap] = what(), id = whole(a, b), [w, d, floors] = SIZES[kind][id], c = beside(e, s + w / 2, (e.half + e.walk + back + d / 2) * hand);
      if (s + w > e.len - nodes[e.b].r - 3) { s += 6; continue; }
      if (kind === 'house' ? area(c.x, c.z) !== 'homes' : !uptown(c.x, c.z)) { s += 12; continue; }
      const o = build(kind, c.x, c.z, toRoad(c, hand), w, d, floors, area(c.x, c.z), id + (rand() < 0.5 ? 3 : 0)); if (!o) { s += 6; continue; }
      o.edge = e.id; s += w + gap;
      if (kind === 'house' && rand() < 0.5) { const q = beside(e, s - gap - w * 0.25, (e.half + e.walk + 3.4) * hand); if (back > 6 && !entrance(e, s, hand, 9)) park(q.x, q.z, land(q.x, q.z), toRoad(c, hand)); }
    }
  };
  for (const e of edges) if (slow(e) && e.x.some((x, i) => uptown(x, e.z[i]))) for (const hand of [-1, 1]) row(e, hand, () => { const r = rand(); return r < 0.3 ? ['office', 0, 1, 1.4, 4] : r < 0.75 ? ['block', 0, 5, 1.2, r < 0.42 ? 24 : 4] : ['shop', 0, 5, 1.1, 3]; });
  // Sheds behind the first row in the harbour
  for (let i = 0, n = 0; i < 260 && n < 18; i++) { const x = 790 + rand() * 840, z = 880 + rand() * 740; if (area(x, z) !== 'harbour') continue; const q = k.road(x, z, 3), c = q && k.along(q.edge, q.s), [w, d, f] = SIZES.warehouse[whole(0, 2)]; if (build('warehouse', x, z, c ? Math.atan2(-c.tz, c.tx) : 0.13, w, d, f, 'harbour', whole(0, 3))) n++; }
  const neighbour = () => ['house', 0, 7, [5, 6.8, 6.8, 9][whole(0, 3)], 8 + rand() * 7];
  { const e = edges[home.edge]; row(e, home.side, neighbour, home.s - 190, home.s + 190); row(e, -home.side, neighbour, home.s - 190, home.s - 36); row(e, -home.side, neighbour, home.s + 36, home.s + 190); } // nothing right across from the driveway
  const quiet = edges.filter((e) => e.kind === 'street' && e.area === 'homes' && e.len > 70), worth = (e) => hash(e.id, 3) - (hypot(e.x[e.n >> 1] + 333, e.z[e.n >> 1] + 715) < 260 ? 1 : 0);
  for (const e of quiet.sort((a, b) => worth(a) - worth(b))) for (const hand of [-1, 1]) row(e, hand, neighbour);
}

/* ---------- Tools for plots ---------- */
// o: a plot { x, z, turn, hw, hd }. gap: room to solid things. flat: how far the land may leave its middle plane
// Functions of their own, not closures: they are asked many thousand times
function free(k, x, z, gap, side, own, zone, cars) {
  if (k.clear(x, z) < 14) { const r = k.road(x, z, 1); if (r && r.d < r.edge.walk + (slow(r.edge) ? (r.edge.id === own ? -0.4 : side) : 5)) return false; }
  if ((!cars && k.room(x, z) < gap) || k.onPad(x, z, 1)) return false; // what fails most often comes first
  if (k.fromSea(x, z) < 16 || (x > 560 && x < 860 && z > 600 && k.water(x, z) < 17.5)) return false;
  return !zone || k.area(x, z) === zone;
}
export function fits(k, o, { gap = 0.9, side = 1.4, flat = 0.35, own = null, zone = null, cars = false, steep = 0.09 } = {}) {
  if (!cars && k.room(o.x, o.z) < min(o.hw, o.hd) * 0.7) return false; // something stands in the middle
  const { hw, hd } = o, nu = max(2, ceil(hw / 2.4)), nv = max(2, ceil(hd / 2.4)), c = Math.cos(o.turn), q = Math.sin(o.turn), uc = hw * c, uq = hw * q, vq = hd * q, vc = hd * c;
  if (!free(k, o.x, o.z, gap, side, own, zone, cars)) return false;
  for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) if (!free(k, o.x + i * uc + j * vq, o.z - i * uq + j * vc, gap, side, own, zone, cars)) return false;
  const y0 = k.land(o.x, o.z), a = (k.land(o.x + uc, o.z - uq) - k.land(o.x - uc, o.z + uq)) / 2, b = (k.land(o.x + vq, o.z + vc) - k.land(o.x - vq, o.z - vc)) / 2;
  if (abs(a) / hw > steep || abs(b) / hd > steep) return false;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = (i / nu - 0.5) * 2, v = (j / nv - 0.5) * 2, x = o.x + u * uc + v * vq, z = o.z - u * uq + v * vc; if (abs(k.land(x, z) - y0 - a * u - b * v) > flat || !free(k, x, z, gap, side, own, zone, cars)) return false; }
  return true;
}
const handOf = (k, e, s, x, z) => { const c = k.along(e, s); return (x - c.x) * -c.tz + (z - c.z) * c.tx > 0 ? 1 : -1; };
// A strip from the pavement to v0 of a plot, with a low kerb. Returns null when something is in the way
export function strip(k, o, u, v0, wide, look, reach = 16) {
  const p = k.spot(o, u, v0), r = k.road(p.x, p.z, 2); if (!r || !slow(r.edge)) return null;
  const e = r.edge, s = r.s, hand = handOf(k, e, s, p.x, p.z), c = k.along(e, s), long = r.d - e.walk; if (long > reach || long < 0.5) return null;
  if (s < k.nodes[e.a].r + 7 + wide || s > e.len - k.nodes[e.b].r - 7 - wide || k.entrance(e, s, hand, wide + 2) || e.bridge.some(([a, b]) => s > a - 5 && s < b + 5)) return null;
  if ((c.tz * hand) * Math.sin(o.turn) - (c.tx * hand) * Math.cos(o.turn) < 0.97) return null; // straight to the road only
  const q = { ...k.spot(o, u, v0 + long / 2), turn: o.turn, hw: wide, hd: long / 2, look, y: k.land(p.x, p.z), edge: e.id, s, side: hand };
  if (!fits(k, q, { gap: 0.25, own: e.id, flat: 0.6 })) return null;
  for (let v = 0; v < e.walk + 0.4; v += 0.8) for (const w of [-wide - 0.8, -wide, 0, wide, wide + 0.8]) { const m = k.spot(o, u + w, v0 + long + v); if (k.room(m.x, m.z) < 0.65) return null; }
  const m = k.spot(o, u, v0 + long + e.walk); for (const t of k.solids(m.x, m.z)) if (!t.box && !t.wall && hypot(t.x - m.x, t.z - m.z) < wide + 4 && abs((t.x - m.x) * c.tx + (t.z - m.z) * c.tz) < wide + 1) return null; // a lamp or a light
  return q;
}
export function open(k, q, more = 0.5) { k.slabs.push(q); k.claim(q); k.edges[q.edge].gaps.push({ side: q.side, from: q.s - q.hw - more, to: q.s + q.hw + more }); return q; }
function clearOf(k, x, z, free) {
  if ((x - k.gone.x) ** 2 + (z - k.gone.z) ** 2 < 729) return false; const r = k.clear(x, z) < 14 ? k.road(x, z, 1) : null;
  return !(r && r.d < r.edge.walk + 0.35) && k.room(x, z) > free && !k.taken(x, z, 0.35) && !k.onPad(x, z, 1.2) && k.fromSea(x, z) > 20;
}
// A low border along a straight line in the plot, in pieces, left out where there is no room
export function border(k, o, kind, [u0, v0], [u1, v1], { high = 1.1, thick = 0.25, holes = [], free = 0.5 } = {}) {
  const l = hypot(u1 - u0, v1 - v0), n = max(1, round(l / 4)); let list = [];
  const close = () => { if (list.length > 1) { k.borders.push({ kind, points: list, tint: hash(o.x, o.z) }); for (let i = 0; i < list.length - 1; i += 2) { const a = list[i], b = list[min(i + 2, list.length - 1)]; k.wall([a[0], a[2]], [b[0], b[2]], thick, min(a[1], b[1]) - 1, max(a[1], b[1]) + high).border = true; } } list = []; }; // short walls, so that each cell knows only its own
  for (let i = 0; i <= n; i++) {
    const u = mix(u0, u1, i / n), v = mix(v0, v1, i / n), p = k.spot(o, u, v), last = list.at(-1), y = k.land(p.x, p.z);
    const good = (x, z) => clearOf(k, x, z, free);
    const inHole = (t) => { const x = mix(u0, u1, t), y = mix(v0, v1, t); return holes.some(([a, b, r]) => hypot(a - x, b - y) < r); };
    if (!good(p.x, p.z) || inHole(i / n)) { close(); continue; }
    if (last && (!good((last[0] + p.x) / 2, (last[2] + p.z) / 2) || inHole((i - 0.5) / n))) close();
    list.push([p.x, y, p.z]);
  }
  close();
}

/* ---------- Homes ---------- */
export function gardens(k) {
  const { edges, buildings, rand, spot, land, props } = k, made = [];
  const back = (b) => { const f = spot(b, 0, b.hd), r = k.road(f.x, f.z, 2); return r && slow(r.edge) ? r.d - r.edge.walk : 99; };
  for (const b of buildings) if (b.kind === 'house' && b.edge >= 0) {
    const g = { b, back: back(b), drive: null, u: 0 }; if (g.back > 22) continue; made.push(g);
    const has = k.parked.filter((c) => abs(c.x - b.x) < 14 && abs(c.z - b.z) < 14).map((c) => { const dx = c.x - b.x, dz = c.z - b.z; return { u: dx * Math.cos(b.turn) - dz * Math.sin(b.turn), v: dx * Math.sin(b.turn) + dz * Math.cos(b.turn) }; }).find((c) => c.v > b.hd && abs(c.u) < b.hw + 1);
    // Under the car that stands there already, or beside the house, or in front of it
    const ways = has ? [[has.u, b.hd + 0.5]] : [[b.hw + 1.9, -b.hd * 0.3], [-b.hw - 1.9, -b.hd * 0.3], [b.hw - 1.8, b.hd + 0.3], [1.8 - b.hw, b.hd + 0.3]];
    if (!has && hash(b.x, b.z) < 0.5) ways.unshift(ways.splice(1, 1)[0]);
    for (const [u, v0] of ways) {
      if (has) { const p = spot(b, u, b.hd + g.back), r = k.road(p.x, p.z, 2); if (!r) break; const solid = { ...k, room: (x, z) => (hypot(x - spot(b, has.u, has.v).x, z - spot(b, has.u, has.v).z) < 3.4 ? 9 : k.room(x, z)) }; g.drive = strip(solid, b, u, v0, 1.5, 'drive'); }
      else g.drive = strip(k, b, u, v0, 1.5, 'drive', v0 < 0 ? 34 : 22);
      if (!g.drive) continue;
      g.u = u; open(k, g.drive); if (!has && rand() < 0.5) { const v = v0 < 0 ? 0.5 : b.hd + 3.2, p = spot(b, u, v); if (v < b.hd + g.back - 2.6) k.park(p.x, p.z, land(p.x, p.z) + 0.05, b.turn + (rand() < 0.5 ? 0 : PI)); }
      break;
    }
  }
  // Fences come after all driveways, so none can stand across one
  for (const { b, back: far, drive, u } of made) {
    const kind = ['hedge', 'hedge', 'boards', 'lowwall'][floor(hash(b.z, b.x) * 4)], w = b.hw + 5, v1 = b.hd + far - 0.7, v0 = -b.hd - 8 - 5 * hash(b.x, 1), hole = [];
    if (drive) hole.push([u, v1, 3.1]); const door = clamp(0, -b.hw, b.hw); hole.push([door, v1, 1.7]);
    const how = kind === 'hedge' ? { thick: 0.35, high: 1.2 } : kind === 'boards' ? { thick: 0.1, high: 1.1 } : { thick: 0.2, high: 0.7 };
    border(k, b, kind, [-w, v1], [w, v1], { ...how, holes: hole }); const rest = kind === 'lowwall' ? 'hedge' : kind, side = kind === 'lowwall' ? { thick: 0.35, high: 1.2 } : how;
    for (const s of [-1, 1]) border(k, b, rest, [s * w, v1 - 1], [s * w, v0], side); border(k, b, rest, [-w, v0], [w, v0], side);
    if (hash(b.x, 7) < 0.55) for (const s of hash(b.z, 5) < 0.5 ? [1, -1] : [-1, 1]) {
      const o = { ...spot(b, s * (w - 2.4), v0 + 2.2), turn: b.turn, hw: 1.4, hd: 1.1 }; if (!fits(k, o, { gap: 0.7 })) continue;
      const y = land(o.x, o.z); props.push({ ...o, y, kind: 'shed', look: floor(hash(b.x, 9) * 4) }); k.box(o, y - 1, y + 2.4); break;
    }
  }
}

/* ---------- Car parks, parks and squares downtown, yards in the harbour ---------- */
export function yards(k) {
  const { edges, nodes, rand, spot, land, slabs, props, containers } = k, whole = (a, b) => floor(a + rand() * (b + 1 - a));
  const lay = (o, look, lines = []) => { const s = { x: o.x, z: o.z, turn: o.turn, hw: o.hw, hd: o.hd, y: land(o.x, o.z), look, lines }; slabs.push(s); return s; };
  const place = (o, u, v, turn = 0) => ({ ...spot(o, u, v), turn: o.turn + turn });
  const lampAt = (o, u, v, turn = 0) => k.stand(k.lamps, place(o, u, v), o.turn + turn, 0.12, 8, { edge: -1 });
  const bench = (o, u, v, turn) => k.stand(k.benches, place(o, u, v), o.turn + turn, 0.55, 1);
  const prop = (o, kind, u, v, hw, hd, high, turn = 0) => { const p = { ...place(o, u, v, turn), hw, hd }; if ([-1, 0, 1].some((i) => { const q = spot(p, i * hw, 0); return k.room(q.x, q.z) < hd + 0.4; })) return null; p.y = land(p.x, p.z); props.push({ ...p, kind, look: whole(0, 7) }); k.box(p, p.y - 1, p.y + high); return p; };
  const holes = (o, gate) => (gate ? [[0, o.hd, gate]] : []);
  // Bays along both long sides, a lane between them. The front is open in the middle
  function carPark(o) {
    const n = floor((2 * o.hw - 2) / 2.7), x0 = -n * 1.35, lines = [], deep = 5, two = o.hd > 7.4;
    for (const s of two ? [-1, 1] : [-1]) for (let i = 0; i <= n; i++) { const u = x0 + i * 2.7; if (s > 0 && abs(u) < 3.6) continue; lines.push([u, s * (o.hd - 0.6), u, s * (o.hd - 0.6 - deep), 0.1]); }
    lay(o, 'tar', lines); const way = strip(k, o, 0, o.hd, 2.8, 'tar'); if (way) open(k, way, 0.8);
    for (const s of [-1, 1]) { border(k, o, 'lowwall', [s * o.hw, o.hd], [s * o.hw, -o.hd], { thick: 0.2, high: 0.7 }); if (s > 0 || o.hw > 12) lampAt(o, s * (o.hw - 0.75), 0, s * -PI / 2); }
    border(k, o, 'hedge', [-o.hw, -o.hd], [o.hw, -o.hd], { thick: 0.35, high: 1.2 }); border(k, o, 'lowwall', [-o.hw, o.hd], [o.hw, o.hd], { thick: 0.2, high: 0.7, holes: holes(o, 4.6) });
    for (const s of two ? [-1, 1] : [-1]) for (let i = 0; i < n; i++) { const u = x0 + (i + 0.5) * 2.7; if ((s > 0 && abs(u) < 4.8) || rand() > 0.56) continue; const p = spot(o, u, s * (o.hd - 3.1)); k.park(p.x, p.z, land(p.x, p.z) + 0.05, o.turn + (rand() < 0.8 ? (s > 0 ? PI : 0) : s > 0 ? 0 : PI)); }
  }
  function green(o) {
    lay(o, 'lawn'); const path = (hw, hd) => slabs.push({ x: o.x, z: o.z, turn: o.turn, hw, hd, y: land(o.x, o.z), look: 'path', lines: [], rise: 0.03 }); path(o.hw, 1.2); path(1.2, o.hd);
    const wall = { thick: 0.2, high: 0.7 }; for (const s of [-1, 1]) { border(k, o, 'lowwall', [-o.hw, s * o.hd], [o.hw, s * o.hd], { ...wall, holes: [[0, s * o.hd, 1.8]] }); border(k, o, 'lowwall', [s * o.hw, -o.hd], [s * o.hw, o.hd], { ...wall, holes: [[s * o.hw, 0, 1.8]] }); }
    for (const s of [-1, 1]) { bench(o, s * o.hw * 0.5, s * 1.9, s > 0 ? PI : 0); if (s > 0 || o.hw > 12) lampAt(o, s * 1.9, s * 1.9, PI / 2); }
    k.stand(k.bins, place(o, 1.8, -1.8), o.turn, 0.27, 1.1);
    for (const u of [-0.75, -0.35, 0.35, 0.75]) for (const v of [-0.65, 0.65]) { if (rand() < 0.45) continue; const p = spot(o, u * o.hw + rand() - 0.5, v * o.hd); if (k.room(p.x, p.z) > 1) k.plant(rand() < 0.25 ? 2 : 0, p.x, p.z, 0.7 + rand() * 0.35); }
  }
  function square(o) {
    slabs.push({ x: o.x, z: o.z, turn: o.turn, hw: o.hw, hd: o.hd, y: land(o.x, o.z), look: 'square', lines: [] });
    if (o.hw > 6) prop(o, 'kiosk', o.hw * 0.45 * (rand() < 0.5 ? 1 : -1), -o.hd * 0.2, 1.7, 1.3, 2.8);
    for (let u = -o.hw + 2.5; u <= o.hw - 2; u += 6.5) for (const s of [-1, 1]) { const p = spot(o, u, s * (o.hd - 1.3)); if (abs(u) > 3 && k.room(p.x, p.z) > 0.9) k.plant(hash(o.x, o.z) < 0.5 ? 2 : 0, p.x, p.z, 0.65 + rand() * 0.25); }
    for (let u = -o.hw + 4; u < o.hw - 2; u += 6.5) { prop(o, 'planter', u, o.hd * 0.35, 1.5, 0.5, 0.9); if (rand() < 0.6) bench(o, u, o.hd * 0.35 - 1.5, PI); }
    lampAt(o, 0, 0); k.stand(k.bins, place(o, 2, 0.5), o.turn, 0.27, 1.1);
  }
  // Containers in blocks with a lane for the lorries, or lorries side by side
  function stacks(o) {
    const lines = [], rows = []; for (let v = -o.hd + 1.8; v < o.hd - 1.2;) { rows.push(v); v += rows.length % 3 ? 2.75 : 9; }
    for (const s of [-1, 1]) lines.push([-o.hw + 0.4, s * (o.hd - 0.3), o.hw - 0.4, s * (o.hd - 0.3), 0.14]);
    for (let u = -o.hw + 6.8; u < o.hw - 6; u += 13.4) { lines.push([u - 6.7, -o.hd + 0.3, u - 6.7, o.hd - 0.3, 0.14]); const tall = whole(1, 3); for (const v of rows) { if (rand() < 0.25) continue; const c = { ...place(o, u, v), hw: 6.1, hd: 1.25, r: 6.3, high: max(1, tall - whole(0, 1)), look: whole(0, 5) }; if (k.room(c.x, c.z) < 1.3) continue; c.y = land(c.x, c.z) - 0.02; containers.push(c); k.box(c, c.y - 1, c.y + 2.6 * c.high); } }
    lay(o, 'yard', lines); lampAt(o, o.hw - 0.5, 0, -PI / 2);
  }
  function lorries(o) {
    const n = floor((2 * o.hw - 2) / 3.8), x0 = -n * 1.9, lines = []; for (let i = 0; i <= n; i++) lines.push([x0 + i * 3.8, -o.hd + 0.6, x0 + i * 3.8, -o.hd + 9.6, 0.14]); lines.push([-o.hw + 0.4, o.hd - 0.5, o.hw - 0.4, o.hd - 0.5, 0.14]);
    lay(o, 'yard', lines); const way = strip(k, o, 0, o.hd, 3.4, 'yard', 26); if (way) open(k, way, 0.8);
    for (let i = 0; i < n; i++) if (rand() < 0.72) { const p = spot(o, x0 + (i + 0.5) * 3.8, -o.hd + 5); k.park(p.x, p.z, land(p.x, p.z) + 0.05, o.turn + (rand() < 0.75 ? PI : 0), ['truck'], 1.25, 3.75); }
    lampAt(o, o.hw - 0.6, 0, -PI / 2);
  }
  const use = (o, make, options) => { if (!fits(k, o, options)) return false; make(o); k.claim(o); return true; };
  // First the plots beside the streets, then what is left behind the houses
  const LOTS = [[16, 8.5], [11, 8.5], [8, 6]], SPOTS = [[14, 9], [9, 7], [6, 5]], HARD = [[27, 15], [20, 15], [20, 8], [13.5, 8]];
  let n = 0;
  for (const e of edges) if (slow(e) && (e.area === 'downtown' || e.area === 'harbour')) for (const hand of [-1, 1]) for (let s = nodes[e.a].r + 14; s < e.len - nodes[e.b].r - 12; s += 9) {
    const town = e.area === 'downtown', type = hash(e.id * 3 + hand, round(s)), sizes = town ? (type < 0.55 ? LOTS : SPOTS) : HARD;
    for (const [hw, hd] of sizes) { const p = k.beside(e, s, (e.half + e.walk + (town ? 1.4 : 5) + hd) * hand), o = { x: p.x, z: p.z, turn: k.toRoad(p, hand), hw, hd }; if (use(o, town ? (type < 0.55 ? carPark : type < 0.8 ? green : square) : hd > 10 && type < 0.5 ? stacks : lorries, { zone: e.area })) { n++; s += 2 * hw - 6; break; } }
  }
  for (const [zone, x0, x1, z0, z1, step] of [['downtown', -640, 480, 250, 1240, 11], ['harbour', 770, 1650, 650, 1660, 13]]) for (let z = z0; z < z1; z += step) for (let x = x0; x < x1; x += step) {
    if (k.clear(x, z) < 9 || k.room(x, z) < (zone === 'harbour' ? 8 : 5) || k.area(x, z) !== zone || k.taken(x, z, 1)) continue;
    const town = zone === 'downtown', r = k.road(x, z, 3), c = r ? k.along(r.edge, r.s) : { tx: 0.9917, tz: 0.1288 }, turn = Math.atan2(-c.tz, c.tx), type = hash(x, z);
    if (!town && type > 0.62) continue; // open ground for turning
    for (const [hw, hd] of town ? (type < 0.35 ? LOTS : SPOTS) : HARD) if (use({ x, z, turn, hw, hd }, town ? (type < 0.35 ? carPark : type < 0.8 ? green : square) : type < 0.45 ? stacks : lorries, { zone })) break;
  }
}

/* ---------- Stone banks of the canal and along the harbour ---------- */
// The land falls into the water over some metres. A floor of stone at the height of the land covers that, with a wall down into the
// water. floor(x, z) is its height, or null. lines: pieces of about 4 m { a, b, c, d } with the water at a and b, the land at c and d.
export function bankFloor({ stream, rim, water, fromSea, quay, land, road, half }) {
  const lines = [], cells = new Map(), key = (x, z) => floor(x / 16) * 4096 + floor(z / 16);
  function run(points, inner, outer, kind) { // points: { at(d) => [x, z], ok }
    const level = points.map((p) => { const [x, z] = p.at(outer); return land(x, z); }); points.forEach((p, i) => { if (level[i] < 2.7) p.ok = false; }); // no bank where the beach begins
    for (let i = 0; i < points.length - 1; i++) {
      const p = points[i], q = points[i + 1]; if (!p.ok || !q.ok) continue;
      const calm = (j) => { let s = 0, m = 0; for (let g = -2; g <= 2; g++) if (points[j + g]?.ok) { s += level[j + g]; m++; } return max(2.4, s / m) + 0.12; }, y = [calm(i), calm(i + 1)];
      const pi = p.at(inner), qi = q.at(inner), po = p.at(outer), qo = q.at(outer), parts = max(1, round(hypot(qi[0] - pi[0], qi[1] - pi[1]) / 3)), between = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
      const at = Array.from({ length: parts + 1 }, (_, g) => { const t = g / parts, a = between(pi, qi, t), d = between(po, qo, t); return { a: [a[0], mix(y[0], y[1], t), a[1]], d: [d[0], land(d[0], d[1]) + 0.03, d[1]] }; });
      for (let g = 0; g < parts; g++) {
        let [m, n] = [at[g], at[g + 1]]; const tx = n.a[0] - m.a[0], tz = n.a[2] - m.a[2]; if (tz * (m.d[0] - m.a[0]) - tx * (m.d[2] - m.a[2]) < 0) [m, n] = [n, m];
        const piece = { a: m.a, b: n.a, c: n.d, d: m.d, kind, under: null, cap: (g === 0 && !points[i - 1]?.ok) || (g === parts - 1 && !points[i + 2]?.ok) };
        for (const o of [m, n]) for (const t of [0, 0.2, 0.4, 0.6, 0.8, 1]) { const x = mix(o.a[0], o.d[0], t), z = mix(o.a[2], o.d[2], t), r = road(x, z, 1, o.a[1] + 3); if (r && r.d < r.edge.walk + 0.95) piece.under = min(piece.under ?? 99, r.y - 1.2); }
        lines.push(piece); if (piece.under !== null) continue;
        const P = [piece.a, piece.b, piece.c, piece.d]; for (let u = floor(min(...P.map((v) => v[0])) / 16); u <= floor(max(...P.map((v) => v[0])) / 16); u++) for (let v = floor(min(...P.map((w) => w[2])) / 16); v <= floor(max(...P.map((w) => w[2])) / 16); v++) { const id = u * 4096 + v; (cells.get(id) ?? cells.set(id, []).get(id)).push(piece); }
      }
    }
  }
  { // round the canal: up its left side, round its end, down its right side
    const list = [], add = (x, z, nx, nz) => { const at = (d) => [x + nx * (half + d), z + nz * (half + d)]; list.push({ at, ok: fromSea(...at(6)) > 14 }); }, n = stream.n, e = n - 1;
    for (let i = 0; i < n; i++) add(stream.x[i], stream.z[i], -stream.tz[i], stream.tx[i]);
    for (let g = 1; g < 12; g++) { const a = (g / 12) * PI, c = Math.cos(a), s = Math.sin(a); add(stream.x[e], stream.z[e], -stream.tz[e] * c + stream.tx[e] * s, stream.tx[e] * c + stream.tz[e] * s); }
    for (let i = n - 1; i >= 0; i--) add(stream.x[i], stream.z[i], stream.tz[i], -stream.tx[i]);
    run(list, -4.5, 16, 'canal');
  }
  { // the coast where the harbour is
    const list = []; for (let i = 0; i < rim.n - 1; i++) {
      const x = rim.x[i], z = rim.z[i], s = fromSea(x - rim.tz[i] * 10, z + rim.tx[i] * 10) > fromSea(x + rim.tz[i] * 10, z - rim.tx[i] * 10) ? 1 : -1, nx = -rim.tz[i] * s, nz = rim.tx[i] * s;
      const at = (d) => { let t = d; for (let g = 0; g < 3; g++) t += d - fromSea(x + nx * t, z + nz * t); t = clamp(t, d - 14, d + 14); return [x + nx * t, z + nz * t]; };
      list.push({ at, ok: x < 1700 && quay(x, z) > 0.98 && (x > 900 || water(x, z) > 24) });
    }
    run(list, -9, 9, 'harbour');
  }
  const inside = (x, z, a, b, c) => { const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]), u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / det, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / det; return u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001 ? u * a[1] + v * b[1] + (1 - u - v) * c[1] : null; };
  const floorAt = (x, z) => { if (x < 560 || z < 600) return null; const list = cells.get(key(x, z)); if (list) for (const p of list) { const h = inside(x, z, p.a, p.b, p.c) ?? inside(x, z, p.a, p.c, p.d); if (h !== null) return h; } return null; };
  return { lines, floor: floorAt };
}
// Railings, benches, lamps and bollards along the water
export function banks(k) {
  let since = 0;
  for (const p of k.quays.lines) {
    if (p.under !== null) continue;
    const l = hypot(p.b[0] - p.a[0], p.b[2] - p.a[2]), wide = hypot(p.d[0] - p.a[0], p.d[2] - p.a[2]), nx = (p.d[0] - p.a[0]) / wide, nz = (p.d[2] - p.a[2]) / wide, turn = Math.atan2(-nx, -nz), at = (d) => ({ x: (p.a[0] + p.b[0]) / 2 + nx * d, z: (p.a[2] + p.b[2]) / 2 + nz * d }), before = floor(since / 9); since += l;
    k.wall([p.a[0] + nx * 0.25, p.a[2] + nz * 0.25], [p.b[0] + nx * 0.25, p.b[2] + nz * 0.25], 0.22, min(p.a[1], p.b[1]) - 1, max(p.a[1], p.b[1]) + 1);
    const g = floor(since / 9); if (g === before) continue;
    if (p.kind === 'harbour') { k.stand(k.bollards, at(1.1), 0, 0.11, 1); if (g % 4 === 0) k.stand(k.lamps, at(1.6), turn + PI, 0.12, 8, { edge: -1 }); }
    else if (g % 3 === 0) k.stand(k.lamps, at(1.4), turn + PI, 0.12, 8, { edge: -1 }); else if (g % 3 === 1) k.stand(k.benches, at(1.9), turn, 0.55, 1);
  }
}

/* ---------- Signs to the next petrol station ---------- */
export const FUEL_STEPS = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1200, 1500, 2000, 2500, 3000];
export const fuelLabel = (m) => { const v = FUEL_STEPS.reduce((a, b) => (abs(b - m) < abs(a - m) ? b : a)); return v < 1000 ? `${v} m` : `${v / 1000} km`; };
// Metres by road from the start of each lane to the next station, and how to go on. Lane 2 * id goes along the edge, 2 * id + 1 against it
export function fuelRoutes({ edges, nodes, stations }) {
  const m = edges.length * 2, far = new Float64Array(m).fill(Infinity), list = [], next = new Int32Array(m).fill(-1);
  const onward = (q) => { const e = edges[q >> 1], n = nodes[q & 1 ? e.a : e.b]; return n.edges.filter((id) => id !== e.id && !(edges[id].oneway && edges[id].b === n.id)).map((id) => (edges[id].a === n.id ? 2 * id : 2 * id + 1)).filter((o) => !(e.kind === 'highway' && edges[o >> 1].kind === 'highway' && (o & 1) !== (q & 1))); };
  const before = Array.from({ length: m }, () => []); for (let q = 0; q < m; q++) if (!(q & 1 && edges[q >> 1].oneway)) for (const o of onward(q)) before[o].push(q);
  const own = (q, s = 0) => { const e = edges[q >> 1]; let d = Infinity; for (const t of stations) if (t.edge === e.id) { const v = (q & 1 ? e.len - t.s : t.s) - s; if (v > 0) d = min(d, v); } return d; }; // a station further on in the same lane
  for (const t of stations) for (const q of [2 * t.edge, 2 * t.edge + 1]) { if (q & 1 && edges[t.edge].oneway) continue; far[q] = own(q); list.push(q); }
  for (let i = 0; i < list.length; i++) for (const p of before[list[i]]) { const d = far[list[i]] + edges[p >> 1].len; if (d < far[p] - 1e-6) { far[p] = d; list.push(p); } }
  for (let q = 0; q < m; q++) for (const o of onward(q)) if (next[q] < 0 || far[o] < far[next[q]]) next[q] = o;
  // From s metres along lane q: metres, the next lane (or -1 when it is in this one), and the arrow
  const from = (q, s) => {
    const e = edges[q >> 1], here = own(q, s); if (here < Infinity) return { far: here, next: -1, way: 'up' };
    const o = edges[next[q] >> 1], i = next[q] & 1 ? o.n - 1 : 0, k = next[q] & 1 ? -1 : 1, j = q & 1 ? 0 : e.n - 1, g = q & 1 ? -1 : 1, a = [e.tx[j] * g, e.tz[j] * g], b = [o.tx[i] * k, o.tz[i] * k], turn = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
    return { far: e.len - s + far[next[q]], next: next[q], way: e.kind === 'highway' ? (o.kind === 'ramp' ? 'right' : 'up') : abs(turn) < 0.55 ? 'up' : turn > 0 ? 'right' : 'left' };
  };
  return { from };
}
export function fuelSigns(k) {
  const { edges, nodes, beside, stand, entrance } = k, routes = fuelRoutes(k), out = [];
  for (const e of edges) for (const way of e.oneway ? [1] : [1, -1]) {
    const n = nodes[way > 0 ? e.b : e.a], fast = e.kind === 'highway'; if (e.kind === 'ramp' || n.edges.length < 3 || e.len < (fast ? 240 : 120) || (e.kind === 'street' && hash(e.id, way) < 0.5)) continue;
    for (const d of fast ? [150, 165, 135, 185] : [n.r + 38, n.r + 44, n.r + 32, n.r + 52, n.r + 26, n.r + 60]) {
      const s = way > 0 ? e.len - d : d; if (s < 20 || s > e.len - 20 || entrance(e, s, way)) continue;
      const q = way > 0 ? 2 * e.id : 2 * e.id + 1, go = routes.from(q, e.len - d); if (go.far > 3200 || go.far < 60) break;
      const p = beside(e, s, (e.half + (fast ? 1.15 : e.walk ? 0.95 : 2.2)) * way);
      if (stand(out, p, Math.atan2(-p.tx * way, -p.tz * way), 0.12, 3.6, { edge: e.id, lane: q, at: e.len - d, metres: go.far, label: fuelLabel(go.far), way: go.way, big: fast })) break;
    }
  }
  return out;
}
