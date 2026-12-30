// Shapes for what places.js puts into the city. They are written with the pen of scenery.js into the mesh of each piece of land,
// so they need no drawing calls of their own. Heights follow the land, corner by corner.
import { Color } from './vendor/three.min.js';
import { SURFACE as S } from './textures.js';

const lin = (c) => new Color(c), tones = (...list) => list.map(lin), pick = (list, x, z) => list[Math.floor(chance(x, z) * list.length)];
const chance = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
const { hypot, max, min, round, ceil, floor, cos, sin } = Math;
const FLOORS = { tar: [tones('#5d5b59', '#666360'), S.asphalt], yard: [tones('#8b8781', '#7f7b76', '#94908a'), S.asphalt], drive: [tones('#b7ad9c', '#a9a59c', '#a5806a'), S.stone], lawn: [tones('#557b33', '#5f8438'), S.grass], path: [tones('#cdbd9c'), S.stone], square: [tones('#c9b697', '#b9a892', '#bfb4a4'), S.stone] };
const LINE = lin('#e9e6da'), YELLOW = lin('#d9ab35'), LIFT = 0.055;

// Paving that lies on the land
export function slab(pen, o, ground) {
  const c = cos(o.turn), s = sin(o.turn), at = (u, v, up) => { const x = o.x + u * c + v * s, z = o.z - u * s + v * c; return [x, ground(x, z, o.y + 1.2) + up, z]; };
  const [colours, surface] = FLOORS[o.look], size = o.look === 'yard' ? 3.2 : 2.2, nu = max(1, ceil(o.hw / size)), nv = max(1, ceil(o.hd / size)), up = LIFT + (o.rise ?? 0), v0 = pen.n;
  pen.at(pick(colours, o.x, o.z), surface);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pen.v(...at((i / nu - 0.5) * 2 * o.hw, (j / nv - 0.5) * 2 * o.hd, up), 0, 1, 0);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = v0 + j * (nu + 1) + i; pen.quad(a + nu + 1, a + nu + 2, a + 1, a); }
  if (!o.lines?.length) return;
  pen.at(o.look === 'yard' ? YELLOW : LINE, S.plain);
  for (const [a, b, d, e, w] of o.lines) {
    const l = hypot(d - a, e - b), n = max(1, ceil(l / 3.8)), px = ((e - b) / l) * w / 2, pz = (-(d - a) / l) * w / 2; let old = null;
    for (let i = 0; i <= n; i++) { const u = a + ((d - a) * i) / n, v = b + ((e - b) * i) / n, p = pen.v(...at(u - px, v - pz, up + 0.014), 0, 1, 0), q = pen.v(...at(u + px, v + pz, up + 0.014), 0, 1, 0); if (old) pen.quad(old[0], p, q, old[1]); old = [p, q]; }
  }
}

