// Traffic: the shapes of the cars, made in code, and drawing all of them with few draw calls.
//
// A car body is a set of smooth surfaces, each one a function of two numbers. A grid of points is laid over it and
// the normals come from the function itself, so a coarse grid still shades like the fine one. Lamps, grilles, plates
// and door gaps are small sheets lying a few millimetres above the same surface, so they always follow its curves.
// In this file f counts metres towards the front of the car. In the game the front is -z, so z = -f.
import * as THREE from './vendor/three.min.js';
import { addLight } from './light.js';
import { SURFACE as S } from './textures.js';

const { PI, abs, atan2, cos, hypot, max, min, pow, sign, sin, sqrt } = Math;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => min(b, max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// A soft curve through points [x, y], level before the first and after the last one
function curve(...p) {
  const n = p.length, m = p.map((_, i) => (i === 0 || i === n - 1 ? 0 : (p[i + 1][1] - p[i - 1][1]) / (p[i + 1][0] - p[i - 1][0])));
  m[0] = (p[1][1] - p[0][1]) / (p[1][0] - p[0][0]); m[n - 1] = (p[n - 1][1] - p[n - 2][1]) / (p[n - 1][0] - p[n - 2][0]);
  return (x) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0; while (x > p[i + 1][0]) i++;
    const w = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / w, q = t * t, c = q * t;
    return (2 * c - 3 * q + 1) * p[i][1] + (c - 2 * q + t) * w * m[i] + (3 * q - 2 * c) * p[i + 1][1] + (c - q) * w * m[i + 1];
  };
}

/* ---------- Materials: colour, surface, and which lamp it is ---------- */
const HEAD = 1, TAIL = 2, STOP = 3; // STOP lights up with the brakes only
const mat = (colour, surface, lamp = 0) => ({ c: new THREE.Color(colour), s: surface, l: lamp });
const PAINT = mat('#ffffff', S.paint); // gets the colour of the car
const GLASS = mat('#0c1217', S.glass), GLOSS = mat('#08090a', S.glass), BLACK = mat('#101113', S.plain), DARK = mat('#060607', S.rubber);
const CHROME = mat('#c9ccd0', S.metal), GREY = mat('#6d7177', S.metal), ALLOY = mat('#a4a8ae', S.metal), IRON = mat('#4b4a49', S.metal), TYRE = mat('#17171a', S.rubber);
const BULB = mat('#f4f6f8', S.glass, HEAD), DAY = mat('#ffffff', S.plain, HEAD), RED = mat('#7a0a08', S.glass), TAILS = mat('#d3180e', S.glass, TAIL), STOPS = mat('#8a0f0a', S.glass, STOP);
const AMBER = mat('#c96a12', S.glass), WHITE = mat('#d9dcde', S.glass), PLATE = mat('#e6e6df', S.plain), INK = mat('#2a2c30', S.plain), BOX = mat('#e4e2dc', S.plain), SEAM = mat('#a5a39c', S.plain), SILL = mat('#1a1b1d', S.plain);

/* ---------- Putting points together ---------- */
class Shape {
  pos = []; nor = []; col = []; sur = []; lamp = []; ix = [];

  add(p, n, m) {
    this.pos.push(...p); this.nor.push(...n); this.col.push(m.c.r, m.c.g, m.c.b); this.sur.push(m.s); this.lamp.push(m.l);
    return this.sur.length - 1;
  }
  tri(a, b, c) { // turned so that it faces the way its normals point, and left out when it has no area
    const P = this.pos, N = this.nor, at = (i, k) => P[i * 3 + k];
    const ux = at(b, 0) - at(a, 0), uy = at(b, 1) - at(a, 1), uz = at(b, 2) - at(a, 2), vx = at(c, 0) - at(a, 0), vy = at(c, 1) - at(a, 1), vz = at(c, 2) - at(a, 2);
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (hypot(x, y, z) < 2e-7) return;
    const s = [0, 1, 2].reduce((t, k) => t + (N[a * 3 + k] + N[b * 3 + k] + N[c * 3 + k]) * [x, y, z][k], 0);
    if (s < 0) this.ix.push(a, c, b); else this.ix.push(a, b, c);
  }
  // F(a, b) gives a point. at(i, j) gives a and b for each point of the grid. pick(i, j) gives the material of a cell, or nothing for a hole.
  // side is 1 or -1 and says which way is out. lift moves the sheet outwards.
  grid(F, nu, nv, at, pick, side = 1, lift = 0) {
    const seen = new Map(), e = 1e-3;
    const point = (i, j, m) => {
      const key = (i * 512 + j) * 64 + id(m);
      if (seen.has(key)) return seen.get(key);
      const [a, b] = at(i, j), p = F(a, b), u0 = F(a - e, b), u1 = F(a + e, b), v0 = F(a, b - e), v1 = F(a, b + e);
      const ux = u1[0] - u0[0], uy = u1[1] - u0[1], uz = u1[2] - u0[2], vx = v1[0] - v0[0], vy = v1[1] - v0[1], vz = v1[2] - v0[2];
      let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = (hypot(...n) || 1) * side; n = n.map((q) => q / l);
      const k = this.add([p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift], n, m);
      seen.set(key, k); return k;
    };
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
      const m = pick(i, j); if (!m) continue;
      const q = [point(i, j, m), point(i + 1, j, m), point(i + 1, j + 1, m), point(i, j + 1, m)];
      this.tri(q[0], q[1], q[2]); this.tri(q[0], q[2], q[3]);
    }
  }
  // A flat polygon, in order, facing n
  flat(points, n, m) { const v = points.map((p) => this.add(p, n, m)); for (let i = 1; i < v.length - 1; i++) this.tri(v[0], v[i], v[i + 1]); }
  // A box with rounded edges when soft is above 0, otherwise a plain one
  box(x, y, f, w, h, l, m) {
    const c = [x, y, -f], r = [w / 2, h / 2, l / 2];
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
      const a = (k + 1) % 3, b = (k + 2) % 3, n = [0, 0, 0]; n[k] = s;
      this.flat([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const p = [...c]; p[k] += s * r[k]; p[a] += i * r[a]; p[b] += j * r[b]; return p; }), n, m);
    }
  }
  // A pebble: round, or closer to a box when n is large
  pebble(x, y, f, w, h, l, m, n = 3, nu = 10, nv = 6) {
    const F = (a, b) => { const d = [cos(b) * sin(a), sin(b), cos(b) * cos(a)], k = pow(pow(abs(d[0]), n) + pow(abs(d[1]), n) + pow(abs(d[2]), n), -1 / n) / 2; return [x + d[0] * k * w, y + d[1] * k * h, -f + d[2] * k * l]; };
    this.grid(F, nu + 1, nv + 1, (i, j) => [(i / nu) * 2 * PI, lerp(-1.5, 1.5, j / nv)], () => m);
  }
  // Turned round the axle, which is x. line: points [x, radius, material of the ring from here to the next one]
  lathe(line, n, from = 0) {
    for (let k = 0; k < line.length - 1; k++) {
      const [x0, r0, m] = line[k], [x1, r1] = line[k + 1]; if (!m) continue;
      const l = hypot(x1 - x0, r1 - r0), nx = -(r1 - r0) / l, nr = (x1 - x0) / l, row = [];
      for (let i = 0; i <= n; i++) { const a = from + (i / n) * 2 * PI, y = cos(a), z = sin(a), N = [nx, nr * y, nr * z]; row.push([this.add([x0, r0 * y, r0 * z], N, m), this.add([x1, r1 * y, r1 * z], N, m)]); }
      for (let i = 0; i < n; i++) { this.tri(row[i][0], row[i + 1][0], row[i + 1][1]); this.tri(row[i][0], row[i + 1][1], row[i][1]); }
    }
  }
  // Another shape, turned by half round when it belongs on the left
  put(o, x, y, f, left = false) {
    const k = this.sur.length, s = left ? -1 : 1;
    for (let i = 0; i < o.sur.length; i++) { this.pos.push(x + s * o.pos[i * 3], y + o.pos[i * 3 + 1], -f + s * o.pos[i * 3 + 2]); this.nor.push(s * o.nor[i * 3], o.nor[i * 3 + 1], s * o.nor[i * 3 + 2]); }
    for (const v of o.col) this.col.push(v); for (const v of o.sur) this.sur.push(v); for (const v of o.lamp) this.lamp.push(v); for (const v of o.ix) this.ix.push(k + v);
  }
  // colour: bakes the paint in, for drawing a car as one plain mesh
  build(colour) {
    const g = new THREE.BufferGeometry(), c = colour && new THREE.Color(colour), col = Float32Array.from(this.col);
    if (c) for (let i = 0; i < this.sur.length; i++) if (this.sur[i] === S.paint) { col[i * 3] *= c.r; col[i * 3 + 1] *= c.g; col[i * 3 + 2] *= c.b; }
    const put = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(Float32Array.from(a), k));
    put('position', this.pos, 3); put('normal', this.nor, 3); put('color', col, 3); put('surface', this.sur, 1);
    if (c) put('glow', this.lamp.map((l) => (l === HEAD || l === TAIL ? 0.8 : 0)), 1); else put('lamp', this.lamp, 1);
    g.setIndex(this.ix); g.computeBoundingSphere();
    return g;
  }
}
const ids = new Map(), id = (m) => { if (!ids.has(m)) ids.set(m, ids.size); return ids.get(m); };

