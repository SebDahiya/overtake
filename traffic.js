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
const HEAD = 1, TAIL = 2, STOP = 3, BLINK = 4, SIGN = 5; // STOP lights up with the brakes only, BLINK on the side the car turns to
const mat = (colour, surface, lamp = 0) => ({ c: new THREE.Color(colour), s: surface, l: lamp });
const PAINT = mat('#ffffff', S.paint); // gets the colour of the car
const GLASS = mat('#0c1217', S.glass), GLOSS = mat('#08090a', S.glass), BLACK = mat('#101113', S.plain), DARK = mat('#060607', S.rubber);
const CHROME = mat('#c9ccd0', S.metal), GREY = mat('#6d7177', S.metal), ALLOY = mat('#a4a8ae', S.metal), IRON = mat('#4b4a49', S.metal), TYRE = mat('#17171a', S.rubber);
const BULB = mat('#f4f6f8', S.glass, HEAD), DAY = mat('#ffffff', S.plain, HEAD), RED = mat('#7a0a08', S.glass), TAILS = mat('#d3180e', S.glass, TAIL), STOPS = mat('#8a0f0a', S.glass, STOP);
const LIT = mat('#fff3c4', S.plain, SIGN), YELLOW = mat('#f0b400', S.plain), SKIN = mat('#b98a6a', S.plain), HELMET = mat('#e8e8e4', S.glass), JACKET = mat('#2b3446', S.plain), TROUSERS = mat('#22242a', S.plain);
const AMBER = mat('#c96a12', S.glass, BLINK), WHITE = mat('#d9dcde', S.glass), PLATE = mat('#e6e6df', S.plain), INK = mat('#2a2c30', S.plain), BOX = mat('#e4e2dc', S.plain), SEAM = mat('#a5a39c', S.plain), SILL = mat('#1a1b1d', S.plain);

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
  // A round bar between two points [x, y, f]
  limb(p, q, r0, r1, m, n = 7) {
    const a = [p[0], p[1], -p[2]], b = [q[0], q[1], -q[2]], d = b.map((v, i) => v - a[i]), l = hypot(...d), t = d.map((v) => v / l), u = abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], X = (g, h) => [g[1] * h[2] - g[2] * h[1], g[2] * h[0] - g[0] * h[2], g[0] * h[1] - g[1] * h[0]];
    let e = X(t, u); const k = hypot(...e); e = e.map((v) => v / k); const g = X(t, e), row = [];
    for (let i = 0; i <= n; i++) { const w = (i / n) * 2 * PI, N = e.map((v, j) => v * cos(w) + g[j] * sin(w)); row.push([this.add(a.map((v, j) => v + N[j] * r0), N, m), this.add(b.map((v, j) => v + N[j] * r1), N, m)]); }
    for (let i = 0; i < n; i++) { this.tri(row[i][0], row[i + 1][0], row[i + 1][1]); this.tri(row[i][0], row[i + 1][1], row[i][1]); }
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