// A shape across a line, pulled along it. shape: [out, up] from one foot over the top to the other
// ends: 1 closes the start, 2 the end, 3 both
function sweep(pen, shape, a, b, dark = 0.72, ends = 3) {
  const l = hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = -(b[2] - a[2]) / l, nz = (b[0] - a[0]) / l, at = (p, [o, y]) => [p[0] + nx * o, p[1] + y, p[2] + nz * o];
  for (let k = 0; k < shape.length - 1; k++) pen.face(at(a, shape[k]), at(b, shape[k]), at(b, shape[k + 1]), at(a, shape[k + 1]), 1, shape[k][1] < 0.3 && shape[k + 1][1] > 0.3 ? dark : 1);
  for (let k = 0, m = shape.length - 1; k < m - k - 1; k++) { const e = [k, k + 1, m - k - 1, m - k]; if (ends & 1) pen.face(at(a, shape[e[3]]), at(a, shape[e[0]]), at(a, shape[e[1]]), at(a, shape[e[2]]), 0.85, dark); if (ends & 2) pen.face(at(b, shape[e[0]]), at(b, shape[e[3]]), at(b, shape[e[2]]), at(b, shape[e[1]]), 0.85, dark); }
}
const HEDGE = tones('#4b6b2c', '#587a30', '#446528'), WALL = tones('#b8ad9a', '#a99b88', '#cfc6b6'), WHITE = lin('#ece8dc'), CAP = lin('#cdc5b6');
const mix = (a, b, t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);
export function border(pen, kind, a, b, tint, ends = 3) {
  if (kind === 'hedge') { const h = 1 + 0.18 * chance(a[0], a[2]); pen.at(HEDGE[floor(tint * 2.99)], S.foliage); sweep(pen, [[0.36, -0.5], [0.44, 0.55], [0.3, h], [-0.3, h], [-0.44, 0.55], [-0.36, -0.5]], a, b, 0.72, ends); }
  else if (kind === 'lowwall') { pen.at(WALL[floor(tint * 2.99)], S.stone); sweep(pen, [[0.16, -0.6], [0.16, 0.5]], a, b); sweep(pen, [[-0.16, 0.5], [-0.16, -0.6]], a, b); if (ends) sweep(pen, [[0.16, -0.6], [0.16, 0.5], [-0.16, 0.5], [-0.16, -0.6]], a, b, 0.72, ends); pen.at(CAP, S.stone); sweep(pen, [[0.21, 0.48], [0.21, 0.6], [-0.21, 0.6], [-0.21, 0.48]], a, b, 1, ends); }
  else { // white boards between posts
    pen.at(WHITE, S.bark); for (const y of [0.32, 0.82]) sweep(pen, [[0.03, y], [0.03, y + 0.2], [-0.03, y + 0.2], [-0.03, y]], a, b, 1, 0);
    const l = hypot(b[0] - a[0], b[2] - a[2]), t = 0.12 / l; sweep(pen, [[0.07, -0.5], [0.07, 1.16], [-0.07, 1.16], [-0.07, -0.5]], a, mix(a, b, t), 1); if (ends & 2) sweep(pen, [[0.07, -0.5], [0.07, 1.16], [-0.07, 1.16], [-0.07, -0.5]], mix(a, b, 1 - t), b, 1);
  }
}