/* ---------- Outlines ---------- */
// A rounded rectangle from -1 to 1, seen from above, by angle. 0 is the front, a quarter turn is the right side. The higher n, the sharper the corners.
const outline = (a, n) => { const s = sin(a), c = cos(a), k = pow(pow(abs(s), n) + pow(abs(c), n), -1 / n); return [s * k, c * k]; };
const byX = (x, n, back = false) => atan2(x, (back ? -1 : 1) * pow(1 - pow(x, n), 1 / n)); // the angle where the outline is at x, on the front or back
const byF = (f, n) => atan2(pow(1 - pow(abs(f), n), 1 / n), f); // the same for a place along the right side

/* ---------- A car: sedan, hatchback, SUV, coupe, sports car ---------- */
const FRONT = curve([0, 0.12], [0.15, 0.03], [0.4, 0], [0.62, 0.035], [0.85, 0.12], [1, 0.26]);
const BACK = curve([0, 0.1], [0.2, 0.015], [0.45, 0], [0.62, 0.02], [0.85, 0.06], [1, 0.15]);
const SIDE = curve([0, 0.07], [0.1, 0.035], [0.35, 0.012], [0.6, 0], [0.76, 0.004], [0.8, 0.022], [0.9, 0.04], [0.97, 0.07], [1, 0.115]);