/* ---------- A car: everything from the kei car to the van and the pickup ---------- */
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
  const bed = shell ? null : spec.bed; if (bed) for (const f of bed) lids.push(angleAt(f));
  lids.push(0.002, PI - 0.002); lids.sort((x, y) => x - y);
  o.grid(lid, lids.length, qs.length, (i, j) => [lids[i], qs[j]], (i, j) => { const f0 = -body(lids[i], 0.8)[2], f1 = -body(lids[i + 1], 0.8)[2]; if (bed && f0 < bed[0] + 0.03 && f1 > bed[1] - 0.03 && abs(qs[j] + qs[j + 1]) < (level === 1 ? 1.7 : 1.8)) return level === 2 ? DARK : null; return !shell && abs(qs[j] + qs[j + 1]) < 1.4 && f0 < cab.F0 - 0.05 && f1 > cab.B0 + 0.05 ? null : PAINT; }, 1);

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

  if (bed && level < 2) { // the open bed
    const [f, b] = bed, y0 = 0.72, x = (level ? 0.8 : 0.93) * (W - 0.115), y1 = top(-0.7) + 0.006, wall = (p, q, N) => o.flat([[p[0], y0, -p[1]], [q[0], y0, -q[1]], [q[0], y1, -q[1]], [p[0], y1, -p[1]]], N, BLACK);
    o.flat([[-x, y0, -f], [x, y0, -f], [x, y0, -b], [-x, y0, -b]], [0, 1, 0], BLACK); wall([-x, f], [-x, b], [1, 0, 0]); wall([x, f], [x, b], [-1, 0, 0]); wall([-x, f], [x, f], [0, 0, 1]); wall([-x, b], [x, b], [0, 0, -1]);
    if (near) for (let k = -4; k <= 4; k++) o.box(k * x * 0.21, y0 + 0.012, (f + b) / 2, 0.05, 0.024, f - b - 0.04, SILL);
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
function plate(k, back, y, wide = 0.26, m = PLATE, out = 0) { // empty on purpose
  const { sheet, X, Y, near, level } = k; if (level === 2) return;
  const E = back ? Y : X, put = (x, h, mm, lift) => sheet(back ? E(x) : -E(x), back ? backwards(E(x)) : E(x), y - h, y + h, mm, lift + out, 4);
  put(wide * 1.05, 0.063, BLACK, 0.008); put(wide, 0.054, m, 0.012);
}
const slope = (a, b, bend = 0) => (t) => lerp(a, b, t) + bend * 4 * t * (1 - t);
// Lamps that run round a corner. a0 to a1: angles, y: lower and upper edge by t
function headLamp({ both, near, level }, a0, a1, lo, hi, { beams = 2, strip = 'low' } = {}) {
  both(a0, a1, lo, hi, GLOSS, 0.004, 8, near ? 3 : 2);
  const A = (t) => lerp(a0, a1, t), at = (k) => (t) => lerp(lo(t), hi(t), k), part = (t0, t1, k0, k1, m, lift, nu) => both(A(t0), A(t1), (t) => at(k0)(lerp(t0, t1, t)), (t) => at(k1)(lerp(t0, t1, t)), m, lift, nu);
  if (level === 2) { part(0.15, 0.8, 0.2, 0.8, BULB, 0.01, 2); return; }
  if (near) { part(0.05, 0.93, 0.1, 0.9, GREY, 0.006, 7); }
  part(0.8, 0.94, 0.3, 0.78, AMBER, 0.012, 3);
  for (let k = 0; k < beams; k++) { const t = 0.13 + (0.62 / beams) * k, e = 0.5 / beams; if (near) part(t - 0.02, t + e + 0.02, 0.26, 0.9, DARK, 0.008, 4); part(t, t + e, 0.34, 0.82, BULB, 0.011, 4); }
  if (strip === 'low') part(0.03, 0.95, 0.07, 0.2, DAY, 0.011, 8); else if (strip === 'high') part(0.03, 0.95, 0.84, 0.96, DAY, 0.011, 8);
}
function tailLamp({ both, near, level }, a0, a1, lo, hi, { style = 'bar' } = {}) {
  both(a0, a1, lo, hi, level === 2 ? TAILS : RED, 0.005, 8, near ? 3 : 2); if (level === 2) return;
  const A = (t) => lerp(a0, a1, t), part = (t0, t1, k0, k1, m, lift, nu = 5) => both(A(t0), A(t1), (t) => { const q = lerp(t0, t1, t); return lerp(lo(q), hi(q), k0); }, (t) => { const q = lerp(t0, t1, t); return lerp(lo(q), hi(q), k1); }, m, lift, nu);
  if (style === 'bar') { part(0.05, 0.95, 0.62, 0.86, TAILS, 0.009, 8); part(0.05, 0.55, 0.14, 0.5, STOPS, 0.009); part(0.6, 0.78, 0.14, 0.5, AMBER, 0.009, 3); if (near) { part(0.82, 0.94, 0.14, 0.5, WHITE, 0.009, 3); } }
  else if (style === 'frame') { part(0.05, 0.95, 0.78, 0.93, TAILS, 0.009, 8); part(0.05, 0.95, 0.07, 0.22, TAILS, 0.009, 8); part(0.1, 0.5, 0.34, 0.66, STOPS, 0.009); part(0.55, 0.75, 0.34, 0.66, AMBER, 0.009, 3); if (near) { part(0.78, 0.9, 0.34, 0.66, WHITE, 0.009, 3); } }
  else { part(0.06, 0.94, 0.7, 0.96, STOPS, 0.009, 4); part(0.06, 0.94, 0.43, 0.67, TAILS, 0.009, 4); part(0.06, 0.94, 0.21, 0.4, AMBER, 0.009, 4); if (near) part(0.06, 0.94, 0.04, 0.18, WHITE, 0.009, 4); } // upright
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

// Everyday cars with looks of their own. Sizes follow KINDS in flow.js.
const SEDAN = {
  l: 4.8, w: 1.8, h: 1.45, low: 0.19, r: 0.335, wheels: [1.42, -1.4], doors: [0.98, -0.1, -1.0], grips: [0.08, -0.86],
  shoulder: curve([-1, 0.98], [-0.8, 1.015], [-0.4, 0.985], [0.1, 0.945], [0.42, 0.905], [0.75, 0.81], [1, 0.7]),
  cab: { F0: 0.98, F1: 0.1, B1: -1.12, B0: -1.86, w0: 0.77, w1: 0.58, panes: [[0.76, 0.1], [0.05, -0.66]] },
  rim: { spokes: 5, twin: 0.17 },
  face(k) {
    const { sheet, both, X, Y, Z, near } = k;
    headLamp(k, X(0.5), Z(0.83), slope(0.615, 0.67), slope(0.7, 0.775, 0.01));
    grille(k, 0.44, 0.47, 0.67, 5, CHROME, CHROME); grille(k, 0.62, 0.26, 0.38, 2, BLACK);
    if (near) both(X(0.72), X(0.88), 0.29, 0.38, DARK, 0.006, 4);
    tailLamp(k, Y(0.42), Z(-0.86), slope(0.71, 0.77), slope(0.87, 0.9));
    plate(k, false, 0.42); plate(k, true, 0.6, 0.27); bootGap(k, 0.68, 0.7);
    sheet(Y(0.89), backwards(Y(0.89)), 0.21, 0.36, SILL, 0.005, 9); if (near) { sheet(Y(0.36), backwards(Y(0.36)), 0.82, 0.84, CHROME, 0.006, 7); both(Y(0.8), Y(0.6), 0.42, 0.45, RED, 0.006, 3); }
    pipes(k, 0.56, 0.27);
  },
};
// The older one, with straighter lines and upright lamps
const SALOON = {
  l: 4.7, w: 1.76, h: 1.47, low: 0.2, r: 0.315, n: 5.4, wheels: [1.38, -1.3], doors: [0.96, -0.12, -1.02], grips: [0.04, -0.88],
  shoulder: curve([-1, 0.97], [-0.8, 0.99], [-0.4, 0.97], [0.1, 0.945], [0.42, 0.92], [0.75, 0.86], [1, 0.76]),
  cab: { F0: 1.0, F1: 0.3, B1: -1.05, B0: -1.6, w0: 0.75, w1: 0.6, n: 5, panes: [[0.76, 0.12], [0.06, -0.7]] },
  rim: { spokes: 7, twin: 0, thick: 0.036, rim: 0.62 },
  face(k) {
    const { sheet, both, X, Y, Z, near } = k;
    headLamp(k, X(0.56), Z(0.87), slope(0.58, 0.6), slope(0.72, 0.74), { beams: 1, strip: 'none' });
    grille(k, 0.5, 0.58, 0.72, 3, GREY, CHROME); grille(k, 0.7, 0.3, 0.4, 1, BLACK);
    tailLamp(k, Y(0.6), Z(-0.92), slope(0.62, 0.64), slope(0.88, 0.89), { style: 'upright' });
    plate(k, false, 0.47); plate(k, true, 0.72, 0.27); bootGap(k, 0.57, 0.58);
    sheet(Y(0.93), backwards(Y(0.93)), 0.4, 0.45, SILL, 0.007, 9); sheet(Y(0.85), backwards(Y(0.85)), 0.21, 0.3, SILL, 0.005, 9);
    if (near) both(k.angleAt(1.0), k.angleAt(-0.8), 0.58, 0.62, SILL, 0.006, 6);
    pipes(k, 0.5, 0.26, [0], 0.03);
  },
};
const TAXI = {
  ...SALOON, h: 1.48, rim: { rim: 0.6, steel: true, colour: GREY },
  face(k) {
    const { o, both, angleAt, level } = k; SALOON.face(k);
    both(angleAt(0.96), angleAt(-0.86), 0.68, 0.84, YELLOW, 0.004, 6); // the band runs over the doors and round the tail
    both(angleAt(1.76), angleAt(2.06), 0.68, 0.8, YELLOW, 0.004, 3); both(angleAt(-1.74), angleAt(-1.98), 0.68, 0.84, YELLOW, 0.004, 3);
    const near = level === 0; if (level < 2) o.box(0, 1.475, -0.3, 0.44, 0.03, 0.14, BLACK);
    o.pebble(0, 1.55, -0.3, 0.52, 0.15, 0.17, LIT, 5, near ? 10 : 6, near ? 6 : 3);
  },
};
const SUV = {
  l: 4.7, w: 1.85, h: 1.72, low: 0.27, r: 0.37, wheels: [1.42, -1.38], doors: [0.96, -0.06, -0.96], grips: [0.12, -0.8], cladding: true, rails: true, flare: 0.035, mirror: 0.34, sunroof: true,
  front: curve([0, 0.12], [0.15, 0.03], [0.4, 0], [0.7, 0.02], [0.88, 0.06], [1, 0.17]),
  shoulder: curve([-1, 1.1], [-0.8, 1.14], [-0.4, 1.12], [0.1, 1.09], [0.42, 1.07], [0.75, 1.01], [1, 0.92]),
  cab: { F0: 1.1, F1: 0.4, B1: -1.88, B0: -2.1, w0: 0.79, w1: 0.65, n: 5, drop: 0.045, bow: 0.02, panes: [[0.8, 0.29], [0.25, -0.28], [-0.33, -0.8]] },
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
    spoilerLip(k, 0.58, 0);
  },
};
// The boxy one, with a spare wheel on the back
const WAGON = {
  l: 4.5, w: 1.85, h: 1.75, low: 0.32, r: 0.385, n: 6.5, wheels: [1.36, -1.32], doors: [0.9, -0.1, -1.0], grips: [0.06, -0.86], cladding: true, flare: 0.05, mirror: 0.3, darkMirrors: true,
  front: curve([0, 0.06], [0.3, 0], [0.8, 0.02], [1, 0.1]), back: curve([0, 0.05], [0.25, 0], [0.8, 0.01], [1, 0.05]),
  shoulder: curve([-1, 1.14], [-0.8, 1.15], [0, 1.14], [0.5, 1.13], [0.8, 1.1], [1, 1.02]),
  cab: { F0: 0.94, F1: 0.52, B1: -2.0, B0: -2.12, w0: 0.8, w1: 0.71, n: 7, drop: 0.03, bow: 0.01, panes: [[0.82, 0.3], [0.24, -0.26], [-0.33, -0.84]] },
  rim: { spokes: 5, twin: 0, thick: 0.06, rim: 0.6, colour: GREY },
  face(k) {
    const { o, sheet, both, X, Y, Z, near, level, L } = k;
    headLamp(k, X(0.6), X(0.93), slope(0.8, 0.8), slope(0.99, 0.99), { beams: 1, strip: 'low' });
    grille(k, 0.56, 0.78, 0.99, 3, GREY, GLOSS); grille(k, 0.7, 0.42, 0.54, 1, BLACK); sheet(-X(0.92), X(0.92), 0.56, 0.68, SILL, 0.02, 9);
    both(Y(0.93), Y(0.78), 0.74, 1.04, RED, 0.005, 3); both(Y(0.92), Y(0.79), 0.92, 1.03, STOPS, 0.01, 3); both(Y(0.92), Y(0.79), 0.83, 0.91, TAILS, 0.01, 3); if (level < 2) both(Y(0.92), Y(0.79), 0.75, 0.82, AMBER, 0.01, 3);
    sheet(Y(0.94), backwards(Y(0.94)), 0.44, 0.62, SILL, 0.012, 9); plate(k, false, 0.62, 0.25);
    const q = new Shape(), n = [18, 12, 8][level]; q.lathe([[-0.1, 0.36, TYRE], [0.09, 0.36, TYRE], [0.115, 0.3, PAINT], [0.125, 0]], n); // the cover of the spare wheel
    turned(q); o.put(q, 0, 0.98, -(L + 0.07));
    if (level < 2) plate({ ...k }, true, 0.53, 0.25); if (near) both(Y(0.76), Y(0.74), 0.66, 1.08, DARK, 0.003, 2);
  },
};
const HATCH = {
  l: 4.2, w: 1.75, h: 1.49, low: 0.19, r: 0.315, wheels: [1.29, -1.22], doors: [0.88, -0.14, -0.92], grips: [0.04, -0.78],
  front: curve([0, 0.12], [0.15, 0.03], [0.4, 0], [0.62, 0.03], [0.85, 0.1], [1, 0.24]), back: curve([0, 0.09], [0.2, 0.015], [0.45, 0], [0.62, 0.02], [0.85, 0.05], [1, 0.09]),
  shoulder: curve([-1, 1.0], [-0.8, 1.02], [-0.4, 0.98], [0.1, 0.945], [0.42, 0.92], [0.75, 0.84], [1, 0.72]),
  cab: { F0: 1.02, F1: 0.28, B1: -1.52, B0: -1.9, w0: 0.75, w1: 0.6, n: 4.4, bow: 0.02, panes: [[0.78, 0.16], [0.11, -0.6]] },
  rim: { spokes: 9, twin: 0, thick: 0.026 },
  face(k) {
    const { sheet, both, X, Y, Z, near } = k;
    headLamp(k, X(0.55), Z(0.8), slope(0.62, 0.7), slope(0.73, 0.81, 0.012));
    grille(k, 0.5, 0.64, 0.7, 1, CHROME); grille(k, 0.6, 0.27, 0.45, 3, BLACK);
    if (near) both(X(0.7), X(0.86), 0.3, 0.42, DARK, 0.006, 4);
    tailLamp(k, Y(0.58), Z(-0.84), slope(0.72, 0.78), slope(0.92, 0.955), { style: 'frame' });
    plate(k, false, 0.51); plate(k, true, 0.66, 0.27); sheet(Y(0.89), backwards(Y(0.89)), 0.21, 0.37, SILL, 0.005, 9);
    if (near) both(Y(0.84), Y(0.66), 0.41, 0.44, RED, 0.006, 3);
    bootGap(k, 0.5, 0.52); spoilerLip(k, 0.58, -0.02);
  },
};
const KEI = {
  l: 3.4, w: 1.48, h: 1.65, low: 0.18, r: 0.275, n: 5.6, wheels: [1.24, -1.2], doors: [0.92, 0.02, -0.86], grips: [0.18, -0.7], mirror: 0.24, flare: 0.012, crown: 0.04,
  front: curve([0, 0.07], [0.15, 0.01], [0.45, 0], [0.75, 0.03], [1, 0.12]), back: curve([0, 0.05], [0.2, 0.005], [0.6, 0], [1, 0.03]),
  shoulder: curve([-1, 0.96], [-0.5, 0.96], [0.2, 0.94], [0.62, 0.92], [0.82, 0.88], [1, 0.8]),
  cab: { F0: 1.16, F1: 0.62, B1: -1.52, B0: -1.63, w0: 0.63, w1: 0.55, n: 6.4, drop: 0.03, bow: 0.012, panes: [[0.84, 0.32], [0.27, -0.3], [-0.36, -0.84]] },
  rim: { spokes: 8, twin: 0, thick: 0.022, rim: 0.64 },
  face(k) {
    const { sheet, both, X, Y, Z, near } = k;
    headLamp(k, X(0.6), Z(0.88), slope(0.58, 0.61), slope(0.77, 0.8), { beams: 1, strip: 'low' });
    grille(k, 0.44, 0.66, 0.71, 0, CHROME, CHROME); grille(k, 0.62, 0.26, 0.4, 2, BLACK);
    tailLamp(k, Y(0.72), Z(-0.93), slope(0.58, 0.58), slope(0.9, 0.9), { style: 'upright' });
    plate(k, false, 0.5, 0.3); plate(k, true, 0.64, 0.3); sheet(Y(0.86), backwards(Y(0.86)), 0.19, 0.3, SILL, 0.005, 9); bootGap(k, 0.44, 0.44);
    if (near) both(Y(0.88), Y(0.7), 0.36, 0.39, RED, 0.006, 3);
    spoilerLip(k, 0.5, 0.02);
  },
};
const VAN = {
  l: 4.9, w: 1.88, h: 2.08, low: 0.24, r: 0.34, n: 6, wheels: [1.62, -1.5], doors: [1.32, 0.28, -1.1], grips: [0.42, 0.12], mirror: 0.36, flare: 0.016, crown: 0.04,
  front: curve([0, 0.1], [0.15, 0.02], [0.4, 0], [0.7, 0.04], [1, 0.2]), back: curve([0, 0.05], [0.2, 0.005], [0.6, 0], [1, 0.03]),
  shoulder: curve([-1, 1.13], [0, 1.12], [0.5, 1.1], [0.78, 1.03], [1, 0.88]),
  cab: { F0: 1.86, F1: 0.98, B1: -2.24, B0: -2.36, w0: 0.82, w1: 0.72, n: 6.6, drop: 0.035, bow: 0.012, panes: [[0.82, 0.42], [0.36, -0.2], [-0.26, -0.84]] },
  rim: { spokes: 5, twin: 0, thick: 0.05, rim: 0.62 },
  face(k) {
    const { sheet, both, X, Y, Z, near, o, level } = k;
    headLamp(k, X(0.58), Z(0.86), slope(0.66, 0.72), slope(0.82, 0.92));
    grille(k, 0.5, 0.64, 0.78, 3, CHROME, GLOSS); grille(k, 0.68, 0.3, 0.44, 2, BLACK);
    tailLamp(k, Y(0.74), Z(-0.87), slope(0.72, 0.72), slope(1.08, 1.08), { style: 'upright' });
    plate(k, false, 0.52); plate(k, true, 0.78, 0.26); sheet(Y(0.92), backwards(Y(0.92)), 0.26, 0.46, SILL, 0.008, 9); bootGap(k, 0.52, 0.52);
    if (near) { both(Y(0.88), Y(0.72), 0.48, 0.51, RED, 0.008, 3); for (const s of [-1, 1]) sheet(s * k.angleAt(0.2), s * k.angleAt(-2.05), 1.0, 1.02, DARK, 0.002, 6); }
    spoilerLip(k, 0.62, 0.02);
  },
};
// The one for work: no windows behind the front doors
const PANEL = {
  ...VAN, h: 2.1, darkMirrors: true, cladding: true, doors: [1.32, 0.28, -0.96], cab: { ...VAN.cab, back: 'none', w1: 0.75, B1: -2.3, panes: [[0.82, 0.36]] }, rim: { rim: 0.62, steel: true, colour: GREY },
  face(k) {
    const { sheet, both, X, Y, Z, near, o, level, cabin, body } = k;
    headLamp(k, X(0.62), Z(0.9), slope(0.68, 0.7), slope(0.88, 0.9), { beams: 1, strip: 'high' });
    grille(k, 0.56, 0.7, 0.84, 2, SILL, SILL); sheet(-X(0.9), X(0.9), 0.28, 0.58, SILL, 0.008, 9); grille(k, 0.55, 0.32, 0.42, 1, BLACK);
    tailLamp(k, Y(0.8), Z(-0.87), slope(0.66, 0.66), slope(1.08, 1.08), { style: 'upright' });
    plate(k, false, 0.5); sheet(Y(0.92), backwards(Y(0.92)), 0.26, 0.48, SILL, 0.012, 9); plate(k, true, 0.6, 0.26);
    if (level < 2) { // two doors at the back, with small windows
      sheet(PI - 0.006, PI + 0.006, 0.52, 1.1, DARK, 0.003, 2);
      const back = (x0, x1, y0, y1, m, lift) => { const F = (x, v) => { const a = byX(abs(x), 6.6, true), p = cabin(x < 0 ? 2 * PI - a : a, v); return [p[0], p[1], p[2]]; }; o.grid(F, 4, 3, (i, j) => [lerp(x0, x1, i / 3), lerp(y0, y1, j / 2)], () => m, 1, lift); };
      back(-0.006, 0.006, 0.02, 0.96, DARK, 0.004); for (const s of [-1, 1]) back(s > 0 ? 0.08 : -0.66, s > 0 ? 0.66 : -0.08, 0.24, 0.8, GLASS, 0.006);
      if (near) for (const s of [-1, 1]) for (const y of [0.62, 1.0]) o.box(s * 0.86, y, -2.44, 0.05, 0.07, 0.04, GREY);
      if (near) o.box(0.09, 0.92, -2.45, 0.05, 0.16, 0.03, BLACK);
    }
  },
};
const PICKUP = {
  l: 5.2, w: 1.88, h: 1.78, low: 0.33, r: 0.385, n: 6.4, wheels: [1.65, -1.55], doors: [1.18, 0.3, -0.56], grips: [0.44, -0.42], cladding: true, flare: 0.045, mirror: 0.34, crown: 0.05, bed: [-0.95, -2.46],
  front: curve([0, 0.09], [0.2, 0.01], [0.5, 0], [0.8, 0.03], [1, 0.13]), back: curve([0, 0.05], [0.2, 0.01], [0.6, 0], [1, 0.015]),
  shoulder: curve([-1, 1.12], [-0.3, 1.12], [0.1, 1.11], [0.45, 1.1], [0.75, 1.07], [1, 0.98]),
  cab: { F0: 1.26, F1: 0.56, B1: -0.62, B0: -0.8, w0: 0.8, w1: 0.67, n: 5.6, drop: 0.035, bow: 0.012, panes: [[0.8, 0.02], [-0.06, -0.8]] },
  rim: { spokes: 6, twin: 0, thick: 0.05 },
  face(k) {
    const { sheet, both, X, Y, Z, near } = k;
    headLamp(k, X(0.6), Z(0.9), slope(0.8, 0.83), slope(0.97, 1.0), { strip: 'high' });
    grille(k, 0.55, 0.68, 0.96, 3, GREY, CHROME); grille(k, 0.66, 0.4, 0.52, 1, BLACK);
    tailLamp(k, Y(0.78), Z(-0.86), slope(0.72, 0.72), slope(1.06, 1.06), { style: 'upright' });
    plate(k, false, 0.6); sheet(Y(0.94), backwards(Y(0.94)), 0.42, 0.62, CHROME, 0.03, 9); sheet(Y(0.34), backwards(Y(0.34)), 0.42, 0.62, BLACK, 0.034, 5); plate(k, true, 0.52, 0.25, PLATE, 0.03);
    if (near) { both(Y(0.76), Y(0.752), 0.66, 1.08, DARK, 0.003, 2); sheet(Y(0.16), backwards(Y(0.16)), 0.93, 1.0, BLACK, 0.006, 4); }
  },
};
function bootGap({ sheet, near, Y }, y0, y1) { if (near) sheet(Y(0.7), backwards(Y(0.7)), y0, y0 + 0.007 + (y1 - y0) * 0, DARK, 0.002, 7); }
// A shape made round the axle, turned so that its outside looks back
function turned(q) {
  for (const v of [q.pos, q.nor]) for (let i = 0; i < v.length; i += 3) { const x = v[i]; v[i] = -v[i + 2]; v[i + 2] = x; }
  return q;
}
function spoilerLip({ o, level, cabin }, wide, up) { // over the back window
  if (level === 2) return;
  const p = cabin(PI, 1), y = p[1] + 0.05 + up, z = p[2];
  o.pebble(0, y, -(z + 0.03), wide * 2, 0.04, 0.26, PAINT, 5, 10, 4);
  o.box(0, y - 0.028, -(z + 0.12), 0.3, 0.012, 0.02, STOPS);
}

/* ---------- The bus ---------- */
const BUS = { l: 10.5, w: 2.5, r: 0.48, wheels: [2.75, -2.5], rim: { rim: 0.6, steel: true, wide: 0.3, colour: ALLOY } };
function bus(spec, level) {
  const o = new Shape(), near = level === 0, shell = level === 3, cut = shell ? 0.05 : 0, { r } = spec, W = 1.25, L = 5.25, low = 0.34, high = 2.98, n = 16, R = r + 0.08;
  const inset = curve([0, 0.03], [0.4, 0], [1.4, 0], [2.2, 0.035], [2.5, 0.07], [2.62, 0.15], [2.66, 0.26]), nose = curve([0, 0.08], [0.2, 0.01], [0.9, 0], [1.6, 0.07], [2.3, 0.18], [2.66, 0.4]), tail = curve([0, 0.05], [0.2, 0], [1.6, 0], [2.4, 0.05], [2.66, 0.22]);
  const F = (a, y) => { const [x, c] = outline(a, n), q = y - low, e = smooth(0.7, 0.99, abs(c)); return [x * (W - inset(q) - cut), y, -(c * (L - cut) - e * sign(c) * (c > 0 ? nose(q) : tail(q)))]; };
  const X = (x) => byX(x, n), Y = (x) => byX(x, n, true), Z = (f) => byF(clamp(f / L, -0.9999, 0.9999), n), half = [];
  const col = (a, y = low) => half.push([a, y]);
  for (const x of near ? [0, 0.5, 0.86, 0.95] : [0, 0.9]) col(X(x));
  // Windows on the sides: [front, back]. A thin post stands between them. The doors for the people are on the right.
  const bays = [[4.7, 3.55], [2.0, 0.75], [0.67, -0.55], [-0.63, -1.75], [-3.3, -4.75]], doors = [[4.7, 3.55], [0.67, -0.55]];
  const stops = [];
  if (near) stops.push([5.05], [4.95]);
  for (const [a, b] of bays) stops.push([a], [b]);
  if (near) stops.push([3.5], [2.08], [-1.82], [-3.24], [-4.95]);
  if (!shell) for (const g of spec.wheels) for (const k of near ? [1.001, 1, 0.85, 0.5, 0, -0.5, -0.85, -1, -1.001] : [1.001, 1, 0.6, -0.6, -1, -1.001]) stops.push([g + R * k, max(low, abs(k) > 1 ? low : r + R * sqrt(1 - k * k))]);
  stops.sort((p, q) => q[0] - p[0]).forEach(([f, y]) => col(Z(f), y));
  for (const x of near ? [0.95, 0.8, 0] : [0.9, 0]) col(Y(x));
  const ring = [...half, ...half.slice(1, -1).reverse().map(([a, y]) => [2 * PI - a, y]), [2 * PI, half[0][1]]];
  const rows = near ? [0, 0.13, 0.5, 1.05, 1.08, 1.12, 2.02, 2.06, 2.3, 2.5, 2.6, 2.64] : level === 1 ? [0, 0.5, 1.08, 2.04, 2.45, 2.64] : [0, 1.08, 2.04, 2.64];
  const tall = (lo, v) => (v >= 1.04 ? low + v : lerp(lo, low + 1.05, v / 1.05));
  o.grid(F, ring.length, rows.length, (i, j) => [ring[i][0], tall(ring[i][1], rows[j])], (i, j) => {
    if (shell) return PAINT;
    const a = (ring[i][0] + ring[i + 1][0]) / 2, s = sin(a), c = cos(a), v = (rows[j] + rows[j + 1]) / 2, f = -(F(ring[i][0], 1.5)[2] + F(ring[i + 1][0], 1.5)[2]) / 2, front = c > 0 && abs(f) > 5, rear = c < 0 && abs(f) > 5;
    const inside = (list) => list.some(([p, q]) => f < p && f > q), edge = near && (v < 1.12 || v > 2.02);
    if (j === 0 && near) return SILL;
    if (front) return v > 0.52 && v < 2.3 ? (edge && v > 2.02 ? GLOSS : v < 1.05 ? PAINT : GLASS) : v > 2.3 ? BOX : PAINT;
    if (rear) return PAINT;
    if (s > 0 && inside(doors) && v > 0.13 && v < 2.06) return GLASS;
    if (v > 1.05 && v < 2.06 && f < 4.95 && f > -4.95) return inside(bays) && !edge ? GLASS : GLOSS;
    return v > 2.06 ? BOX : PAINT;
  }, -1);
  const lids = [0.002, ...half.map((c) => c[0]).filter((a, i, all) => a > 0.1 && a < 3 && (!i || a > all[i - 1] + 1e-6)), PI - 0.002], qs = near ? [-1, -0.8, 0, 0.8, 1] : [-1, 0, 1];
  o.grid((a, q) => { const p = F(a, high); return [p[0] * q, p[1] + 0.07 * (1 - q * q) * (1 - outline(a, n)[1] ** 8), p[2]]; }, lids.length, qs.length, (i, j) => [lids[i], qs[j]], () => (shell ? PAINT : BOX), 1);
  if (shell) { for (const f of spec.wheels) for (const s of [-1, 1]) { const q = new Shape(); q.lathe([[-0.16, 0, PAINT], [-0.16, r - 0.03, PAINT], [0.1, r - 0.03, PAINT], [0.1, 0]], 8); o.put(q, s * 1.05, r, f, s < 0); } o.flat([[-1.1, low + 0.05, -5], [1.1, low + 0.05, -5], [1.1, low + 0.05, 5], [-1.1, low + 0.05, 5]], [0, -1, 0], PAINT); return o; }
  o.pebble(0, 3.08, 0.6, 1.7, 0.22, 2.4, BOX, 7, near ? 12 : 6, near ? 6 : 3); // cooling on the roof
  o.flat([[-1.1, low + 0.03, -5], [1.1, low + 0.03, -5], [1.1, low + 0.03, 5], [-1.1, low + 0.03, 5]], [0, -1, 0], DARK);
  for (const g of spec.wheels) for (const s of [-1, 1]) { // inside the arches
    const at = (i, x) => { const a = lerp(-0.12, PI + 0.12, i / 7); return [s * x, r + R * sin(a), -(g + R * cos(a))]; };
    if (level < 2) o.grid((t, d) => at(t * 7, lerp(W - 0.01, 0.75, d)), 8, 2, (i, j) => [i / 7, j], () => DARK, s);
    o.flat(Array.from({ length: 8 }, (_, i) => at(i, level < 2 ? 0.75 : W - 0.06)), [s, 0, 0], DARK);
  }
  const sheet = (x0, x1, y0, y1, m, lift, back, nu = 7) => { const E = (x) => (back ? (x < 0 ? 2 * PI - Y(-x) : Y(x)) : x < 0 ? -X(-x) : X(x)), k = near ? nu : 3; o.grid((x, y) => F(E(x), y), k, 2, (i, j) => [lerp(x0, x1, i / (k - 1)), j ? y1 : y0], () => m, back ? 1 : -1, lift); };
  const pair = (x0, x1, ...rest) => { sheet(x0, x1, ...rest); sheet(-x1, -x0, ...rest); };
  // The front: a line sign without text, lamps, bumper
  sheet(-0.66, 0.66, 2.56, 2.76, GLOSS, 0.01, false); if (level < 2) sheet(-0.6, 0.6, 2.6, 2.72, LIT, 0.018, false);
  pair(0.55, 0.93, 0.72, 0.96, GLOSS, 0.008, false, 4); pair(0.6, 0.78, 0.76, 0.92, BULB, 0.016, false, 3); if (level < 2) pair(0.81, 0.9, 0.76, 0.92, AMBER, 0.016, false, 3);
  sheet(-0.95, 0.95, 0.38, 0.62, SILL, 0.014, false); if (near) { sheet(-0.22, 0.22, 0.66, 0.78, PLATE, 0.012, false, 3); for (const s of [-1, 1]) o.limb([s * 0.1, 1.46, 5.24], [s * 0.72, 1.62, 5.22], 0.012, 0.01, BLACK, 4); }
  // The back: window, engine cover, tall lamps, bumper
  sheet(-0.78, 0.78, 1.72, 2.42, GLOSS, 0.008, true); sheet(-0.73, 0.73, 1.78, 2.36, GLASS, 0.014, true);
  if (level < 2) sheet(-0.62, 0.62, 0.8, 1.42, SILL, 0.006, true); if (near) for (let i = 0; i < 8; i++) sheet(-0.58, 0.58, 0.85 + i * 0.066, 0.875 + i * 0.066, BLACK, 0.016, true, 3);
  pair(0.74, 0.92, 0.78, 1.42, level === 2 ? TAILS : RED, 0.008, true, 3);
  if (level < 2) { pair(0.76, 0.9, 1.2, 1.38, STOPS, 0.015, true, 3); pair(0.76, 0.9, 1.0, 1.18, TAILS, 0.015, true, 3); pair(0.76, 0.9, 0.86, 0.98, AMBER, 0.015, true, 3); if (near) pair(0.76, 0.9, 0.79, 0.84, WHITE, 0.015, true, 3); sheet(-0.3, 0.3, 2.62, 2.66, STOPS, 0.012, true, 3); }
  sheet(-0.96, 0.96, 0.36, 0.68, SILL, 0.02, true); if (level < 2) sheet(-0.21, 0.21, 0.5, 0.62, PLATE, 0.028, true, 3);
  if (near) { // posts of the doors, mirrors
    for (const [a, b] of doors) for (const f of [a, (a + b) / 2, b]) o.box(1.232, 1.42, f, 0.03, 1.86, 0.05, BLACK);
    for (const s of [-1, 1]) for (const y of [0.92]) o.box(s * 1.252, y, -0.62 + (s > 0 ? -0.6 : 0), 0.008, 0.03, s > 0 ? 2.2 : 3.3, SEAM);
  }
  if (level < 2) for (const s of [-1, 1]) { o.pebble(s * 1.34, 2.1, 5.2, 0.15, 0.42, 0.13, BLACK, 4, near ? 10 : 6, near ? 6 : 3); if (near) o.limb([s * 1.02, 2.5, 4.95], [s * 1.34, 2.3, 5.2], 0.02, 0.02, BLACK, 5); }
  if (level === 2) for (const f of spec.wheels) for (const s of [-1, 1]) { const q = new Shape(); q.lathe([[-0.16, r, TYRE], [0.12, r, TYRE], [0.12, r * 0.6, GREY], [0.06, 0]], 8); o.put(q, s * 1.09, r, f, s < 0); }
  return o;
}

/* ---------- The scooter and its rider ---------- */
const SCOOTER = { l: 1.9, w: 0.75, r: 0.25, wheels: [0.66, -0.62], middle: true, rim: { rim: 0.62, wide: 0.11, spokes: 5, twin: 0, thick: 0.03 } };
function scooter(spec, level) {
  const o = new Shape(), near = level === 0, m = level === 3 ? { P: PAINT, J: PAINT, T: PAINT, B: PAINT } : { P: PAINT, J: JACKET, T: TROUSERS, B: BLACK }, k = [8, 6, 4, 4][level];
  const blob = (x, y, f, w, h, l, c, n = 2.6) => o.pebble(x, y, f, w, h, l, c, n, [12, 8, 5, 5][level], [7, 5, 3, 3][level]), limb = (p, q, a, b, c) => o.limb(p, q, a, b, c, k);
  // Fork, front shield, floor, tail
  for (const s of near ? [-1, 1] : [0]) limb([s * 0.075, 0.25, 0.66], [s * 0.05, 0.62, 0.5], 0.02, 0.022, GREY);
  blob(0, 0.45, 0.66, 0.15, 0.16, 0.5, m.P); // mudguard
  blob(0, 0.68, 0.46, 0.42, 0.66, 0.2, m.P, 3); blob(0, 0.98, 0.42, 0.32, 0.2, 0.24, m.P, 2.8);
  o.box(0, 0.33, 0.14, 0.34, 0.09, 0.6, m.B); blob(0, 0.56, -0.42, 0.36, 0.44, 0.86, m.P, 3); blob(0, 0.8, -0.36, 0.31, 0.13, 0.76, m.B, 3.4);
  limb([0.13, 0.3, -0.55], [0.13, 0.42, -0.9], 0.045, 0.05, level < 3 ? GREY : PAINT); blob(0, 0.36, -0.42, 0.2, 0.22, 0.44, m.B);
  if (level < 3) {
    blob(0, 0.98, 0.52, 0.19, 0.13, 0.12, BULB); blob(0, 0.7, -0.84, 0.2, 0.09, 0.08, TAILS); blob(0, 0.63, -0.85, 0.13, 0.05, 0.06, STOPS);
    if (level < 2) for (const s of [-1, 1]) { blob(s * 0.17, 0.68, -0.8, 0.09, 0.07, 0.07, AMBER); blob(s * 0.19, 0.86, 0.5, 0.08, 0.07, 0.07, AMBER); }
    if (level < 2) { o.box(0, 0.5, -0.9, 0.17, 0.14, 0.012, PLATE); limb([0, 0.6, -0.8], [0, 0.46, -0.93], 0.03, 0.03, BLACK); }
    limb([-0.33, 1.04, 0.36], [0.33, 1.04, 0.36], 0.018, 0.018, BLACK);
    if (near) for (const s of [-1, 1]) { limb([s * 0.25, 1.04, 0.37], [s * 0.3, 1.2, 0.36], 0.007, 0.007, BLACK); blob(s * 0.31, 1.23, 0.36, 0.11, 0.08, 0.03, BLACK); }
  } else for (const f of spec.wheels) { const q = new Shape(); q.lathe([[-0.05, 0, PAINT], [-0.05, 0.23, PAINT], [0.05, 0.23, PAINT], [0.05, 0]], 7); o.put(q, 0, spec.r, f); }
  // The rider
  blob(0, 0.92, -0.32, 0.36, 0.24, 0.32, m.T); limb([0, 0.92, -0.31], [0, 1.27, -0.2], 0.155, 0.18, m.J); blob(0, 1.24, -0.2, 0.44, 0.24, 0.25, m.J);
  for (const s of [-1, 1]) {
    limb([s * 0.1, 0.9, -0.26], [s * 0.15, 0.84, 0.14], 0.088, 0.07, m.T); limb([s * 0.15, 0.86, 0.14], [s * 0.12, 0.44, 0.1], 0.068, 0.05, m.T); if (level < 2) blob(s * 0.12, 0.415, 0.15, 0.095, 0.09, 0.26, m.B);
    limb([s * 0.2, 1.27, -0.18], [s * 0.29, 1.04, 0.05], 0.062, 0.05, m.J); limb([s * 0.29, 1.05, 0.04], [s * 0.29, 1.06, 0.33], 0.05, 0.038, m.J); if (level < 2) blob(s * 0.29, 1.06, 0.36, 0.08, 0.08, 0.1, m.B);
  }
  if (level < 3) limb([0, 1.3, -0.18], [0, 1.4, -0.16], 0.06, 0.06, SKIN);
  blob(0, 1.435, -0.14, 0.24, 0.25, 0.28, level < 3 ? HELMET : PAINT, 2.2); if (level < 2) blob(0, 1.43, -0.05, 0.2, 0.11, 0.14, GLOSS, 2.4);
  if (level === 2) for (const f of spec.wheels) { const q = new Shape(); q.lathe([[-0.05, 0, GREY], [-0.05, spec.r, TYRE], [0.05, spec.r, TYRE], [0.05, 0]], 8); o.put(q, 0, spec.r, f); }
  return o;
}

/* ---------- The truck: cab, box and chassis ---------- */
const TRUCK = { l: 7.4, w: 2.4, r: 0.48, wheels: [2.42, -2.25], rim: { rim: 0.6, steel: true, wide: 0.28, colour: ALLOY } };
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
  const bw = 1.18 - cut, b0 = 0.98 + cut, b1 = 3.02 - cut, f1 = 1.6 - cut, f2 = -3.62 + cut, box = [bw * 2, b1 - b0, f1 - f2], mid = [0, (b0 + b1) / 2, (f1 + f2) / 2];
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
  if (level < 2) { quad(-0.008, 0.008, b0 + 0.05, b1 - 0.05, back + 0.004, INK); o.box(0, b1 - 0.03, -back, 2.36, 0.07, 0.05, ALLOY); o.box(0, b0 + 0.03, -back, 2.36, 0.07, 0.05, ALLOY); }
  if (near) for (const s of [-1, 1]) { for (const x of [0.12, 0.3]) { o.box(s * x, mid[1], -back - 0.02, 0.025, 1.9, 0.025, GREY); o.box(s * x + 0.05, 1.55, -back - 0.03, 0.14, 0.03, 0.03, GREY); } for (const y of [1.3, 2.0, 2.7]) o.box(s * 1.02, y, -back - 0.012, 0.18, 0.05, 0.02, GREY); }
  o.box(0, 0.56, -3.6, 2.1, 0.16, 0.1, SILL);
  for (const s of [-1, 1]) {
    const z = 3.655; quad(s * 0.98 - 0.13, s * 0.98 + 0.13, 0.66 - 0.17, 0.66 - 0.03, z, RED); quad(s * 0.98 - 0.02, s * 0.98 + 0.11, 0.5, 0.62, z + 0.004, TAILS); quad(s * 0.98 - 0.11, s * 0.98 - 0.04, 0.5, 0.62, z + 0.004, STOPS);
    if (level < 2) quad(s * 0.72 - 0.05, s * 0.72 + 0.05, 0.5, 0.62, z, AMBER); if (near) { o.box(s * 1.05, b1 - 0.03, -back - 0.03, 0.08, 0.04, 0.02, TAILS); }
  }
  if (near) { quad(-0.27, 0.27, 0.49, 0.62, 3.657, PLATE); }
  // The front
  const sheet = (a0, a1, y0, y1, m, lift, nu = 5) => { const k = near ? nu : 2; o.grid(cab, k, 2, (i, j) => [lerp(a0, a1, i / (k - 1)), j ? y1 : y0], () => m, -1, lift); };
  sheet(-X(0.7), X(0.7), 0.95, 1.32, DARK, 0.006, 7); if (near) for (let k = 1; k < 5; k++) { const y = lerp(0.95, 1.32, k / 5); sheet(-X(0.69), X(0.69), y - 0.012, y + 0.012, GREY, 0.014, 7); }
  sheet(-X(0.62), X(0.62), 0.5, 0.62, DARK, 0.006, 5);
  for (const s of [-1, 1]) { sheet(s * X(0.62), s * X(0.93), 0.64, 0.84, GLOSS, 0.005); sheet(s * X(0.66), s * X(0.78), 0.67, 0.81, BULB, 0.01, 3); sheet(s * X(0.8), s * X(0.9), 0.67, 0.81, level < 2 ? AMBER : BULB, 0.01, 3); if (near) sheet(s * X(0.66), s * X(0.9), 0.648, 0.664, DAY, 0.011, 4); }
  if (near) { sheet(-X(0.26), X(0.26), 0.69, 0.81, PLATE, 0.008, 3); for (const f of [3.12, 2.0]) for (const s of [-1, 1]) sheet(s * Z(f - 0.005), s * Z(f + 0.005), 1.12, 2.3, DARK, 0.003, 2); }
  if (level < 2) for (const s of [-1, 1]) { o.pebble(s * 1.22, 1.85, 3.22, 0.16, 0.46, 0.13, BLACK, 4, near ? 10 : 6, near ? 6 : 3); if (near) { o.box(s * 1.1, 2.06, 3.2, 0.26, 0.03, 0.03, BLACK); o.flat([[-0.055, -0.19], [0.055, -0.19], [0.055, 0.19], [-0.055, 0.19]].map(([i, j]) => [s * 1.22 + i, 1.85 + j, -3.22 + 0.0665]), [0, 0, 1], CHROME); } }
  if (level === 2) for (const f of spec.wheels) for (const s of [-1, 1]) { const q = new Shape(); q.lathe([[-0.16, r, TYRE], [0.12, r, TYRE], [0.12, r * 0.6, GREY], [0.06, 0]], 8); o.put(q, s * 0.94, r, f, s < 0); }
  return o;
}

