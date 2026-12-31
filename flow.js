// The other cars. Each follows a lane, a curve through the crossing, then the next lane. No drawing in here.
// Cars look only at the car ahead in their lane and at the cars that asked to use the same crossing, never at all others.
import * as W from './world.js';
const { clamp, smooth } = W;
const far2 = (x, z) => Math.sqrt(x * x + z * z); // Math.hypot makes garbage
const empty = (list) => { while (list.length) list.pop(); }; // setting the length to 0 throws the memory away

export const CARS = 60;
// l, w, tall: size in metres. v: pace against the speed limit.
export const KINDS = {
  kei: { l: 3.4, w: 1.48, v: 0.96, tall: 1.65 }, sedan: { l: 4.8, w: 1.8, v: 1.02, tall: 1.45 }, hatch: { l: 4.2, w: 1.75, v: 1.02, tall: 1.5 }, suv: { l: 4.7, w: 1.85, v: 1.03, tall: 1.75 },
  taxi: { l: 4.7, w: 1.75, v: 1, tall: 1.5 }, van: { l: 4.9, w: 1.88, v: 0.96, tall: 2.1 }, pickup: { l: 5.2, w: 1.88, v: 1, tall: 1.8 },
  bus: { l: 10.5, w: 2.5, v: 0.86, tall: 3.1 }, truck: { l: 7.4, w: 2.4, v: 0.86, tall: 3.1 }, scooter: { l: 1.9, w: 0.75, v: 0.95, tall: 1.55 },
};
const MIX = { // which cars are common on which road
  street: ['kei', 'sedan', 'hatch', 'kei', 'taxi', 'suv', 'scooter', 'van', 'hatch', 'sedan', 'taxi', 'scooter'],
  avenue: ['sedan', 'taxi', 'hatch', 'kei', 'suv', 'bus', 'van', 'sedan', 'scooter', 'pickup', 'taxi', 'truck', 'hatch'],
  highway: ['sedan', 'suv', 'truck', 'van', 'hatch', 'sedan', 'pickup', 'bus', 'suv', 'truck', 'taxi'],
  country: ['pickup', 'kei', 'van', 'suv', 'sedan', 'hatch', 'truck', 'scooter'],
  harbour: ['truck', 'van', 'pickup', 'truck', 'sedan', 'kei'],
};
const LIMIT = { highway: 28, avenue: 16, coast: 24, street: 12, country: 17, ramp: 16 }; // m/s, for roads without a limit of their own
const CLASS = { highway: 4, avenue: 3, coast: 3, street: 2, country: 2, ramp: 1 }; // who goes first where there are no lights
const SPLIT = 1, MERGE = 2, CROSS = 3; // how two ways through a crossing touch
const REACH = 460, SIGHT = 380; // cars appear within REACH of the player, and beyond SIGHT when that is in front
const GAP = { highway: 58, avenue: 30, coast: 42, street: 24, country: 48, ramp: 80 }; // metres between cars in one lane of the player's own road
const EASY = 2.2, HARD = 10; // braking in m/s²
const PATIENCE = 5; // seconds a car waits for a gap before the others let it go