function car(spec, level) {
  const o = new Shape(), { w, l, h, low, r, wheels, cab, n = 4.6 } = spec, W = w / 2, L = l / 2, shell = level === 3, near = level === 0, R = r + 0.05, cut = shell ? 0.05 : 0;
  const front = spec.front ?? FRONT, back = spec.back ?? BACK, side = spec.side ?? SIDE, hips = spec.hips ?? 0, flare = spec.flare ?? 0.02;
  const top = (c) => spec.shoulder(c) - cut;

  // The body up to the shoulder line, by angle and height
  const body = (a, y) => {
    const [x0, c] = outline(a, n), q = clamp((y - low) / (spec.shoulder(c) - low), 0, 1), end = smooth(0.5, 0.95, abs(c));
    const f = c * (L - end * (c > 0 ? front(q) : back(q)) - cut);
    let x = x0 * (W - side(q) - cut + hips * smooth(-0.1, -0.5, c) * smooth(-1.05, -0.7, c) * smooth(0.35, 0.8, q));
    if (!shell) for (const g of wheels) x += sign(x0) * flare * smooth(R + 0.13, R, hypot(f - g, y - r)) * smooth(0.7, 0.95, abs(x0));
    return [x, y, -f];
  };
  const angleAt = (f) => { let c = f / L; for (let k = 0; k < 4; k++) c += (f + body(byF(c, n), 0.6)[2]) / L; return byF(c, n); };
  const wells = [], half = []; // columns from the front middle round the right side to the back middle: angle, and where the body ends below
  const column = (a, lowest = low) => half.push([a, lowest]);
  const arch = (g) => {
    if (shell) return;
    const steps = [[1, 0.9, 0.65, 0.35, 0, -0.35, -0.65, -0.9, -1], [1, 0.62, 0, -0.62, -1], [1, 0.5, -0.5, -1]][level];
    steps.forEach((k, i) => {
      const a = angleAt(g + R * k), y = r + R * sqrt(max(0, 1 - k * k));
      if (i === 0) column(angleAt(g + R + 0.012));
      column(a, max(low, y)); wells.push([a, max(low, y), i === 0, g]);
      if (i === steps.length - 1) column(angleAt(g - R - 0.012));
    });
  };
  for (const x of [[0, 0.3, 0.55, 0.74, 0.86], [0, 0.45, 0.8], [0, 0.72], [0, 0.72]][level]) column(byX(x, n));
  for (const c of [[0.94, 0.88, 0.81], [0.92, 0.82], [0.86], [0.86]][level]) column(byF(c, n));
  arch(wheels[0]);
  const gap = [wheels[0] - R, wheels[1] + R], mids = shell ? [0.6, 0, -0.6].map((c) => c * L) : (near ? [0.25, 0.5, 0.75] : [0.5]).map((t) => lerp(...gap, t));
  for (const f of mids) column(angleAt(f));
  arch(wheels[1]);
  for (const c of [[-0.82, -0.89, -0.95], [-0.83, -0.93], [-0.88], [-0.88]][level]) column(byF(c, n));
  for (const x of [[0.86, 0.74, 0.5, 0.25, 0], [0.8, 0.4, 0], [0.72, 0], [0.72, 0]][level]) column(byX(x, n, true));
  const ring = [...half, ...half.slice(1, -1).reverse().map(([a, y]) => [2 * PI - a, y]), [2 * PI, half[0][1]]];
  const rows = [[0, 0.14, 0.32, 0.55, 0.76, 0.8, 0.89, 0.96, 1], [0, 0.3, 0.76, 0.81, 0.93, 1], [0, 0.45, 0.8, 1], [0, 0.45, 0.8, 1]][level], split = 0.76;
  const height = (a, lowest, q) => { const t = top(outline(a, n)[1]), m = max(lerp(low, t, split), lerp(lowest, t, 0.3)); return q >= split ? lerp(m, t, (q - split) / (1 - split)) : lerp(lowest, m, q / split); }; // rows above an arch move up when it is high
  const cladding = spec.cladding && near ? SILL : null;
  o.grid(body, ring.length, rows.length, (i, j) => [ring[i][0], height(ring[i][0], ring[i][1] + (shell ? 0.05 : 0), rows[j])], (i, j) => (j === 0 && near ? cladding ?? (abs(cos(ring[i][0])) < 0.75 || spec.skirt ? SILL : PAINT) : PAINT), -1);

  // The lid on top: bonnet and boot. The part under the cabin is left out.
  const crown = spec.crown ?? 0.055, qs = [[-1, -0.93, -0.7, -0.35, 0, 0.35, 0.7, 0.93, 1], [-1, -0.8, 0, 0.8, 1], [-1, 0, 1], [-1, 0, 1]][level];
  const lid = (a, q) => { const c = outline(a, n)[1], y = top(c), p = body(a, y); return [p[0] * q, y + crown * (1 - pow(abs(q), 2.4)) * smooth(1, 0.72, abs(c)), p[2]]; };
  const lids = half.filter(([a], i) => a > 0.05 && a < PI - 0.05 && (i === 0 || a > half[i - 1][0] + 1e-6)).map(([a]) => a);
  if (!shell) for (const f of [cab.F0 - 0.1, cab.B0 + 0.1]) lids.push(angleAt(f)); // one row close to each window
  lids.push(0.002, PI - 0.002); lids.sort((x, y) => x - y);
  o.grid(lid, lids.length, qs.length, (i, j) => [lids[i], qs[j]], (i, j) => { const f0 = -body(lids[i], 0.8)[2], f1 = -body(lids[i + 1], 0.8)[2]; return !shell && abs(qs[j] + qs[j + 1]) < 1.4 && f0 < cab.F0 - 0.05 && f1 > cab.B0 + 0.05 ? null : PAINT; }, 1);

  // The cabin: from the shoulder to the edge of the roof is 0 to 1, from 1 to 2 it rolls over into the roof
  const cn = cab.n ?? 4.2, crest = cab.crown ?? 0.04, arc = (f, v) => { const m = lerp(cab.F1 + cab.B1, cab.F1 + cab.B1, v) / 2, k = (f - m) / ((cab.F1 - cab.B1) / 2 + 0.25); return h - 0.055 - crest * 0.55 - (cab.drop ?? 0.05) * k * k - (cab.fall ?? 0) * smooth(0, -1.1, k) - cut; };
  const wall = (a, v) => {
    const [x0, c] = outline(a, cn), bow = 4 * v * (1 - v), F = lerp(cab.F0, cab.F1, v) + 0.035 * bow - cut, B = lerp(cab.B0, cab.B1, v) - (cab.bow ?? 0.035) * bow + cut, f = (F + B) / 2 + (c * (F - B)) / 2;
    return [x0 * (lerp(cab.w0, cab.w1, v) + 0.022 * bow - cut), lerp(top(clamp(f / L, -1, 1)) - 0.03, arc(f, v), v), -f];
  };
  const cabin = (a, v) => {
    if (v <= 1) return wall(a, v);
    const t = v - 1, p = wall(a, 1), q = wall(a, 1.07), s = 1 - 0.1 / hypot(q[0], q[2] + (cab.F1 + cab.B1) / 2 || 1), m = -(cab.F1 + cab.B1) / 2, e = [q[0] * s, q[1] + 0.004, m + (q[2] - m) * s];
    return [0, 1, 2].map((k) => (1 - t) * (1 - t) * p[k] + 2 * t * (1 - t) * q[k] + t * t * e[k]);
  };
  const G = 'glass', K = 'edge', P = 'paint', cols = [];
  const glassy = level === 0 ? 0.012 : 0;
  const pane = (list, tag = G) => { // black edges round the glass
    if (glassy) cols.push([list[0], K], ...[lerp(list[0], list[1], 0.12), ...list.slice(1, -1), lerp(list.at(-1), list.at(-2), 0.12)].map((a, i, all) => [a, i === all.length - 1 ? K : tag]));
    else list.slice(0, -1).forEach((a) => cols.push([a, tag]));
  };
  const f0 = (x) => byX(x, cn), b0 = (x) => byX(x, cn, true), s0 = (c) => byF(c, cn);
  if (shell) { for (const a of [0, 0.75, 1.1, PI / 2, 2, 2.4]) cols.push([a, P]); } else {
    // Half of the front window, the doors from front to back, half of the back window
    const wind = level === 0 ? [0, 0.4, 0.7, 0.87] : level === 1 ? [0, 0.6, 0.87] : [0, 0.87];
    wind.map(f0).forEach((a, i, all) => { if (i < all.length - 1) cols.push([a, G]); });
    cols.push([f0(0.875), P]);
    cab.panes.forEach(([a, b], i) => { pane((near ? [a, (a + b) / 2, b] : [a, b]).map(s0)); if (i < cab.panes.length - 1) { if (!glassy) cols.push([s0(b), K]); } else cols.push([s0(b), P]); });
    const rear = level === 0 ? [0.83, 0.6, 0.3] : level === 1 ? [0.83, 0.5] : [0.83];
    rear.map(b0).forEach((a) => cols.push([a, G]));
  }
  cols.push([PI, null]);
  cols.sort((x, y) => x[0] - y[0]);
  const loop = [...cols, ...cols.slice(1, -1).reverse().map(([a], i) => [2 * PI - a, cols[cols.length - 3 - i]?.[1]])].map((c) => [...c]);
  // On the left the cell after a column is the mirror of the cell before it on the right
  loop[cols.length - 1][1] = cols[cols.length - 2][1]; loop.push([2 * PI, null]);
  const vs = [[0, 0.1, 0.14, 0.5, 0.86, 0.9, 1, 1.35, 1.7, 2], [0, 0.12, 0.88, 1, 1.5, 2], [0, 0.12, 0.88, 1, 2], [0, 1, 2]][level];
  const band = level === 0 ? (j) => (j === 0 ? P : j === 1 || j === 4 ? K : j < 4 ? G : P) : level === 3 ? () => P : (j) => (j === 1 ? G : P);
  const hatch = cab.back === 'none';
  o.grid(cabin, loop.length, vs.length, (i, j) => [loop[i][0], vs[j]], (i, j) => {
    const v = band(j), t = loop[i][1], rearCell = cos((loop[i][0] + loop[i + 1][0]) / 2) < -0.9;
    if (v === P || t === P || (hatch && rearCell && t !== K)) return PAINT;
    return v === K || t === K ? GLOSS : GLASS;
  }, -1);
  const roofs = [0.002, ...cols.map((c) => c[0]).filter((a) => a > 0.15 && a < PI - 0.15), PI - 0.002], roof = (a, q) => { const p = cabin(a, 2); return [p[0] * q, p[1] + crest * ((1 - q * q) * (1 - outline(a, cn)[1] ** 2)) ** 2, p[2]]; };
  const rq = [[-1, -0.6, -0.2, 0.2, 0.6, 1], [-1, 0, 1], [-1, 1], [-1, 1]][level];
  o.grid(roof, roofs.length, rq.length, (i, j) => [roofs[i], rq[j]], (i, j) => (spec.sunroof && near && j > 0 && j < rq.length - 2 && roofs[i] > 0.9 && roofs[i + 1] < 1.9 ? GLOSS : PAINT), 1);

  if (shell) { // closed below, plus the wheels, so that the shadow is whole
    const under = ring.slice(0, -1).map(([a]) => body(a, low + 0.05)); o.flat(under, [0, -1, 0], PAINT);
    for (const g of wheels) for (const s of [-1, 1]) { const q = new Shape(); q.lathe([[-0.1, 0, PAINT], [-0.1, r - 0.03, PAINT], [0.07, r - 0.03, PAINT], [0.07, 0]], 8); o.put(q, s * (W - 0.14), r, g, s < 0); }
    return o;
  }

  /* Inside the arches, and a floor */
  if (level < 2) wells.slice(1).forEach(([a, y, first, g], i) => {
    if (first) return; const [b, z] = wells[i];
    for (const s of [-1, 1]) { const p = body(s * a, y), q = body(s * b, z); o.flat([p, q, [s * (W - 0.42), q[1], q[2]], [s * (W - 0.42), p[1], p[2]]], [0, (r - p[1]) / R, (-g - p[2]) / R], DARK); }
  });
  for (const g of wheels) for (const s of [-1, 1]) {
    const x = s * (level < 2 ? W - 0.42 : W - 0.1), e = R + 0.03; o.flat([[x, low, -(g + e)], ...Array.from({ length: 7 }, (_, i) => [x, r + e * sin((i / 6) * PI), -(g + e * cos((i / 6) * PI))]), [x, low, -(g - e)]], [s, 0, 0], DARK);
  }
  o.flat([[-W + 0.2, low + 0.02, -L + 0.3], [W - 0.2, low + 0.02, -L + 0.3], [W - 0.2, low + 0.02, L - 0.25], [-W + 0.2, low + 0.02, L - 0.25]], [0, -1, 0], DARK);

  /* Sheets on the body: from angle a0 to a1, between two heights that may change along the way */
  const sheet = (a0, a1, y0, y1, m, lift, nu = 5, nv = 2) => {
    const lo = typeof y0 === 'function' ? y0 : () => y0, hi = typeof y1 === 'function' ? y1 : () => y1;
    const mid = abs(hi(0.5) - lo(0.5)), p = body(a0, lo(0)), q = body(a1, lo(1)), far = hypot(p[0] - q[0], p[2] - q[2]);
    const steps = level === 2 ? 2 : max(2, 1 + Math.ceil(far / (near ? 0.1 : 0.2))); nv = level ? 2 : 1 + Math.ceil(mid / 0.07); lift += near ? 0.005 : 0.012;
    o.grid(body, steps, nv, (i, j) => { const t = i / (steps - 1); return [lerp(a0, a1, t), lerp(lo(t), hi(t), j / (nv - 1))]; }, () => m, -1, lift);
  };
  const both = (a0, a1, ...rest) => { sheet(a0, a1, ...rest); sheet(-a0, -a1, ...rest); };
  const X = (x) => byX(x, n), Y = (x) => byX(x, n, true), Z = (c) => byF(c, n);
  spec.face({ o, sheet, both, X, Y, Z, body, level, near, top, W, L, angleAt, lid, cabin });

  if (near) { // gaps round the doors, handles
    for (const f of spec.doors) { const a = angleAt(f), d = 0.0035 / L; both(a - d, a + d, low + 0.1, top(f / L) - 0.03, DARK, 0); }
    for (const f of spec.grips) for (const s of [-1, 1]) { const y = low + (top(f / L) - low) * 0.86, p = body(s * angleAt(f), y); o.pebble(p[0] + s * 0.012, y, f, 0.035, 0.03, 0.19, PAINT, 3, 6, 4); }
  }
  if (level < 2) for (const s of [-1, 1]) { // mirrors
    const f = cab.F0 - (spec.mirror ?? 0.42), y = top(f / L) + 0.085, p = body(s * angleAt(f), top(f / L));
    o.pebble(p[0] + s * 0.075, y, f, 0.21, 0.135, 0.13, spec.darkMirrors ? BLACK : PAINT, 3.2, near ? 10 : 6, near ? 6 : 3);
    if (near) { o.box(p[0] + s * 0.0, y - 0.055, f, 0.12, 0.025, 0.05, BLACK); o.flat([[-0.08, -0.045], [0.08, -0.045], [0.08, 0.045], [-0.08, 0.045]].map(([i, j]) => [p[0] + s * 0.075 + i, y + j, -f + 0.0665]), [0, 0, 1], CHROME); }
  }
  if (near && spec.rails) for (const s of [-1, 1]) { const x = cab.w1 - 0.1; for (let k = 0; k < 4; k++) { const f = lerp(cab.F1 - 0.35, cab.B1 + 0.3, (k + 0.5) / 4), e = (cab.F1 - cab.B1 - 0.65) / 8; const y0 = arc(f + e, 1), y1 = arc(f - e, 1), q = 0.075; o.flat([[s * (x - 0.018), y0 + q + 0.02, -f - e], [s * (x + 0.018), y0 + q, -f - e], [s * (x + 0.018), y1 + q, -f + e], [s * (x - 0.018), y1 + q + 0.02, -f + e]], [0, 1, 0], ALLOY); o.flat([[s * (x + 0.018), y0 + 0.03, -f - e], [s * (x + 0.018), y0 + q, -f - e], [s * (x + 0.018), y1 + q, -f + e], [s * (x + 0.018), y1 + 0.03, -f + e]], [s, 0, 0], BLACK); } }
  if (level === 2) for (const g of wheels) for (const s of [-1, 1]) { const q = new Shape(); q.lathe([[-0.1, r, TYRE], [0.1, r, TYRE], [0.1, r * 0.68, GREY], [0.08, 0]], 8); o.put(q, s * (W - 0.12), r, g, s < 0); }
  return o;
}