/* ---------- The list ---------- */
// Colours people really buy
const WHITE_ = '#e9eae8', INKY = '#15171a', SILVER = '#a9adb1', SLATE = '#4a5058', NAVY = '#1c2f52', WINE = '#6f1218', SAND = '#cfc6b2', PINE = '#1f3b30', STEEL = '#5c6f80', RUST = '#8a4220';
const CALM = [WHITE_, INKY, SILVER, SLATE, NAVY, WINE, SAND, PINE, STEEL], LIVELY = [WHITE_, '#b3151a', '#1d5a9c', SLATE, '#d2a11c', INKY, SILVER, '#3f7d78', '#c8581f'];
export const MODELS = {
  kei: { spec: KEI, make: car, paints: [WHITE_, '#9fc3cf', '#e3c9a0', '#c9808a', '#5f8a6a', SILVER, INKY, '#d8b02c'] },
  sedan: { spec: SEDAN, make: car, paints: CALM }, saloon: { spec: SALOON, make: car, paints: [SILVER, SAND, WHITE_, '#6a2a26', STEEL, SLATE, '#40584a', NAVY] },
  hatch: { spec: HATCH, make: car, paints: LIVELY },
  suv: { spec: SUV, make: car, paints: CALM }, wagon: { spec: WAGON, make: car, paints: ['#6b7358', WHITE_, SAND, SLATE, '#b4642a', INKY, '#3d5d78'] },
  taxi: { spec: TAXI, make: car, paints: [WHITE_, INKY, '#20304a', SILVER, '#2c4a3c', '#6f1218'] },
  van: { spec: VAN, make: car, paints: [WHITE_, SILVER, INKY, NAVY, SLATE, WINE, STEEL] }, panel: { spec: PANEL, make: car, paints: [WHITE_, WHITE_, SILVER, '#2b5d8c', '#c7a13a', SLATE, '#e4e0d4'] },
  pickup: { spec: PICKUP, make: car, paints: [WHITE_, INKY, SLATE, RUST, NAVY, '#6b7358', SILVER, '#8e1418'] },
  bus: { spec: BUS, make: bus, paints: ['#2b6f8f', '#a3322b', '#2f7a55', '#d59a26', '#3e4f86', '#7a8790'] },
  truck: { spec: TRUCK, make: truck, paints: ['#1f4f78', '#e4e4e0', '#8e1f1c', '#2d6a4f', '#d0a02a', '#5a6067'] },
  scooter: { spec: SCOOTER, make: scooter, paints: ['#b3151a', WHITE_, '#7fb0a4', INKY, '#d8b02c', '#2b5d8c'] },
};
// The kinds of flow.js and the looks each of them has
export const CAST = { kei: ['kei'], sedan: ['sedan', 'saloon'], hatch: ['hatch'], suv: ['suv', 'wagon'], taxi: ['taxi'], van: ['van', 'panel'], pickup: ['pickup'], bus: ['bus'], truck: ['truck'], scooter: ['scooter'] };
const axles = ({ spec }) => spec.wheels.flatMap((f) => (spec.middle ? [{ f, s: 1, x: 0 }] : [-1, 1].map((s) => ({ f, s, x: s * (spec === TRUCK ? 0.98 : spec === BUS ? 1.07 : spec.w / 2 - 0.12) }))));
const OLD = { sport: 'hatch', coupe: 'sedan' }; // names that models.js still asks for