export function createFlow(world, rand = Math.random) {
  const { nodes, edges } = world, signalOf = world.signalOf ?? W.signalOf, laneAt = world.laneAt ?? W.laneAt;
  const flow = { cars: [], time: 0, on: true };
  const heights = !!edges[0]?.y; // roads that know their height save a look at the lie of the land for each car
  let count = 0, player = null;

  /* ---------- Lanes ---------- */
  const laneOf = (e, way, lane) => laneAt ? laneAt(e, way, lane) : e.oneway ? (lane - (e.lanes - 1) / 2) * 3.5 : e.lanes > 1 ? (e.median ?? 0) + 1.85 + lane * 3.5 : 2.1;
  const joints = nodes.map((node) => ({ node, done: false, trim: -1, conns: [], book: [], live: false }));
  const known = edges.map((e) => !!nodes[e.a] && !!nodes[e.b]);

  // Where lanes stop before the middle of a crossing. Beside a ramp that is where the ramp is clear of the highway,
  // so everything that joins or leaves happens inside the crossing.
  const gapTo = (p, list, id, most) => { // metres from a place to the middle of the nearest of these roads, looking at their first part
    let near = 1e9;
    for (const h of list) for (let k = 0, n = Math.min(h.n - 1, Math.ceil(most / h.step)); k < n; k++) {
      const i = h.a === id ? k : h.n - 2 - k, dx = h.x[i + 1] - h.x[i], dz = h.z[i + 1] - h.z[i], t = clamp(((p.x - h.x[i]) * dx + (p.z - h.z[i]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      near = Math.min(near, far2(p.x - h.x[i] - dx * t, p.z - h.z[i] - dz * t) - (h.kind === 'highway' ? 0 : h.half));
    }
    return near;
  };
  const trims = new Map();
  function trimOf(e, id) {
    const key = e.id * 2 + (e.a === id ? 0 : 1);
    if (!trims.has(key)) trims.set(key, findTrim(e, id));
    return trims.get(key);
  }
  flow.trim = trimOf; // metres from a crossing to the stop line of a road, for drawing
  function findTrim(e, id) {
    const j = joints[id], r = j.node.r;
    if (j.trim < 0) {
      j.trim = 0;
      const roads = j.node.edges.map((i) => edges[i]), high = roads.filter((q) => q.kind === 'highway');
      if (high.length) for (const ramp of roads) if (ramp.kind === 'ramp') {
        const wide = Math.abs(laneOf(high[0], 1, high[0].lanes - 1)) + 2.8; let s = 4;
        for (; s < Math.min(130, ramp.len * 0.45); s += 3) {
          if (gapTo(world.along(ramp, ramp.a === id ? s : ramp.len - s), high, id, 170) > wide) break;
        }
        j.trim = Math.max(j.trim, s);
      }
    }
    let s = Math.max(j.trim, r === undefined ? 11 + (e.lanes - 1) * 3 : Math.max(3, r + 1.5));
    if (r === undefined || j.trim) return s;
    // Roads that meet at a sharp angle: far enough back that nobody drives through the first car in the queue
    const o = Math.abs(laneOf(e, 1, e.lanes - 1)), q = { x: 0, z: 0 }, others = j.node.edges.map((i) => edges[i]).filter((k) => k !== e);
    for (const end = Math.min(s + 24, e.len * 0.4); s < end; s += 1.5) {
      const p = world.along(e, e.a === id ? s : e.len - s); let clear = true;
      for (const side of [-o, o]) { q.x = p.x - p.tz * side; q.z = p.z + p.tx * side; if (gapTo(q, others, id, 60) < 1.4) clear = false; }
      if (clear) break;
    }
    return s;
  }
  function measure(p, limit, wide, last = Infinity) { // lengths, and how fast each place can be driven
    const { x, z, n } = p; p.cum = new Float32Array(n); p.cap = new Float32Array(n);
    for (let i = 1; i < n; i++) p.cum[i] = p.cum[i - 1] + Math.max(1e-3, far2(x[i] - x[i - 1], z[i] - z[i - 1]));
    p.len = p.cum[n - 1]; p.cars = []; p.live = false;
    for (let i = n - 1; i >= 0; i--) {
      const a = Math.max(0, i - wide), b = Math.min(n - 1, i + wide); let v = limit;
      if (a < i && b > i) {
        const ux = x[i] - x[a], uz = z[i] - z[a], vx = x[b] - x[i], vz = z[b] - z[i], bend = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)) / ((p.cum[b] - p.cum[a]) / 2);
        v = Math.min(limit, Math.sqrt((p.turn ? 3.6 : 3) / Math.max(1e-5, bend)));
      }
      p.cap[i] = Math.max(2, Math.min(v, i === n - 1 ? last : Math.sqrt(p.cap[i + 1] ** 2 + 2 * 2 * (p.cum[i + 1] - p.cum[i]))));
    }
    return p;
  }
  const points = (n) => ({ n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n) });
  // All lanes of one road in one direction. They have the same number of points, so a car can move from one to the other.
  const ways = [];
  function wayOf(e, way) {
    const id = e.id * 2 + (way > 0 ? 1 : 0);
    if (ways[id]) return ways[id];
    const from = way > 0 ? e.a : e.b, to = way > 0 ? e.b : e.a;
    let t0 = trimOf(e, from), t1 = trimOf(e, to); const k = Math.min(1, (e.len * 0.8) / (t0 + t1)); t0 *= k; t1 *= k;
    const w = ways[id] = { edge: e, way, t0, use: e.len - t0 - t1, joint: joints[to], lanes: [], exits: [], light: 'green', seen: -1, through: false, limit: e.limit ?? LIMIT[e.kind] ?? 14 };
    const n = Math.max(2, Math.ceil(w.use / 2.5)) + 1;
    for (let lane = 0; lane < e.lanes; lane++) {
      const p = { ...points(n), turn: false, way: w, lane, o: laneOf(e, way, lane), next: null };
      for (let i = 0; i < n; i++) {
        const s = t0 + (w.use * i) / (n - 1), q = world.along(e, way > 0 ? s : e.len - s);
        p.x[i] = q.x - q.tz * p.o * way; p.z[i] = q.z + q.tx * p.o * way; p.y[i] = q.y ?? world.ground(p.x[i], p.z[i]);
      }
      const most = e.kind === 'highway' ? w.limit : Math.min(w.limit, Math.sqrt(2 * 2.5 * Math.max(4, w.use - 6))); // on a short road be ready to stop at its end
      w.lanes.push(measure(p, most, 3));
    }
    return w;
  }
  const at = { x: 0, y: 0, z: 0, dx: 0, dz: 0, slope: 0, i: 0 };
  function place(p, d, i) { // i is a guess, usually the last answer
    const c = p.cum, top = p.n - 2;
    i = clamp(i, 0, top);
    while (i < top && c[i + 1] <= d) i++;
    while (i > 0 && c[i] > d) i--;
    const l = c[i + 1] - c[i], t = (d - c[i]) / l, ex = p.x[i + 1] - p.x[i], ez = p.z[i + 1] - p.z[i], ey = p.y[i + 1] - p.y[i];
    at.i = i; at.x = p.x[i] + ex * t; at.y = p.y[i] + ey * t; at.z = p.z[i] + ez * t; at.dx = ex / l; at.dz = ez / l; at.slope = ey / l;
    return at;
  }

  /* ---------- Crossings: every way through, and which of them touch ---------- */
  function connect(from, to, side, joint) {
    const e = from.n - 1, f = place(from, from.len, e), ax = from.x[e], az = from.z[e], ay = from.y[e], adx = f.dx, adz = f.dz, g = place(to, 0, 0), bdx = g.dx, bdz = g.dz;
    const bx = to.x[0], bz = to.z[0], far = far2(bx - ax, bz - az), k = Math.max(far * 0.4, 2.5), n = clamp(Math.ceil(far / 2), 8, 60) + 1, p = { ...points(n), turn: true, from, next: to, side, joint, idx: joint.conns.length, foes: [], rel: [] };
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      p.x[i] = a * ax + b * (ax + adx * k) + c * (bx - bdx * k) + d * bx; p.z[i] = a * az + b * (az + adz * k) + c * (bz - bdz * k) + d * bz;
      const y = ay + (to.y[0] - ay) * t; p.y[i] = i && i < n - 1 ? world.ground(p.x[i], p.z[i], y + 0.4) : y;
    }
    const joins = from.way.edge.kind === 'ramp' && to.way.edge.kind === 'highway';
    p.blink = joins ? -1 : side; p.high = to.way.edge.kind === 'highway';
    measure(p, Math.max(from.way.limit, to.way.limit), Math.max(1, Math.round((n - 1) / 8)), to.cap[0]);
    p.slow = p.cap.reduce((a, b) => Math.min(a, b));
    joint.conns.push(p);
    return p;
  }
  const angle = (a, b) => { const p = place(a, a.len, a.n), dx = p.dx, dz = p.dz, q = place(b, 0, 0); return Math.atan2(-dz * q.dx + dx * q.dz, dx * q.dx + dz * q.dz); }; // positive is to the right
  function prepare(j) {
    if (j.done) return;
    j.done = true;
    const ins = [], outs = [], id = joints.indexOf(j);
    for (const i of j.node.edges) {
      const e = edges[i];
      if (e.b === id) { ins.push(wayOf(e, 1)); if (!e.oneway) outs.push(wayOf(e, -1)); }
      if (e.a === id) { outs.push(wayOf(e, 1)); if (!e.oneway) ins.push(wayOf(e, -1)); }
    }
    for (const a of ins) {
      let list = outs.map((to) => ({ to, turn: angle(a.lanes[0], to.lanes[0]), side: 0, conns: [], weight: 1, cost: 0 })), other = list.filter((q) => q.to.edge !== a.edge);
      if (other.length) list = other;
      const fast = (q) => a.edge.kind === 'highway' || q.to.edge.kind === 'highway';
      for (const most of [1.25, 2.6]) { other = list.filter((q) => Math.abs(q.turn) < (fast(q) ? most : 2.6)); if (other.length) { list = other; break; } }
      let main = null; // the way straight on: the same kind of road, or the one that bends least
      for (const q of list) if (Math.abs(q.turn) < 0.6) { q.cost = Math.abs(q.turn) + (q.to.edge.kind === a.edge.kind ? 0 : 1); if (!main || q.cost < main.cost) main = q; }
      const m = a.lanes.length;
      for (const q of list) {
        const out = q.to.lanes, k = out.length;
        q.side = q === main ? 0 : q.turn > (main && Math.abs(q.turn) < 0.6 ? main.turn : 0) ? 1 : -1;
        if (q.side > 0) q.conns[m - 1] = connect(a.lanes[m - 1], out[k - 1], 1, j);
        else if (q.side < 0) q.conns[0] = connect(a.lanes[0], out[0], -1, j);
        else for (let i = 0; i < Math.min(m, k); i++) q.conns[i] = connect(a.lanes[i], out[i + Math.max(0, k - m)], 0, j);
        q.weight = q.side === 0 ? 3 : q.to.edge.kind === 'ramp' ? 0.8 : q.side > 0 ? 1.4 : 1;
      }
      for (let i = 0; i < m; i++) if (list.length && !list.some((q) => q.conns[i])) { const q = main ?? list[0], out = q.to.lanes; q.conns[i] = connect(a.lanes[i], out[Math.min(i, out.length - 1)], q.side, j); }
      a.exits = list; a.through = !!main;
    }
    const rank = (p) => (j.node.signal ? 0 : (CLASS[p.from.way.edge.kind] ?? 2) * 4 + (p.from.way.through ? 2 : 0)) + (p.side < 0 ? 0 : 1);
    for (const a of j.conns) for (const b of j.conns) {
      if (b.idx <= a.idx) continue;
      const kind = a.from === b.from ? SPLIT : a.next === b.next ? MERGE : CROSS;
      let a0 = 1e9, a1 = -1, b0 = 1e9, b1 = -1;
      for (let i = 0; i < a.n; i++) for (let k = 0; k < b.n; k++) if ((a.x[i] - b.x[k]) ** 2 + (a.z[i] - b.z[k]) ** 2 < 6.8) {
        a0 = Math.min(a0, a.cum[i]); a1 = Math.max(a1, a.cum[i]); b0 = Math.min(b0, b.cum[k]); b1 = Math.max(b1, b.cum[k]);
      }
      if (a1 < 0) continue;
      const d = Math.sign(rank(b) - rank(a)), f = { c: b, kind, a0, a1, b0, b1, first: d }, g = { c: a, kind, a0: b0, a1: b1, b0: a0, b1: a1, first: -d }; // first: 1 when the other one goes first
      a.foes.push(f); a.rel[b.idx] = f; b.foes.push(g); b.rel[a.idx] = g;
    }
  }
  const busy = []; // crossings that somebody asked to use
  function reserve(c, p) { c.booked = p; const j = p.joint; if (!j.live) { j.live = true; busy.push(j); } j.book.push(c); }
  function release(c) { if (!c.booked) return; const b = c.booked.joint.book, i = b.indexOf(c); if (i >= 0) b.splice(i, 1); c.booked = null; }

  /* ---------- Cars come and go ---------- */
  const sx = [], sz = [], se = [], ss = [], stx = [], stz = []; // a place every 40 m along all roads
  for (const e of edges) if (known[e.id]) for (let s = 20; s < e.len; s += 40) { const p = world.along(e, s); sx.push(p.x); sz.push(p.z); stx.push(p.tx); stz.push(p.tz); se.push(e.id); ss.push(s); }
  // How much a place matters: the road of the player first, then roads in view, then the ones behind buildings.
  const OWN = 0, SEEN = 1, UNSEEN = 2, near = [0, 1, 2].map(() => new Int32Array(sx.length)), many = [0, 0, 0], rank = new Uint8Array(edges.length).fill(UNSEEN), own = [];
  let want = 0, look = 0, behind = 0, quick = false;
  function follows(e, dir, far) { // marks the road straight on from here, in both directions of traffic
    for (let k = 0; k < 12 && far > 0; k++) {
      const n = nodes[dir > 0 ? e.b : e.a], i = dir > 0 ? e.n - 1 : 0, tx = e.tx[i] * dir, tz = e.tz[i] * dir; let best = null, most = -0.2, way = 1;
      for (const id of n.edges) {
        const q = edges[id], w = q.a === n.id ? 1 : -1, j = w > 0 ? 0 : q.n - 1, c = (q.tx[j] * tx + q.tz[j] * tz) * w - (q.kind === e.kind ? 0 : 0.6);
        if (q !== e && c > most && !(q.oneway && w < 0)) { best = q; most = c; way = w; }
      }
      if (!best) return;
      e = best; dir = way; far -= e.len; mark(e);
    }
  }
  function mark(e) { if (rank[e.id] === OWN) return; rank[e.id] = OWN; own.push(e.id); }
  function survey() { // which of these places are around the player, and how many cars fit there
    many.fill(0);
    for (const id of own) rank[id] = UNSEEN; empty(own);
    let metres = 0; behind = 0;
    const here = world.road?.(player.x, player.z, 1, player.y);
    if (here && here.d < 12 && known[here.edge.id]) {
      const e = here.edge, p = world.along(e, here.s), dir = -Math.sin(player.h) * p.tx - Math.cos(player.h) * p.tz > 0 ? 1 : -1;
      mark(e); follows(e, dir, REACH); follows(e, -dir, 260); quick = player.speed > (e.limit ?? LIMIT[e.kind] ?? 14) * 0.95;
    }
    walls(true);
    for (let i = 0; i < sx.length; i++) {
      if (Math.abs(sx[i] - player.x) > REACH) continue;
      const dx = sx[i] - player.x, dz = sz[i] - player.z, d = dx * dx + dz * dz;
      if (d > REACH * REACH) continue;
      const e = edges[se[i]]; metres += 40 * e.lanes * (e.oneway ? 1 : 2);
      const k = rank[e.id] === OWN ? OWN : d < SIGHT * SIGHT && !(around_.length && behindWall(sx[i], sz[i], player.x, player.z, player.y + 6)) ? SEEN : UNSEEN; near[k][many[k]++] = i;
    }
    want = Math.min(CARS, Math.round(metres / 48));
    // With all cars in use, those on hidden side roads make room for new ones on the player's own road
    let spare = flow.cars.length > CARS - 6 ? 3 : 0;
    for (const c of flow.cars) {
      const far = far2(c.x - player.x, c.z - player.z); if (back(c.x, c.z)) behind++;
      if (spare && !c.loose && far > 170 && !c.path.turn && rank[c.path.way.edge.id] !== OWN && hidden(c.x, c.z, far, c.y)) { c.dead = true; spare--; }
    }
  }
  /* What stands between the player and a place. Only high buildings count, and a little less than their real size. */
  const tall = (world.buildings ?? []).filter((b) => b.y1 !== undefined && b.y1 - b.y > 7 && b.hw > 4 && b.hd > 4 && !['crane', 'tank', 'barn'].includes(b.kind)).map((b) => ({ x: b.x, z: b.z, r: Math.hypot(b.hw, b.hd), c: Math.cos(b.turn), s: Math.sin(b.turn), hw: b.hw - 1.5, hd: b.hd - 1.5, top: b.y1 })), around_ = [];
  let wallX = 1e9, wallZ = 1e9;
  function walls(all) { if (!all && far2(player.x - wallX, player.z - wallZ) < 60) return; wallX = player.x; wallZ = player.z; empty(around_); for (const b of tall) if (far2(b.x - player.x, b.z - player.z) < SIGHT + 40) around_.push(b); }
  function behindWall(x, z, ex, ez, top, wide = 0) { // wide: one and the same building hides this many metres to each side as well
    if (wide) { for (const b of around_) if (crosses(b, x, z, ex, ez, top)) { const l = far2(x - ex, z - ez) || 1, ox = (-(z - ez) / l) * wide, oz = ((x - ex) / l) * wide; if (crosses(b, x + ox, z + oz, ex, ez, top) && crosses(b, x - ox, z - oz, ex, ez, top)) return true; } return false; }
    for (const b of around_) if (crosses(b, x, z, ex, ez, top)) return true;
    return false;
  }
  function crosses(b, x, z, ex, ez, top) {
    const dx = x - ex, dz = z - ez, l = dx * dx + dz * dz;
    {
      const bx = b.x - ex, bz = b.z - ez, t = (bx * dx + bz * dz) / l;
      if (b.top < top || t < 0 || t > 1 || (bx - dx * t) ** 2 + (bz - dz * t) ** 2 > b.r * b.r) return false;
      const px = -bx * b.c + bz * b.s, pz = -bx * b.s - bz * b.c, qx = dx * b.c - dz * b.s, qz = dx * b.s + dz * b.c; let from = 0, to = 1; // the line of sight in the frame of the building
      if (Math.abs(qx) > 1e-6) { const a = (-b.hw - px) / qx, c = (b.hw - px) / qx; from = Math.max(from, Math.min(a, c)); to = Math.min(to, Math.max(a, c)); } else if (Math.abs(px) > b.hw) return false;
      if (Math.abs(qz) > 1e-6) { const a = (-b.hd - pz) / qz, c = (b.hd - pz) / qz; from = Math.max(from, Math.min(a, c)); to = Math.min(to, Math.max(a, c)); } else if (Math.abs(pz) > b.hd) return false;
      return from < to;
    }
  }
  // The whole car is behind walls, for the player and for the camera behind the player
  function covered(x, z, y = player.y) {
    const fx = -Math.sin(player.h), fz = -Math.cos(player.h), top = Math.max(player.y, y) + 6; walls(false);
    for (let k = 0; k < 10; k += 9) { const ex = player.x - fx * k, ez = player.z - fz * k; if (!behindWall(x, z, ex, ez, top, 6)) return false; }
    return true;
  }
  const back = (x, z) => { const dx = x - player.x, dz = z - player.z; return -dx * Math.sin(player.h) - dz * Math.cos(player.h) < 0.3 * far2(dx, dz); }; // more than 72 degrees off the view
  const hidden = (x, z, far, y) => far > (back(x, z) ? 125 : SIGHT) || (far > 90 && covered(x, z, y));
  function pickKind(e, x, z) {
    const list = world.area?.(x, z) === 'harbour' && e.kind !== 'highway' ? MIX.harbour : MIX[e.kind === 'coast' ? 'avenue' : e.kind === 'ramp' ? 'highway' : e.kind] ?? MIX.street;
    return list[Math.floor(rand() * list.length)];
  }
  const between = (e, k) => (k === OWN ? (GAP[e.kind] ?? 70) : k === SEEN ? 64 : 110) / (1 - 0.34 * clamp(player.night ?? 0, 0, 1)); // metres from car to car in one lane
  function crowd(now) {
    if (now) { for (const [k, tries] of [[OWN, 900], [SEEN, 700], [UNSEEN, 2500]]) for (let i = 0; i < tries && flow.cars.length < want; i++) add(k, true); for (let i = 0; i < 2000 && flow.cars.length < want; i++) add(i & 1 ? SEEN : UNSEEN, true, 0.4); return; }
    for (let i = 0; i < 4 && flow.cars.length < want; i++) if (add(i < 3 ? OWN : rand() < 0.5 ? SEEN : UNSEEN, false)) return;
  }
  function add(k, now, dense = 1) { // true when it did some work
    if (!many[k]) return false;
    {
      const i = near[k][Math.floor(rand() * many[k])], far = far2(sx[i] - player.x, sz[i] - player.z), rear = back(sx[i], sz[i]);
      if (now ? far < 45 || (rear && far > 270) : far < 110 || (rear ? far < 145 || far > 260 || behind > (quick ? 5 : 13) : far < SIGHT + 20 && k === OWN)) return false;
      const e = edges[se[i]], way = e.oneway || rand() < 0.5 ? 1 : -1;
      if (!now && rear && ((player.x - sx[i]) * stx[i] + (player.z - sz[i]) * stz[i]) * way < 0) return false; // behind the player only those that come closer
      const w = wayOf(e, way);
      if (!w.joint.done) { prepare(w.joint); if (!now) return true; }
      const s = ss[i] + rand() * 40 - 20, p = w.lanes[Math.floor(rand() * w.lanes.length)], d = clamp(((w.way > 0 ? s : e.len - s) - w.t0) / w.use, 0, 1) * p.len, type = pickKind(e, sx[i], sz[i]), k_ = KINDS[type];
      const q = place(p, d, Math.floor((d / p.len) * p.n)), left = p.len - d, v = Math.min(p.cap[q.i] * 0.85, Math.sqrt(4 * Math.max(0, left - 14))), dist = far2(q.x - player.x, q.z - player.z);
      if (d < 8 + v * 0.8 || left < 20 || dist < 38 || (!now && !hidden(q.x, q.z, dist - 8, q.y))) return false;
      const room = Math.max(14 + v * 1.3, between(e, k) * dense * (0.6 + 0.8 * rand()));
      const cars = flow.cars;
      for (let n = 0; n < cars.length; n++) {
        const c = cars[n];
        if (c.path === p || c.was === p ? Math.abs((c.path === p ? c.d : c.wd) - d) < room : Math.abs(c.x - q.x) + Math.abs(c.z - q.z) < (c.path.way === w ? 17 : 9) && Math.abs(c.y - q.y) < 3) return false;
      }
      const heavy = type === 'bus' || type === 'truck', calm = 0.92 + rand() * 0.16;
      flow.cars.push({
        id: count++, type, l: k_.l, w: k_.w, x: q.x, y: q.y, z: q.z, h: Math.atan2(-q.dx, -q.dz), pitch: Math.atan(q.slope), v, braking: false, blink: 0, loose: 0, vx: q.dx * v, vz: q.dz * v, spin: 0, near: 99, dead: false,
        path: p, d, i: q.i, was: null, wd: 0, shift: 0, aside: 0, off: 0, side: 0, dodge: 0, past: null, block: null, ease: 0, want: -1, wantFor: 0, think: rand(), exit: null, turn: null, booked: null, hold: false,
        pace: k_.v * calm, pull: (heavy ? 1.1 : type === 'scooter' ? 2.3 : 1.7) * calm, space: heavy ? 1.5 : 1.15, heavy, lag: 0.25 + rand() * 0.5, go: 0, wait: 0, still: 0, stall: 0, stuck: 0, a: 0, gap: 999, lead: 0, v0: v,
      });
      return true;
    }
  }
  flow.clear = () => { for (const c of flow.cars) c.dead = true; flow.cars = []; };
  // Everything around the player at once, used at the start when nothing is on the screen yet
  flow.fill = (p) => { player = p; if (!flow.on) return; survey(); crowd(true); };

  /* ---------- Speed: keep a distance, stop at a line ---------- */
  function follow(c, gap, vl) {
    const room = 2 + Math.max(0, c.v * c.space + (c.v * (c.v - vl)) / (2 * Math.sqrt(c.pull * EASY))), a = c.pull * (1 - (room / Math.max(gap, 0.4)) ** 2);
    if (a < c.a) c.a = a;
  }
  function stopAt(c, room) {
    const left = Math.max(0, room - 0.5), v = Math.sqrt(2 * EASY * left);
    c.a = Math.min(c.a, c.v > v ? -Math.max(EASY, (c.v * c.v) / (2 * Math.max(left, 0.15))) : (v - c.v) * 2.5);
  }
  function lead(c, gap, q) { if (gap < c.gap) { c.gap = gap; c.lead = q.v; } follow(c, gap, q.v); }
  const spotOn = (c, p) => (c.path === p ? c.d : c.wd);
  const spotIn = (c, p) => (c.path === p ? c.d : c.path === p.next ? p.len + c.d : c.d - p.from.len); // metres from the start of the way through the crossing, negative before it
  const travel = (d, v, a) => (d <= 0 ? 0 : (Math.sqrt(v * v + 2 * a * d) - v) / a); // seconds for d metres when speeding up

  // The same for d metres into a crossing, where a bend may be slower than the road before it
  function through(c, p, d) {
    const here = spotIn(c, p), slow = p.slow * c.pace, all = d - here;
    return here < 0 && c.v > slow ? (-2 * here) / (c.v + slow) + d / slow : Math.max(travel(all, c.v, c.pull * 0.85), all / Math.max(slow, c.v));
  }

  /* ---------- Crossings: a car asks before it enters ---------- */
  let turnNow = 0;
  function light(w) {
    const node = w.joint.node;
    if (!node.signal || !signalOf) return 'green';
    if (w.seen !== turnNow) { w.seen = turnNow; w.light = signalOf(node, w.edge.id, flow.time); }
    return w.light;
  }
  const mustStop = (c, w, room) => { const l = light(w); return l === 'red' ? room > (c.v * c.v) / 18 - 0.3 : l === 'yellow' ? room > (c.v * c.v) / 8 : false; };
  /* A wreck or the parked player on a way through the crossing. p.shut: it stands in the way. p.round: metres to the side that lead past everything, 0 when nothing does. */
  const spans = []; let spanN = 0;
  function span(from, to) { const s = spans[spanN] ??= { from: 0, to: 0 }; s.from = from; s.to = to; spanN++; }
  function freeSide(left, right) { // the smallest step to the side that is clear of all spans, 0 when there is none
    let best = 0;
    for (let i = 0; i < spanN; i++) for (let k = 0; k < 2; k++) {
      const v = k ? spans[i].to + 0.05 : spans[i].from - 0.05; if (v < -left || v > right || (best && Math.abs(v) >= Math.abs(best))) continue;
      let ok = true; for (let n = 0; n < spanN; n++) if (v > spans[n].from && v < spans[n].to) { ok = false; break; }
      if (ok) best = v;
    }
    return best;
  }
  const parked = (o) => Math.abs(o.vx) + Math.abs(o.vz) < 0.7 && (o === you || o.loose);
  function clearWay(p) {
    if (p.looked > flow.time) return;
    p.looked = flow.time + 0.5; p.shut = false; p.round = 0; p.last = null; spanN = 0; let end = -1;
    for (let n_ = 0, l_ = blocks; n_ < l_.length; n_++) { const o = l_[n_];
      if (!parked(o) || far2(o.x - p.x[0], o.z - p.z[0]) > p.len + 8) continue;
      let best = 1e9, i = 0; for (let k = 0; k < p.n; k++) { const dx = p.x[k] - o.x, dz = p.z[k] - o.z, d = dx * dx + dz * dz; if (d < best && Math.abs(p.y[k] - o.y) < 3) { best = d; i = k; } }
      if (best > 64) continue;
      i = Math.min(i, p.n - 2); const l = p.cum[i + 1] - p.cum[i], tx = (p.x[i + 1] - p.x[i]) / l, tz = (p.z[i + 1] - p.z[i]) / l, a = -(o.x - p.x[i]) * tz + (o.z - p.z[i]) * tx;
      const f = Math.abs(-Math.sin(o.h) * tx - Math.cos(o.h) * tz), r = Math.sqrt(Math.max(0, 1 - f * f)), need = (o.w * f + o.l * r) / 2 + 1.35;
      span(a - need, a + need); if (Math.abs(a) < need) p.shut = true; if (p.cum[i] > end) { end = p.cum[i]; p.last = o; }
    }
    if (p.shut) p.round = freeSide(6, 6);
  }
  // False: wait. Otherwise the car goes another way, or starts to go round
  function pastWreck(c, p) {
    clearWay(p); if (!p.shut || c.past) return true;
    for (const q of c.exit ? p.from.way.exits : []) { const o = q.conns[c.path.lane]; if (!o || o === p || (c.heavy && q.to.edge.lanes === 1)) continue; clearWay(o); if (!o.shut) { c.exit = q; c.turn = o; return false; } }
    if (!p.round) return false;
    c.past = p.last; c.dodge = p.round; return true;
  }
  function may(c, p, room) {
    c.hold = false;
    if (mustStop(c, p.from.way, room)) return false;
    if (blocks.length > 1 || player.speed < 1) if (!pastWreck(c, p)) return false;
    // Never stop inside a crossing: there has to be a place behind it
    const j = p.joint, next = p.next.cars, last = next[next.length - 1]; let space = last ? spotOn(last, p.next) - last.l / 2 + (last.v > 3 ? last.v * 3 : 0) : 60;
    if (j.book.length) for (const q of j.book) if (q !== c && q.booked.next === p.next && q.path !== p.next && q.v < 6) space -= q.l + 2.5;
    if (space < c.l + 1.5 && !(p.high && p.len > 40)) { c.hold = true; return false; }
    const urgent = c.wait > PATIENCE, here = spotIn(c, p);
    for (let n_ = 0, l_ = j.book; n_ < l_.length; n_++) { const q = l_[n_];
      const f = q === c ? null : p.rel[q.booked.idx];
      if (!f || f.kind === SPLIT) continue;
      const there = spotIn(q, q.booked);
      if (f.kind === CROSS) {
        if (there - q.l / 2 > f.b1 + 0.5) continue;
        if (there < 0 && through(c, p, f.a1 + c.l) + 1 < (f.b0 - there - q.l / 2) / Math.max(q.v, 5)) continue;
        return false;
      }
      const mine = through(c, p, f.a0), his = (f.b0 - there) / Math.max(q.v, 4);
      if (his < mine - 0.9 || (f.b0 - there < f.a0 - here - (q.l + c.l) / 2 - 2 && q.v > c.v - 1)) continue;
      if (his > mine + 2 + Math.max(0, q.v - c.v) * 0.12 || (f.first < 0 && his > mine + 1)) continue;
      return false;
    }
    for (let n_ = 0, l_ = p.foes; n_ < l_.length; n_++) { const f = l_[n_];
      if (f.kind === SPLIT) continue;
      if (f.first < 0) { // somebody has waited long enough to turn: let them go when stopping is easy
        const q = f.c.from.cars[0];
        if (q && q.path === f.c.from && !q.booked && !q.hold && q.turn === f.c && q.wait > PATIENCE && q.wait > c.wait && room > (c.v * c.v) / 6 && light(q.path.way) === 'green') return false;
        continue;
      }
      const lane = f.c.from, l = light(lane.way);
      if (l === 'red') continue;
      for (let n_ = 0, l_ = lane.cars; n_ < l_.length; n_++) { const q = l_[n_];
        if (q.path !== lane || q.booked) continue;
        const left = lane.len - q.d; if (left > 260) break;
        if (q.turn !== f.c || q.hold) continue;
        if (l === 'yellow' && left - q.l / 2 > (q.v * q.v) / 8) break;
        if (f.first === 0) { if (left - q.l / 2 < 4 && q.v < 1 && (q.wait > c.wait || (q.wait === c.wait && q.id < c.id))) return false; break; }
        const his = travel(left + f.b0 - q.l / 2, q.v, q.v < q.v0 * 0.8 ? q.pull : 0.3);
        const mine = through(c, p, f.kind === MERGE ? f.a0 : f.a1 + c.l / 2);
        if (his > mine + (f.kind === MERGE ? 1.6 : 1) || (f.kind === MERGE && his < mine - 1.3)) continue;
        if (urgent && (q.v < 1 || left > (q.v * q.v) / 6 + 6)) continue; // nobody waits for ever: the others slow down a little
        return false;
      }
    }
    // The player comes across fast: let them go
    if (!p.high && player.speed > 4) {
      const n = j.node, dx = n.x - player.x, dz = n.z - player.z, far = far2(dx, dz), e = p.from.n - 1, fx = p.from.x[e] - p.from.x[e - 1], fz = p.from.z[e] - p.from.z[e - 1], l = far2(fx, fz) * player.speed;
      if (far < 6 + player.speed * 2.2 && dx * player.vx + dz * player.vz > 0.8 * far * player.speed && (fx * player.vx + fz * player.vz) / l < 0.7 && Math.abs((n.y ?? player.y) - player.y) < 4) return false;
    }
    return true;
  }
  function plan(c) { // where to go at the next crossing
    const w = c.path.way; prepare(w.joint);
    let sum = 0;
    for (const q of w.exits) sum += weigh(c, q);
    let r = rand() * sum; c.exit = null;
    for (const q of w.exits) { const v = weigh(c, q); if (v > 0) c.exit = q; if ((r -= v) <= 0 && v > 0) break; }
    c.turn = c.exit?.conns[c.path.lane] ?? null;
  }
  function weigh(c, q) {
    if (!q.conns[c.path.lane] && c.path.len - c.d < 130) return 0; // too late to change lanes for it
    const k = q.to.edge.kind, on = c.path.way.edge.kind, narrow = k === 'street' || k === 'country', fast = k === 'highway' || k === 'ramp', slow = c.type === 'scooter' || c.type === 'kei';
    return q.weight * (c.heavy && narrow ? 0.12 : 1) * (slow && fast && on !== 'ramp' && on !== 'highway' ? 0.02 : 1);
  }

  /* ---------- Changing lanes ---------- */
  const same = (c, to) => to.cum[c.i] + ((c.d - c.path.cum[c.i]) / (c.path.cum[c.i + 1] - c.path.cum[c.i])) * (to.cum[c.i + 1] - to.cum[c.i]);
  const shiftLen = (c) => clamp(c.v * 2.7, 9, 75);
  const seen = { front: 999, frontV: 0, rear: 999, rearV: 0 };
  function around(c, to) { // the free room beside the car
    const d = same(c, to); seen.front = seen.rear = 999; seen.frontV = seen.rearV = 0;
    for (let n_ = 0, l_ = to.cars; n_ < l_.length; n_++) { const q = l_[n_]; if (q === c || (q.path !== to && q.was !== to)) continue; const g = spotOn(q, to) - d, room = Math.abs(g) - (q.l + c.l) / 2; if (g > 0) { seen.front = room; seen.frontV = q.v; } else { seen.rear = room; seen.rearV = q.v; break; } }
    return seen;
  }
  function safe(c, to) {
    const s = around(c, to), firm = c.stuck > 8 ? 9 : 5; // after a long wait the others have to brake a little
    if (s.front < 1.5 + c.v * 0.4 + Math.max(0, c.v * c.v - s.frontV * s.frontV) / 5 || s.rear < 2 + s.rearV * 0.5 + Math.max(0, s.rearV * s.rearV - c.v * c.v) / firm) return false;
    for (let n_ = 0, l_ = blocks; n_ < l_.length; n_++) { const o = l_[n_];
      if (o === c) continue;
      const fx = -Math.sin(c.h), fz = -Math.cos(c.h), dx = o.x - c.x, dz = o.z - c.z, a = dx * fx + dz * fz, b = -dx * fz + dz * fx, go = o.vx * fx + o.vz * fz - c.v, dir = Math.sign(to.o - c.path.o);
      if (b * dir > 0.8 && b * dir < 5.4 && Math.abs(o.y - c.y) < 3 && a > -(c.l / 2 + 6 + Math.max(0, go) * 2.2) && a < c.l / 2 + 6 + Math.max(0, -go) * 2.2) return false;
    }
    return true;
  }
  // A car that stands behind something wants to change lanes: the next one that can brake gently lets it in
  function letIn(c, to) {
    const d = same(c, to);
    for (let n_ = 0, l_ = to.cars; n_ < l_.length; n_++) { const q = l_[n_]; if (q === c || q.path !== to || q.d > d) continue; const room = d - q.d - (q.l + c.l) / 2; if (room > 4 + (q.v * q.v) / 6) { follow(q, room - 2, 0); return; } }
  }
  // Cars side by side in all lanes leave no way through. The outer one then drops back a little.
  function wallAcross(c, lanes) {
    for (let k = 0; k < lanes.length - 1; k++) { let full = false; const d = same(c, lanes[k]), list = lanes[k].cars; for (let i = 0; i < list.length; i++) if (Math.abs(spotOn(list[i], lanes[k]) - d) < 20) { full = true; break; } if (!full) return false; }
    return true;
  }
  const allowed = (c, lane) => !c.exit || !!c.exit.conns[lane];
  function decide(c, left) {
    const lanes = c.path.way.lanes, lane = c.path.lane; c.think = 0.35 + rand() * 0.3;
    if (lane === lanes.length - 1 && lane > 0 && c.v > 7 && wallAcross(c, lanes)) c.ease = 5;
    if (c.want >= 0) return;
    if (!allowed(c, lane)) {
      if (left > 320) return;
      let to = -1; for (let k = 0; k < lanes.length; k++) if (allowed(c, k) && (to < 0 || Math.abs(k - lane) < Math.abs(to - lane))) to = k;
      if (to >= 0) { c.want = lane + Math.sign(to - lane); c.wantFor = 0; }
      return;
    }
    if (left < 60 || c.d < 25 || c.side || c.dodge) return;
    const slow = c.gap < 14 + c.v * 2 && c.lead < c.v0 * 0.82 && c.v0 > 8 && (left > 150 || c.lead > 1), blocked = c.stuck > 2.5;
    if (slow || blocked) {
      let best = blocked ? 4 : c.gap + 14;
      for (let k = lane - 1; k <= lane + 1; k += 2) {
        if (k < 0 || k >= lanes.length || (c.heavy && k === 0 && lanes.length > 2) || (!allowed(c, k) && left < 260)) continue;
        const s = around(c, lanes[k]); if (s.front > best && s.rear > 3) { best = s.front; c.want = k; c.wantFor = 0; }
      }
    } else if (lane < lanes.length - 1 && rand() < 0.1 && c.v > 6 && (allowed(c, lane + 1) || left > 400)) {
      const s = around(c, lanes[lane + 1]); if (s.front > 60 + c.v * 2 && s.rear > 15) { c.want = lane + 1; c.wantFor = 0; }
    }
  }
  function change(c, to) {
    const p = c.path, d = same(c, to); c.was = p; c.wd = c.d; c.d = d; c.path = to; c.off += p.o - to.o; c.aside = c.off - c.side; c.shift = 0; c.want = -1; if (c.stuck > 2.5) { c.past = c.block; c.dodge = 0; } c.stuck = 0; c.turn = c.exit?.conns[to.lane] ?? null;
    enter(c, to);
  }

  /* ---------- The player, cars that were hit, and cars going round something ---------- */
  const you = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, l: 4.6, w: 2 }, blocks = [you];
  let aside = 0, alongV = 0, sideV = 0, halfL = 0, halfW = 0;
  // Metres along the route of c to a thing, or -1. Follows bends, so a car on the other side of the road is not in the way.
  function ahead(c, o, reach) {
    let p = c.path, i = c.i, base = -c.d, best = 1e9, bp = null, bi = 0, bb = 0;
    for (let k = 0; k < 3 && p; k++) {
      for (; i < p.n; i++) { const dx = p.x[i] - o.x, dz = p.z[i] - o.z, d = dx * dx + dz * dz; if (d < best && Math.abs(p.y[i] - o.y) < 3) { best = d; bp = p; bi = i; bb = base; } if (base + p.cum[i] > reach) { k = 3; break; } }
      base += p.len; i = 0; p = p.turn ? p.next : c.turn;
    }
    if (!bp || best > 64) return -1;
    i = Math.min(bi, bp.n - 2);
    const l = bp.cum[i + 1] - bp.cum[i], tx = (bp.x[i + 1] - bp.x[i]) / l, tz = (bp.z[i + 1] - bp.z[i]) / l, dx = o.x - bp.x[i], dz = o.z - bp.z[i];
    aside = -dx * tz + dz * tx; alongV = o.vx * tx + o.vz * tz; sideV = -o.vx * tz + o.vz * tx;
    const f = Math.abs(-Math.sin(o.h) * tx - Math.cos(o.h) * tz), r = Math.sqrt(Math.max(0, 1 - f * f)); halfL = (o.l * f + o.w * r) / 2; halfW = (o.w * f + o.l * r) / 2;
    return bb + bp.cum[i] + dx * tx + dz * tz;
  }
  function watch(c, dt) {
    let blocked = null, where = 0, last = null, end = 0;
    const reach = 14 + c.v * 1.6 + (c.v * c.v) / 7; spanN = 0;
    for (let k = 0; k < blocks.length; k++) {
      const o = blocks[k];
      if (o === c) continue;
      const dx = o.x - c.x, dz = o.z - c.z;
      if (Math.abs(dx) + Math.abs(dz) > reach * 1.5 + 12 || -dx * Math.sin(c.h) - dz * Math.cos(c.h) < -c.l / 2 - o.l) { if (o === c.past) { c.past = null; c.dodge = 0; } continue; }
      const d = ahead(c, o, reach);
      if (d <= 0) continue;
      const need = c.w / 2 + halfW + 0.25; if ((parked(o) || o.v < 0.3) && d < 24) { span(aside - need - 0.3, aside + need + 0.3); if (d > end && Math.abs(aside) < need + 0.3) { end = d; last = o; } }
      const now = aside - (c.past ? c.dodge : c.off), soon = now + clamp(sideV * 0.6, -4, 4);
      if (Math.min(now, soon) > need || Math.max(now, soon) < -need) continue;
      const gap = d - c.l / 2 - halfL, standing = Math.abs(alongV) < 0.5 && Math.abs(sideV) < 0.5;
      follow(c, gap - (standing ? 2.5 : 0.8), alongV);
      if (gap < c.gap) { c.gap = gap; c.lead = Math.max(0, alongV); }
      if (standing && gap < 9 && (!blocked || gap < where)) { blocked = o; where = gap; }
    }
    c.block = blocked;
    if (!blocked) c.stuck = 0; else if (c.v < 0.8) c.stuck += dt;
    if (blocked && c.stuck > 1.5 && c.was && !c.past) { // stopped halfway between two lanes: the new lane is free, so go on
      let ok = true; for (let n = 0; n < spanN; n++) if (spans[n].from < -0.3 && spans[n].to > 0.3) ok = false;
      if (ok) { c.past = blocked; c.dodge = 0; c.stuck = 0; blocks.push(c); }
    }
    if (blocked && c.stuck > (c.past ? 6 : 4) && !c.was && (c.path.turn || c.path.way.lanes.length === 1 || c.stuck > 12)) {
      // Go round it, on the other side of the road when nobody comes
      const p = c.path, e = p.turn ? null : p.way.edge, most = e ? e.half - Math.abs(p.o) - c.w / 2 + 0.3 : 6, over = e ? (e.oneway || e.median ? p.lane * 3.5 + 0.8 : 2 * p.o + 0.4) : 6;
      let to = freeSide(over, most);
      if (to < -1.2 && e && !e.oneway && !e.median) for (const q of flow.cars) if (!q.loose && q.path.way?.edge === e && q.path.way !== p.way && far2(q.x - c.x, q.z - c.z) < 55 && (q.x - c.x) * Math.sin(c.h) + (q.z - c.z) * Math.cos(c.h) < 4) { to = 0; break; }
      if (to) { if (!c.past) blocks.push(c); c.past = last ?? blocked; c.dodge = to; c.stuck = 0; }
    }
  }

  /* ---------- One step ---------- */
  const live = []; // lanes with cars on them, the first car first
  function enter(c, p) {
    if (!p.live) { p.live = true; live.push(p); }
    const list = p.cars, d = spotOn(c, p); let k = list.length;
    list.push(c); while (k > 0 && spotOn(list[k - 1], p) < d) { list[k] = list[k - 1]; k--; } list[k] = c;
  }
  function slide(c, dt) { // a car that was hit slides until it stands
    c.loose += dt; c.blink = 0; c.booked = null; c.was = null; c.v = 0;
    const slow = Math.exp(-1.5 * dt), half = W.HALF; c.x = clamp(c.x + c.vx * dt, -half, half); c.z = clamp(c.z + c.vz * dt, -half, half);
    c.vx *= slow; c.vz *= slow; c.h += c.spin * dt; c.spin *= Math.exp(-2.2 * dt);
    const y = world.ground(c.x, c.z, c.y); c.y = c.y < y ? Math.min(y, c.y + 12 * dt) : Math.max(y, c.y - 12 * dt);
  }
  function aim(c, first) { // the car ahead beyond this lane, and the others in the crossing
    const p = c.path, left = p.len - c.d, q = p.turn ? p : c.turn;
    if (first && q) {
      const n = !p.turn && q.cars.length ? q.cars : q.next.cars, last = n[n.length - 1];
      if (last && last !== c) { const g = left + (n === q.cars ? last.d : (p.turn ? 0 : q.len) + spotOn(last, q.next)) - (last.l + c.l) / 2; if (g < 160) lead(c, g, last); }
    }
    if (!q || (!c.booked && left > 60)) return;
    const here = p.turn ? c.d : -left, bold = c.still > 8; // cars that hold each other up: after a while one goes
    for (let n_ = 0, l_ = q.joint.book; n_ < l_.length; n_++) { const o = l_[n_];
      const f = o === c ? null : q.rel[o.booked.idx];
      if (!f) continue;
      const there = spotIn(o, o.booked);
      if (f.kind === SPLIT) { if (there > here && there - o.l / 2 < f.b1) lead(c, there - here - (o.l + c.l) / 2, o); }
      else if (!c.booked) continue;
      else if (f.kind === MERGE) { const mine = f.a0 - here, his = f.b0 - there; if (his < mine || (his === mine && o.id < c.id)) follow(c, mine - his - (o.l + c.l) / 2 + Math.max(0, mine) * 0.5, o.v); }
      else if (!bold && here + c.l / 2 < f.a0 + 0.5 && there + o.l / 2 > f.b0 && there - o.l / 2 < f.b1) stopAt(c, f.a0 - here - c.l / 2);
    }
  }
  function move(c, dt) {
    let p = c.path;
    c.a = clamp(c.a, -HARD, 4);
    if (c.v < 0.05) { if (c.a > 0.05) { c.go += dt; if (c.go < c.lag) c.a = 0; } else c.go = 0; } // drivers need a moment to react
    c.v = Math.max(0, c.v + c.a * dt);
    c.braking = c.v < 0.15 || c.a < (c.braking ? -0.35 : -1);
    c.still = c.v < 0.3 ? c.still + dt : 0;
    const step = c.v * dt; c.d += step; if (c.was) c.wd += step;
    if (!p.turn && !c.booked && c.d > p.len - 0.05) { c.d = p.len - 0.05; c.v = 0; }
    if (c.d >= p.len) {
      c.d -= p.len; c.was = null; c.i = 0;
      if (p.turn) { c.path = p.next; c.turn = c.exit = null; c.wait = 0; c.want = -1; } else c.path = c.booked;
      p = c.path;
    }
    if (c.booked && p === c.booked.next && c.d > c.l / 2 + 1) release(c);
    // From one lane to the other, and round things that stand in the way
    const old = c.off;
    if (c.aside) { c.shift += Math.max(step / shiftLen(c), c.past && c.v > 0.2 ? 0.4 * dt : 0); if (c.shift > 0.6) c.was = null; if (c.shift >= 1) c.aside = 0; }
    if (c.side !== c.dodge) { const r = c.v > 0.2 ? Math.max(1.3, c.v * 0.35) * dt : 0; c.side = c.side < c.dodge ? Math.min(c.dodge, c.side + r) : Math.max(c.dodge, c.side - r); }
    c.off = c.aside * (1 - smooth(0, 1, c.shift)) + c.side;
    const q = place(p, c.d, c.i); c.i = q.i;
    c.x = q.x - q.dz * c.off; c.z = q.z + q.dx * c.off; c.y = heights ? q.y : W.bed(c.x, c.z);
    let turn = Math.atan2(-q.dx, -q.dz) - Math.atan2(c.off - old, Math.max(step, 0.02)) - c.h; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    c.h += turn * (1 - Math.exp((-c.v * dt) / Math.min(1.1, 0.24 * c.l)));
    c.pitch += (Math.atan(q.slope) - c.pitch) * (1 - Math.exp(-8 * dt));
    c.vx = q.dx * c.v; c.vz = q.dz * c.v;
    if (p.turn) c.blink = p.blink;
    else if (c.want >= 0) c.blink = Math.sign(p.way.lanes[c.want].o - p.o);
    else if (c.aside && c.shift < 0.8) c.blink = -Math.sign(c.aside);
    else if (c.past) c.blink = Math.sign(c.dodge);
    else c.blink = c.turn && p.len - c.d < Math.max(35, c.v * 4) ? c.turn.blink : 0;
  }

  flow.step = (dt, p) => {
    player = p; flow.time += dt; turnNow++;
    if (!flow.on) { if (flow.cars.length) flow.clear(); return; }
    const cars = flow.cars;
    // Out of sight cars go
    let kept = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i], far = far2(c.x - p.x, c.z - p.z), gone = c.still > 40 || c.loose > 10 ? hidden(c.x, c.z, far, c.y) : far > 300;
      if (c.dead || far > REACH + 60 || (gone && far > 300 && back(c.x, c.z)) || (c.loose > 10 && (gone || (far > 60 && back(c.x, c.z)))) || (gone && c.still > 40)) c.dead = true;
      else cars[kept++] = c;
    }
    while (cars.length > kept) cars.pop();
    if ((look -= dt) <= 0) { look = 1.2; survey(); }

    for (let n_ = 0, l_ = live; n_ < l_.length; n_++) { const q = l_[n_]; empty(q.cars); q.live = false; } empty(live);
    for (let n_ = 0, l_ = busy; n_ < l_.length; n_++) { const j = l_[n_]; empty(j.book); j.live = false; } empty(busy);
    you.x = p.x; you.y = p.y; you.z = p.z; you.h = p.h; you.vx = p.vx; you.vz = p.vz; you.l = p.l ?? p.car?.length ?? 4.6; you.w = p.wide ?? 2; while (blocks.length > 1) blocks.pop();
    if (p.left) blocks.push(p.left); // the player is on foot, and the car stands somewhere
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.loose) { slide(c, dt); blocks.push(c); continue; }
      if (c.past) blocks.push(c);
      if (c.booked) reserve(c, c.booked);
      enter(c, c.path); if (c.was) enter(c, c.was);
      c.v0 = c.path.cap[c.i] * c.pace; c.gap = 999; c.lead = 99;
      if (!c.path.turn) {
        const left = c.path.len - c.d;
        if (!c.exit && left < 420) plan(c);
        if (c.turn) c.v0 = Math.min(c.v0, Math.sqrt((c.turn.cap[0] * c.pace) ** 2 + 2 * 1.8 * left));
        else if (c.exit && left < 130) c.v0 = Math.min(c.v0, Math.max(4, left * 0.14)); // still in the wrong lane
      }
      if (c.ease > 0) { c.ease -= dt; c.v0 *= 0.8; }
      if (c.past) c.v0 = Math.min(c.v0, 5);
      c.a = c.v < c.v0 ? c.pull * (1 - (c.v / c.v0) ** 4) : -Math.min(4, (c.v - c.v0) * 2.5);
    }
    for (let n = 0; n < live.length; n++) {
      const q = live[n], list = q.cars;
      for (let k = 1; k < list.length; k++) { const c = list[k], f = list[k - 1]; if (c.path === q || c.shift < 0.4) lead(c, spotOn(f, q) - spotOn(c, q) - (f.l + c.l) / 2, f); }
      let ask = !q.turn; // only the first cars may ask, the others wait behind them
      for (let k = 0; k < list.length; k++) {
        const c = list[k]; if (c.path !== q) continue;
        aim(c, k === 0);
        if (q.turn) continue;
        const room = q.len - c.d - c.l / 2;
        if (c.booked && c.booked.from === q) {
          c.stall = c.v < 0.3 ? c.stall + dt : 0;
          if (!mustStop(c, q.way, room) && c.stall < 4) continue;
          release(c); c.stall = 0; stopAt(c, room); ask = false; continue; // the light changed, or it cannot move: somebody else may go
        }
        if (!ask || room > 6 + c.v + (c.v * c.v) / (2 * EASY)) { ask = false; continue; }
        if (c.turn && !c.was && may(c, c.turn, room)) { release(c); reserve(c, c.turn); c.stall = 0; }
        else { ask = false; stopAt(c, room); if (room < 4 && c.v < 1 && light(q.way) === 'green') c.wait += dt; }
      }
    }
    for (let i = 0; i < cars.length; i++) { const c = cars[i]; if (c.loose) continue; watch(c, dt); if (c.want >= 0 && c.stuck > 3 && !c.path.turn) letIn(c, c.path.way.lanes[c.want]); }
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]; if (c.loose) continue;
      const w = c.path.way;
      if (w && w.lanes.length > 1 && !c.was && !(c.booked && c.booked.from === c.path)) {
        const left = c.path.len - c.d;
        if ((c.think -= dt) <= 0) decide(c, left);
        if (c.want >= 0) {
          const must = !allowed(c, c.path.lane); c.wantFor += dt;
          if (left < shiftLen(c) + c.l) { c.want = -1; if (must) plan(c); } // too late, take another way
          else if (c.wantFor > 0.9 && safe(c, w.lanes[c.want])) change(c, w.lanes[c.want]);
          else if (c.wantFor > 5 && !must && c.stuck < 2.5) c.want = -1;
        } else if (c.exit && !c.turn && left < 20) plan(c);
      }
      move(c, dt);
    }
    crowd(false);
  };
  return flow;
}