/* ---------- Wheels. The outside looks along +x. ---------- */
function wheel({ r, wide = 0.22, rim = 0.68, spokes = 5, twin = 0.16, thick = 0.028, colour = ALLOY, steel = false }, level) {
  const o = new Shape(), n = level ? 14 : 18, e = wide / 2, q = r * rim;
  if (level) {
    o.lathe([[-e, q, TYRE], [-e + 0.015, r, TYRE], [e - 0.015, r, TYRE], [e, q, colour], [e - 0.025, q * 0.94, DARK], [e - 0.05, 0]], n);
    if (!steel) for (let k = 0; k < spokes; k++) spoke(o, (k / spokes) * 2 * PI, 0.02, q * 0.96, e - 0.012, e - 0.03, twin ? thick * 1.9 : thick * 1.2, 0, colour);
    return o;
  }
  o.lathe([[-e, q, TYRE], [-e - 0.004, r * 0.9, TYRE], [-e + 0.025, r, TYRE], [e - 0.025, r, TYRE], [e + 0.004, r * 0.92, TYRE], [e, q + 0.012, TYRE], [e - 0.006, q, colour], [e - 0.014, q * 0.955, colour], [e - 0.1, q * 0.93]], n);
  if (steel) {
    o.lathe([[e - 0.1, q * 0.93, colour], [e - 0.13, q * 0.8, colour], [e - 0.03, q * 0.5, colour], [e - 0.03, q * 0.32, colour], [e + 0.03, q * 0.3, colour], [e + 0.035, 0]], n);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * 2 * PI, c = q * 0.66, x = e - 0.075; const ring = Array.from({ length: 6 }, (_, i) => { const b = (i / 6) * 2 * PI, y = c + cos(b) * 0.032, z = sin(b) * 0.032; return [x + 0.012 - cos(b) * 0.02, y * cos(a) - z * sin(a), y * sin(a) + z * cos(a)]; }); o.flat(ring, [0.86, 0.5 * cos(a), 0.5 * sin(a)], DARK); }
    return o;
  }
  o.lathe([[e - 0.1, q * 0.93, DARK], [e - 0.1, q * 0.78, IRON], [e - 0.095, q * 0.3, DARK], [e - 0.06, 0]], n); // brake disc deep inside
  for (let k = 0; k < spokes; k++) {
    const a = (k / spokes) * 2 * PI;
    if (twin) for (const s of [-1, 1]) spoke(o, a, 0.035, q * 0.97, e - 0.008, e - 0.034, thick, s * twin, colour);
    else spoke(o, a, 0.035, q * 0.97, e - 0.008, e - 0.034, thick, 0, colour);
  }
  o.lathe([[e - 0.06, q * 0.24, colour], [e - 0.022, q * 0.2, colour], [e - 0.018, q * 0.12, GLOSS], [e - 0.015, 0]], 8);
  return o;
}
// From the hub to the rim. open: how far, in radians, the outer end is turned away
function spoke(o, a, r0, r1, xOut, xIn, thick, open, m) {
  const at = (r, side, x) => { const t = a + open * ((r - r0) / (r1 - r0)) + 0; return [x, r * cos(t) - side * sin(t), r * sin(t) + side * cos(t)]; };
  const b = thick * 0.8, c = thick * 0.5, s = [0, -sin(a), cos(a)];
  o.flat([at(r0, -b, xIn), at(r0, b, xIn), at(r1, c, xOut), at(r1, -c, xOut)], [0.99, -0.1 * cos(a), -0.1 * sin(a)], m);
  for (const k of [-1, 1]) o.flat([at(r0, k * b, xIn), at(r1, k * c, xOut), at(r1, k * c, xOut - 0.045), at(r0, k * b, xIn - 0.045)], s.map((v) => v * k), m);
}

/* ---------- The faces of the cars ---------- */
function plate(k, back, y, wide = 0.26, m = PLATE) { // a sign with a few marks that are no letters
  const { sheet, X, Y, near, level } = k; if (level === 2) return;
  const E = back ? Y : X, put = (x0, x1, y0, y1, mm, lift) => { const s = (x) => (x < 0 ? -1 : 1) * E(abs(x)), wrap = (v) => (back && v < 0 ? v + 2 * PI : v); sheet(wrap(s(x0)), wrap(s(x1)), y0, y1, mm, lift, 3); };
  put(-wide * 1.05, wide * 1.05, y - 0.063, y + 0.063, BLACK, 0.008); put(-wide, wide, y - 0.054, y + 0.054, m, 0.011);
  if (near) for (const [x, w] of [[-0.72, 0.1], [-0.46, 0.13], [-0.2, 0.1], [0.14, 0.13], [0.4, 0.1], [0.68, 0.13]]) put((x - w / 2) * wide * 1.0, (x + w) * wide, y - 0.026, y + 0.026, INK, 0.018);
}
const slope = (a, b, bend = 0) => (t) => lerp(a, b, t) + bend * 4 * t * (1 - t);
// Lamps that run round a corner. a0 to a1: angles, y: lower and upper edge by t
function headLamp({ both, near, level }, a0, a1, lo, hi, { beams = 2, strip = 'low' } = {}) {
  both(a0, a1, lo, hi, GLOSS, 0.004, 8, near ? 3 : 2);
  const A = (t) => lerp(a0, a1, t), at = (k) => (t) => lerp(lo(t), hi(t), k), part = (t0, t1, k0, k1, m, lift, nu) => both(A(t0), A(t1), (t) => at(k0)(lerp(t0, t1, t)), (t) => at(k1)(lerp(t0, t1, t)), m, lift, nu);
  if (level === 2) { part(0.15, 0.8, 0.2, 0.8, BULB, 0.01, 2); return; }
  if (near) { part(0.05, 0.93, 0.1, 0.9, GREY, 0.006, 7); }
  for (let k = 0; k < beams; k++) { const t = 0.13 + (0.62 / beams) * k, e = 0.5 / beams; if (near) part(t - 0.02, t + e + 0.02, 0.26, 0.9, DARK, 0.008, 4); part(t, t + e, 0.34, 0.82, BULB, 0.011, 4); }
  if (strip === 'low') part(0.03, 0.95, 0.07, 0.2, DAY, 0.011, 8); else if (strip === 'high') part(0.03, 0.95, 0.84, 0.96, DAY, 0.011, 8);
}
function tailLamp({ both, near, level }, a0, a1, lo, hi, { style = 'bar' } = {}) {
  both(a0, a1, lo, hi, level === 2 ? TAILS : RED, 0.005, 8, near ? 3 : 2); if (level === 2) return;
  const A = (t) => lerp(a0, a1, t), part = (t0, t1, k0, k1, m, lift, nu = 5) => both(A(t0), A(t1), (t) => { const q = lerp(t0, t1, t); return lerp(lo(q), hi(q), k0); }, (t) => { const q = lerp(t0, t1, t); return lerp(lo(q), hi(q), k1); }, m, lift, nu);
  if (style === 'bar') { part(0.05, 0.95, 0.62, 0.86, TAILS, 0.009, 8); part(0.05, 0.55, 0.14, 0.5, STOPS, 0.009); if (near) { part(0.6, 0.78, 0.14, 0.5, AMBER, 0.009, 3); part(0.82, 0.94, 0.14, 0.5, WHITE, 0.009, 3); } }
  else if (style === 'frame') { part(0.05, 0.95, 0.78, 0.93, TAILS, 0.009, 8); part(0.05, 0.95, 0.07, 0.22, TAILS, 0.009, 8); part(0.1, 0.5, 0.34, 0.66, STOPS, 0.009); if (near) { part(0.55, 0.75, 0.34, 0.66, AMBER, 0.009, 3); part(0.78, 0.9, 0.34, 0.66, WHITE, 0.009, 3); } }
  else { part(0.06, 0.94, 0.55, 0.92, TAILS, 0.009, 4); part(0.06, 0.94, 0.3, 0.52, STOPS, 0.009, 4); if (near) part(0.06, 0.94, 0.08, 0.27, WHITE, 0.009, 4); }
}
// An opening with bars. y0 and y1 are its edges, half its width as a share of the car
function grille({ sheet, X, level, near }, half, y0, y1, bars, m = CHROME, frame = null) {
  const a = X(half);
  if (frame && level < 2) sheet(-a * 1.05, a * 1.05, y0 - 0.014, y1 + 0.014, frame, 0.004, 9);
  sheet(-a, a, y0, y1, DARK, 0.007, 9);
  if (near) for (let k = 1; k <= bars; k++) { const y = lerp(y0, y1, k / (bars + 1)); sheet(-a * 0.985, a * 0.985, y - 0.006, y + 0.006, m, 0.013, 9); }
}
function pipes({ o, near, L }, x, y, list = [0], rr = 0.04, inset = 0.13) {
  if (!near) return;
  for (const s of [-1, 1]) for (const d of list) { const q = new Shape(); q.lathe([[-0.08, rr, CHROME], [0.06, rr, CHROME], [0.06, rr * 0.82, DARK], [-0.02, rr * 0.8, DARK], [-0.02, 0]], 12); // turned from the axle to the back
    for (let i = 0; i < q.sur.length; i++) { const P = q.pos, N = q.nor, [a, b, c] = P.slice(i * 3, i * 3 + 3), [u, v, w] = N.slice(i * 3, i * 3 + 3); P[i * 3] = c; P[i * 3 + 1] = b; P[i * 3 + 2] = a; N[i * 3] = w; N[i * 3 + 1] = v; N[i * 3 + 2] = u; }
    for (let i = 0; i < q.ix.length; i += 3) [q.ix[i + 1], q.ix[i + 2]] = [q.ix[i + 2], q.ix[i + 1]];
    o.put(q, s * (x + d), y, -(L - inset)); }
}
const backwards = (t) => 2 * PI - t; // the back of a sheet that crosses the middle of the tail