// Boxes in the place of an object: u to the right, v to the front
const boxes = (pen, o) => {
  const c = cos(o.turn), s = sin(o.turn), P = (u, y, v) => [o.x + u * c + v * s, o.y + y, o.z - u * s + v * c];
  const face = (a, b, d, e, colour, surface, glow = 0) => { pen.at(colour, surface); const n = pen.n; pen.face(P(...a), P(...b), P(...d), P(...e)); if (glow) for (let i = n; i < n + 4; i++) pen.glow[i] = glow; };
  const box = (u0, u1, y0, y1, v0, v1, colour, surface = S.plain, top = colour, glow = 0) => {
    face([u0, y0, v1], [u1, y0, v1], [u1, y1, v1], [u0, y1, v1], colour, surface, glow); face([u1, y0, v0], [u0, y0, v0], [u0, y1, v0], [u1, y1, v0], colour, surface, glow);
    face([u0, y0, v0], [u0, y0, v1], [u0, y1, v1], [u0, y1, v0], colour, surface, glow); face([u1, y0, v1], [u1, y0, v0], [u1, y1, v0], [u1, y1, v1], colour, surface, glow);
    face([u0, y1, v1], [u1, y1, v1], [u1, y1, v0], [u0, y1, v0], top, surface);
  };
  return { face, box };
};
const SHED = tones('#8d6844', '#6f8f8a', '#b5573f', '#d9d2c2'), ROOF = tones('#6a6f72', '#7a4a3a'), DARK = lin('#2b3236'), CLOTH = tones('#c8452f', '#2c7f86', '#d99a2b', '#3f7a4a'), CREAM = lin('#f3ecdc'), WARM = lin('#ffe3b0'), EARTH = lin('#4a3d30'), POT = tones('#b9b1a4', '#a86f55', '#8f8b84');
export const PROPS = {
  shed(pen, o) {
    const { face, box } = boxes(pen, o), wall = SHED[o.look % 4], roof = ROOF[o.look % 2], w = o.hw, d = o.hd; box(-w, w, -0.6, 1.95, -d, d, wall, S.bark);
    for (const s of [1, -1]) { face([-w * s, 1.95, d * s], [w * s, 1.95, d * s], [0, 2.55, d * s], [0, 2.55, d * s], wall, S.bark); const a = [s * (w + 0.18), 1.87, s * (d + 0.15)], b = [s * (w + 0.18), 1.87, -s * (d + 0.15)]; face(a, b, [0, 2.62, -s * (d + 0.15)], [0, 2.62, s * (d + 0.15)], roof, S.metal); }
    face([-0.45, 0, d + 0.02], [0.45, 0, d + 0.02], [0.45, 1.8, d + 0.02], [-0.45, 1.8, d + 0.02], CREAM, S.bark);
  },
  kiosk(pen, o) {
    const { face, box } = boxes(pen, o), cloth = CLOTH[o.look % 4], w = o.hw, d = o.hd; box(-w, w, -0.5, 1.0, -d, d, cloth, S.paint, CREAM); box(-w, w, 1.0, 2.5, -d, d - 0.7, CREAM, S.paint);
    for (const s of [-1, 1]) box(s * w - 0.06, s * w + 0.06, 1, 2.5, d - 0.7, d, CREAM, S.paint); face([-w, 1.02, d - 0.68], [w, 1.02, d - 0.68], [w, 2.4, d - 0.68], [-w, 2.4, d - 0.68], WARM, S.plain, 0.8);
    for (let i = 0; i < 5; i++) { const u = -w + (i + 0.5) * (2 * w / 5); box(u - 0.2, u + 0.2, 1.0, 1.25 + 0.12 * (i % 2), d - 0.45, d - 0.1, CLOTH[(i + o.look) % 4]); }
    box(-w - 0.15, w + 0.15, 2.5, 2.72, -d - 0.15, d + 0.1, DARK, S.metal);
    for (let i = 0; i < 8; i++) { const a = -w + (i * 2 * w) / 8, b = a + (2 * w) / 8, k = i % 2 ? CREAM : cloth; face([a, 2.15, d + 1.1], [b, 2.15, d + 1.1], [b, 2.55, d], [a, 2.55, d], k, S.plain); face([a, 1.95, d + 1.1], [b, 1.95, d + 1.1], [b, 2.15, d + 1.1], [a, 2.15, d + 1.1], k, S.plain); face([b, 2.14, d + 1.1], [a, 2.14, d + 1.1], [a, 2.54, d], [b, 2.54, d], k, S.plain); }
  },
  planter(pen, o) {
    const { box } = boxes(pen, o), w = o.hw, d = o.hd; box(-w, w, -0.4, 0.55, -d, d, POT[o.look % 3], S.stone, EARTH);
    for (let i = 0; i < 3; i++) { const u = -w + (i + 0.5) * (2 * w) / 3, h = 0.85 + 0.3 * chance(o.x + i, o.z); box(u - 0.42, u + 0.42, 0.5, h, -d + 0.12, d - 0.12, HEDGE[i], S.foliage); if ((i + o.look) % 2) box(u - 0.24, u + 0.24, h - 0.05, h + 0.12, -0.2, 0.2, CLOTH[(o.look + i) % 4], S.foliage); }
  },
};