// One car with its wheels on
function whole(m, level) {
  const o = m.make(m.spec, level);
  if (level < 2) { const w = wheel({ r: m.spec.r, ...m.spec.rim }, level); for (const a of axles(m)) o.put(w, a.x, m.spec.r, a.f, a.s < 0); }
  return o;
}
// The same as one mesh with its colour baked in
export const wholeCar = (name, colour, level = 0) => whole(MODELS[name] ?? MODELS[OLD[name]], level).build(colour);

/* ---------- Drawing all of them ---------- */
// Roughness and metal for each surface id
const FINISH = Array.from({ length: 12 }, () => [0.6, 0]);
FINISH[S.paint] = [0.2, 0]; FINISH[S.glass] = [0.05, 0]; FINISH[S.metal] = [0.24, 0.9]; FINISH[S.rubber] = [0.88, 0]; FINISH[S.plain] = [0.5, 0];

function carMaterial(envMap, data) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMap, envMapIntensity: 1 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.carData = { value: data };
    const swap = (text, part, by) => { if (!text.includes(part)) throw new Error('traffic.js: shader part not found: ' + part); return text.replace(part, () => by); };
    let v = swap(shader.vertexShader, '#include <color_vertex>', `#include <color_vertex>
      int carAt = int( getIndirectIndex( gl_DrawID ) + 0.5 ); vec4 tint = texelFetch( carData, ivec2( 0, carAt ), 0 ); vCar = texelFetch( carData, ivec2( 1, carAt ), 0 );
      if ( abs( surface - ${S.paint}.0 ) < 0.5 ) vColor.rgb *= tint.rgb;
      vKind = vec4( carFinish[ int( surface + 0.5 ) ], lamp, tint.w ); vSpot = position;`);
    shader.vertexShader = `attribute float surface, lamp; uniform highp sampler2D carData;
      const vec2 carFinish[ 12 ] = vec2[ 12 ]( ${FINISH.map((f) => `vec2( ${f[0].toFixed(3)}, ${f[1].toFixed(3)} )`).join(', ')} );
      flat varying vec4 vKind, vCar; varying vec3 vSpot;\n` + v; // vKind: roughness, metal, lamp, brakes. vCar: blinker -1, 0 or 1, lamps 0 or 1
    let f = 'flat varying vec4 vKind, vCar; varying vec3 vSpot;\n' + shader.fragmentShader;
    f = swap(f, '#include <color_fragment>', `#include <color_fragment>
      // Road dust on the lower edge
      float dust = smoothstep( 0.5, 0.12, vSpot.y ) * ( 0.4 + 0.2 * sin( vSpot.z * 7.0 + 2.0 * sin( vSpot.y * 23.0 + vSpot.z * 3.0 ) ) ) * step( vKind.z, 0.5 ) * step( vKind.x, 0.7 );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.11, 0.09 ), dust * 0.55 );`);
    f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = min( 1.0, vKind.x + dust * 0.6 );');
    f = swap(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = vKind.y;');
    // Some thin parts turn their normals away from the eye at the edge. This keeps them from shining there
    f = swap(f, '#include <normal_fragment_maps>', 'normal = normalize( normal + normalize( vViewPosition ) * max( 0.0, 0.08 - dot( normal, normalize( vViewPosition ) ) ) );');
    f = swap(f, '#include <emissivemap_fragment>', `
      if ( vKind.z > 4.5 ) totalEmissiveRadiance += vec3( 1.0, 0.8, 0.32 ) * vCar.y * ( 0.25 + 2.2 * night );
      else if ( vKind.z > 3.5 ) totalEmissiveRadiance += vec3( 4.2, 1.25, 0.05 ) * step( 0.5, vCar.x * sign( vSpot.x ) );
      else if ( vKind.z > 2.5 ) totalEmissiveRadiance += vec3( 4.5, 0.07, 0.03 ) * vKind.w;
      else if ( vKind.z > 1.5 ) totalEmissiveRadiance += vec3( 2.4, 0.035, 0.015 ) * ( vCar.y * ( 0.05 + 0.8 * night ) + 1.6 * vKind.w );
      else if ( vKind.z > 0.5 ) totalEmissiveRadiance += vec3( 1.0, 0.93, 0.8 ) * vCar.y * ( 0.12 + 8.0 * night );`);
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

// All bodies and wheels are one BatchedMesh, all shadows another one: a draw call each, whatever is on the road.
const PIECES = 640, SHADOWS = 160, FLASH = 1.5; // the most at the same time, and how often a blinker flashes in a second
// cars: the list of flow.js. Call update once a frame after the camera has moved.
export function createTraffic(scene, { envMap = null } = {}) {
  const look = new Float32Array(PIECES * 8), data = new THREE.DataTexture(look, 2, PIECES, THREE.RGBAFormat, THREE.FloatType); // red, green, blue, brakes; blinker, lamps, 0, 0
  data.needsUpdate = true;
  const material = carMaterial(envMap, data), hidden = shadowOnly();
  const batch = (list, most, m) => {
    const points = list.reduce((n, g) => n + g.attributes.position.count, 0), corners = list.reduce((n, g) => n + g.index.count, 0), o = new THREE.BatchedMesh(most, points, corners, m);
    o.frustumCulled = o.perObjectFrustumCulled = o.sortObjects = o.matrixAutoUpdate = false;
    for (const g of list) { o.addGeometry(g); g.dispose(); }
    for (let i = 0; i < most; i++) { o.addInstance(0); o.setVisibleAt(i, false); }
    scene.add(o); return o;
  };
  const shapes = [], shells = [], fleet = {};
  for (const [name, model] of Object.entries(MODELS)) {
    const { spec } = model, shell = model.make(spec, 3).build(); for (const a of ['normal', 'color', 'surface', 'lamp']) shell.deleteAttribute(a);
    fleet[name] = { first: shapes.length, shell: shells.length, axles: axles(model), r: spec.r, reach: spec.l / 2 + 0.6, paints: model.paints.map((c) => new THREE.Color(c)) };
    shapes.push(model.make(spec, 0).build(), whole(model, 1).build(), whole(model, 2).build(), wheel({ r: spec.r, ...spec.rim }, 0).build()); shells.push(shell); // near, middle, far, wheel
  }
  const bodies = batch(shapes, PIECES, material), shade = batch(shells, SHADOWS, hidden);
  bodies.name = 'cars'; bodies.receiveShadow = true; shade.name = 'car shadows'; shade.castShadow = true; shade.renderOrder = 7;
  const known = new WeakMap(), view = new THREE.Matrix4(), frustum = new THREE.Frustum(), ball = new THREE.Sphere(), M = new THREE.Matrix4(), Q = new THREE.Matrix4(), place = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), turn = new THREE.Euler(0, 0, 0, 'YXZ'), way = new THREE.Quaternion();
  let nearTo = 32, middleTo = 95, shadowTo = 120, pieces = 0, shadows = 0, usedPieces = 0, usedShadows = 0, time = 0, parked = [];
  function piece(shape, matrix, k, stop, blink, lamps) {
    const i = pieces++, j = i * 8;
    bodies.setGeometryIdAt(i, shape); bodies.setMatrixAt(i, matrix); if (i >= usedPieces) bodies.setVisibleAt(i, true);
    look[j] = k.paint.r; look[j + 1] = k.paint.g; look[j + 2] = k.paint.b; look[j + 3] = stop; look[j + 4] = blink; look[j + 5] = lamps;
  }
  // near and middle: how far these models go for this car
  function show(k, m, x, y, z, d, seen, near, middle, blink, lamps) {
    const { f } = k;
    if (d < shadowTo && shadows < SHADOWS) { const i = shadows++; shade.setGeometryIdAt(i, f.shell); shade.setMatrixAt(i, m); if (i >= usedShadows) shade.setVisibleAt(i, true); }
    if (!seen || pieces + 5 > PIECES) return;
    const l = d < near ? 0 : d < middle ? 1 : 2; piece(f.first + l, m, k, k.stop, blink, lamps);
    if (l > 0) return;
    const s = sin(k.spin), q = cos(k.spin);
    for (let i = 0; i < f.axles.length; i++) { // turned round the axle, and by half round on the left side
      const a = f.axles[i];
      Q.set(a.s, 0, 0, a.x, 0, q, a.s * s, f.r, 0, -s, a.s * q, -a.f, 0, 0, 0, 1); piece(f.first + 3, Q.premultiply(m), k, 0, 0, 0);
    }
  }
  const visible = (f, x, y, z) => { ball.center.set(x, y + 0.9, z); ball.radius = f.reach + 0.4; return frustum.intersectsSphere(ball); };
  const paintOf = (f, n) => f.paints[(((n * 2654435761) >>> 0) >>> 8) % f.paints.length];
  const pose = (m, x, y, z, pitch, h, roll) => m.compose(place.set(x, y, z), way.setFromEuler(turn.set(pitch, h, roll, 'YXZ')), one);
  return {
    // Cars that stand still: { x, y, z, h, type, seed }. They are drawn near the camera only, with their lamps off.
    setParked(list) {
      parked = (list ?? []).filter((c) => CAST[c.type]).map((c) => {
        const looks = CAST[c.type], n = abs(Math.trunc(c.seed ?? 0)), f = fleet[looks[n % looks.length]];
        return { f, x: c.x, y: c.y ?? 0, z: c.z, paint: paintOf(f, n + 1), spin: n % 6, stop: 0, m: pose(new THREE.Matrix4(), c.x, c.y ?? 0, c.z, c.pitch ?? 0, c.h, 0) };
      });
    },
    update(cars, camera, dt = 0) {
      pieces = shadows = 0; time = (time + dt * FLASH) % 1000;
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const cx = camera.position.x, cz = camera.position.z;
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i], looks = CAST[c.type]; if (!looks) continue; // drawn by main.js from a loaded model
        let k = known.get(c);
        if (!k) { const f = fleet[looks[c.id % looks.length]]; known.set(c, (k = { f, paint: paintOf(f, c.id), spin: c.id % 6, stop: 0 })); } // both follow from the id, so they never change
        const { f } = k, v = c.loose ? -sin(c.h) * c.vx - cos(c.h) * c.vz : c.v;
        k.spin = (k.spin + (v * dt) / f.r) % (2 * PI); k.stop += ((c.braking ? 1 : 0) - k.stop) * min(1, dt * 14);
        const dx = c.x - cx, dz = c.z - cz, d = sqrt(dx * dx + dz * dz), seen = visible(f, c.x, c.y, c.z);
        if (!seen && d > shadowTo) continue;
        const on = c.blink && (time + (c.id % 7) / 7) % 1 < 0.55 ? c.blink : 0;
        show(k, pose(M, c.x, c.y, c.z, c.pitch ?? 0, c.h, c.roll ?? 0), c.x, c.y, c.z, d, seen, nearTo, middleTo, on, 1);
      }
      const reach = middleTo * 1.4, far2 = reach * reach;
      for (let i = 0; i < parked.length; i++) {
        const k = parked[i], dx = k.x - cx, dz = k.z - cz, d2 = dx * dx + dz * dz; if (d2 > far2) continue;
        const d = sqrt(d2), seen = visible(k.f, k.x, k.y, k.z); if (!seen && d > 45) continue;
        show(k, k.m, k.x, k.y, k.z, d, seen, nearTo * 0.7, middleTo * 0.6, 0, 0);
      }
      for (let i = pieces; i < usedPieces; i++) bodies.setVisibleAt(i, false);
      for (let i = shadows; i < usedShadows; i++) shade.setVisibleAt(i, false);
      usedPieces = pieces; usedShadows = shadows; if (pieces) data.needsUpdate = true;
    },
    setEnv(map) { if (material.envMap === map) return; material.envMap = map; material.needsUpdate = true; },
    setQuality({ detail = 0.75, shadowRanges = 2 } = {}) { nearTo = 14 + 24 * detail; middleTo = 50 + 60 * detail; shadowTo = shadowRanges > 1 ? 120 : 80; },
  };
}