const SEDAN = {
  l: 4.8, w: 1.86, h: 1.45, low: 0.19, r: 0.335, wheels: [1.42, -1.4], doors: [0.98, -0.1, -1.0], grips: [0.08, -0.86],
  shoulder: curve([-1, 0.98], [-0.8, 1.015], [-0.4, 0.985], [0.1, 0.945], [0.42, 0.905], [0.75, 0.81], [1, 0.7]),
  cab: { F0: 0.98, F1: 0.1, B1: -1.12, B0: -1.86, w0: 0.8, w1: 0.6, panes: [[0.76, 0.1], [0.05, -0.66]] },
  rim: { spokes: 5, twin: 0.17 },
  face(k) {
    const { sheet, both, X, Y, Z, near } = k;
    headLamp(k, X(0.5), Z(0.83), slope(0.615, 0.67), slope(0.7, 0.775, 0.01));
    grille(k, 0.44, 0.47, 0.67, 5, CHROME, CHROME); grille(k, 0.62, 0.26, 0.38, 2, BLACK);
    if (near) both(X(0.72), X(0.88), 0.29, 0.38, DARK, 0.006, 4);
    tailLamp(k, Y(0.42), Z(-0.86), slope(0.71, 0.77), slope(0.87, 0.9));
    plate(k, false, 0.42); plate(k, true, 0.79, 0.27);
    sheet(Y(0.89), backwards(Y(0.89)), 0.21, 0.36, SILL, 0.005, 9); if (near) { sheet(Y(0.36), backwards(Y(0.36)), 0.885, 0.9, CHROME, 0.006, 7); both(Y(0.8), Y(0.6), 0.42, 0.45, RED, 0.006, 3); }
    pipes(k, 0.56, 0.27);
  },
};
const SUV = {
  l: 4.8, w: 1.94, h: 1.72, low: 0.27, r: 0.375, wheels: [1.45, -1.42], doors: [0.98, -0.06, -0.98], grips: [0.12, -0.8], cladding: true, rails: true, flare: 0.035, mirror: 0.34, sunroof: true,
  front: curve([0, 0.12], [0.15, 0.03], [0.4, 0], [0.7, 0.02], [0.88, 0.06], [1, 0.17]),
  shoulder: curve([-1, 1.1], [-0.8, 1.14], [-0.4, 1.12], [0.1, 1.09], [0.42, 1.07], [0.75, 1.01], [1, 0.92]),
  cab: { F0: 1.12, F1: 0.42, B1: -1.95, B0: -2.16, w0: 0.83, w1: 0.68, n: 5, drop: 0.045, bow: 0.02, panes: [[0.8, 0.29], [0.25, -0.28], [-0.33, -0.8]] },
  rim: { spokes: 6, twin: 0, thick: 0.045 },
  face(k) {
    const { sheet, both, X, Y, Z, near } = k;
    headLamp(k, X(0.52), Z(0.85), slope(0.8, 0.84), slope(0.9, 0.95), { strip: 'high' });
    grille(k, 0.47, 0.6, 0.86, 4, GREY, GLOSS); grille(k, 0.66, 0.34, 0.47, 2, BLACK); sheet(-X(0.6), X(0.6), 0.29, 0.325, ALLOY, 0.008, 7);
    if (near) both(X(0.7), X(0.86), 0.44, 0.55, DARK, 0.006, 4), both(X(0.75), X(0.83), 0.47, 0.52, WHITE, 0.01, 3);
    tailLamp(k, Y(0.62), Z(-0.87), slope(0.8, 0.84), slope(1.0, 1.04), { style: 'frame' });
    plate(k, false, 0.53); plate(k, true, 0.74, 0.27);
    sheet(Y(0.86), backwards(Y(0.86)), 0.3, 0.5, SILL, 0.005, 9); sheet(Y(0.5), backwards(Y(0.5)), 0.31, 0.36, ALLOY, 0.009, 7);
    if (near) { sheet(Y(0.55), backwards(Y(0.55)), 0.875, 0.905, GLOSS, 0.006, 7); both(Y(0.82), Y(0.62), 0.53, 0.56, RED, 0.008, 3); }
  },
};
const HATCH = {
  l: 4.4, w: 1.81, h: 1.49, low: 0.19, r: 0.32, wheels: [1.34, -1.27], doors: [0.92, -0.14, -0.95], grips: [0.04, -0.8],
  front: curve([0, 0.12], [0.15, 0.03], [0.4, 0], [0.62, 0.03], [0.85, 0.1], [1, 0.24]), back: curve([0, 0.09], [0.2, 0.015], [0.45, 0], [0.62, 0.02], [0.85, 0.05], [1, 0.09]),
  shoulder: curve([-1, 1.0], [-0.8, 1.02], [-0.4, 0.98], [0.1, 0.945], [0.42, 0.92], [0.75, 0.84], [1, 0.72]),
  cab: { F0: 1.06, F1: 0.3, B1: -1.6, B0: -2.0, w0: 0.78, w1: 0.62, n: 4.4, bow: 0.02, panes: [[0.78, 0.16], [0.11, -0.6]] },
  rim: { spokes: 9, twin: 0, thick: 0.026 },
  face(k) {
    const { sheet, both, X, Y, Z, near } = k;
    headLamp(k, X(0.55), Z(0.8), slope(0.62, 0.7), slope(0.73, 0.81, 0.012));
    grille(k, 0.5, 0.64, 0.7, 1, CHROME); grille(k, 0.6, 0.27, 0.45, 3, BLACK);
    if (near) both(X(0.7), X(0.86), 0.3, 0.42, DARK, 0.006, 4);
    tailLamp(k, Y(0.58), Z(-0.84), slope(0.72, 0.78), slope(0.92, 0.955), { style: 'frame' });
    plate(k, false, 0.51); plate(k, true, 0.66, 0.27); sheet(Y(0.89), backwards(Y(0.89)), 0.21, 0.37, SILL, 0.005, 9);
    if (near) both(Y(0.84), Y(0.66), 0.41, 0.44, RED, 0.006, 3);
    spoilerLip(k, 0.6, -0.02);
  },
};
const COUPE = {
  l: 4.4, w: 1.82, h: 1.34, low: 0.17, r: 0.325, wheels: [1.34, -1.3], doors: [0.86, -0.42], grips: [-0.26], mirror: 0.4, hips: 0.02,
  shoulder: curve([-1, 0.93], [-0.8, 0.965], [-0.45, 0.945], [0.05, 0.895], [0.42, 0.865], [0.75, 0.78], [1, 0.62]),
  cab: { F0: 0.82, F1: -0.02, B1: -0.95, B0: -1.88, w0: 0.77, w1: 0.56, n: 3.8, drop: 0.045, crown: 0.028, panes: [[0.76, 0.02], [-0.03, -0.62]] },
  rim: { spokes: 5, twin: 0.2, thick: 0.024, colour: GREY },
  face(k) {
    const { sheet, both, X, Y, Z, near } = k;
    headLamp(k, X(0.52), Z(0.8), slope(0.56, 0.62), slope(0.63, 0.725, 0.012));
    grille(k, 0.42, 0.42, 0.585, 6, GREY, GLOSS); grille(k, 0.6, 0.23, 0.34, 1, BLACK);
    if (near) both(X(0.7), X(0.88), 0.25, 0.38, DARK, 0.006, 4);
    tailLamp(k, Y(0.4), Z(-0.88), slope(0.72, 0.75), slope(0.83, 0.86));
    plate(k, false, 0.385); plate(k, true, 0.56, 0.27); sheet(Y(0.89), backwards(Y(0.89)), 0.19, 0.36, SILL, 0.005, 9);
    if (near) both(Y(0.82), Y(0.62), 0.4, 0.425, RED, 0.006, 3);
    pipes(k, 0.55, 0.26, [-0.045, 0.045]);
  },
};
const SPORT = {
  l: 4.6, w: 1.95, h: 1.25, low: 0.15, r: 0.34, n: 4, wheels: [1.42, -1.32], doors: [0.62, -0.62], grips: [-0.48], mirror: 0.36, hips: 0.045, flare: 0.03, darkMirrors: true, skirt: true, crown: 0.07,
  front: curve([0, 0.05], [0.15, 0.0], [0.35, 0.02], [0.62, 0.09], [0.85, 0.22], [1, 0.42]), back: curve([0, 0.2], [0.2, 0.08], [0.45, 0.02], [0.7, 0], [0.9, 0.03], [1, 0.08]),
  shoulder: curve([-1, 0.93], [-0.8, 0.96], [-0.5, 0.945], [-0.05, 0.86], [0.3, 0.845], [0.6, 0.835], [0.8, 0.735], [1, 0.54]),
  cab: { F0: 0.6, F1: -0.22, B1: -0.86, B0: -1.75, w0: 0.75, w1: 0.52, n: 3.4, drop: 0.035, crown: 0.022, panes: [[0.76, -0.02], [-0.08, -0.6]] },
  rim: { spokes: 5, twin: 0.22, thick: 0.03, colour: GLOSS, wide: 0.26 },
  face(k) {
    const { o, sheet, both, X, Y, Z, near, level, top, L, lid } = k;
    headLamp(k, X(0.6), Z(0.76), slope(0.5, 0.6), slope(0.545, 0.69, 0.015), { beams: 3, strip: 'none' });
    grille(k, 0.56, 0.2, 0.36, 3, BLACK); both(X(0.68), X(0.88), 0.2, 0.36, DARK, 0.006, 5); if (near) both(X(0.7), X(0.88), 0.3, 0.315, DAY, 0.012, 4);
    sheet(Y(0.92), backwards(Y(0.92)), 0.71, 0.83, GLOSS, 0.005, 11); sheet(Y(0.88), backwards(Y(0.88)), 0.775, 0.8, TAILS, 0.014, 11); both(Y(0.86), Y(0.6), 0.725, 0.76, STOPS, 0.014, 4);
    plate(k, false, 0.415, 0.24); plate(k, true, 0.6, 0.25); sheet(Y(0.84), backwards(Y(0.84)), 0.18, 0.44, SILL, 0.005, 9);
    if (near) for (const x of [-0.45, -0.15, 0.15, 0.45]) o.box(x, 0.24, -(L - 0.15), 0.014, 0.13, 0.14, BLACK); // fins under the tail
    pipes(k, 0.52, 0.31, [-0.055, 0.055], 0.045, 0.14);
    if (level < 2) { // a wing on two feet
      const f = -L + 0.24, y = top(-0.92) + 0.13, F = (a, b) => { const c = cos(a), s = sin(a); return [b * 0.78, y + (s * 0.02 + 0.035 * (c > 0 ? c * c : 0) - 0.03 * c) + 0.02 * abs(b) ** 3, -f + c * -0.15]; };
      o.grid(F, near ? 9 : 5, near ? 7 : 3, (i, j) => [(i / (near ? 8 : 4)) * 2 * PI, lerp(-1, 1, j / (near ? 6 : 2))], () => BLACK, -1);
      for (const s of [-1, 1]) { o.box(s * 0.78, y + 0.02, f, 0.015, 0.08, 0.3, BLACK); if (near) o.box(s * 0.5, y - 0.07, f + 0.02, 0.02, 0.14, 0.12, BLACK); }
    }
    if (near) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const a = k.angleAt(1.28 - i * 0.1), e = 0.004; const q = s * (0.36 + i * 0.02); o.grid(lid, 2, 2, (u, v) => [a + (u ? e * 3 : -e * 3), q + (v ? 0.13 : -0.13)], () => DARK, 1, 0.004); } // slots in the bonnet
  },
};
function spoilerLip({ o, level, cabin }, wide, up) { // over the back window
  if (level === 2) return;
  const p = cabin(PI, 1), y = p[1] + 0.05 + up, z = p[2];
  o.pebble(0, y, -(z + 0.03), wide * 2, 0.04, 0.26, PAINT, 5, 10, 4);
  o.box(0, y - 0.028, -(z + 0.12), 0.3, 0.012, 0.02, STOPS);
}

