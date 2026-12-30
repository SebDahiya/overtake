// Shapes for what places.js puts into the city. They are written with the pen of scenery.js into the mesh of each piece of land,
// so they need no drawing calls of their own. Heights follow the land, corner by corner.
import { Color } from './vendor/three.min.js';
import { SURFACE as S } from './textures.js';

const lin = (c) => new Color(c), tones = (...list) => list.map(lin), pick = (list, x, z) => list[Math.floor(chance(x, z) * list.length)];
const chance = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
const { hypot, max, min, round, ceil, floor, cos, sin } = Math;
const FLOORS = { tar: [tones('#5d5b59', '#666360'), S.asphalt], yard: [tones('#8b8781', '#7f7b76', '#94908a'), S.asphalt], drive: [tones('#b7ad9c', '#a9a59c', '#a5806a'), S.stone], lawn: [tones('#557b33', '#5f8438'), S.grass], path: [tones('#cdbd9c'), S.stone], square: [tones('#c9b697', '#b9a892', '#bfb4a4'), S.stone],
  deck: [tones('#b8946a', '#ad8a62', '#c09d73'), S.bark], pitch: [tones('#4f8a35', '#5a9340'), S.grass], court: [tones('#3f7f6d', '#b5553c', '#3d6f9e'), S.plain], sand: [tones('#e2cb98'), S.plain] };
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
const WIRE = lin('#8d9698'), NOISE = tones('#c3b7a2', '#b7b2a8', '#cbb9a0'), STRIPE = tones('#e58f7b', '#66aeb0', '#e3b85c');
const mix = (a, b, t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);
export function border(pen, kind, a, b, tint, ends = 3) {
  if (kind === 'hedge') { const h = 1 + 0.18 * chance(a[0], a[2]); pen.at(HEDGE[floor(tint * 2.99)], S.foliage); sweep(pen, [[0.36, -0.5], [0.44, 0.55], [0.3, h], [-0.3, h], [-0.44, 0.55], [-0.36, -0.5]], a, b, 0.72, ends); }
  else if (kind === 'lowwall') { pen.at(WALL[floor(tint * 2.99)], S.stone); sweep(pen, [[0.19, -0.6], [0.19, 0.6], [-0.19, 0.6], [-0.19, -0.6]], a, b, 0.72, ends); }
  else if (kind === 'mesh') { // a high fence of wire
    pen.at(WIRE, S.metal); for (const y of [0.1, 1.3, 2.5]) sweep(pen, [[0.025, y], [0.025, y + 0.05], [-0.025, y + 0.05], [-0.025, y]], a, b, 1, 0);
    const l = hypot(b[0] - a[0], b[2] - a[2]); for (const t of [0]) sweep(pen, [[0.045, -0.5], [0.045, 2.6], [-0.045, 2.6], [-0.045, -0.5]], mix(a, b, t), mix(a, b, t + 0.09 / l), 1);
  } else if (kind === 'noise') { // panels of concrete between posts, with a stripe of colour on top
    const l = hypot(b[0] - a[0], b[2] - a[2]); pen.at(NOISE[floor(tint * 2.99)], S.stone); sweep(pen, [[0.1, -0.8], [0.1, 2.5], [-0.1, 2.5], [-0.1, -0.8]], a, b, 0.72, 0); pen.at(STRIPE[floor(tint * 9.99) % 3], S.paint); sweep(pen, [[0.08, 2.5], [0.08, 3.1], [-0.08, 3.1], [-0.08, 2.5]], a, b, 1, ends);
    pen.at(CAP, S.stone); sweep(pen, [[0.2, -0.8], [0.2, 3.25], [-0.2, 3.25], [-0.2, -0.8]], a, mix(a, b, 0.32 / l), 1, 0);
  } else { // white boards between posts
    pen.at(WHITE, S.bark); for (const y of [0.32, 0.82]) for (const s of [0.03, -0.03]) sweep(pen, s > 0 ? [[s, y], [s, y + 0.2]] : [[s, y + 0.2], [s, y]], a, b, 1, 0);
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
  // a round post (n corners), and a bar from one place to another
  const post = (u, v, r, y0, y1, colour, surface = S.metal, n = 5, r1 = r, glow = 0) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832; face([u + sin(a) * r, y0, v + cos(a) * r], [u + sin(b) * r, y0, v + cos(b) * r], [u + sin(b) * r1, y1, v + cos(b) * r1], [u + sin(a) * r1, y1, v + cos(a) * r1], colour, surface, glow); } };
  const bar = (a, b, t, colour, surface = S.metal, t2 = t) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...d) || 1; d[0] /= l; d[1] /= l; d[2] /= l; let s = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [d[2], 0, -d[0]]; const q = hypot(...s); s = s.map((x) => (x / q) * t * 0.5);
    const w = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]].map((x) => (x * t2) / t), Q = (o, i, j) => [o[0] + s[0] * i + w[0] * j, o[1] + s[1] * i + w[1] * j, o[2] + s[2] * i + w[2] * j];
    for (const [i, j, k, m] of [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]]) face(Q(a, i, j), Q(a, k, m), Q(b, k, m), Q(b, i, j), colour, surface);
  };
  // the same face seen from both sides
  const leaf = (a, b, d, e, colour, surface = S.plain, glow = 0) => { face(a, b, d, e, colour, surface, glow); face(b, a, e, d, colour, surface, glow); };
  // a parasol
  const shade = (u, v, y, r, one, two) => { post(u, v, 0.04, 0, y + 0.4, CREAM, S.metal, 3); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832, b = ((i + 1) / 6) * 6.2832, k = i % 2 ? one : two; leaf([u + sin(a) * r, y, v + cos(a) * r], [u + sin(b) * r, y, v + cos(b) * r], [u, y + 0.5, v], [u, y + 0.5, v], k); } };
  return { face, box, post, bar, leaf, shade };
};
const SHED = tones('#8d6844', '#6f8f8a', '#b5573f', '#d9d2c2'), ROOF = tones('#6a6f72', '#7a4a3a'), DARK = lin('#2b3236'), CLOTH = tones('#c8452f', '#2c7f86', '#d99a2b', '#3f7a4a'), CREAM = lin('#f3ecdc'), WARM = lin('#ffe3b0'), EARTH = lin('#4a3d30'), POT = tones('#b9b1a4', '#a86f55', '#8f8b84');
const PASTEL = tones('#f2a7a0', '#8fd0c8', '#f4d58a', '#b9b3e2', '#f3b98c', '#a9d8ee'), PLANK = tones('#a98660', '#9c7a56', '#b4926a'), PILE = lin('#6f5c48'), STEEL = lin('#c9ced0'), LAMP = lin('#fff0cc'), GLASS = lin('#4b6b78'), RUBBER = lin('#26282a'), WOOD = lin('#8a6a4a'), STRAW = lin('#c9a86a'), STRAW2 = lin('#a98a54'), RED = lin('#c8372c'), VINE = tones('#4f7a2c', '#5c8733', '#467029'), WHEAT = tones('#d8b455', '#cfa748', '#dcbf6a'), LILAC = tones('#8a6fc0', '#7d63b6', '#9880c9'), GREENISH = lin('#66803f'), BLUE = lin('#2f6f9e'), WATER = lin('#6fc3d4');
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

  /* On the beach */
  tower(pen, o) { // the hut of the life guards, on legs, with a ramp to the sea
    const { face, box, post, bar, leaf } = boxes(pen, o), wall = PASTEL[o.look % 6], roof = PASTEL[(o.look + 2) % 6], y = 1.5;
    for (const u of [-1.3, 1.3]) for (const v of [-1.3, 1.3]) { bar([u * 1.15, -0.6, v * 1.15], [u, y, v], 0.16, CREAM, S.bark); }
    box(-1.7, 1.7, y, y + 0.14, -1.7, 1.7, CREAM, S.bark); box(-1.25, 1.25, y + 0.14, y + 2.3, -1.45, 0.75, wall, S.bark); box(-1.27, 1.27, y + 1, y + 1.2, -1.47, 0.77, CREAM, S.paint);
    face([-0.95, y + 1.25, 0.79], [0.95, y + 1.25, 0.79], [0.95, y + 2, 0.79], [-0.95, y + 2, 0.79], GLASS, S.plain, 0.25);
    for (const s of [-1, 1]) { const a = [s * 1.7, y + 2.2, s * 1.6], b = [s * 1.7, y + 2.2, -s * 1.8]; leaf(a, b, [0, y + 3.1, -s * 1.8], [0, y + 3.1, s * 1.6], roof, S.metal); face([-1.25 * s, y + 2.3, s > 0 ? 0.75 : -1.45], [1.25 * s, y + 2.3, s > 0 ? 0.75 : -1.45], [0, y + 2.95, s > 0 ? 0.75 : -1.45], [0, y + 2.95, s > 0 ? 0.75 : -1.45], wall, S.bark); }
    for (const s of [-1, 1]) { bar([s * 1.62, y + 0.95, -1.6], [s * 1.62, y + 0.95, 1.62], 0.07, CREAM, S.bark); for (const v of [-0.4, 1.6]) bar([s * 1.62, y, v], [s * 1.62, y + 0.95, v], 0.08, CREAM, S.bark); bar([s * 0.55, y + 0.85, 1.7], [s * 0.55, 0.75, 4.4], 0.06, CREAM, S.bark); bar([s * 0.55, -0.4, 4.4], [s * 0.55, 0.75, 4.4], 0.07, CREAM, S.bark); }
    leaf([-0.6, -0.15, 4.6], [0.6, -0.15, 4.6], [0.6, y + 0.1, 1.68], [-0.6, y + 0.1, 1.68], CREAM, S.bark); post(1.5, -1.5, 0.05, y, y + 4.4, CREAM, S.metal, 4); leaf([1.5, y + 3.6, -1.5], [2.7, y + 3.7, -1.3], [2.7, y + 4.3, -1.3], [1.5, y + 4.3, -1.5], o.look % 3 ? RED : CLOTH[2]);
  },
  volley(pen, o) {
    const { box, post, face, leaf } = boxes(pen, o); for (const s of [-1, 1]) post(s * 4.7, 0, 0.07, -0.5, 2.5, CLOTH[o.look % 4], S.paint, 6); box(-4.7, 4.7, 2.32, 2.42, -0.02, 0.02, CREAM); box(-4.7, 4.7, 1.45, 1.5, -0.015, 0.015, CREAM);
    for (const y of [1.7, 1.9, 2.1]) leaf([-4.7, y, 0], [4.7, y, 0], [4.7, y + 0.025, 0], [-4.7, y + 0.025, 0], DARK); for (let i = 1; i < 16; i++) { const u = -4.7 + i * 0.5875; leaf([u, 1.5, 0], [u + 0.025, 1.5, 0], [u + 0.025, 2.32, 0], [u, 2.32, 0], DARK); }
    for (const s of [-1, 1]) { face([-4.1, 0.06, s * 8 + 0.05], [4.1, 0.06, s * 8 + 0.05], [4.1, 0.06, s * 8 - 0.05], [-4.1, 0.06, s * 8 - 0.05], BLUE, S.plain); face([s * 4.1 - 0.05, 0.06, 8], [s * 4.1 + 0.05, 0.06, 8], [s * 4.1 + 0.05, 0.06, -8], [s * 4.1 - 0.05, 0.06, -8], BLUE, S.plain); }
  },
  beds(pen, o) { // three pairs of beds. Their parasols come from the list of umbrellas
    const { box, face } = boxes(pen, o), cloth = PASTEL[o.look % 6]; for (const m of [-4.4, 0, 4.4]) for (const s of [-1, 1]) { const u = m + s * 0.95; box(u - 0.33, u + 0.33, 0.1, 0.36, -0.5, 1, CREAM, S.paint, cloth); const a = [u - 0.33, 0.36, -0.45], b = [u + 0.33, 0.36, -0.45]; face(a, b, [u + 0.33, 0.85, -1], [u - 0.33, 0.85, -1], cloth, S.plain); face(b, a, [u - 0.33, 0.8, -1.05], [u + 0.33, 0.8, -1.05], CREAM, S.plain); }
  },
  rack(pen, o) { // boards for the waves, for hire
    const { box, face } = boxes(pen, o); for (const y of [0.5, 1.35]) box(-2, 2, y, y + 0.09, -0.1, 0.02, WOOD, S.bark); for (const s of [-1, 1]) box(s * 1.95 - 0.06, s * 1.95 + 0.06, -0.4, 1.6, -0.12, 0.02, WOOD, S.bark);
    for (let i = 0; i < 6; i++) { const u = -1.55 + i * 0.62, c = PASTEL[(i + o.look) % 6], h = 2 + 0.25 * chance(o.x + i, o.z), P = [[-0.12, 0], [0.12, 0], [0.24, h * 0.5], [0.12, h * 0.9], [0, h]]; for (const s of [1, -1]) { const at = (q) => [u + q[0] * s, q[1], 0.32 - q[1] * 0.12 + s * 0.03]; face(at(P[0]), at(P[1]), at(P[2]), at([-P[2][0], P[2][1]]), c, S.paint); face(at([-P[2][0], P[2][1]]), at(P[2]), at(P[3]), at([-P[3][0], P[3][1]]), CREAM, S.paint); face(at([-P[3][0], P[3][1]]), at(P[3]), at(P[4]), at(P[4]), c, S.paint); } }
  },
  cats(pen, o) { // light sailing boats, pulled up on the sand
    const { box, bar, leaf } = boxes(pen, o); for (const m of [-2.9, 0, 2.9]) { const c = PASTEL[floor(chance(o.x, m) * 6)]; for (const s of [-1, 1]) { box(m + s * 0.8 - 0.16, m + s * 0.8 + 0.16, 0.02, 0.42, -1.7, 1.3, CREAM, S.paint); bar([m + s * 0.8, 0.22, 1.3], [m + s * 0.8, 0.44, 2.1], 0.26, CREAM, S.paint); } box(m - 0.8, m + 0.8, 0.4, 0.47, -1.1, 0.4, DARK); if (m || o.look % 2) { bar([m, 0.4, 0.4], [m, 6, 0.1], 0.08, STEEL); leaf([m, 0.95, 0.3], [m + 0.3, 1, -1.9], [m + 0.1, 3.2, -1.2], [m, 3.2, 0.2], c); leaf([m, 3.2, 0.2], [m + 0.1, 3.2, -1.2], [m, 5.9, 0.1], [m, 5.9, 0.1], CREAM); } }
  },
  shower(pen, o) { const { box, post, bar } = boxes(pen, o); box(-0.7, 0.7, -0.3, 0.08, -0.7, 0.7, PLANK[0], S.bark); post(0, 0, 0.08, 0, 2.2, BLUE, S.paint, 6); for (const s of [-1, 1]) { bar([0, 2.1, 0], [s * 0.45, 2.2, 0], 0.05, STEEL); post(s * 0.45, 0, 0.05, 2.08, 2.18, STEEL, S.metal, 6, 0.1); } },
  flag(pen, o) { const { post, leaf } = boxes(pen, o), c = PASTEL[o.look % 6]; post(0, 0, 0.07, -0.5, 8, CREAM, S.metal, 6, 0.04); for (let i = 0; i < 3; i++) { const a = i * 0.65, b = a + 0.65, w = [0, 0.14, -0.05, 0.12]; leaf([a, 6.6, w[i]], [b, 6.6, w[i + 1]], [b, 7.8, w[i + 1]], [a, 7.8, w[i]], i % 2 ? CREAM : c); } },
  tiki(pen, o) { // a round bar under a roof of straw
    const { box, post, face } = boxes(pen, o), n = 8; for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * 6.2832, b = ((i + 1.5) / n) * 6.2832, P = (r, y, t) => [sin(t) * r, y, cos(t) * r]; face(P(2.6, 2.3, a), P(2.6, 2.3, b), P(1.4, 3.3, b), P(1.4, 3.3, a), STRAW, S.bark); face(P(1.4, 3.3, a), P(1.4, 3.3, b), P(0, 4.1, b), P(0, 4.1, a), STRAW2, S.bark); face(P(2.6, 2.3, b), P(2.6, 2.3, a), P(0, 3, a), P(0, 3, b), STRAW2, S.bark, 0.25); face(P(1.7, -0.3, a), P(1.7, -0.3, b), P(1.7, 1.05, b), P(1.7, 1.05, a), i % 2 ? PASTEL[1] : CREAM, S.bark); face(P(1.85, 1.05, a), P(1.85, 1.05, b), P(1.3, 1.07, b), P(1.3, 1.07, a), WOOD, S.bark); if (i % 2) { post(sin(a) * 1.75, cos(a) * 1.75, 0.07, 0, 2.7, WOOD, S.bark, 4); } post(sin(b) * 2.25, cos(b) * 2.25, 0.16, -0.2, 0.72, CLOTH[i % 4], S.paint, 5); }
    box(-0.5, 0.5, 0, 1.7, -0.5, 0.5, CREAM, S.paint, CREAM, 0.5);
  },
  terrace(pen, o) { // tables under parasols
    const { box, post, shade, leaf } = boxes(pen, o), one = CLOTH[o.look % 4]; for (const u of [-1.9, 1.9]) { post(u, 0, 0.42, 0.7, 0.76, CREAM, S.paint, 8, 0); shade(u, 0, 2.15, 1.25, one, CREAM); for (const s of [-1, 1]) { box(u + s * 0.75 - 0.2, u + s * 0.75 + 0.2, -0.1, 0.45, -0.2, 0.2, PASTEL[(o.look + 1) % 6], S.paint); leaf([u + s * 0.95, 0.45, -0.2], [u + s * 0.95, 0.45, 0.2], [u + s * 0.95, 0.9, 0.2], [u + s * 0.95, 0.9, -0.2], PASTEL[(o.look + 1) % 6], S.paint); } }
  },
  pier(pen, o) { // one bay. The boards rise by up from +v to -v
    const { face, box, post, bar } = boxes(pen, o), w = o.hw, d = o.hd, y = (v) => (o.up * (d - v)) / (2 * d), n = 3;
    for (let i = 0; i < n; i++) { const a = d - (2 * d * i) / n, b = d - (2 * d * (i + 1)) / n; face([-w, y(a), a], [w, y(a), a], [w, y(b), b], [-w, y(b), b], PLANK[(i + o.look) % 3], S.bark); }
    for (const s of [-1, 1]) { const u = s * w, e = [[u, y(s * d) - 0.5, s * d], [u, y(-s * d) - 0.5, -s * d], [u, y(-s * d), -s * d], [u, y(s * d), s * d]]; face(...e, WOOD, S.bark); for (const h of [0.55, 1.05]) bar([s * (w - 0.15), h + y(d), d], [s * (w - 0.15), h + y(-d), -d], h > 1 ? 0.12 : 0.07, CREAM, S.bark); for (const v of [-d, -d / 3, d / 3]) box(u - s * 0.15 - 0.06, u - s * 0.15 + 0.06, y(v) - 0.2, y(v) + 1.08, v, v + 0.12, CREAM, S.bark); post(s * (w - 0.7), 0, 0.24, o.foot, y(0) - 0.05, PILE, S.bark, 6); }
    face([w, y(d) - 0.5, d], [-w, y(d) - 0.5, d], [-w, y(-d) - 0.5, -d], [w, y(-d) - 0.5, -d], PILE, S.bark); if (o.look % 2) { const s = o.look % 4 < 2 ? 1 : -1, u = s * (w - 0.15); post(u, 0, 0.06, y(0), y(0) + 3.4, DARK, S.metal, 5); box(u - 0.17, u + 0.17, y(0) + 3.4, y(0) + 3.75, -0.17, 0.17, LAMP, S.plain, DARK, 1); }
  },
  pierhead(pen, o) { // the wide end of the pier with its pavilion
    const { face, box, post, bar, shade } = boxes(pen, o), w = o.hw, d = o.hd; for (let i = 0; i < 6; i++) { const a = d - (2 * d * i) / 6, b = a - (2 * d) / 6; face([-w, 0, a], [w, 0, a], [w, 0, b], [-w, 0, b], PLANK[i % 3], S.bark); } face([w, -0.5, d], [-w, -0.5, d], [-w, -0.5, -d], [w, -0.5, -d], PILE, S.bark);
    for (const [a, b] of [[[-w, d], [w, d]], [[w, d], [w, -d]], [[w, -d], [-w, -d]], [[-w, -d], [-w, d]]]) face([a[0], -0.5, a[1]], [b[0], -0.5, b[1]], [b[0], 0, b[1]], [a[0], 0, a[1]], WOOD, S.bark); for (const u of [-9, -3, 3, 9]) for (const v of [-8, 0, 8]) post(u, v, 0.26, o.foot, -0.4, PILE, S.bark, 6);
    const r = w - 0.2, e = d - 0.2, runs = [[[-r, e], [-r, -e]], [[-r, -e], [r, -e]], [[r, -e], [r, e]], [[-r, e], [-4.4, e]], [[4.4, e], [r, e]]]; for (const [a, b] of runs) { for (const h of [0.55, 1.05]) bar([a[0], h, a[1]], [b[0], h, b[1]], h > 1 ? 0.12 : 0.07, CREAM, S.bark); const n = max(1, round(hypot(b[0] - a[0], b[1] - a[1]) / 3)); for (let i = 0; i <= n; i++) { const u = a[0] + ((b[0] - a[0]) * i) / n, v = a[1] + ((b[1] - a[1]) * i) / n; box(u - 0.06, u + 0.06, -0.1, 1.08, v - 0.06, v + 0.06, CREAM, S.bark); } }
    const N = 8, V = -3, P = (q, y, i) => [sin(((i + 0.5) / N) * 6.2832) * q, y, V + cos(((i + 0.5) / N) * 6.2832) * q]; for (let i = 0; i < N; i++) { face(P(3.9, 0, i), P(3.9, 0, i + 1), P(3.9, 1, i + 1), P(3.9, 1, i), PASTEL[1], S.bark); face(P(3.9, 1, i), P(3.9, 1, i + 1), P(3.9, 2.9, i + 1), P(3.9, 2.9, i), i % 2 ? CREAM : GLASS, S.plain, i % 2 ? 0 : 0.7); face(P(5, 2.9, i), P(5, 2.9, i + 1), P(1.6, 4.7, i + 1), P(1.6, 4.7, i), i % 2 ? PASTEL[0] : CREAM, S.metal); face(P(5, 2.9, i + 1), P(5, 2.9, i), P(3.8, 2.95, i), P(3.8, 2.95, i + 1), CREAM, S.paint, 0.4); face(P(1.6, 4.7, i), P(1.6, 4.7, i + 1), P(1.6, 5.7, i + 1), P(1.6, 5.7, i), WARM, S.plain, 0.9); face(P(2, 5.7, i), P(2, 5.7, i + 1), P(0, 7.2, i + 1), P(0, 7.2, i), PASTEL[0], S.metal); }
    post(0, V, 0.05, 7.1, 9.6, CREAM, S.metal, 4); for (const s of [-1, 1]) { shade(s * 8, 5, 2.2, 1.3, CLOTH[0], CREAM); post(s * 10.8, -9.8, 0.06, 0, 3.4, DARK, S.metal, 5); box(s * 10.8 - 0.17, s * 10.8 + 0.17, 3.4, 3.75, -9.97, -9.63, LAMP, S.plain, DARK, 1); }
  },

  /* Sports, play, trade */
  goal(pen, o) { const { bar, leaf } = boxes(pen, o), w = 2.5; for (const s of [-1, 1]) { bar([s * w, -0.2, 0.5], [s * w, 2, 0.5], 0.1, CREAM, S.paint); bar([s * w, 2, 0.5], [s * w, 0, -0.7], 0.05, CREAM, S.paint); } bar([-w, 2, 0.5], [w, 2, 0.5], 0.1, CREAM, S.paint); bar([-w, 0.05, -0.7], [w, 0.05, -0.7], 0.05, CREAM, S.paint); for (let i = 1; i < 10; i++) { const u = -w + i * 0.5; bar([u, 2, 0.5], [u, 0, -0.7], 0.02, STEEL); } for (const t of [0.25, 0.5, 0.75]) bar([-w, 2 - 2 * t, 0.5 - 1.2 * t], [w, 2 - 2 * t, 0.5 - 1.2 * t], 0.02, STEEL); },
  stand(pen, o) { const { box } = boxes(pen, o); for (let i = 0; i < 3; i++) box(-o.hw, o.hw, i ? 0.45 * i - 0.1 : -0.4, 0.45 * (i + 1), 0.9 - 0.6 * (i + 1), 0.9 - 0.6 * i, i % 2 ? STEEL : PASTEL[o.look % 6], S.metal); },
  hoop(pen, o) { const { box, post, bar } = boxes(pen, o); post(0, -0.2, 0.09, -0.4, 3.2, DARK, S.metal, 6); bar([0, 3.1, -0.2], [0, 3.3, 0.75], 0.1, DARK); box(-0.9, 0.9, 2.9, 3.95, 0.75, 0.8, CREAM, S.paint); box(-0.3, 0.3, 3.1, 3.5, 0.8, 0.81, RED, S.paint); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832, b = ((i + 1) / 8) * 6.2832; bar([sin(a) * 0.25, 3.05, 1.1 + cos(a) * 0.25], [sin(b) * 0.25, 3.05, 1.1 + cos(b) * 0.25], 0.03, RED); } },
  swing(pen, o) { const { box, bar } = boxes(pen, o); for (const s of [-1, 1]) for (const v of [-0.8, 0.8]) bar([s * 2.1, -0.3, v], [s * 2, 2.2, 0], 0.09, CLOTH[o.look % 4], S.paint); bar([-2, 2.2, 0], [2, 2.2, 0], 0.09, CLOTH[o.look % 4], S.paint); for (const u of [-1, 1]) { for (const s of [-1, 1]) bar([u + s * 0.22, 2.2, 0], [u + s * 0.22, 0.5, 0.05 * u], 0.02, STEEL); box(u - 0.28, u + 0.28, 0.45, 0.5, -0.14, 0.16, RUBBER); } },
  slide(pen, o) { const { box, bar, leaf } = boxes(pen, o), c = PASTEL[o.look % 6]; for (const u of [-0.45, 0.45]) for (const v of [-1.4, -0.6]) bar([u, -0.3, v], [u, v < -1 ? 2.6 : 2.6, v], 0.09, RED, S.paint); box(-0.5, 0.5, 1.5, 1.6, -1.45, -0.55, STEEL, S.metal); leaf([-0.4, 0.25, 2], [0.4, 0.25, 2], [0.4, 1.6, -0.55], [-0.4, 1.6, -0.55], c, S.paint); for (const s of [-1, 1]) leaf([s * 0.4, 0.25, 2], [s * 0.4, 0.5, 2], [s * 0.4, 1.85, -0.55], [s * 0.4, 1.6, -0.55], c, S.paint); for (let i = 0; i < 4; i++) bar([-0.4, 0.3 + i * 0.36, -1.5], [0.4, 0.3 + i * 0.36, -1.5], 0.06, STEEL); leaf([-0.6, 2.6, -1.5], [0.6, 2.6, -1.5], [0, 3.1, -1], [0, 3.1, -1], CLOTH[2]); leaf([-0.6, 2.6, -0.5], [0.6, 2.6, -0.5], [0, 3.1, -1], [0, 3.1, -1], CLOTH[2]); },
  carousel(pen, o) { const { post, bar, face } = boxes(pen, o); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832, b = ((i + 1) / 8) * 6.2832, c = i % 2 ? CREAM : PASTEL[(o.look + 1) % 6]; face([sin(a) * 1.3, 0.3, cos(a) * 1.3], [sin(b) * 1.3, 0.3, cos(b) * 1.3], [0, 0.3, 0], [0, 0.3, 0], c, S.paint); face([sin(a) * 1.3, 0, cos(a) * 1.3], [sin(b) * 1.3, 0, cos(b) * 1.3], [sin(b) * 1.3, 0.3, cos(b) * 1.3], [sin(a) * 1.3, 0.3, cos(a) * 1.3], c, S.paint); if (i % 2) bar([sin(a) * 1.1, 0.3, cos(a) * 1.1], [sin(a) * 0.5, 0.95, cos(a) * 0.5], 0.05, STEEL); } post(0, 0, 0.1, 0, 1, RED, S.paint, 6); },
  fountain(pen, o) { const { face, post } = boxes(pen, o), n = 10; const P = (r, y, i) => [sin((i / n) * 6.2832) * r, y, cos((i / n) * 6.2832) * r]; for (let i = 0; i < n; i++) { face(P(2.2, -0.3, i), P(2.2, -0.3, i + 1), P(2.2, 0.6, i + 1), P(2.2, 0.6, i), CAP, S.stone); face(P(2.2, 0.6, i), P(2.2, 0.6, i + 1), P(1.85, 0.6, i + 1), P(1.85, 0.6, i), CAP, S.stone); face(P(1.85, 0.6, i + 1), P(1.85, 0.6, i), P(1.85, 0.3, i), P(1.85, 0.3, i + 1), CAP, S.stone); face(P(1.85, 0.45, i), P(1.85, 0.45, i + 1), P(0, 0.45, i + 1), P(0, 0.45, i), WATER, S.glass, 0.15); face(P(0.95, 1.35, i), P(0.95, 1.35, i + 1), P(0, 1.3, i + 1), P(0, 1.3, i), WATER, S.glass, 0.2); } post(0, 0, 0.22, 0.3, 1.1, CAP, S.stone, 8); post(0, 0, 0.3, 1.1, 1.4, CAP, S.stone, 10, 0.98); post(0, 0, 0.05, 1.3, 2.3, WATER, S.glass, 5, 0.12, 0.2); },
  salon(pen, o) { // a hall of glass for new cars
    const { face, box } = boxes(pen, o), w = o.hw, d = o.hd, c = CLOTH[o.look % 4]; box(-w, w, -0.6, 0.12, -d, d, CAP, S.stone); box(-w, w, 0.12, 3.5, -d, -d + 0.3, CREAM, S.plaster); for (const s of [-1, 1]) box(s * w - 0.2, s * w + 0.2, 0.12, 3.5, -d, d, CREAM, S.plaster);
    for (let i = 0; i < 6; i++) { const a = -w + 0.3 + (i * (2 * w - 0.6)) / 6, b = a + (2 * w - 0.6) / 6; face([a + 0.05, 0.12, d - 0.2], [b - 0.05, 0.12, d - 0.2], [b - 0.05, 3.5, d - 0.2], [a + 0.05, 3.5, d - 0.2], i === 3 ? WARM : GLASS, i === 3 ? S.plain : S.glass, i === 3 ? 0.7 : 0.55); box(a - 0.05, a + 0.05, 0.12, 3.5, d - 0.25, d - 0.12, DARK, S.metal); }
    box(-w - 0.5, w + 0.5, 3.5, 4.3, -d - 0.2, d + 0.7, CREAM, S.paint, CAP); box(-w - 0.52, w + 0.52, 3.62, 3.92, -d - 0.22, d + 0.72, c, S.paint, c, 0.35); box(-2.2, 2.2, 4.3, 5.2, d - 0.1, d + 0.15, c, S.paint); for (let i = 0; i < 5; i++) box(-1.7 + i * 0.72, -1.2 + i * 0.72, 4.5, 5, d + 0.15, d + 0.2, CREAM, S.plain, CREAM, 0.9);
  },
  bunting(pen, o) { const { post, bar, leaf } = boxes(pen, o), w = o.hw, n = 9, y = (t) => 4.8 - 2.2 * t * (1 - t); for (const s of [-1, 1]) post(s * w, 0, 0.06, -0.4, 5, CREAM, S.metal, 5); for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, u = (t) => -w + 2 * w * t; bar([u(a), y(a), 0], [u(b), y(b), 0], 0.02, DARK); leaf([u(a) + 0.06, y(a), 0], [u((a + b) / 2), (y(a) + y(b)) / 2 - 0.55, 0.05], [u(b) - 0.06, y(b), 0], [u(b) - 0.06, y(b), 0], CLOTH[i % 4]); } },
  works(pen, o) {
    const { face, box } = boxes(pen, o), w = o.hw, d = o.hd, c = PASTEL[o.look % 6], tone = CLOTH[o.look % 4]; box(-w, w, -0.8, 4.2, -d, d, c, S.metal, DULL); for (const s of [1, -1]) face([-w * s, 4.2, d * s], [w * s, 4.2, d * s], [0, 5.5, d * s], [0, 5.5, d * s], c, S.metal); for (const s of [1, -1]) face([s * (w + 0.3), 4.12, s * (d + 0.3)], [s * (w + 0.3), 4.12, -s * (d + 0.3)], [0, 5.62, -s * (d + 0.3)], [0, 5.62, s * (d + 0.3)], DULL, S.metal);
    for (const u of [-5.4, -0.4]) { face([u - 2, 0, d + 0.03], [u + 2, 0, d + 0.03], [u + 2, 3.3, d + 0.03], [u - 2, 3.3, d + 0.03], u < -3 ? WARM : DARK, S.plain, u < -3 ? 0.6 : 0); if (u > -3) for (let i = 0; i < 6; i++) box(u - 2, u + 2, 0.1 + i * 0.55, 0.55 + i * 0.55, d + 0.03, d + 0.07, STEEL, S.metal); else { box(u - 1.7, u + 1.7, 0, 1.1, d + 0.02, d + 0.05, tone, S.plain); box(u - 1.2, u + 1.2, 1.1, 1.7, d + 0.02, d + 0.05, tone, S.plain); } }
    face([3.4, 0, d + 0.04], [4.5, 0, d + 0.04], [4.5, 2.2, d + 0.04], [3.4, 2.2, d + 0.04], tone, S.paint); face([5.4, 1.1, d + 0.04], [7.8, 1.1, d + 0.04], [7.8, 2.3, d + 0.04], [5.4, 2.3, d + 0.04], GLASS, S.glass, 0.5); box(-3.4, 3.4, 3.5, 4.2, d, d + 0.18, tone, S.paint); for (let i = 0; i < 7; i++) box(-2.6 + i * 0.76, -2.1 + i * 0.76, 3.66, 4.04, d + 0.18, d + 0.21, CREAM, S.plain, CREAM, 0.6);
  },
  tyres(pen, o) { const { post, face } = boxes(pen, o); for (const [u, v, n] of [[-1.2, 0, 4], [0, 0.2, 3], [1.1, -0.1, 5]]) for (let i = 0; i < n; i++) { const y = i * 0.26, s = 0.05 * (i % 2); post(u + s, v, 0.44, y, y + 0.24, RUBBER, S.plain, 8, 0.44); for (let k = 0; i === n - 1 && k < 8; k++) { const a = (k / 8) * 6.2832, b = ((k + 1) / 8) * 6.2832; face([u + s + sin(a) * 0.44, y + 0.24, v + cos(a) * 0.44], [u + s + sin(b) * 0.44, y + 0.24, v + cos(b) * 0.44], [u + s + sin(b) * 0.22, y + 0.24, v + cos(b) * 0.22], [u + s + sin(a) * 0.22, y + 0.24, v + cos(a) * 0.22], RUBBER, S.plain); } } },
  pallets(pen, o) { const { box } = boxes(pen, o); for (let i = 0; i < 5; i++) for (const [u, n] of [[-0.6, 5], [0.72, 2]]) { if (i >= n) continue; box(u - 0.6, u + 0.6, i * 0.17, i * 0.17 + 0.13, -0.5, 0.5, PLANK[i % 3], S.bark); } box(0.2, 1.2, 0.34, 1.2, -0.45, 0.45, STRAW, S.plain); },

  /* Country */
  scope(pen, o) { const { box, post, bar } = boxes(pen, o); post(0, 0, 0.22, -0.2, 0.08, CAP, S.stone, 8); post(0, 0, 0.06, 0, 1.25, BLUE, S.paint, 6); bar([0, 1.32, -0.3], [0, 1.42, 0.35], 0.24, BLUE, S.paint, 0.2); box(-0.12, 0.12, 1.32, 1.52, 0.34, 0.38, STEEL, S.metal); },
  panel(pen, o) { const { box, face } = boxes(pen, o); for (const s of [-1, 1]) box(s * 0.8 - 0.06, s * 0.8 + 0.06, -0.4, 2, -0.06, 0.06, WOOD, S.bark); box(-0.85, 0.85, 0.8, 1.9, -0.04, 0.04, CREAM, S.paint); for (const s of [1, -1]) { face([-0.7 * s, 1.25, 0.05 * s], [0.7 * s, 1.25, 0.05 * s], [0.7 * s, 1.8, 0.05 * s], [-0.7 * s, 1.8, 0.05 * s], WATER, S.plain); face([-0.7 * s, 1.25, 0.055 * s], [0.4 * s, 1.25, 0.055 * s], [0.1 * s, 1.6, 0.055 * s], [-0.5 * s, 1.5, 0.055 * s], GREENISH, S.plain); } box(-1, 1, 1.95, 2.05, -0.25, 0.25, WOOD, S.bark); },
  bale(pen, o) { const { face } = boxes(pen, o), n = 9, P = (u, i) => [u, 0.72 + 0.75 * cos((i / n) * 6.2832), 0.75 * sin((i / n) * 6.2832)]; for (let i = 0; i < n; i++) face(P(-0.7, i), P(-0.7, i + 1), P(0.7, i + 1), P(0.7, i), i % 3 ? STRAW : STRAW2, S.grass); for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const m = [s * 0.7, 0.72, 0]; s > 0 ? face(P(0.7, i), P(0.7, i + 1), m, m, STRAW2, S.grass) : face(P(-0.7, i + 1), P(-0.7, i), m, m, STRAW2, S.grass); } },
  pump(pen, o) { // a small wind wheel that lifts water, and its trough
    const { box, bar, leaf } = boxes(pen, o), H = 8.6; for (const u of [-1, 1]) for (const v of [-1, 1]) bar([u, -0.5, v], [u * 0.15, H, v * 0.15], 0.1, STEEL); for (const y of [2.2, 4.4, 6.4]) { const k = 1 - (y / H) * 0.85; for (const s of [-1, 1]) { bar([-k, y, s * k], [k, y, s * k], 0.06, STEEL); bar([s * k, y, -k], [s * k, y, k], 0.06, STEEL); } }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, b = a + 0.34, P = (r, t, z) => [sin(t) * r, H + cos(t) * r, z]; leaf(P(0.45, a, 0.5), P(1.7, a, 0.5), P(1.7, b, 0.62), P(0.45, b, 0.62), i % 6 ? STEEL : RED, S.metal); } leaf([0, H - 0.1, -0.2], [0, H - 0.4, -2], [0, H + 0.5, -2], [0, H + 0.1, -0.2], RED, S.metal); bar([0, H, -2], [0, H, 0.6], 0.07, DARK); box(1.6, 3.4, -0.3, 0.6, -0.6, 0.6, CAP, S.stone, WATER);
  },
  vines(pen, o) { for (let j = 0; j <= o.nv; j++) row(pen, o, j, VINE[(j + o.look) % 3], [[0.42, 0.25], [0.26, 1.5], [-0.26, 1.5], [-0.42, 0.25]], true); },
  lavender(pen, o) { for (let j = 0; j <= o.nv; j++) row(pen, o, j, LILAC[(j + o.look) % 3], [[0.8, -0.25], [0.5, 0.6], [-0.5, 0.6], [-0.8, -0.25]], false); },
  wheat(pen, o) { // one thick carpet of corn that follows the land
    const { hw, hd, nu, nv, tops } = o, c = cos(o.turn), s = sin(o.turn), P = (i, j, up) => { const u = (i / nu - 0.5) * 2 * hw, v = (j / nv - 0.5) * 2 * hd; return [o.x + u * c + v * s, o.y + tops[j * (nu + 1) + i] + up, o.z - u * s + v * c]; }, H = 0.85;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { pen.at(WHEAT[floor(chance(i + o.look, j) * 3)], S.grass); pen.face(P(i, j + 1, H), P(i + 1, j + 1, H), P(i + 1, j, H), P(i, j, H)); } pen.at(WHEAT[1], S.grass);
    for (let i = 0; i < nu; i++) { pen.face(P(i, nv, -0.4), P(i + 1, nv, -0.4), P(i + 1, nv, H), P(i, nv, H), 1, 0.55); pen.face(P(i + 1, 0, -0.4), P(i, 0, -0.4), P(i, 0, H), P(i + 1, 0, H), 1, 0.55); } for (let j = 0; j < nv; j++) { pen.face(P(0, j, -0.4), P(0, j + 1, -0.4), P(0, j + 1, H), P(0, j, H), 1, 0.55); pen.face(P(nu, j + 1, -0.4), P(nu, j, -0.4), P(nu, j, H), P(nu, j + 1, H), 1, 0.55); }
  },
  crossing(pen, o) { // a tower with stairs, and for one of the two the way over the road
    const { box, bar, face } = boxes(pen, o), w = o.hw, H = o.deck, c = STRIPE[o.look % 3]; for (const s of [-1, 1]) for (const v of [-1, 1]) box(s * w - 0.15, s * w + 0.15, -1, H + 1.1, v * 1.3 - 0.15, v * 1.3 + 0.15, CAP, S.stone); box(-w, w, H - 0.2, H, -1.4, 1.4, CAP, S.stone, DULL);
    const steps = 3; for (let i = 0; i < steps; i++) { const y0 = (H * i) / steps, y1 = (H * (i + 1)) / steps, s = i % 2 ? -1 : 1, v = i % 2 ? 0.65 : -0.65; bar([-s * (w - 0.5), y0, v], [s * (w - 0.5), y1, v], 1.2, CAP, S.stone, 0.18); box(s > 0 ? w - 1 : -w, s > 0 ? w : 1 - w, y1 - 0.15, y1, -1.3, 1.3, CAP, S.stone); for (const q of [-0.6, 0.6]) bar([-s * (w - 0.5), y0 + 1, v + q], [s * (w - 0.5), y1 + 1, v + q], 0.06, c, S.paint); }
    if (!o.span) return; const L = o.span; box(-1.1, 1.1, H - 0.45, H, 0, L, CAP, S.stone); face([1.1, H - 0.45, 0], [-1.1, H - 0.45, 0], [-1.1, H - 0.45, L], [1.1, H - 0.45, L], CAP, S.stone); const n = round(L / 2.6); for (const s of [-1, 1]) { const u = s * 1.1; bar([u, H + 2.3, 0], [u, H + 2.3, L], 0.16, c, S.paint); bar([u, H + 1.05, 0], [u, H + 1.05, L], 0.07, c, S.paint); for (let i = 0; i <= n; i++) { const v = (L * i) / n; bar([u, H, v], [u, H + 2.3, v], 0.1, c, S.paint); if (i < n) bar([u, i % 2 ? H + 2.3 : H, v], [u, i % 2 ? H : H + 2.3, (L * (i + 1)) / n], 0.09, c, S.paint); } }
  },

  pylon(pen, o) { // a tall sign beside the highway, with tubes of light: a sun, an arrow or a palm. tall: metres of its pole
    const { box, post, bar, face } = boxes(pen, o), H = o.tall, k = o.look % 3, one = PASTEL[o.look % 6], two = PASTEL[(o.look + 1) % 6], z = 0.32, light = (a, b, c) => { const l = hypot(b[0] - a[0], b[1] - a[1]), px = (-(b[1] - a[1]) / l) * 0.09, py = ((b[0] - a[0]) / l) * 0.09; for (const s of [1, -1]) { const q = ([u, y], f) => [(u + px * f) * s, y + py * f, z * s]; face(q(a, -1), q(b, -1), q(b, 1), q(a, 1), c, S.plain, 1); } };
    for (const u of [-1.1, 1.1]) post(u, 0, 0.26, -1, H + 0.4, CREAM, S.metal, 6); box(-3.4, 3.4, H, H + 3.6, -0.28, 0.28, one, S.paint); box(-2.4, 2.4, H - 1.5, H - 0.25, -0.24, 0.24, CREAM, S.paint, CREAM, 0.35); for (let i = 0; i < 5; i++) for (const s of [1, -1]) face([(-1.9 + i * 0.8) * s, H - 1.15, 0.26 * s], [(-1.35 + i * 0.8) * s, H - 1.15, 0.26 * s], [(-1.35 + i * 0.8) * s, H - 0.6, 0.26 * s], [(-1.9 + i * 0.8) * s, H - 0.6, 0.26 * s], CLOTH[(i + o.look) % 4], S.plain, 0.6);
    const P = (r, a) => [sin(a) * r, H + 1.2 + cos(a) * r]; if (k === 0) { for (let i = 0; i < 6; i++) light(P(1.3, -1.571 + i * 0.5236), P(1.3, -1.571 + (i + 1) * 0.5236), CLOTH[2]); for (let i = 0; i < 5; i++) light(P(1.6, -1.2 + i * 0.6), P(2.15, -1.2 + i * 0.6), RED); for (const y of [0.55, 0.9]) light([-2.6, H + y], [2.6, H + y], CREAM); }
    else if (k === 1) { light([-2.7, H + 1.8], [2.4, H + 1.8], CREAM); light([1.2, H + 3], [2.6, H + 1.8], RED); light([1.2, H + 0.6], [2.6, H + 1.8], RED); for (const y of [0.9, 2.7]) light([-2.7, H + y], [0.4, H + y], CLOTH[1]); }
    else { light([-0.3, H + 0.4], [0.1, H + 2.1], CLOTH[2]); for (const [u, y] of [[-1.7, 1.7], [-1.2, 2.8], [0.4, 3.2], [1.6, 2.7], [1.8, 1.6]]) light([0.1, H + 2.1], [u, H + y], CLOTH[3]); light([-2.7, H + 0.4], [2.7, H + 0.4], CLOTH[1]); }
    box(-3.6, 3.6, H + 3.6, H + 3.8, -0.36, 0.36, two, S.paint);
  },

  /* At the kerb */
  letterbox(pen, o) { const { box } = boxes(pen, o), c = [CREAM, ...CLOTH, STEEL][o.look % 6]; box(-0.05, 0.05, -0.3, 0.95, -0.05, 0.05, WOOD, S.bark); box(-0.13, 0.13, 0.95, 1.2, -0.26, 0.24, c, S.paint); box(0.13, 0.15, 1.1, 1.32, -0.05, 0.05, RED, S.paint); },
  hydrant(pen, o) { const { post, bar } = boxes(pen, o); post(0, 0, 0.13, -0.1, 0.6, RED, S.paint, 5, 0.11); post(0, 0, 0.14, 0.6, 0.78, CLOTH[2], S.paint, 5, 0.03); bar([-0.2, 0.45, 0], [0.2, 0.45, 0], 0.1, CLOTH[2], S.paint); },
};
const DULL = lin('#9aa1a3');
// One row of plants over the land. shape goes from one foot over the top to the other
function row(pen, o, j, colour, shape, posts) {
  const { hw, hd, nu, nv, tops } = o, c = cos(o.turn), s = sin(o.turn), v0 = (j / nv - 0.5) * 2 * hd, at = (i, [d, y]) => { const u = (i / nu - 0.5) * 2 * hw, v = v0 + d; return [o.x + u * c + v * s, o.y + tops[j * (nu + 1) + i] + y, o.z - u * s + v * c]; };
  pen.at(colour, S.foliage); for (let i = 0; i < nu; i++) for (let k = 0; k < shape.length - 1; k++) pen.face(at(i, shape[k]), at(i + 1, shape[k]), at(i + 1, shape[k + 1]), at(i, shape[k + 1]), 1, k && k < shape.length - 2 ? 0.95 : 0.6);
  const m = shape.length - 1; for (let k = 0; k < m - k - 1; k++) { const e = [k, k + 1, m - k - 1, m - k].map((q) => shape[q]); pen.face(at(0, e[3]), at(0, e[0]), at(0, e[1]), at(0, e[2]), 0.85); pen.face(at(nu, e[0]), at(nu, e[3]), at(nu, e[2]), at(nu, e[1]), 0.85); }
  if (posts) { pen.at(WOOD, S.bark); for (let i = 0; i <= nu; i += 2) { const a = at(i, [0.05, -0.3]), b = at(i, [-0.05, -0.3]), t = [0, 1.75 + 0.3, 0], up = (q) => [q[0], q[1] + t[1], q[2]], e = [c * 0.08, 0, -s * 0.08], f = (q) => [q[0] + e[0], q[1], q[2] + e[2]]; pen.face(a, f(a), up(f(a)), up(a)); pen.face(f(b), b, up(b), up(f(b))); } }
}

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
