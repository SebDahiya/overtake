// The island: heights, roads, buildings and trees. Pure data, no drawing, so it runs in Node too.
// Metres everywhere. y is up. The town is in the middle, a coast road runs all the way round.

export const HALF = 1400, CELL = 5, N = 561; // height map: N by N points, CELL apart
export const SEA = 0;
export const BUILDINGS = [ // front faces +z. looks: how many different models share this footprint
  { name: 'house', w: 10, d: 10, houses: true, looks: 2 }, { name: 'house', w: 10, d: 10, houses: true, looks: 2 }, { name: 'house', w: 10, d: 10, houses: true, looks: 2 },
  { name: 'shop', w: 14, d: 11, floors: 2, looks: 2 }, { name: 'shop', w: 18, d: 12, floors: 3, looks: 2 },
  { name: 'block', w: 16, d: 14, floors: 5, looks: 2 }, { name: 'block', w: 20, d: 14, floors: 7, looks: 1 }, { name: 'block', w: 15, d: 15, floors: 10, looks: 1 },
];
export const FOUNDATION = 4.5; // every building model reaches this far below its floor, so none floats on a slope

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
export const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const GX = new Float32Array(256), GZ = new Float32Array(256);
for (let i = 0; i < 256; i++) { GX[i] = Math.cos(i * 0.0245436926); GZ[i] = Math.sin(i * 0.0245436926); }
const hash = (x, z) => { let n = (Math.imul(x, 374761393) + Math.imul(z, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return (n ^ (n >>> 16)) & 255; };
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  const p = u * u * u * (u * (u * 6 - 15) + 10), q = v * v * v * (v * (v * 6 - 15) + 10);
  return 1.5 * mix(mix(GX[a] * u + GZ[a] * v, GX[b] * (u - 1) + GZ[b] * v, p), mix(GX[c] * u + GZ[c] * (v - 1), GX[d] * (u - 1) + GZ[d] * (v - 1), p), q);
}

const ringR = (a) => 930 + 70 * Math.sin(2 * a + 0.6) + 45 * Math.sin(3 * a + 2) + 16 * Math.sin(7 * a);
const loopR = (a) => 520 + 45 * Math.sin(2 * a + 2) + 28 * Math.sin(5 * a);

// The gentle lie of the land. Every road sits exactly on this, so crossings always meet.
export function bed(x, z) {
  const t = smooth(240, 540, Math.hypot(x, z));
  if (t === 0) return 9;
  const v = 13 + 24 * noise(x / 480 + 3.1, z / 480) + 8 * noise(x / 210, z / 210 + 7), d = v - 4.5;
  return mix(9, (v + 4.5 + Math.sqrt(d * d + 20)) / 2, t);
}

export function createWorld(seed = 5) {
  const rand = random(seed);

  /* ---------- Roads ---------- */
  const nodes = [], edges = [];
  const node = (x, z) => { nodes.push({ id: nodes.length, x, z, edges: [] }); return nodes.length - 1; };
  function edge(a, b, dense, kind) {
    const lanes = kind === 'coast' ? 2 : 1, half = lanes === 2 ? 7.7 : 4.4;
    const cum = [0];
    for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
    const len = cum[cum.length - 1], n = Math.round(len / 5) + 1;
    const x = new Float32Array(n), z = new Float32Array(n), tx = new Float32Array(n), tz = new Float32Array(n);
    for (let i = 0, k = 1; i < n; i++) {
      const s = (len * i) / (n - 1);
      while (k < cum.length - 1 && cum[k] < s) k++;
      const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
      x[i] = mix(dense[k - 1][0], dense[k][0], t); z[i] = mix(dense[k - 1][1], dense[k][1], t);
    }
    for (let i = 0; i < n; i++) {
      const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1), l = Math.hypot(x[q] - x[p], z[q] - z[p]);
      tx[i] = (x[q] - x[p]) / l; tz[i] = (z[q] - z[p]) / l;
    }
    const e = { id: edges.length, a, b, n, x, z, tx, tz, len, step: len / (n - 1), lanes, half, kind };
    edges.push(e); nodes[a].edges.push(e.id); nodes[b].edges.push(e.id);
    return e;
  }
  const line = (a, b, wiggle = 0, phase = 0) => {
    const [p, q] = [nodes[a], nodes[b]], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz), out = [];
    for (let i = 0; i <= 160; i++) {
      const t = i / 160, o = wiggle * Math.sin(Math.PI * t) ** 2 * Math.sin(2 * Math.PI * t + phase);
      out.push([p.x + dx * t - (dz / l) * o, p.z + dz * t + (dx / l) * o]);
    }
    return out;
  };
  const grid = [];
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) grid.push(node((i - 2) * 100, (j - 2) * 100));
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
    if (i < 4) edge(grid[j * 5 + i], grid[j * 5 + i + 1], line(grid[j * 5 + i], grid[j * 5 + i + 1]), 'street');
    if (j < 4) edge(grid[j * 5 + i], grid[j * 5 + i + 5], line(grid[j * 5 + i], grid[j * 5 + i + 5]), 'street');
  }
  const angle = (i) => (i * Math.PI) / 4, polar = (r, a) => node(r * Math.cos(a), r * Math.sin(a));
  const loop = [], ring = [];
  for (let i = 0; i < 8; i++) { loop.push(polar(loopR(angle(i)), angle(i))); ring.push(polar(ringR(angle(i)), angle(i))); }
  const arc = (f, i) => Array.from({ length: 301 }, (_, k) => { const a = angle(i + k / 300); return [f(a) * Math.cos(a), f(a) * Math.sin(a)]; });
  const gate = [[4, 2], [4, 4], [2, 4], [0, 4], [0, 2], [0, 0], [2, 0], [4, 0]]; // town exits, clockwise from +x
  for (let i = 0; i < 8; i++) {
    edge(loop[i], loop[(i + 1) % 8], arc(loopR, i), 'country');
    edge(ring[i], ring[(i + 1) % 8], arc(ringR, i), 'coast');
    const g = grid[gate[i][1] * 5 + gate[i][0]];
    edge(g, loop[i], line(g, loop[i], 26, i * 1.7), 'country');
    edge(loop[i], ring[i], line(loop[i], ring[i], 40, i * 2.3), 'country');
  }

  // Look up roads by place
  const HC = 25, HN = Math.ceil((2 * HALF) / HC), hashed = Array.from({ length: HN * HN }, () => []);
  const cellOf = (v) => clamp(Math.floor((v + HALF) / HC), 0, HN - 1);
  for (const e of edges) for (let i = 0; i < e.n - 1; i++) hashed[cellOf((e.z[i] + e.z[i + 1]) / 2) * HN + cellOf((e.x[i] + e.x[i + 1]) / 2)].push(e.id, i);
  // Closest road: distance to its edge (negative when on it), and where along it
  function road(x, z, reach = 1) {
    let best = null, near = Infinity;
    const cx = cellOf(x), cz = cellOf(z);
    for (let j = Math.max(0, cz - reach); j <= Math.min(HN - 1, cz + reach); j++) for (let i = Math.max(0, cx - reach); i <= Math.min(HN - 1, cx + reach); i++) {
      const list = hashed[j * HN + i];
      for (let k = 0; k < list.length; k += 2) {
        const e = edges[list[k]], a = list[k + 1], dx = e.x[a + 1] - e.x[a], dz = e.z[a + 1] - e.z[a];
        const t = clamp(((x - e.x[a]) * dx + (z - e.z[a]) * dz) / (dx * dx + dz * dz), 0, 1);
        const d = Math.hypot(x - e.x[a] - dx * t, z - e.z[a] - dz * t) - e.half;
        if (d < near) { near = d; best = { edge: e, i: a, t, d, s: (a + t) * e.step }; }
      }
    }
    return best;
  }
  function along(e, s) {
    const f = clamp(s / e.step, 0, e.n - 1.0001), i = Math.floor(f), t = f - i;
    return { x: mix(e.x[i], e.x[i + 1], t), z: mix(e.z[i], e.z[i + 1], t), tx: mix(e.tx[i], e.tx[i + 1], t), tz: mix(e.tz[i], e.tz[i + 1], t) };
  }

  /* ---------- Heights ---------- */
  const away = new Float32Array(N * N).fill(200); // metres to the nearest road edge
  const stamp = (x0, z0, x1, z1, half, r) => {
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1;
    const i0 = Math.max(0, Math.ceil((mx - r + HALF) / CELL)), i1 = Math.min(N - 1, Math.floor((mx + r + HALF) / CELL));
    const j0 = Math.max(0, Math.ceil((mz - r + HALF) / CELL)), j1 = Math.min(N - 1, Math.floor((mz + r + HALF) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i * CELL - HALF - x0, z = j * CELL - HALF - z0, t = clamp((x * dx + z * dz) / l2, 0, 1);
      const d = Math.sqrt((x - dx * t) ** 2 + (z - dz * t) ** 2) - half, k = j * N + i;
      if (d < away[k]) away[k] = d;
    }
  };
  for (const e of edges) {
    for (let i = 0; i < e.n - 1; i++) stamp(e.x[i], e.z[i], e.x[i + 1], e.z[i + 1], e.half, 30);
    if (e.kind !== 'street') for (let i = 0; i < e.n - 1; i += 6) { const k = Math.min(e.n - 1, i + 6); stamp(e.x[i], e.z[i], e.x[k], e.z[k], e.half, 165); }
  }
  const height = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * CELL - HALF, z = j * CELL - HALF, k = j * N + i, r = Math.hypot(x, z), a = Math.atan2(z, x), e = away[k];
    let h = bed(x, z) - 0.32 * (1 - smooth(0.8, 5, e));
    if (e > 5 && r > 215) {
      const ridge = 1 - Math.abs(noise(x / 300, z / 300 + 40)), big = ridge * ridge * (0.35 + 0.65 * smooth(-0.35, 0.4, noise(x / 700 + 9, z / 700)));
      const rise = smooth(8, 150, e) * smooth(215, 330, r) * (1 - smooth(-30, 12, r - ringR(a))); // no hills between the coast road and the sea
      h += rise * (112 * big + 9 * noise(x / 75, z / 75)) + smooth(5, 25, e) * 1.3 * noise(x / 26, z / 26 + 3);
    }
    const shore = (r - ringR(a) - 12 - 7 * Math.sin(5 * a + 1)) / 135;
    if (shore > 0) h = mix(h, -15, smooth(0, 1, shore) ** 0.8);
    height[k] = h;
  }
  // Height map between its points, split into the same triangles as the drawn ground
  function land(x, z) {
    const fx = clamp((x + HALF) / CELL, 0, N - 1.001), fz = clamp((z + HALF) / CELL, 0, N - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i;
    const b = height[k + 1], c = height[k + N];
    return u + v <= 1 ? height[k] + (b - height[k]) * u + (c - height[k]) * v : height[k + N + 1] + (c - height[k + N + 1]) * (1 - u) + (b - height[k + N + 1]) * (1 - v);
  }
  const clear = (x, z) => away[clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1)];
  // What the wheels touch
  function ground(x, z) {
    if (clear(x, z) > 8) return land(x, z);
    const r = road(x, z);
    if (r && r.edge.kind === 'street' && r.d > 0 && r.d < 2.6) return bed(x, z) + 0.13 * Math.min(1, r.d / 0.3); // pavement
    if (!r || r.d > 0.9) return land(x, z);
    return r.d <= 0 ? bed(x, z) : mix(bed(x, z), land(x, z), r.d / 0.9);
  }

  /* ---------- Things that stand around ---------- */
  const solid = Array.from({ length: HN * HN }, () => []);
  const block = (o, reach) => {
    for (let j = cellOf(o.z - reach); j <= cellOf(o.z + reach); j++) for (let i = cellOf(o.x - reach); i <= cellOf(o.x + reach); i++) solid[j * HN + i].push(o);
  };
  const solids = (x, z) => solid[cellOf(z) * HN + cellOf(x)];

  const buildings = [];
  function build(type, x, z, dx, dz) { // dx, dz points at the road
    const b = BUILDINGS[type], r = Math.hypot(b.w, b.d) / 2, l = Math.hypot(dx, dz); dx /= l; dz /= l;
    for (const o of buildings) if (Math.hypot(o.x - x, o.z - z) < (r + o.r) * 0.86) return false;
    let low = Infinity, high = -Infinity;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = x + (dz * u * b.w) / 2 + (dx * v * b.d) / 2, pz = z - (dx * u * b.w) / 2 + (dz * v * b.d) / 2;
      const c = road(px, pz);
      if (c && c.d < 2.4) return false;
      const h = land(px, pz); low = Math.min(low, h); high = Math.max(high, h);
    }
    if (high - low > 3 || low < 3) return false;
    for (let k = 0; k < 16; k++) { // the ground can also rise between the corners
      const t = (k % 4) / 2 - 1, [u, v] = [[t, -1], [1, t], [-t, 1], [-1, -t]][k >> 2];
      high = Math.max(high, land(x + (dz * u * b.w) / 2 + (dx * v * b.d) / 2, z - (dx * u * b.w) / 2 + (dz * v * b.d) / 2));
    }
    const o = { type, x, z, y: high - 0.05, turn: Math.atan2(dx, dz), r, box: true, hw: b.w / 2, hd: b.d / 2 };
    buildings.push(o); block(o, r);
    return true;
  }
  for (const e of edges) {
    const town = e.kind === 'street';
    if (e.kind === 'coast') continue;
    for (const side of [-1, 1]) for (let s = town ? 14 : 30; s < e.len - 12; ) {
      const p = along(e, s), centre = Math.max(Math.abs(p.x), Math.abs(p.z)) < 130;
      const type = town ? (centre ? 3 + Math.floor(rand() * 5) : rand() < 0.3 ? 3 + Math.floor(rand() * 2) : Math.floor(rand() * 3)) : Math.floor(rand() * 3);
      const b = BUILDINGS[type], off = e.half + (town ? 3.6 : 6 + rand() * 8) + b.d / 2;
      if (town || rand() < 0.3) build(type, p.x - p.tz * off * side, p.z + p.tx * off * side, p.tz * side, -p.tx * side);
      s += b.w + (town ? 2.5 + rand() * 4 : 22 + rand() * 40);
    }
  }

  const trees = []; // kind 0 round, 1 pine, 2 palm
  const free = (x, z, r) => solids(x, z).every((o) => Math.hypot(o.x - x, o.z - z) > (o.box ? o.r : 0.5) + r);
  function plant(kind, x, z, size) {
    const o = { kind, x, z, y: land(x, z) - 0.12, turn: rand() * 6.28, size, r: (kind === 2 ? 0.3 : 0.36) * size };
    trees.push(o); block(o, 2);
  }
  for (const e of edges) {
    const gap = e.kind === 'coast' ? 24 : e.kind === 'street' ? 25 : 0;
    if (!gap) continue;
    for (let s = 20; s < e.len - 16; s += gap) for (const side of e.kind === 'coast' ? [nodes[e.a].x * -along(e, 0).tz + nodes[e.a].z * along(e, 0).tx > 0 ? -1 : 1] : [-1, 1]) {
      const p = along(e, s), off = e.half + (e.kind === 'coast' ? 3.4 : 1.7), x = p.x - p.tz * off * side, z = p.z + p.tx * off * side, c = road(x, z);
      if (free(x, z, 0.6) && c.d > 1.2) plant(e.kind === 'coast' ? 2 : 0, x, z, e.kind === 'coast' ? 0.95 + rand() * 0.3 : 0.62 + rand() * 0.12);
    }
  }
  for (const e of edges) if (e.kind === 'country') for (let s = 22; s < e.len - 22; s += 9 + rand() * 9) for (const side of [-1, 1]) { // roadside trees
    if (rand() < 0.45) continue;
    const p = along(e, s), o = (e.half + 3.2 + rand() * 7) * side, x = p.x - p.tz * o, z = p.z + p.tx * o, c = road(x, z);
    if (c.d > 2.6 && free(x, z, 1.8) && clear(x, z) > 2) plant(land(x, z) > 24 || rand() < 0.15 ? 1 : 0, x, z, 0.8 + rand() * 0.8);
  }
  for (let i = 0; i < 17000; i++) {
    const x = (rand() * 2 - 1) * 1130, z = (rand() * 2 - 1) * 1130, h = land(x, z), e = clear(x, z);
    if (h < 1.6 || e < 6 || (Math.hypot(x, z) > ringR(Math.atan2(z, x)) && rand() < 0.82)) continue;
    const steep = Math.hypot(land(x + 4, z) - land(x - 4, z), land(x, z + 4) - land(x, z - 4)) / 8;
    if (steep > 0.75 || rand() > smooth(-0.3, 0.45, noise(x / 130 + 50, z / 130) + (h > 30 ? 0.15 : 0))) continue;
    if (!free(x, z, 2.6)) continue;
    const kind = h < 4.2 ? 2 : h > 26 + 10 * noise(x / 90, z / 90) ? 1 : rand() < 0.12 ? 1 : 0;
    plant(kind, x, z, kind === 1 ? 1.1 + rand() * 0.9 : 1.05 + rand() * 0.75);
  }
  const rocks = [];
  for (let i = 0; i < 2600 && rocks.length < 420; i++) {
    const x = (rand() * 2 - 1) * 1150, z = (rand() * 2 - 1) * 1150, h = land(x, z);
    if (h < -1.5 || clear(x, z) < 9 || (h > 3 && h < 22) || !free(x, z, 3)) continue;
    const size = 0.6 + rand() ** 2 * 2.6, o = { x, z, y: h - 0.25 * size, turn: rand() * 6.28, size, r: 0.95 * size, kind: i % 2 };
    rocks.push(o); block(o, 4);
  }

  // Guard rail along the sea side of the coast road
  const rails = [], lamps = [], signs = [];
  for (const e of edges) {
    if (e.kind === 'coast') {
      const p0 = along(e, 0), out = p0.x * -p0.tz + p0.z * p0.tx > 0 ? 1 : -1, list = [];
      for (let i = 4; i < e.n - 4; i++) { const o = (e.half + 0.75) * out; list.push([e.x[i] - e.tz[i] * o, e.z[i] + e.tx[i] * o]); }
      rails.push(list);
      for (let i = 0; i < list.length - 1; i++) {
        const [a, b] = [list[i], list[i + 1]];
        block({ wall: true, x0: a[0], z0: a[1], x1: b[0], z1: b[1], x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, r: 0.2 }, 4);
      }
      for (let s = 90; s < e.len - 60; s += 170) { const p = along(e, s), o = (e.half + 2) * -out; signs.push({ x: p.x - p.tz * o, z: p.z + p.tx * o, turn: Math.atan2(-p.tx, -p.tz) }); }
    }
    if (e.kind === 'street') for (let s = 16, k = e.id; s < e.len - 10; s += 34, k++) {
      const p = along(e, s), side = k % 2 ? 1 : -1, o = (e.half + 0.7) * side;
      lamps.push({ x: p.x - p.tz * o, z: p.z + p.tx * o, turn: Math.atan2(p.tz * side, -p.tx * side) });
    }
  }
  for (const o of [...lamps, ...signs]) { o.y = land(o.x, o.z); o.r = 0.12; block(o, 2); }

  /* ---------- Small things. They use their own random numbers, so the rest of the island stays as it was ---------- */
  const more = random(seed + 977), fences = [], benches = [], bins = [], bollards = [], stops = [], boards = [], boats = [], buoys = [], bushes = [];
  for (const b of buildings) b.look = Math.floor(more() * BUILDINGS[b.type].looks);
  // Metres from a place to the nearest solid thing, measured to its real shape
  const room = (x, z) => solids(x, z).reduce((least, o) => {
    if (o.wall) { const dx = o.x1 - o.x0, dz = o.z1 - o.z0, t = clamp(((x - o.x0) * dx + (z - o.z0) * dz) / (dx * dx + dz * dz), 0, 1); return Math.min(least, Math.hypot(x - o.x0 - dx * t, z - o.z0 - dz * t) - o.r); }
    if (!o.box) return Math.min(least, Math.hypot(x - o.x, z - o.z) - o.r);
    const c = Math.cos(o.turn), q = Math.sin(o.turn), dx = x - o.x, dz = z - o.z;
    return Math.min(least, Math.hypot(Math.max(0, Math.abs(dx * c - dz * q) - o.hw), Math.max(0, Math.abs(dx * q + dz * c) - o.hd)));
  }, 99);
  // o is metres to the right of the middle of the road when looking along it
  const beside = (e, s, o) => { const p = along(e, s); return { x: p.x - p.tz * o, z: p.z + p.tx * o, tx: p.tx, tz: p.tz }; };
  const toRoad = (p, side) => Math.atan2(p.tz * side, -p.tx * side);
  function stand(list, p, turn, r, extra = {}, shape = null) {
    const c = road(p.x, p.z, 2), wide = shape ? shape.hd : r;
    if ((c && c.d < wide + 0.25) || room(p.x, p.z) < wide + 0.1) return null;
    if (shape) for (const k of [-1, 1]) if (room(p.x + Math.cos(turn) * shape.hw * k, p.z - Math.sin(turn) * shape.hw * k) < 0.3) return null;
    const o = { x: p.x, z: p.z, y: ground(p.x, p.z), turn, r, ...extra };
    list.push(o); block(shape ? Object.assign(o, shape) : o, 3);
    return o;
  }
  for (const e of edges) if (e.kind === 'street') {
    if (e.id % 3 === 1) for (let s = 34; s < 66; s += 4) if (stand(stops, beside(e, s, e.half + 2.6), toRoad(beside(e, s, 1), 1), 1.75, {}, { box: true, hw: 1.6, hd: 0.6 })) break;
    for (const side of [-1, 1]) for (let s = 21; s < e.len - 18; s += 9 + more() * 22) {
      const p = beside(e, s, (e.half + 2.85) * side), turn = toRoad(p, side);
      if (more() < 0.6 && stand(benches, p, turn, 0.55) && more() < 0.7) stand(bins, beside(e, s + 1.7, (e.half + 2.85) * side), turn, 0.27);
    }
    // Bollards keep cars off the corners of the pavement
    for (const at of [9.2, e.len - 9.2]) for (const side of [-1, 1]) if (more() < 0.4) for (let k = -1; k < 2; k++) stand(bollards, beside(e, at + k * 1.5, (e.half + 0.45) * side), 0, 0.11);
  }
  for (const e of edges) if (e.kind === 'coast') {
    const m = along(e, 0), sea = m.x * -m.tz + m.z * m.tx > 0 ? 1 : -1;
    for (let s = 60 + more() * 60; s < e.len - 40; s += 110 + more() * 130) {
      const p = beside(e, s, (e.half + 3) * sea), turn = toRoad(p, sea) + Math.PI; // benches look at the sea
      if (stand(benches, p, turn, 0.55)) stand(bins, beside(e, s + 2, (e.half + 3) * sea), turn, 0.27);
    }
  }
  // Road signs. way 1 is for drivers going along the edge, -1 for the others. They stand on the right.
  const board = (kind, e, s, way, off = 1.9) => { const p = beside(e, s, (e.half + off) * way); return stand(boards, p, Math.atan2(-p.tx * way, -p.tz * way), 0.12, { kind }); };
  for (const e of edges) {
    if (e.kind === 'street') { if (more() < 0.5) board('crossing', e, e.len - 17, 1, 0.8); if (more() < 0.5) board('crossing', e, 17, -1, 0.8); continue; }
    const leaves = nodes[e.a].id < 25; // the 25 crossings of the town come first
    if (leaves) { board('limit80', e, 34, 1); board('limit50', e, 40, -1); board('town', e, 62, -1, 2.6); }
    if (e.kind === 'country') { if (!leaves) board('yield', e, 17, -1); board('yield', e, e.len - 17, 1); }
    if (e.kind === 'coast') { board('ahead', e, e.len - 60, 1, 2.6); board('ahead', e, 60, -1, 2.6); board('limit80', e, 90, 1); }
    // Bends: a warning before them, arrows on their outer side
    for (let s = 60; s < e.len - 60; s += 12) {
      const a = along(e, s - 22), b = along(e, s + 22), turn = Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz); // positive bends right
      if (Math.abs(turn) < 0.42) continue;
      for (const way of [1, -1]) {
        const right = turn * way > 0;
        if (s - 58 * way > 20 && s - 58 * way < e.len - 20) board(right ? 'bendRight' : 'bendLeft', e, s - 58 * way, way);
        for (const k of [-9, 0, 9]) { const p = beside(e, s + k, (e.half + 2.3) * (turn > 0 ? -1 : 1)); stand(boards, p, Math.atan2(-p.tx * way, -p.tz * way) + (right ? 0.5 : -0.5), 0.12, { kind: right ? 'arrowRight' : 'arrowLeft' }); }
      }
      s += 110;
    }
  }
  // Fences and field walls, along the country roads behind the first trees
  for (const e of edges) if (e.kind === 'country') for (const side of [-1, 1]) for (let s = 40; s < e.len - 60; ) {
    if (more() < 0.4) { s += 50; continue; }
    const kind = more() < 0.45 ? 'stone' : 'wood', off = (e.half + 11.5 + more() * 3) * side, end = Math.min(e.len - 40, s + 60 + more() * 90), thick = kind === 'stone' ? 0.28 : 0.1;
    let list = [];
    const close = () => {
      if (list.length > 3) {
        fences.push({ kind, points: list });
        for (let i = 0; i < list.length - 1; i++) { const [a, b] = [list[i], list[i + 1]]; block({ wall: true, x0: a[0], z0: a[2], x1: b[0], z1: b[2], x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, r: thick }, 3); }
      }
      list = [];
    };
    for (; s < end; s += 3) {
      const p = beside(e, s, off), y = land(p.x, p.z), last = list[list.length - 1], c = road(p.x, p.z, 2);
      if (y < 3 || (c && c.d < 7) || room(p.x, p.z) < 0.9 || (last && Math.abs(y - last[1]) > 1.6)) { close(); continue; }
      list.push([p.x, y, p.z]);
    }
    close(); s += 14 + more() * 60;
  }
  // Bushes are soft: you can drive through them
  const bush = (x, z, size) => { const c = road(x, z); if ((!c || c.d > size + 0.5) && land(x, z) > 3.2 && room(x, z) > size * 0.5) bushes.push({ x, z, y: land(x, z) - 0.1, turn: more() * 6.28, size }); };
  for (const b of buildings) if (b.type < 3) for (let k = 0; k < 4; k++) {
    const u = (more() < 0.5 ? -1 : 1) * (b.hw + 0.7 + more()), v = (more() * 2 - 1) * b.hd, c = Math.cos(b.turn), q = Math.sin(b.turn);
    bush(b.x + u * c + v * q, b.z - u * q + v * c, 0.6 + more() * 0.5);
  }
  for (let i = 0; i < trees.length; i += 5) { const t = trees[i], a = more() * 6.28, d = 2 + more() * 4; if (t.kind !== 2 && clear(t.x, t.z) > 5) bush(t.x + Math.cos(a) * d, t.z + Math.sin(a) * d, 0.6 + more() * 0.8); }
  // Out at sea
  for (let i = 0; i < 15; i++) { const a = ((i + more() * 0.7) / 15) * Math.PI * 2, r = ringR(a) + 210 + more() * 330; boats.push({ kind: i % 3 === 2 ? 'motor' : 'sail', x: r * Math.cos(a), z: r * Math.sin(a), y: SEA, turn: more() * 6.28, size: 0.9 + more() * 0.4 }); }
  for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; let r = ringR(a) + 40; while (land(r * Math.cos(a), r * Math.sin(a)) > -5 && r < HALF) r += 4; buoys.push({ x: r * Math.cos(a), z: r * Math.sin(a), y: SEA, turn: more() * 6.28, size: 1, kind: i % 2 }); }

  const cans = [];
  for (const e of edges) for (let s = 60 + rand() * 40; s < e.len - 30; s += e.kind === 'street' ? 900 : 230 + rand() * 120) {
    if (e.kind === 'street' && rand() < 0.75) continue;
    const p = along(e, s), side = rand() < 0.5 ? 1 : -1, o = e.half * 0.5 * side, x = p.x - p.tz * o, z = p.z + p.tx * o;
    cans.push({ x, z, y: bed(x, z), gone: 0 });
  }

  const e0 = edges.find((e) => e.kind === 'coast'), p0 = along(e0, 120);
  const start = { x: p0.x - p0.tz * 1.75, z: p0.z + p0.tx * 1.75, h: Math.atan2(-p0.tx, -p0.tz) };
  return { nodes, edges, road, along, height, away, land, clear, ground, solids, buildings, trees, rocks, rails, lamps, signs, cans, start, fences, benches, bins, bollards, stops, boards, boats, buoys, bushes };
}