/* ---------- The truck: cab, box and chassis ---------- */
const TRUCK = { l: 7.4, w: 2.24, r: 0.48, wheels: [2.42, -2.25], rim: { rim: 0.6, steel: true, wide: 0.28, colour: ALLOY } };
function truck(spec, level) {
  const o = new Shape(), shell = level === 3, near = level === 0, cut = shell ? 0.05 : 0, { r } = spec, W = 1.08, F0 = 3.66, B0 = 1.72, low = 0.46, high = 2.5, n = 7, R = r + 0.08, g = spec.wheels[0];
  const lean = curve([0, 0.05], [0.12, 0.0], [0.38, 0.01], [0.5, 0.05], [0.75, 0.24], [0.95, 0.46], [1, 0.56]), tuck = curve([0, 0.03], [0.1, 0], [0.45, 0.005], [0.9, 0.09], [1, 0.16]);
  const cab = (a, y) => { const [x0, c] = outline(a, n), q = (y - low) / (high - low), e = smooth(-0.2, 0.9, c), m = (F0 + B0) / 2, hf = (F0 - B0) / 2; return [x0 * (W - tuck(q) - cut), y, -(m + c * (hf - cut) - e * lean(q))]; };
  const X = (x) => byX(x, n), Z = (f) => byF(clamp((f - (F0 + B0) / 2) / ((F0 - B0) / 2), -0.999, 0.999), n);
  const half = [];
  const col = (a, y = low) => half.push([a, y + cut]);
  for (const x of near ? [0, 0.4, 0.72, 0.88] : level === 1 ? [0, 0.6, 0.88] : [0, 0.85]) col(X(x));
  if (!shell) {
    for (const f of near ? [3.45] : []) col(Z(f));
    const ks = near ? [1, 0.8, 0.45, 0, -0.45, -0.8, -1] : level === 1 ? [1, 0.6, 0, -0.6, -1] : [1, 0.5, -0.5, -1];
    ks.forEach((k, i) => { const f = g + R * k; if (f < B0 + 0.03) return; if (i === 0) col(Z(f)); col(Z(f), max(low, r + R * sqrt(max(0, 1 - k * k)))); if (i === ks.length - 1) col(Z(f)); });
  }
  col(byF(-0.93, n)); col(X(0) + PI);
  const ring = [...half, ...half.slice(1, -1).reverse().map(([a, y]) => [2 * PI - a, y]), [2 * PI, half[0][1]]];
  const rows = near ? [0, 0.14, 0.3, 0.44, 0.49, 0.52, 0.7, 0.84, 0.87, 0.95, 1] : level === 1 ? [0, 0.3, 0.5, 0.86, 1] : [0, 0.5, 0.86, 1];
  const tall = (lo, q) => (q >= 0.44 ? lerp(low, high - cut, q) : lerp(lo, lerp(low, high, 0.44), q / 0.44));
  o.grid(cab, ring.length, rows.length, (i, j) => [ring[i][0], tall(ring[i][1], rows[j])], (i, j) => {
    const a = (ring[i][0] + ring[i + 1][0]) / 2, s = abs(sin(a)), c = cos(a), q = (rows[j] + rows[j + 1]) / 2, f = -cab(a, 1.8)[2];
    const wind = c > 0.76 && s < 0.66, door = !wind && s > 0.5 && f < 3.3 && f > 2.02;
    if (j === 0 && near) return SILL;
    if (level < 3 && (wind || door) && q > 0.49 && q < 0.87) return near && (q < 0.52 || q > 0.84) ? GLOSS : GLASS;
    return PAINT;
  }, -1);
  const lids = [0.002, ...half.map((c) => c[0]).filter((a, i, all) => a > 0.1 && a < 3 && (!i || a > all[i - 1] + 1e-6)), PI - 0.002], qs = near ? [-1, -0.9, -0.5, 0, 0.5, 0.9, 1] : [-1, 0, 1];
  o.grid((a, q) => { const p = cab(a, high - cut); return [p[0] * q, p[1] + 0.06 * ((1 - q * q) * (1 - outline(a, n)[1] ** 2)) ** 2, p[2]]; }, lids.length, qs.length, (i, j) => [lids[i], qs[j]], () => PAINT, 1);
  // The box
  const bw = 1.12 - cut, b0 = 0.98 + cut, b1 = 3.02 - cut, f1 = 1.6 - cut, f2 = -3.62 + cut, box = [bw * 2, b1 - b0, f1 - f2], mid = [0, (b0 + b1) / 2, (f1 + f2) / 2];
  o.box(mid[0], mid[1], mid[2], ...box, shell ? PAINT : BOX);
  if (shell) { o.box(0, 0.7, 0, 1.5, 0.55, 7, PAINT); for (const f of spec.wheels) for (const s of [-1, 1]) { const q = new Shape(); q.lathe([[-0.16, 0, PAINT], [-0.16, r - 0.03, PAINT], [0.1, r - 0.03, PAINT], [0.1, 0]], 8); o.put(q, s * 0.92, r, f, s < 0); } return o; }
  for (const s of [-1, 1]) {
    o.flat([[s * (bw + 0.006), 1.5, -f1 + 0.05], [s * (bw + 0.006), 1.85, -f1 + 0.05], [s * (bw + 0.006), 1.85, -f2 - 0.05], [s * (bw + 0.006), 1.5, -f2 - 0.05]], [s, 0, 0], PAINT); // a plain stripe
    if (level < 2) {
      for (const [y, h] of [[b0 + 0.03, 0.07], [b1 - 0.03, 0.07]]) o.box(s * bw, y, mid[2], 0.035, h, f1 - f2 + 0.02, ALLOY);
      for (const f of [f1 - 0.01, f2 + 0.01]) o.box(s * bw, mid[1], f, 0.04, b1 - b0, 0.05, ALLOY);
    }
    if (near) for (let k = 1; k < 5; k++) { const f = lerp(f1, f2, k / 5); o.box(s * (bw + 0.004), mid[1], f, 0.014, b1 - b0 - 0.1, 0.03, SEAM); }
    o.box(s * 0.48, 0.78, -0.9, 0.09, 0.2, 5.3, DARK);
    if (near) { // side guards, mudguards, tank and step
      for (const y of [0.55, 0.78]) o.box(s * 1.05, y, -0.25, 0.03, 0.1, 2.1, ALLOY);
      o.box(s * 0.92, 0.62, -3.02, 0.4, 0.62, 0.02, DARK); o.box(s * 0.92, 1.02, -2.25, 0.42, 0.02, 1.25, DARK); o.box(s * 0.98, 0.42, 1.78, 0.2, 0.06, 0.26, SILL);
    }
  }
  if (near) { const q = new Shape(); q.lathe([[-0.45, 0, ALLOY], [-0.45, 0.27, ALLOY], [0.45, 0.27, ALLOY], [0.45, 0]], 14); for (const v of [q.pos, q.nor]) for (let i = 0; i < v.length; i += 3) [v[i], v[i + 2]] = [v[i + 2], -v[i]]; o.put(q, -0.76, 0.66, 1.2); }
  for (const s of [-1, 1]) { // cab wells
    if (level < 2) o.grid((t, d) => { const a = lerp(-0.1, PI + 0.1, t); return [s * lerp(W - 0.01, 0.6, d), r + R * sin(a), -(g + R * cos(a))]; }, 8, 2, (i, j) => [i / 7, j], () => DARK, s);
    o.flat(Array.from({ length: 7 }, (_, i) => { const a = lerp(-0.1, PI + 0.1, i / 6); return [s * (level < 2 ? 0.6 : 1), r + R * sin(a), -(g + R * cos(a))]; }), [s, 0, 0], DARK);
  }
  // Doors at the back, bumper, lamps
  const back = 3.62, quad = (x0, x1, y0, y1, z, m) => o.flat([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, 1], m);
  if (level < 2) { quad(-0.008, 0.008, b0 + 0.05, b1 - 0.05, back + 0.004, INK); o.box(0, b1 - 0.03, -back, 2.24, 0.07, 0.05, ALLOY); o.box(0, b0 + 0.03, -back, 2.24, 0.07, 0.05, ALLOY); }
  if (near) for (const s of [-1, 1]) { for (const x of [0.12, 0.3]) { o.box(s * x, mid[1], -back - 0.02, 0.025, 1.9, 0.025, GREY); o.box(s * x + 0.05, 1.55, -back - 0.03, 0.14, 0.03, 0.03, GREY); } for (const y of [1.3, 2.0, 2.7]) o.box(s * 1.02, y, -back - 0.012, 0.18, 0.05, 0.02, GREY); }
  o.box(0, 0.56, -3.6, 2.1, 0.16, 0.1, SILL);
  for (const s of [-1, 1]) {
    const z = 3.655; quad(s * 0.98 - 0.13, s * 0.98 + 0.13, 0.66 - 0.17, 0.66 - 0.03, z, RED); quad(s * 0.98 - 0.02, s * 0.98 + 0.11, 0.5, 0.62, z + 0.004, TAILS); quad(s * 0.98 - 0.11, s * 0.98 - 0.04, 0.5, 0.62, z + 0.004, STOPS);
    if (near) { quad(s * 0.72 - 0.05, s * 0.72 + 0.05, 0.5, 0.62, z, AMBER); o.box(s * 1.05, b1 - 0.03, -back - 0.03, 0.08, 0.04, 0.02, TAILS); }
  }
  if (near) { quad(-0.27, 0.27, 0.49, 0.62, 3.657, PLATE); for (const x of [-0.18, -0.1, 0, 0.1, 0.18]) quad(x - 0.02, x + 0.02, 0.53, 0.58, 3.66, INK); }
  // The front
  const sheet = (a0, a1, y0, y1, m, lift, nu = 5) => { const k = near ? nu : 2; o.grid(cab, k, 2, (i, j) => [lerp(a0, a1, i / (k - 1)), j ? y1 : y0], () => m, -1, lift); };
  sheet(-X(0.7), X(0.7), 0.95, 1.32, DARK, 0.006, 7); if (near) for (let k = 1; k < 5; k++) { const y = lerp(0.95, 1.32, k / 5); sheet(-X(0.69), X(0.69), y - 0.012, y + 0.012, GREY, 0.014, 7); }
  sheet(-X(0.62), X(0.62), 0.5, 0.62, DARK, 0.006, 5);
  for (const s of [-1, 1]) { sheet(s * X(0.62), s * X(0.93), 0.64, 0.84, GLOSS, 0.005); sheet(s * X(0.66), s * X(0.78), 0.67, 0.81, BULB, 0.01, 3); sheet(s * X(0.8), s * X(0.9), 0.67, 0.81, near ? AMBER : BULB, 0.01, 3); if (near) sheet(s * X(0.66), s * X(0.9), 0.648, 0.664, DAY, 0.011, 4); }
  if (near) { sheet(-X(0.26), X(0.26), 0.69, 0.81, PLATE, 0.008, 3); for (const x of [-0.17, -0.08, 0.02, 0.11, 0.19]) sheet((x - 0.02 < 0 ? -1 : 1) * X(abs(x - 0.02)), (x + 0.02 < 0 ? -1 : 1) * X(abs(x + 0.02)), 0.725, 0.775, INK, 0.0095, 2); for (const f of [3.12, 2.0]) for (const s of [-1, 1]) sheet(s * Z(f - 0.005), s * Z(f + 0.005), 1.12, 2.3, DARK, 0.003, 2); }
  if (level < 2) for (const s of [-1, 1]) { o.pebble(s * 1.22, 1.85, 3.22, 0.16, 0.46, 0.13, BLACK, 4, near ? 10 : 6, near ? 6 : 3); if (near) { o.box(s * 1.1, 2.06, 3.2, 0.26, 0.03, 0.03, BLACK); o.flat([[-0.055, -0.19], [0.055, -0.19], [0.055, 0.19], [-0.055, 0.19]].map(([i, j]) => [s * 1.22 + i, 1.85 + j, -3.22 + 0.0665]), [0, 0, 1], CHROME); } }
  if (level === 2) for (const f of spec.wheels) for (const s of [-1, 1]) { const q = new Shape(); q.lathe([[-0.16, r, TYRE], [0.12, r, TYRE], [0.12, r * 0.6, GREY], [0.06, 0]], 8); o.put(q, s * 0.94, r, f, s < 0); }
  return o;
}