// Stone wall into the water, paving behind it, a parapet or a heavy kerb on its edge
const QUAY = tones('#b5aa98', '#bfb4a2', '#aba08f'), PAVING = lin('#b3a894'), OLD = lin('#8f8a80'), WEED = lin('#6d6f58');
export function quay(pen, p) {
  const { a, b, c, d } = p, low = (q, y) => [q[0], y, q[2]], stone = QUAY[0], top = (q) => (p.under === null ? q[1] : min(q[1], p.under)), foot = -5.5;
  const rows = 4, tall = (q, k) => low(q, foot + ((top(q) - foot) * k) / rows); // courses of stone, darker and green near the water
  for (let k = 0; k < rows; k++) { pen.at(k ? QUAY[(k + floor(a[0] * 0.37 + a[2] * 0.29)) % 3] : WEED, S.stone); pen.face(tall(a, k), tall(b, k), tall(b, k + 1), tall(a, k + 1), 1 - 0.13 * ((k + 1) % 2), 0.72 + 0.06 * k); } pen.at(stone, S.stone);
  if (p.under !== null || p.cap) for (const [m, n] of [[a, d], [b, c]]) { pen.face(low(m, foot), low(n, foot), n, m, 0.9, 0.5); pen.face(low(n, foot), low(m, foot), m, n, 0.9, 0.5); }
  if (p.under !== null) return;
  pen.at(p.kind === 'canal' ? PAVING : OLD, S.stone); const i = pen.n; const part = p.kind === 'canal' ? 0.36 : 1, m = mix(a, d, part), n = mix(b, c, part); for (const q of [a, b, n, m]) pen.v(q[0], q[1], q[2], 0, 1, 0); pen.quad(i, i + 1, i + 2, i + 3);
  if (part < 1) { pen.at(FLOORS.lawn[0][0], S.grass); const g = pen.n; for (const q of [m, n, c, d]) pen.v(q[0], q[1], q[2], 0, 1, 0); pen.quad(g, g + 1, g + 2, g + 3); } // grass behind the walk
  const w = hypot(d[0] - a[0], d[2] - a[2]), nx = ((d[0] - a[0]) / w) * 0.25, nz = ((d[2] - a[2]) / w) * 0.25, A = [a[0] + nx, a[1], a[2] + nz], B = [b[0] + nx, b[1], b[2] + nz];
  if (p.kind === 'harbour') { pen.at(YELLOW, S.stone); sweep(pen, [[0.28, -0.25], [0.28, 0.42], [-0.28, 0.42], [-0.28, -0.25]], A, B, 1); return; }
  pen.at(CAP, S.stone); sweep(pen, [[0.3, -0.3], [0.3, 0.1], [-0.3, 0.1], [-0.3, -0.3]], A, B, 1); pen.at(stone, S.stone); sweep(pen, [[0.16, 0.1], [0.16, 0.82], [-0.16, 0.82], [-0.16, 0.1]], A, B); pen.at(CAP, S.stone); sweep(pen, [[0.23, 0.8], [0.23, 0.95], [-0.23, 0.95], [-0.23, 0.8]], A, B, 1);
}

// The railing of a bridge with a pavement: a stone foot, posts, bars and a hand rail
const IRON = lin('#3d5560');
export function parapet(pen, a, b) { // a, b: [x, z, y]
  const A = [a[0], a[2], a[1]], B = [b[0], b[2], b[1]], l = hypot(B[0] - A[0], B[2] - A[2]), part = (t0, t1, shape) => sweep(pen, shape, mix(A, B, t0), mix(A, B, t1), 1), n = max(1, round(l / 5));
  pen.at(CAP, S.stone); part(0, 1, [[0.2, -0.3], [0.2, 0.36], [-0.2, 0.36], [-0.2, -0.3]]);
  for (let i = 0; i < n; i++) { const t = i / n, h = 0.44 / l; part(t, t + h, [[0.26, -0.3], [0.26, 1.22], [-0.26, 1.22], [-0.26, -0.3]]); }
  pen.at(IRON, S.metal); part(0, 1, [[0.07, 1.0], [0.07, 1.1], [-0.07, 1.1], [-0.07, 1.0]]);
  const m = max(2, round(l / 0.55)); for (let i = 0; i < m; i++) { const t = (i + 0.5) / m, p = mix(A, B, t), dx = ((B[0] - A[0]) / l) * 0.03, dz = ((B[2] - A[2]) / l) * 0.03; for (const s of [1, -1]) pen.face([p[0] - dx * s, p[1] + 0.34, p[2] - dz * s], [p[0] + dx * s, p[1] + 0.34, p[2] + dz * s], [p[0] + dx * s, p[1] + 1.02, p[2] + dz * s], [p[0] - dx * s, p[1] + 1.02, p[2] - dz * s]); }
}