/* ---------- The list ---------- */
// Colours people really buy
const PAINTS = ['#e9eae8', '#15171a', '#8d9298', '#4a5058', '#c3c6c8', '#1c2f52', '#8e1418', '#24364a', '#d8d2c4', '#1f3b30', '#5c6f80', '#6b4a2f'];
const BRIGHT = ['#d9a514', '#b3151a', '#15171a', '#e9eae8', '#1d4fa0', '#c8501a', '#3f464d'];
const CABS = ['#1f4f78', '#e4e4e0', '#8e1f1c', '#2d6a4f', '#d0a02a'];
export const MODELS = {
  sedan: { spec: SEDAN, make: car, paints: PAINTS }, suv: { spec: SUV, make: car, paints: PAINTS }, hatch: { spec: HATCH, make: car, paints: [...BRIGHT, ...PAINTS] },
  coupe: { spec: COUPE, make: car, paints: PAINTS }, sport: { spec: SPORT, make: car, paints: BRIGHT }, truck: { spec: TRUCK, make: truck, paints: CABS },
};
// The kinds of drive.js and the cars that may stand for them. All of one kind have the same length.
const CAST = { sedan: ['sedan', 'suv', 'sedan'], coupe: ['hatch', 'coupe'], muscle: ['sport'], truck: ['truck'] };
const axles = ({ spec }) => spec.wheels.flatMap((f) => [-1, 1].map((s) => ({ f, s, x: s * (spec === TRUCK ? 0.94 : spec.w / 2 - 0.12) })));

// One car as one mesh with its colour baked in, wheels included
export function wholeCar(name, colour, level = 0) {
  const m = MODELS[name], o = m.make(m.spec, level);
  if (level < 2) { const w = wheel({ r: m.spec.r, ...m.spec.rim }, level); for (const a of axles(m)) o.put(w, a.x, m.spec.r, a.f, a.s < 0); }
  return o.build(colour);
}

/* ---------- Drawing all of them ---------- */
// Roughness and metal for each surface id
const FINISH = Array.from({ length: 12 }, () => [0.6, 0]);
FINISH[S.paint] = [0.2, 0]; FINISH[S.glass] = [0.05, 0]; FINISH[S.metal] = [0.24, 0.9]; FINISH[S.rubber] = [0.88, 0]; FINISH[S.plain] = [0.5, 0];

function carMaterial(envMap) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMap, envMapIntensity: 1 });
  material.onBeforeCompile = (shader) => {
    const swap = (text, part, by) => { if (!text.includes(part)) throw new Error('traffic.js: shader part not found: ' + part); return text.replace(part, () => by); };
    let v = swap(shader.vertexShader, '#include <color_vertex>', `#include <color_vertex>
      if ( abs( surface - ${S.paint}.0 ) < 0.5 ) vColor.rgb *= tint.rgb;
      vKind = vec4( carFinish[ int( surface + 0.5 ) ], lamp, tint.w ); vSpot = position;`);
    shader.vertexShader = `attribute float surface, lamp; attribute vec4 tint;
      const vec2 carFinish[ 12 ] = vec2[ 12 ]( ${FINISH.map((f) => `vec2( ${f[0].toFixed(3)}, ${f[1].toFixed(3)} )`).join(', ')} );
      flat varying vec4 vKind; varying vec3 vSpot;\n` + v; // roughness, metal, lamp, brakes
    let f = 'flat varying vec4 vKind; varying vec3 vSpot;\n' + shader.fragmentShader;
    f = swap(f, '#include <color_fragment>', `#include <color_fragment>
      // Road dust on the lower edge
      float dust = smoothstep( 0.5, 0.12, vSpot.y ) * ( 0.4 + 0.2 * sin( vSpot.z * 7.0 + 2.0 * sin( vSpot.y * 23.0 + vSpot.z * 3.0 ) ) ) * step( vKind.z, 0.5 ) * step( vKind.x, 0.7 );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.11, 0.09 ), dust * 0.55 );`);
    f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = min( 1.0, vKind.x + dust * 0.6 );');
    f = swap(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = vKind.y;');
    // Some thin parts turn their normals away from the eye at the edge. This keeps them from shining there
    f = swap(f, '#include <normal_fragment_maps>', 'normal = normalize( normal + normalize( vViewPosition ) * max( 0.0, 0.08 - dot( normal, normalize( vViewPosition ) ) ) );');
    f = swap(f, '#include <emissivemap_fragment>', `
      if ( vKind.z > 2.5 ) totalEmissiveRadiance += vec3( 4.5, 0.07, 0.03 ) * vKind.w;
      else if ( vKind.z > 1.5 ) totalEmissiveRadiance += vec3( 2.4, 0.035, 0.015 ) * ( 0.05 + 0.8 * night + 1.6 * vKind.w );
      else if ( vKind.z > 0.5 ) totalEmissiveRadiance += vec3( 1.0, 0.93, 0.8 ) * ( 0.12 + 8.0 * night );`);
    // The soft light of the sky comes from the hemisphere light already
    f = swap(f, '#include <lights_fragment_maps>', swap(THREE.ShaderChunk.lights_fragment_maps, 'iblIrradiance += getIBLIrradiance( geometryNormal );', ''));
    // Pale paint close in front of the player's head lamps would burn out and hide the tail lights
    f = swap(f, '#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directDiffuse /= 1.0 + min( headOn, 1.0 ) * max( 0.0, max( reflectedLight.directDiffuse.r, reflectedLight.directDiffuse.g ) - 0.6 );`);
    shader.fragmentShader = f;
    addLight(shader);
  };
  material.customProgramCacheKey = () => 'traffic';
  return material;
}

// For a mesh that only casts a shadow. It lies inside the car, and the shadow starts at the side that faces the sun.
export const shadowOnly = () => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.FrontSide });

const MOST = 64; // cars of one model at the same time
// cars: the list of drive.js. Call update once a frame after the camera has moved.
export function createTraffic(scene, { envMap = null } = {}) {
  const material = carMaterial(envMap), hidden = shadowOnly();
  const add = (geometry, count, m, { cast = false, receive = false } = {}) => {
    const o = new THREE.InstancedMesh(geometry, m, count);
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.matrixAutoUpdate = false; o.castShadow = cast; o.receiveShadow = receive; o.count = 0; o.visible = false;
    if (cast) o.renderOrder = 7;
    scene.add(o); return o;
  };
  const fleet = Object.fromEntries(Object.entries(MODELS).map(([name, model]) => {
    const bodies = [0, 1, 2].map((l) => {
      const g = model.make(model.spec, l).build(), tint = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('tint', tint);
      return add(g, MOST, material, { receive: l < 2 });
    });
    const rolling = [0, 1].map((l) => add(wheel({ r: model.spec.r, ...model.spec.rim }, l).build(), MOST * 4, material, { receive: true }));
    const shade = model.make(model.spec, 3).build(); for (const a of ['normal', 'color', 'surface', 'lamp']) shade.deleteAttribute(a);
    const shadow = add(shade, MOST, hidden, { cast: true });
    return [name, { bodies, rolling, shadow, axles: axles(model), r: model.spec.r, reach: model.spec.l / 2 + 0.6, paints: model.paints.map((c) => new THREE.Color(c)) }];
  }));
  const all = Object.values(fleet).flatMap((f) => [...f.bodies, ...f.rolling, f.shadow]);
  const known = new WeakMap(), view = new THREE.Matrix4(), frustum = new THREE.Frustum(), ball = new THREE.Sphere(), M = new THREE.Matrix4(), Q = new THREE.Matrix4(), place = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), turn = new THREE.Euler(0, 0, 0, 'YXZ'), way = new THREE.Quaternion();
  let nearTo = 32, middleTo = 95, shadowTo = 120;
  return {
    update(cars, camera, dt = 0) {
      for (const o of all) o.count = 0;
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const c of cars) {
        if (!CAST[c.type]) continue; // drawn by main.js from a loaded model
        let k = known.get(c);
        if (!k) { // which car it is and its colour follow from the id, so they never change
          const list = CAST[c.type], f = fleet[list[c.id % list.length]];
          known.set(c, (k = { f, paint: f.paints[((c.id * 7) >> 1) % f.paints.length], spin: c.id, stop: 0 }));
        }
        const { f } = k, v = c.loose ? -sin(c.h) * c.vx - cos(c.h) * c.vz : c.v;
        k.spin = (k.spin + (v * dt) / f.r) % (2 * PI); k.stop += ((c.braking ? 1 : 0) - k.stop) * min(1, dt * 14);
        const d = hypot(c.x - camera.position.x, c.z - camera.position.z);
        ball.center.set(c.x, c.y + 0.9, c.z); ball.radius = f.reach + 0.4;
        const seen = frustum.intersectsSphere(ball);
        if (!seen && d > shadowTo) continue;
        M.compose(place.set(c.x, c.y, c.z), way.setFromEuler(turn.set(c.pitch, c.h, c.roll ?? 0, 'YXZ')), one);
        if (d < shadowTo && f.shadow.count < MOST) f.shadow.setMatrixAt(f.shadow.count++, M);
        if (!seen) continue;
        const l = d < nearTo ? 0 : d < middleTo ? 1 : 2, o = f.bodies[l], i = o.count;
        if (i >= MOST) continue;
        o.setMatrixAt(i, M); o.geometry.attributes.tint.setXYZW(i, k.paint.r, k.paint.g, k.paint.b, k.stop); o.count++;
        if (l === 2) continue;
        const w = f.rolling[l], s = sin(k.spin), q = cos(k.spin);
        for (const a of f.axles) { // turned round the axle, and by half round on the left side
          Q.set(a.s, 0, 0, a.x, 0, q, a.s * s, f.r, 0, -s, a.s * q, -a.f, 0, 0, 0, 1);
          w.setMatrixAt(w.count++, Q.premultiply(M));
        }
      }
      for (const o of all) { o.visible = o.count > 0; if (!o.visible) continue; send(o.instanceMatrix, o.count * 16); if (o.geometry.attributes.tint) send(o.geometry.attributes.tint, o.count * 4); }
    },
    setEnv(map) { if (material.envMap === map) return; material.envMap = map; material.needsUpdate = true; },
    setQuality({ detail = 0.75, shadowRanges = 2 } = {}) { nearTo = 14 + 24 * detail; middleTo = 50 + 60 * detail; shadowTo = shadowRanges > 1 ? 120 : 80; },
  };
}
function send(attribute, n) { attribute.clearUpdateRanges(); attribute.addUpdateRange(0, n); attribute.needsUpdate = true; }
