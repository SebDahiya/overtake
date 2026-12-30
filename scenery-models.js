// Models of the scenery: trees, rocks, buildings, lamps and street furniture. Everything stands on y = 0, front to +z.
// Vertex attributes besides position, normal, colour and surface:
//   glow: 0 to 1, windows and lamps that light up at night
//   dye:  which part gets a colour of its own per building: 0 none, 1 wall, 2 roof, 3 shutters and doors
import * as THREE from './vendor/three.min.js';
import { SURFACE as S } from './textures.js';
import { Builder } from './models.js';
import { FOUNDATION, random, clamp } from './world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
const known = new Map();
const lin = (c) => { if (c.isColor) return c; if (!known.has(c)) known.set(c, new THREE.Color(c)); return known.get(c); };
const hsl = (h, s, l) => new THREE.Color().setHSL(h, s, l);
// Smooth shapes stay without a pattern until surface.js can map smooth normals. Then these can become S.foliage and S.stone.
export const SOFT = { leaf: S.plain, rock: S.plain, bark: S.plain };

export class Kit extends Builder {
  nor = []; glows = []; dyes = []; glow = 0; dye = 0;
  soft = null;  // (point) => normal, for smooth shapes
  shade = null; // (point) => 0 to 1, darkness baked into the colours
  // A colour can be a function of the point, and is then worked out for every corner.
  tri(a, b, c, colour) {
    const flat = this.soft ? null : b.clone().sub(a).cross(c.clone().sub(a));
    for (const p of [a, b, c]) {
      const q = p.clone().applyMatrix4(this.m), n = (flat ?? this.soft(p)).clone().transformDirection(this.m), C = lin(typeof colour === 'function' ? colour(p) : colour), k = this.shade ? this.shade(p) : 1;
      this.pos.push(q.x, q.y, q.z); this.nor.push(n.x, n.y, n.z); this.colour.push(C.r * k, C.g * k, C.b * k);
      this.surface.push(this.now); this.glows.push(this.glow); this.dyes.push(this.dye);
    }
  }
  quad(a, b, c, d, colour) { this.tri(a, b, c, colour); this.tri(a, c, d, colour); }
  // On a wall: at(u, y, out) gives the place, u runs to the right when you look at the wall
  flat(at, u0, u1, y0, y1, out, colour) { this.quad(at(u0, y0, out), at(u1, y0, out), at(u1, y1, out), at(u0, y1, out), colour); }
  slab(at, u0, u1, y0, y1, o0, o1, colour, under = colour) {
    this.flat(at, u0, u1, y0, y1, o1, colour);
    this.quad(at(u0, y1, o1), at(u1, y1, o1), at(u1, y1, o0), at(u0, y1, o0), colour);
    this.quad(at(u0, y0, o0), at(u1, y0, o0), at(u1, y0, o1), at(u0, y0, o1), under);
    this.quad(at(u0, y0, o0), at(u0, y0, o1), at(u0, y1, o1), at(u0, y1, o0), colour);
    this.quad(at(u1, y0, o1), at(u1, y0, o0), at(u1, y1, o0), at(u1, y1, o1), colour);
  }
  // Something that sticks out of a wall. From far away only its front is drawn.
  ledge(far, at, u0, u1, y0, y1, o0, o1, colour, under) { far ? this.flat(at, u0, u1, y0, y1, o1, colour) : this.slab(at, u0, u1, y0, y1, o0, o1, colour, under); }
  part(surface, dye = 0, glow = 0) { this.now = surface; this.dye = dye; this.glow = glow; return this; }
  build() { // corners that are the same are stored once
    const n = this.pos.length / 3, ix = new Uint32Array(n), seen = new Map(), out = { position: [], normal: [], color: [], surface: [], glow: [], dye: [] };
    for (let i = 0; i < n; i++) {
      const j = i * 3, key = `${Math.round(this.pos[j] * 1e3)},${Math.round(this.pos[j + 1] * 1e3)},${Math.round(this.pos[j + 2] * 1e3)},${Math.round(this.nor[j] * 60)},${Math.round(this.nor[j + 1] * 60)},${Math.round(this.nor[j + 2] * 60)},${Math.round(this.colour[j] * 500)},${Math.round(this.colour[j + 1] * 500)},${Math.round(this.colour[j + 2] * 500)},${this.surface[i]},${this.glows[i]},${this.dyes[i]}`;
      let k = seen.get(key);
      if (k === undefined) {
        seen.set(key, k = out.surface.length);
        for (let m = 0; m < 3; m++) { out.position.push(this.pos[j + m]); out.normal.push(this.nor[j + m]); out.color.push(this.colour[j + m]); }
        out.surface.push(this.surface[i]); out.glow.push(this.glows[i]); out.dye.push(this.dyes[i]);
      }
      ix[i] = k;
    }
    const g = new THREE.BufferGeometry();
    for (const name in out) g.setAttribute(name, new THREE.Float32BufferAttribute(out[name], out[name].length / out.surface.length));
    g.setIndex(new THREE.BufferAttribute(out.surface.length < 65536 ? new Uint16Array(ix) : ix, 1)); g.computeBoundingSphere();
    return g;
  }
}

/* ---------- Trees ---------- */
const about = (r) => { const y = r() * 2 - 1, a = r() * TAU, k = Math.sqrt(1 - y * y); return V(Math.cos(a) * k, y, Math.sin(a) * k); };
// A bent tube through points, smooth all round
function limb(b, points, radii, sides, colour) {
  b.part(SOFT.bark);
  for (let i = 0; i < points.length - 1; i++) {
    const [p, q] = [points[i], points[i + 1]], spot = (c, s, k) => V(c.x + Math.cos((k / sides) * TAU) * s, c.y, c.z + Math.sin((k / sides) * TAU) * s);
    b.soft = (v) => { const t = clamp((v.y - p.y) / (q.y - p.y || 1), 0, 1); return V(v.x - p.x - (q.x - p.x) * t, 0.02, v.z - p.z - (q.z - p.z) * t).normalize(); };
    for (let k = 0; k < sides; k++) b.quad(spot(p, radii[i], k + 1), spot(p, radii[i], k), spot(q, radii[i + 1], k), spot(q, radii[i + 1], k + 1), colour);
  }
  b.soft = null;
}
// A leafy crown: dark lumps inside, light clusters of leaves outside. Lower levels use fewer and larger clusters
// from the same list, so shape, size and colour stay the same from far away.
function crown(b, seed, lumps, { hue, sat = 0.62, light = 0.222, clusters, all, size, core = 1 }) {
  const r = random(seed), mid = lumps.reduce((s, l) => s.add(V(l[0], l[1], l[2]).multiplyScalar(l[3])), V(0, 0, 0)).divideScalar(lumps.reduce((s, l) => s + l[3], 0));
  const low = Math.min(...lumps.map((l) => l[1] - l[3] * 0.85)), high = Math.max(...lumps.map((l) => l[1] + l[3] * 0.85));
  const wide = Math.max(...lumps.map((l) => Math.hypot(l[0], l[2]) + l[3])); // half the width of the whole crown
  const lit = (p) => 0.5 + 0.5 * clamp((p.y - low) / (high - low), 0, 1) ** 0.8; // darker below, as the sky is hidden there
  const round = (p) => p.clone().sub(mid).multiply(V(1, 1.25, 1)).normalize();
  const cover = clamp((clusters / all) * 0.4 + 0.45, 0, 0.85), grow = Math.min(5.8, Math.sqrt(all / clusters) ** 0.9);
  // Inner lumps
  b.part(SOFT.leaf);
  const inner = hsl(hue + 0.012, sat, light * (0.5 + 0.25 * (1 - cover)));
  for (const [x, y, z, s] of core ? lumps : [[mid.x, mid.y, mid.z, 1]]) {
    const g = core ? new THREE.IcosahedronGeometry(1, core > 1 ? 1 : 0) : new THREE.OctahedronGeometry(1, 0).scale((wide * 0.96) / 0.86, ((high - low) * 0.48) / 0.76, (wide * 0.96) / 0.86), c = V(x, y, z);
    b.soft = (p) => p.clone().sub(c).normalize().lerp(round(p), 0.6);
    b.mesh(g, new THREE.Matrix4().makeScale(s * 0.86, s * 0.76, s * 0.86).setPosition(x, y, z), (p) => inner.clone().multiplyScalar(lit(p)));
  }
  // Outer leaves
  const total = lumps.reduce((s, l) => s + l[3] ** 2, 0);
  for (let i = 0; i < all; i++) {
    let l = lumps[0], p = null, d = null;
    for (let tries = 0; tries < 6; tries++) {
      let w = r() * total; for (l of lumps) if ((w -= l[3] ** 2) <= 0) break;
      d = about(r); if (d.y < -0.8) d.y *= -1;
      p = V(l[0], l[1], l[2]).addScaledVector(d.clone().multiply(V(1, 0.86, 1)), l[3] * (0.9 + r() * 0.16));
      if (lumps.every((o) => o === l || Math.hypot(p.x - o[0], (p.y - o[1]) / 0.86, p.z - o[2]) > o[3] * 0.84)) break;
    }
    const side = about(r).cross(d).normalize(), up = d.clone().cross(side).addScaledVector(d, r() * 1.1 - 0.25).normalize(), L = size * (0.7 + r() * 0.6), tone = r(), warm = r();
    if (i >= clusters) continue;
    const n = round(p).lerp(d, 0.45).normalize(), len = L * grow, base = p.clone().addScaledVector(up, -len), tip = p.clone().addScaledVector(up, len), bend = d.clone().multiplyScalar(len * 0.16);
    const c = hsl(hue - 0.02 * warm, sat, light * (0.82 + 0.42 * tone)).multiplyScalar(lit(p)), dark = c.clone().multiplyScalar(0.72);
    b.soft = () => n;
    const a0 = p.clone().addScaledVector(side, len * 0.5).add(bend), a1 = p.clone().addScaledVector(side, -len * 0.5).add(bend);
    const paint = (q) => (q === base ? dark : c);
    b.tri(base, a0, tip, paint); b.tri(base, tip, a1, paint);
  }
  b.soft = null;
}
const ROUND = [ // three ways to grow: wide, tall, leaning
  { lumps: [[0, 3.2, 0, 1.45], [0.95, 2.6, 0.35, 1.08], [-0.9, 2.7, -0.4, 1.12], [-0.25, 2.45, 0.95, 0.98], [0.3, 2.6, -1.0, 0.98]], hue: 0.245 },
  { lumps: [[0, 3.9, 0, 1.05], [0.35, 3.1, 0.3, 1.2], [-0.4, 2.8, -0.25, 1.22], [0.1, 2.35, -0.4, 1.1]], hue: 0.262 },
  { lumps: [[0.35, 3.3, 0.1, 1.3], [-0.85, 2.7, 0.3, 1.0], [1.05, 2.55, -0.45, 0.95], [0.1, 2.35, 0.7, 0.95]], hue: 0.222 },
];
// level 0 is close by, 3 far away
export function roundTree(kind, level) {
  const b = new Kit(), { lumps, hue } = ROUND[kind], bark = (p) => lin('#6b4c34').clone().multiplyScalar(0.55 + 0.45 * clamp(p.y / 0.5, 0, 1) * (1 - 0.55 * clamp((p.y - 1.2) / 0.9, 0, 1)));
  if (level < 2) {
    limb(b, [V(0, -0.4, 0), V(0, 0.12, 0), V(0.03, 0.55, 0), V(-0.03, 1.4, 0.03), V(0, 2.4, 0)], [0.36, 0.31, 0.2, 0.16, 0.12], level ? 5 : 8, bark);
    if (!level) for (const [x, y, z, s] of lumps.slice(1, 4)) limb(b, [V(0, 1.25, 0), V(x * 0.5, y - s * 0.55, z * 0.5), V(x, y, z)], [0.1, 0.075, 0.04], 5, bark);
  } else limb(b, [V(0, -0.4, 0), V(0, 2.3, 0)], [0.26, 0.15], 3, bark);
  const all = 1000;
  crown(b, 11 + kind, lumps, { hue, all, clusters: [1000, 260, 52, 14][level], size: 0.165, core: [2, 1, 1, 0][level] });
  return b.build();
}
export function bush(level) {
  const b = new Kit();
  crown(b, 31, [[0, 0.5, 0, 0.72], [0.6, 0.35, 0.2, 0.52], [-0.5, 0.38, -0.3, 0.56]], { hue: 0.235, light: 0.18, sat: 0.55, all: 170, clusters: [170, 40, 10][level], size: 0.15, core: [1, 1, 0][level] });
  return b.build();
}
export function pineTree(kind, level) {
  const b = new Kit(), r = random(41 + kind), H = [6.6, 5.9][kind], W = [1.55, 1.95][kind], tiers = [17, 9, 5, 3][level], hue = [0.31, 0.285][kind];
  const bark = (p) => lin('#5a4231').clone().multiplyScalar(0.5 + 0.4 * clamp(p.y, 0, 1));
  limb(b, level > 1 ? [V(0, -0.4, 0), V(0, 1.4, 0)] : [V(0, -0.4, 0), V(0, 0.2, 0), V(0, H * 0.75, 0)], level > 1 ? [0.24, 0.17] : [0.27, 0.2, 0.06], [7, 5, 3, 3][level], bark);
  const width = (t) => W * (1 - t) ** 0.85 + 0.1, normal = (p) => V(p.x, 0.55 * Math.hypot(p.x, p.z) + 0.25, p.z).normalize();
  // Dark inside
  b.part(SOFT.leaf); b.soft = normal;
  const sides = [7, 6, 5, 4][level], inner = hsl(hue, 0.5, level > 1 ? 0.085 : 0.06), y0 = 0.95;
  for (let k = 0; k < sides; k++) { const at = (j) => V(Math.cos((j / sides) * TAU) * W * 0.62, y0 + 0.1, Math.sin((j / sides) * TAU) * W * 0.62); b.tri(at(k + 1), at(k), V(0, H * 0.93, 0), inner); b.tri(at(k), at(k + 1), V(0, y0 + 0.7, 0), inner); }
  // Branches: two leaves folded along the spine, hanging down a little
  const grow = 17 / tiers;
  for (let i = 0; i < tiers; i++) {
    const t = (i + 0.3) / tiers, y = y0 + t * (H - y0), w = width(t), n = Math.max(3, Math.round([15, 10, 7, 5][level] * (1 - t * 0.55))), turn = r() * TAU;
    for (let k = 0; k < n; k++) {
      const a = turn + ((k + r() * 0.6) / n) * TAU, long = w * (0.78 + r() * 0.4) * [1, 1.04, 1.13, 1.24][level], dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x), half = Math.min(long * 0.5, (w * 2.6) / n + 0.05), drop = (0.24 + r() * 0.14) * long + 0.08;
      const root = dir.clone().multiplyScalar(0.06).setY(y + 0.42 * Math.sqrt(grow) * (1 - t * 0.5)), tip = dir.clone().multiplyScalar(long).setY(y - drop + r() * 0.12), m = dir.clone().multiplyScalar(long * 0.62).setY(y - drop * 0.75);
      const tone = 0.85 + r() * 0.35, green = hsl(hue - 0.02 * r(), 0.5, (0.115 + 0.05 * t) * tone), dark = green.clone().multiplyScalar(0.42), paint = (p) => (p === root ? dark : green);
      const left = m.clone().addScaledVector(side, half), right = m.clone().addScaledVector(side, -half);
      b.tri(root, left, tip, paint); b.tri(root, tip, right, paint);
    }
  }
  b.soft = null;
  return b.build();
}
export function palmTree(level) {
  const b = new Kit(), r = random(80), H = 6.4, parts = [9, 4, 2, 2][level], spine = (t) => V(0.75 * t * t, H * t - (t ? 0 : 0.4), 0);
  const ring = (i) => 0.2 - 0.085 * (i / parts) + (i === 0 ? 0.13 : 0);
  limb(b, Array.from({ length: parts + 1 }, (_, i) => spine(i / parts)), Array.from({ length: parts + 1 }, (_, i) => ring(i)), [8, 6, 4, 3][level], (p) => lin(Math.round((p.y / H) * parts) % 2 ? '#8a7055' : '#a08463').clone().multiplyScalar(0.6 + 0.4 * clamp(p.y / 0.7, 0, 1) - 0.35 * clamp((p.y - H + 0.8) / 0.8, 0, 1)));
  const top = spine(1), fronds = 14;
  b.part(SOFT.leaf);
  for (let k = 0; k < fronds; k++) {
    const a = (k / fronds) * TAU * 2.0 + (k >= 7 ? 0.45 : 0) + r() * 0.25, high = k >= 7, long = (2.7 + r() * 0.6) * (level === 3 ? 1.05 : 1), lift = high ? 1.2 + r() * 0.5 : 0.35 + r() * 0.4, fall = high ? 1.7 : 2.3, tone = 0.88 + r() * 0.3;
    if (level === 3 && k % 2) continue; // fewer but longer
    const dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x), mid = (t) => top.clone().addScaledVector(dir, long * (t - 0.12 * t * t * t)).add(V(0, lift * Math.sin(t * 2.2) - fall * t * t, 0));
    b.soft = (p) => V(p.x - top.x, Math.hypot(p.x - top.x, p.z) * 0.9 + 0.5, p.z).normalize();
    const paint = (p) => { const t = clamp(Math.hypot(p.x - top.x, p.z) / long, 0, 1); return hsl(0.25 - 0.045 * t, 0.52, (0.13 + 0.085 * t) * tone); };
    const n = [11, 6, 3, 2][level], reach = (t) => 0.72 * Math.sin(Math.min(1, t * 1.05 + 0.1) * Math.PI) ** 0.7 + 0.06;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const t = (i + 0.35) / n, step = 1 / n, p = mid(t), q = mid(Math.min(1, t + step * (level ? 1.05 : 0.78))), len = reach(t) * (level > 1 ? 0.8 : 1);
      const end = mid(Math.min(1.05, t + step * 0.8 + 0.1)).addScaledVector(side, s * len).add(V(0, -len * 0.62, 0));
      s > 0 ? b.tri(p, q, end, paint) : b.tri(p, end, q, paint);
    }
  }
  b.soft = null;
  if (!level) for (let k = 0; k < 5; k++) { const c = V(top.x + Math.cos(k * 1.3) * 0.2, top.y - 0.2, Math.sin(k * 1.3) * 0.2); b.soft = (p) => p.clone().sub(c).normalize(); b.mesh(new THREE.IcosahedronGeometry(0.14, 1), new THREE.Matrix4().setPosition(c), '#6b4a26'); }
  b.soft = null;
  return b.build();
}

/* ---------- Rocks: a ball cut by soft planes, with moss on top ---------- */
export function rock(kind, level) {
  const b = new Kit(SOFT.rock), r = random(90 + kind), cuts = Array.from({ length: 13 }, () => [about(r), 0.62 + r() * 0.42]), lumpy = about(r).multiplyScalar(5), tone = lin(['#a39782', '#918b80'][kind]), moss = lin('#66782f');
  const far = (d) => { let s = 0; for (const [n, k] of cuts) s += Math.exp(-9 * Math.min(3, k / Math.max(0.05, d.dot(n)))); return Math.min(1.15, -Math.log(s) / 9) * (1 + 0.035 * Math.sin(d.dot(lumpy) * 2.1)); };
  const place = (d) => { const k = far(d); return V(d.x * k * 1.2, Math.max(-0.5, d.y * k * 0.82), d.z * k); };
  const normal = (d) => { const u = V(d.y, d.z, d.x).cross(d).normalize(), v = d.clone().cross(u), e = 0.07, at = (a, c) => place(d.clone().addScaledVector(u, a).addScaledVector(v, c).normalize()); return at(e, 0).sub(at(-e, 0)).cross(at(0, e).sub(at(0, -e))).normalize(); };
  const g = new THREE.IcosahedronGeometry(1, level ? 1 : 3), p = g.attributes.position;
  for (let i = 0; i < p.count; i += 3) {
    const t = [0, 1, 2].map((k) => { const d = V(p.getX(i + k), p.getY(i + k), p.getZ(i + k)).normalize(), q = place(d); q.n = normal(d); return q; });
    b.soft = (q) => q.n;
    b.tri(...t, (q) => { const stain = 0.5 + 0.5 * Math.sin(q.x * 5.1 + 2 * Math.sin(q.z * 4.3)), m = clamp((q.n.y - 0.62 + stain * 0.25) * 3.2, 0, 1) * 0.8; return tone.clone().multiplyScalar((0.82 + 0.26 * stain) * (0.62 + 0.38 * clamp((q.y + 0.1) / 0.45, 0, 1))).lerp(moss, m); });
  }
  return b.build();
}

/* ---------- Buildings ---------- */
const TRIM = '#efe7d8', STONE = '#a2988a', DEEP = '#34302c';
// The four walls of a box: front, right, back, left
const sides = (x, z, w, d) => [
  { len: w, front: true, at: (u, y, o = 0) => V(x + u, y, z + d / 2 + o) }, { len: d, at: (u, y, o = 0) => V(x + w / 2 + o, y, z - u) },
  { len: w, at: (u, y, o = 0) => V(x - u, y, z - d / 2 - o) }, { len: d, at: (u, y, o = 0) => V(x - w / 2 - o, y, z + u) },
];
function walls(b, x, z, w, d, y0, y1, { surface = S.plaster, colour = '#ffffff', dye = 1, foot = true, far = false } = {}) {
  const list = sides(x, z, w, d), dark = (p) => (foot ? 0.62 + 0.38 * clamp((p.y - y0) / 1.1, 0, 1) : 1) * (0.62 + 0.38 * clamp((y1 - p.y) / 0.8, 0, 1)); // dirt and shade at the foot, shadow under the roof
  for (const { len, at } of list) {
    b.part(surface, dye).shade = dark;
    const cuts = y1 - y0 > 2.4 ? [y0, ...(foot ? [y0 + 1.1] : []), y1 - 0.8, y1] : [y0, y1];
    for (let i = 0; i < cuts.length - 1; i++) b.flat(at, -len / 2, len / 2, cuts[i], cuts[i + 1], 0, colour);
    b.shade = null;
    if (foot) b.part(S.stone).ledge(far, at, -len / 2 - 0.07, len / 2 + 0.07, -FOUNDATION, y0 + 0.32, 0, 0.07, (p) => lin(STONE).clone().multiplyScalar(p.y < 0 ? 0.6 : 0.85));
  }
  return list;
}
// Glass that is lighter above, as if it shows the sky, with a dark edge under the lintel. lit: how bright it glows at night
function pane(b, at, u0, u1, y0, y1, out, lit, far) {
  const low = lin('#2b3a44'), top = lin('#6d8898');
  b.part(S.glass, 0, lit);
  if (far) return b.flat(at, u0, u1, y0, y1, out, (p) => (p.y > (y0 + y1) / 2 ? top : low));
  const y = y1 - (y1 - y0) * 0.08;
  b.flat(at, u0, u1, y0, y, out, (p) => (p.y > (y0 + y1) / 2 ? top : low)); b.flat(at, u0, u1, y, y1, out, '#3b4a53');
}
// Some rooms are dark at night and the others differ in brightness. 1 is kept for lamps.
const room = (r) => (r() < 0.2 ? 0 : 0.4 + r() * 0.5);
function windowAt(b, r, at, u, y, w, h, o) { if (!b.bare) drawWindow(b, r, at, u, y, w, h, o); }
function drawWindow(b, r, at, u, y, w, h, { far, shutters = false, curtain = true, arch = false }) {
  const lit = Math.round(room(r) * 100) / 100, open = r();
  if (far) { b.part(S.plain).flat(at, u - w / 2 - 0.09, u + w / 2 + 0.09, y - 0.1, y + h + 0.08, 0.02, TRIM); pane(b, at, u - w / 2, u + w / 2, y, y + h, 0.05, lit, true); }
  else {
    b.part(S.plain).flat(at, u - w / 2 - 0.1, u + w / 2 + 0.1, y - 0.02, y + h + 0.1, 0.025, TRIM);
    pane(b, at, u - w / 2, u + w / 2, y, y + h, 0.04, lit);
    if (curtain && open < 0.5) { b.part(S.plain, 0, lit * 0.8); const c = open < 0.25 ? '#d8cbb4' : '#b9c0bd'; b.flat(at, u - w / 2, u - w * 0.27, y, y + h * 0.88, 0.05, c); b.flat(at, u + w * 0.27, u + w / 2, y, y + h * 0.88, 0.05, c); }
    b.part(S.plain); b.flat(at, u - 0.03, u + 0.03, y, y + h, 0.06, TRIM); b.flat(at, u - w / 2, u + w / 2, y + h * 0.62, y + h * 0.62 + 0.05, 0.06, TRIM);
    b.part(S.stone).slab(at, u - w / 2 - 0.16, u + w / 2 + 0.16, y - 0.12, y, 0, 0.16, TRIM, '#6d665b');
    if (arch) b.slab(at, u - w / 2 - 0.16, u + w / 2 + 0.16, y + h + 0.1, y + h + 0.24, 0, 0.12, TRIM, '#6d665b');
  }
  if (shutters) for (const s of [-1, 1]) { b.part(S.plain, 3); const [p, q] = [u + s * (w / 2 + 0.08), u + s * (w / 2 + 0.08 + w * 0.46)], [a, c] = p < q ? [p, q] : [q, p]; b.flat(at, a, c, y - 0.05, y + h + 0.06, 0.07, '#ffffff'); if (!far) for (let k = 1; k < 5; k++) b.flat(at, a + 0.05, c - 0.05, y + (h * k) / 5 - 0.03, y + (h * k) / 5 + 0.05, 0.08, '#8f8f8f'); }
}
function door(b, at, u, y, w, h, { far, wide = false }) {
  b.part(S.stone).flat(at, u - w / 2 - 0.14, u + w / 2 + 0.14, y, y + h + 0.16, 0.025, TRIM);
  b.part(S.plain, 3).flat(at, u - w / 2, u + w / 2, y, y + h, 0.05, '#e8e8e8');
  if (far) return;
  const n = wide ? 5 : 2; for (let k = 0; k < n; k++) b.flat(at, u - w / 2 + 0.12, u + w / 2 - 0.12, y + 0.12 + (k * (h - 0.2)) / n, y + ((k + 1) * (h - 0.2)) / n, 0.065, '#a5a5a5');
  if (!wide) { b.part(S.metal).slab(at, u + w * 0.32, u + w * 0.4, y + h * 0.45, y + h * 0.5, 0.05, 0.13, '#d2b25a'); b.part(S.plain, 0, 0.9).slab(at, u + w / 2 + 0.25, u + w / 2 + 0.43, y + h * 0.82, y + h * 0.98, 0, 0.16, '#ffeec4'); }
}
// Steps from the door down to any slope. On flat ground they are hidden below it.
function steps(b, at, u, w, far, depth = 9) {
  b.part(S.stone);
  for (let k = 0; k < (far ? 3 : depth); k++) { const o = 1.1 + k * 0.32; b.quad(at(u - w / 2, -k * 0.24 + 0.14, o), at(u + w / 2, -k * 0.24 + 0.14, o), at(u + w / 2, -k * 0.24 + 0.14, k ? o - 0.34 : 0), at(u - w / 2, -k * 0.24 + 0.14, k ? o - 0.34 : 0), '#b3a998'); b.flat(at, u - w / 2, u + w / 2, -k * 0.24 - 0.12, -k * 0.24 + 0.14, o, '#8d8375'); }
  for (const s of [-1, 1]) { const p = (o, y) => at(u + (s * w) / 2, y, o), f = [p(0, -FOUNDATION), p(1.1 + depth * 0.32, -depth * 0.24 - 0.5), p(1.1, 0.14), p(0, 0.14)]; s > 0 ? b.quad(f[1], f[0], f[3], f[2], '#8d8375') : b.quad(...f, '#8d8375'); }
}
// shape: hip, gable (along: x or z is the direction of the ridge) or flat
function roof(b, x, z, w, d, y, h, shape, { over = 0.45, along = w > d ? 'x' : 'z', far = false } = {}) {
  if (shape === 'flat') {
    b.part(S.stone).quad(V(x - w / 2, y - 0.02, z + d / 2), V(x + w / 2, y - 0.02, z + d / 2), V(x + w / 2, y - 0.02, z - d / 2), V(x - w / 2, y - 0.02, z - d / 2), '#a59c8c');
    for (const { len, at } of sides(x, z, w, d)) { b.part(S.plaster, 1).slab(at, -len / 2 - 0.04, len / 2 + 0.04, y - 0.05, y + h, -0.22, 0.04, '#f4f4f4'); b.part(S.stone).slab(at, -len / 2 - 0.1, len / 2 + 0.1, y + h, y + h + 0.1, -0.28, 0.1, TRIM, '#8a8172'); }
    return;
  }
  const lenX = along === 'x', long = (lenX ? w : d) / 2 + over, wide = (lenX ? d : w) / 2 + over, ridge = shape === 'hip' ? Math.max(0.15, long - wide) : long;
  const p = (l, s, q) => (lenX ? V(x + l, q, z + s) : V(x + s, q, z - l)), low = y - 0.12, top = y + h; // l along the ridge, s across
  const tiles = (q) => (q.y > y + h * 0.5 ? '#ffffff' : '#d8d8d8');
  b.part(S.roof, 2);
  b.quad(p(-long, wide, low), p(long, wide, low), p(ridge, 0, top), p(-ridge, 0, top), tiles);
  b.quad(p(long, -wide, low), p(-long, -wide, low), p(-ridge, 0, top), p(ridge, 0, top), tiles);
  if (shape === 'hip') { b.tri(p(long, wide, low), p(long, -wide, low), p(ridge, 0, top), tiles); b.tri(p(-long, -wide, low), p(-long, wide, low), p(-ridge, 0, top), tiles); }
  else for (const s of [1, -1]) { // walls under the slopes, a little inside the edge
    const at = long - over, e = wide - over, r0 = y + (h * over) / wide - 0.14, f = [p(s * at, s * e, y - 0.05), p(s * at, -s * e, y - 0.05), p(s * at, -s * e, r0), p(s * at, 0, top - 0.12), p(s * at, s * e, r0)];
    b.part(S.plaster, 1); b.tri(f[0], f[1], f[2], '#e4e4e4'); b.tri(f[0], f[2], f[4], '#e4e4e4'); b.tri(f[4], f[2], f[3], '#e4e4e4');
    b.part(S.plain); for (const c of [1, -1]) { const g = [p(s * long, c * wide, low - 0.14), p(s * long, c * wide, low), p(s * long, 0, top), p(s * long, 0, top - 0.18)]; s * c > 0 ? b.quad(g[0], g[3], g[2], g[1], TRIM) : b.quad(g[0], g[1], g[2], g[3], TRIM); }
    if (!far) for (const c of [1, -1]) { const g = [p(s * long, c * wide, low - 0.1), p(s * long, 0, top - 0.14), p(s * at, 0, top - 0.14), p(s * at, c * wide, low - 0.1)]; s * c > 0 ? b.quad(g[3], g[2], g[1], g[0], '#6a5f50') : b.quad(...g, '#6a5f50'); }
  }
  // Edge board and the dark underside
  b.part(S.plain); const q = sides(x, z, w + over * 2, d + over * 2);
  if (shape === 'hip') for (const { len, at } of q) b.flat(at, -len / 2, len / 2, low - 0.16, low, 0, TRIM);
  else for (const c of [1, -1]) { const f = [p(-long * c, wide * c, low - 0.16), p(long * c, wide * c, low - 0.16), p(long * c, wide * c, low), p(-long * c, wide * c, low)]; b.quad(...f, TRIM); }
  b.quad(V(x - w / 2 - over, low - 0.14, z - d / 2 - over), V(x + w / 2 + over, low - 0.14, z - d / 2 - over), V(x + w / 2 + over, low - 0.14, z + d / 2 + over), V(x - w / 2 - over, low - 0.14, z + d / 2 + over), '#6a5f50');
  if (!far) { // ridge tiles
    b.part(S.roof, 2); const at = (u, yy, o = 0) => (lenX ? V(x + u, yy, z + o) : V(x + o, yy, z - u));
    b.slab(at, -ridge, ridge, top - 0.06, top + 0.09, -0.13, 0.13, '#c9c9c9');
  }
}
function chimney(b, x, z, y0, y1) { b.part(S.stone).box(x, (y0 + y1) / 2, z, 0.75, y1 - y0, 0.75, '#a87a62'); b.box(x, y1 + 0.05, z, 0.95, 0.14, 0.95, '#c5b8a3'); b.box(x, y1 + 0.22, z, 0.32, 0.24, 0.32, '#8c4f38'); }
function balcony(b, at, u, w, y, depth, { far, solid = false }) {
  if (far && !solid) { // from far away only the slab and the line of the rail count
    b.part(S.stone); b.flat(at, u - w / 2, u + w / 2, y - 0.16, y, depth, TRIM); b.quad(at(u - w / 2, y, depth), at(u + w / 2, y, depth), at(u + w / 2, y, 0), at(u - w / 2, y, 0), TRIM); b.quad(at(u - w / 2, y - 0.16, 0), at(u + w / 2, y - 0.16, 0), at(u + w / 2, y - 0.16, depth), at(u - w / 2, y - 0.16, depth), '#837a6c');
    return b.part(S.metal).flat(at, u - w / 2, u + w / 2, y + 0.9, y + 1.02, depth, '#4a4f55');
  }
  b.part(S.stone).slab(at, u - w / 2, u + w / 2, y - 0.16, y, 0, depth, TRIM, '#837a6c');
  if (solid) return b.part(S.plaster, 1).slab(at, u - w / 2, u + w / 2, y, y + 0.95, depth - 0.1, depth, '#f2f2f2');
  b.part(S.metal); const rail = '#4a4f55';
  b.slab(at, u - w / 2, u + w / 2, y + 0.95, y + 1.02, depth - 0.07, depth, rail);
  for (const s of [-1, 1]) b.slab(at, u + (s * w) / 2 - 0.03, u + (s * w) / 2 + 0.03, y + 0.95, y + 1.02, 0, depth, rail);
  const n = far ? 0 : Math.round(w / 0.32);
  for (let k = 0; k <= n && n; k++) b.flat(at, u - w / 2 + (w * k) / n - 0.018, u - w / 2 + (w * k) / n + 0.018, y, y + 0.95, depth - 0.02, rail);
  if (!far) b.flat(at, u - w / 2, u + w / 2, y + 0.08, y + 0.12, depth - 0.015, rail);
}
const across = (len, n) => Array.from({ length: n }, (_, i) => -len / 2 + (len * (i + 0.5)) / n);

// Six houses. All of them fit into 10 by 10 metres.
const HOUSES = [
  (b, r, far) => { // low, with a wing
    const m = walls(b, -1.2, -0.4, 7.2, 8.6, 0, 3.3, { far }), w = walls(b, 3.5, -1.2, 2.8, 5, 0, 2.8, { far });
    roof(b, -1.2, -0.4, 7.2, 8.6, 3.3, 2.4, 'hip', { far }); roof(b, 3.5, -1.2, 2.8, 5, 2.8, 1.3, 'hip', { far });
    chimney(b, -2.6, -1.6, 4, 6.1); door(b, m[0].at, 0.2, 0.14, 1.05, 2.25, { far }); steps(b, m[0].at, 0.2, 2, far);
    windowAt(b, r, m[0].at, -2.1, 1.05, 1.2, 1.35, { far, shutters: true }); windowAt(b, r, m[0].at, 2.35, 1.05, 1.1, 1.35, { far, shutters: true }); windowAt(b, r, w[0].at, 0, 1.05, 1.3, 1.25, { far });
    for (const s of [m[1], m[2], m[3]]) for (const u of across(s.len, 2)) if (s !== m[1] || u < 0) windowAt(b, r, s.at, u, 1.05, 1.15, 1.35, { far, shutters: s === m[3] });
    windowAt(b, r, w[1].at, 0, 1.05, 1.1, 1.25, { far });
  },
  (b, r, far) => { // two floors with a balcony over the door
    const m = walls(b, 0, -0.7, 8, 7.8, 0, 5.9, { far }); roof(b, 0, -0.7, 8, 7.8, 5.9, 2.2, 'gable', { along: 'x', far }); chimney(b, 2.6, -2, 6.6, 8.7);
    door(b, m[0].at, 0, 0.14, 1.15, 2.3, { far }); steps(b, m[0].at, 0, 2.4, far); balcony(b, m[0].at, 0, 3, 3.05, 1.15, { far });
    for (const s of m) for (const y of [1, 3.9]) for (const u of across(s.len, s.front ? 3 : 2)) if (!(s.front && Math.abs(u) < 0.1)) windowAt(b, r, s.at, u, y, 1.05, 1.45, { far, shutters: true });
    windowAt(b, r, m[0].at, 0, 3.1, 1.3, 2.2, { far, shutters: true });
  },
  (b, r, far) => { // a veranda along the whole front
    const m = walls(b, 0, -1.6, 9.2, 6.6, 0, 3, { far }); roof(b, 0, -1.6, 9.2, 6.6, 3, 2.3, 'gable', { along: 'x', far }); chimney(b, -2.8, -2.6, 4, 6);
    const at = m[0].at, z = 1.7; b.part(S.stone).slab(at, -4.6, 4.6, -FOUNDATION, 0.14, 0, 2.7, '#a99e8d');
    b.part(S.roof, 2).quad(V(-4.9, 2.5, z + 3), V(4.9, 2.5, z + 3), V(4.9, 3.12, z - 0.1), V(-4.9, 3.12, z - 0.1), '#e2e2e2');
    b.part(S.plain).quad(V(-4.9, 2.44, z - 0.1), V(4.9, 2.44, z - 0.1), V(4.9, 2.44, z + 3), V(-4.9, 2.44, z + 3), '#75695a'); b.flat(at, -4.9, 4.9, 2.36, 2.52, 3, TRIM);
    for (const u of far ? [-4.4, 4.4] : [-4.4, -1.5, 1.5, 4.4]) b.slab(at, u - 0.08, u + 0.08, 0.14, 2.44, 2.42, 2.58, TRIM);
    if (!far) for (const [p, q] of [[-4.4, -1.5], [1.5, 4.4]]) { b.slab(at, p, q, 0.95, 1.03, 2.46, 2.54, TRIM); for (let u = p + 0.29; u < q; u += 0.29) b.flat(at, u - 0.025, u + 0.025, 0.14, 0.95, 2.5, TRIM); }
    door(b, at, 0, 0.14, 1.1, 2.15, { far }); steps(b, (u, y, o = 0) => at(u, y, o + 2), 0, 2.4, far); for (const u of [-2.9, 2.9]) windowAt(b, r, at, u, 0.95, 1.7, 1.3, { far });
    for (const s of m.slice(1)) for (const u of across(s.len, s.len > 7 ? 3 : 2)) windowAt(b, r, s.at, u, 1, 1.1, 1.3, { far, shutters: true });
  },
  (b, r, far) => { // white box with a roof terrace
    const m = walls(b, -1.6, -0.6, 6.4, 8.2, 0, 6.1, { far }), w = walls(b, 3.2, -0.2, 3.3, 7.2, 0, 3.05, { far });
    roof(b, -1.6, -0.6, 6.4, 8.2, 6.1, 0.55, 'flat'); roof(b, 3.2, -0.2, 3.3, 7.2, 3.05, 0.8, 'flat');
    door(b, w[0].at, 0, 0.14, 1.1, 2.25, { far }); steps(b, w[0].at, 0, 2.2, far); b.part(S.stone).slab(w[0].at, -1.1, 1.1, 2.6, 2.74, 0, 1.2, TRIM, '#6d665b');
    windowAt(b, r, m[0].at, 0, 0.75, 3.4, 1.8, { far, curtain: false }); balcony(b, m[0].at, 0, 5.2, 3.2, 1.3, { far }); windowAt(b, r, m[0].at, -1, 3.25, 2.2, 2.1, { far }); windowAt(b, r, m[0].at, 1.7, 3.9, 1, 1.4, { far });
    for (const s of m.slice(1)) for (const u of across(s.len, 2)) for (const y of s === m[1] ? [4.2] : [1, 4]) windowAt(b, r, s.at, u, y, 1.2, 1.2, { far });
    for (const u of [-1.8, 1.8]) windowAt(b, r, w[1].at, u, 1, 1.2, 1.2, { far });
    b.part(S.plain); if (!far) { for (const x of [2.1, 4.5]) for (const z of [-3, 0]) b.box(x, 4.4, z, 0.12, 2.6, 0.12, '#8a6a4c'); for (let z = -3.4; z < 0.5; z += 0.55) b.box(3.3, 5.75, z, 3.2, 0.1, 0.12, '#8a6a4c'); }
  },
  (b, r, far) => { // two floors with a garage
    const m = walls(b, -1.7, -0.6, 6.2, 8, 0, 5.8, { far }), g = walls(b, 3.1, 0.4, 3.4, 6.4, 0, 2.7, { far });
    roof(b, -1.7, -0.6, 6.2, 8, 5.8, 1.9, 'hip', { far }); roof(b, 3.1, 0.4, 3.4, 6.4, 2.7, 1.2, 'gable', { along: 'z', far }); chimney(b, -3.6, -1.4, 6, 8.2);
    door(b, g[0].at, 0, 0.05, 2.5, 2.2, { far, wide: true }); door(b, m[0].at, 1.8, 0.14, 1.05, 2.25, { far }); steps(b, m[0].at, 1.8, 1.9, far);
    b.part(S.roof, 2).quad(V(-1.1, 2.62, 4.7), V(1.3, 2.62, 4.7), V(1.3, 3.05, 3.4), V(-1.1, 3.05, 3.4), '#dddddd'); b.part(S.plain).quad(V(-1.1, 2.56, 3.4), V(1.3, 2.56, 3.4), V(1.3, 2.56, 4.7), V(-1.1, 2.56, 4.7), '#6a5f50');
    windowAt(b, r, m[0].at, -1.2, 1, 1.9, 1.4, { far }); for (const u of [-1.7, 1.4]) windowAt(b, r, m[0].at, u, 3.7, 1.15, 1.4, { far, shutters: true });
    for (const s of m.slice(1)) for (const u of across(s.len, 2)) for (const y of s === m[1] ? [3.8] : [1, 3.8]) windowAt(b, r, s.at, u, y, 1.05, 1.35, { far });
    windowAt(b, r, g[1].at, 0, 1.1, 1.2, 0.9, { far });
  },
  (b, r, far) => { // steep roof with the gable to the street
    const m = walls(b, 0.4, -0.3, 7.4, 8.4, 0, 3, { far }); roof(b, 0.4, -0.3, 7.4, 8.4, 3, 3.9, 'gable', { along: 'z', over: 0.5, far });
    b.part(S.stone).box(-3.75, 3.6 - FOUNDATION / 2, -1.2, 1, 7.2 + FOUNDATION, 1.5, '#9f9482'); b.box(-3.75, 7.3, -1.2, 1.2, 0.18, 1.7, '#c5b8a3');
    const at = m[0].at; door(b, at, -1.9, 0.14, 1.1, 2.25, { far }); steps(b, at, -1.9, 2, far); windowAt(b, r, at, 1.5, 0.95, 2.1, 1.45, { far, shutters: true });
    windowAt(b, r, at, 0, 3.75, 1.3, 1.45, { far, shutters: true }); windowAt(b, r, m[2].at, 0, 3.75, 1.2, 1.4, { far });
    for (const s of m.slice(1)) for (const u of across(s.len, 2)) if (s !== m[3] || u > 0) windowAt(b, r, s.at, u, 1, 1.1, 1.35, { far, shutters: s !== m[2] });
    if (!far) { b.part(S.plain).slab(at, 0.45, 2.55, 0.62, 0.84, 0, 0.32, '#7b5a3c'); for (let k = 0; k < 9; k++) b.slab(at, 0.5 + k * 0.23, 0.62 + k * 0.23, 0.84, 0.95 + r() * 0.1, 0.08, 0.26, ['#c9384c', '#e8b23c', '#5f8a2a'][k % 3]); }
  },
];
// Shops and blocks of flats: shops on the ground floor, flats above
const HIGH = [
  { awning: 'striped', top: 'hip', shutters: true }, { awning: 'plain', top: 'flat', arch: true, balcony: 'some' },
  { awning: 'plain', top: 'hip', balcony: 'some', shutters: true }, { awning: 'striped', top: 'flat', arch: true, pillars: true },
  { awning: 'striped', top: 'flat', balcony: 'pairs' }, { awning: 'none', top: 'flat', shutters: true, balcony: 'some', pillars: true },
  { awning: 'plain', top: 'flat', balcony: 'full' }, null, { awning: 'none', top: 'flat', balcony: 'corner', pillars: true },
];
const SHOPS = ['#b8402f', '#2c6f78', '#c98f2b', '#4a6b3a', '#3d4f7d', '#7a3b52'];
function high(b, r, far, { w, d, floors }, look, index) {
  const o = HIGH[index * 2 + look], H = floors * 3.2 + 0.9, m = walls(b, 0, 0, w, d, 0, H, { far }), tall = floors > 3, box = tall ? 0.42 : 0.5;
  // Ground floor: every shop has its own sign, door and window
  const at = m[0].at, units = Math.round(w / 4.8), wide = (w - 0.7) / units;
  for (let k = 0; k < units; k++) {
    const u = -w / 2 + 0.35 + wide * (k + 0.5), tone = SHOPS[(k + index * 2 + look * 3) % 6], a = u - wide / 2 + 0.16, c = u + wide / 2 - 0.16, way = k % 2 ? 1 : -1, dw = way > 0 ? c - 0.75 : a + 0.75;
    b.part(S.plain).flat(at, a, c, 0.14, 3.0, 0.03, tone); b.slab(at, a, c, 3.0, 3.55, 0, 0.14, tone, DEEP);
    if (!far) { const n = 4 + Math.floor(r() * 4); for (let q = 0; q < n; q++) b.flat(at, u - n * 0.17 + q * 0.34, u - n * 0.17 + q * 0.34 + 0.22, 3.16, 3.4, 0.15, '#f4ecd8'); } // letters, too far to read
    const [g0, g1] = way > 0 ? [a + 0.12, dw - 0.62] : [dw + 0.62, c - 0.12];
    pane(b, at, g0, g1, 0.62, 2.8, 0.05, 0.85, far); pane(b, at, dw - 0.45, dw + 0.45, 0.3, 2.5, 0.05, 0.7, far);
    if (!far) { for (let g = g0 + 0.25; g < g1 - 0.3; g += 0.45) b.part(S.plain, 0, 0.5).flat(at, g, g + 0.3, 0.66, 0.95 + r() * 0.55, 0.06, SHOPS[Math.floor(r() * 6)]); b.part(S.metal).flat(at, dw + 0.32, dw + 0.36, 1.1, 1.7, 0.09, '#d8d8d8'); }
    if (o.awning !== 'none' && (k + look) % 3 !== 2) {
      const n = far ? 1 : o.awning === 'striped' ? Math.round(wide / 0.62) : 1, z = d / 2;
      for (let i = 0; i < n; i++) {
        const [x0, x1] = [a + ((c - a) * i) / n, a + ((c - a) * (i + 1)) / n], paint = i % 2 ? '#f0e8d8' : far && o.awning === 'striped' ? lin(tone).clone().lerp(lin('#f0e8d8'), 0.45) : tone;
        b.part(S.plain).quad(V(x0, 2.5, z + 1.45), V(x1, 2.5, z + 1.45), V(x1, 3.02, z + 0.1), V(x0, 3.02, z + 0.1), paint); b.quad(V(x0, 2.48, z + 0.1), V(x1, 2.48, z + 0.1), V(x1, 2.48, z + 1.44), V(x0, 2.48, z + 1.44), lin(paint).clone().multiplyScalar(0.3)); b.flat(at, x0, x1, 2.28, 2.5, 1.45, paint);
      }
    }
  }
  // Flats
  const at2 = (f) => f * 3.2;
  for (const s of m) {
    const n = Math.max(2, Math.round(s.len / 3.1)), places = across(s.len, n);
    for (let f = s.front ? 1 : 0; f < floors; f++) {
      places.forEach((u, i) => {
        const corner = i === 0 || i === n - 1, open = s.front && ((o.balcony === 'pairs' && i % 2 === 1) || (o.balcony === 'some' && (i + f) % 3 === 1) || (o.balcony === 'corner' && corner) || o.balcony === 'full');
        const y = at2(f) + (open ? 0.78 : 1.35), h = open ? 2.15 : 1.5;
        windowAt(b, r, s.at, u, y, open ? 1.35 : 1.15, h, { far: far || (tall && !s.front) || f > 4, shutters: o.shutters && !open && (!tall || s.front || f < 5), arch: o.arch });
        if (open && o.balcony !== 'full') balcony(b, s.at, u, 2.5, at2(f) + 0.75, 1.05, { far: far || f > 4 });
      });
      if (s.front && o.balcony === 'full') { balcony(b, s.at, 0, w - 0.6, at2(f) + 0.75, 1.25, { far: true, solid: true }); }
    }
    if (o.pillars) for (let i = 0; i <= n; i++) b.part(S.plaster, 1).ledge(far, s.at, Math.max(-s.len / 2, -s.len / 2 + (s.len * i) / n - 0.17), Math.min(s.len / 2, -s.len / 2 + (s.len * i) / n + 0.17), s.front ? 3.75 : 0.3, H, 0, 0.14, '#e9e9e9');
    for (let f = 1; f < floors; f += tall ? 2 : 1) b.part(S.stone).ledge(far, s.at, -s.len / 2 - 0.1, s.len / 2 + 0.1, at2(f) + 0.45, at2(f) + 0.6, 0, 0.1, TRIM, '#857c6e');
    b.part(S.stone).slab(s.at, -s.len / 2 - 0.3, s.len / 2 + 0.3, H - 0.25, H, 0, 0.3, TRIM, '#6d665b');
  }
  if (o.top === 'hip') return roof(b, 0, 0, w, d, H + 0.1, 2.3, 'hip', { over: 0.6, far });
  roof(b, 0, 0, w, d, H, 0.7, 'flat');
  // Things on the roof
  if (tall) { walls(b, -w * 0.2, -d * 0.14, 3.8, 4.2, H, H + 2.6, { foot: false, dye: 0, colour: '#b7ab99' }); b.part(S.stone).box(-w * 0.2, H + 2.65, -d * 0.14, 4.1, 0.16, 4.5, '#8f8677'); }
  if (!far) { b.part(S.metal).cylinder(w * 0.27, H + 1.3, -d * 0.2, 0.95, 0.95, 1.7, 10, '#8c9298'); b.cylinder(w * 0.27, H + 2.3, -d * 0.2, 0.98, 0.1, 0.3, 10, '#a6abb0'); for (const x of [0.05, 0.14]) b.box(w * x, H + 0.45, d * 0.2, 0.9, 0.7, 0.7, '#a9adb0'); b.box(-w * 0.35, H + 2, d * 0.3, 0.05, 3.2, 0.05, '#55595e'); b.box(-w * 0.35, H + 3.2, d * 0.3, 1.3, 0.04, 0.04, '#55595e'); }
}
// far: fewer details. bare: only the shape, for shadows
export function building(spec, type, look, far = false, bare = false) {
  const b = new Kit(), r = random(200 + type * 7 + look);
  b.bare = bare;
  if (spec.houses) HOUSES[type * 2 + look](b, r, far); else high(b, r, far, spec, look, type - 3);
  return b.build();
}

/* ---------- Street furniture. put(b, o) draws into a shared kit, so many things become one mesh. ---------- */
export function lamp() {
  const b = new Kit(S.metal), G = '#3b4046';
  b.cylinder(0, 0.35, 0, 0.14, 0.1, 0.75, 8, G); b.cylinder(0, 0.8, 0, 0.115, 0.115, 0.08, 8, G);
  b.cylinder(0, 3.5, 0, 0.075, 0.05, 5.6, 6, G);
  const arc = [[6.2, 0], [6.55, 0.18], [6.7, 0.5], [6.68, 1.2]];
  for (let i = 0; i < 3; i++) { const [y0, z0] = arc[i], [y1, z1] = arc[i + 1]; for (const s of [-1, 1]) { const f = [V(0.04 * s, y0 - 0.05, z0), V(0.04 * s, y0 + 0.05, z0), V(0.04 * s, y1 + 0.05, z1), V(0.04 * s, y1 - 0.05, z1)]; b.face(f, G, V(-s, 6, 0.5)); } b.face([V(-0.04, y0 + 0.05, z0), V(0.04, y0 + 0.05, z0), V(0.04, y1 + 0.05, z1), V(-0.04, y1 + 0.05, z1)], G, V(0, 5, 1)); }
  b.loft([{ z: 2.0, y0: 6.6, y1: 6.7, w0: 0.1, w1: 0.07 }, { z: 1.7, y0: 6.58, y1: 6.76, w0: 0.17, w1: 0.1 }, { z: 1.05, y0: 6.6, y1: 6.74, w0: 0.12, w1: 0.07 }], G);
  b.part(S.plain, 0, 1).box(0, 6.565, 1.55, 0.24, 0.04, 0.6, '#fff0cc');
  return b.build();
}
const post = (b, h, x = 0, r = 0.045) => b.part(S.metal).cylinder(x, h / 2 - 0.25, 0, r, r, h + 0.5, 6, '#9ea3a8');
function plate(b, points, z, colour, back) { // points go against the clock, seen from the front
  b.part(S.plain); const p = points.map(([x, y]) => V(x, y, z));
  for (let i = 1; i < p.length - 1; i++) { b.tri(p[0], p[i], p[i + 1], colour); if (back) b.tri(p[0], p[i + 1], p[i], back); }
}
const ringOf = (n, r, y, start = 0) => Array.from({ length: n }, (_, i) => [Math.cos(start + (i / n) * TAU) * r, y + Math.sin(start + (i / n) * TAU) * r]);
function stroke(b, points, w, z, colour) {
  for (let i = 0; i < points.length - 1; i++) {
    const [a, c] = [points[i], points[i + 1]], dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy), nx = (-dy / l) * w * 0.5, ny = (dx / l) * w * 0.5, ex = (dx / l) * w * 0.42, ey = (dy / l) * w * 0.42;
    plate(b, [[a[0] - nx - ex, a[1] - ny - ey], [c[0] - nx + ex, c[1] - ny + ey], [c[0] + nx + ex, c[1] + ny + ey], [a[0] + nx - ex, a[1] + ny - ey]], z, colour);
  }
}
const DIGITS = { // in a box one wide and two high
  0: [[0.1, 0.35], [0.1, 1.65], [0.35, 1.95], [0.65, 1.95], [0.9, 1.65], [0.9, 0.35], [0.65, 0.05], [0.35, 0.05], [0.1, 0.35]],
  5: [[0.88, 1.95], [0.15, 1.95], [0.12, 1.15], [0.6, 1.2], [0.9, 0.9], [0.9, 0.4], [0.6, 0.05], [0.1, 0.12]],
  8: [[0.35, 1.05], [0.12, 1.35], [0.12, 1.7], [0.35, 1.95], [0.65, 1.95], [0.88, 1.7], [0.88, 1.35], [0.65, 1.05], [0.9, 0.7], [0.9, 0.35], [0.65, 0.05], [0.35, 0.05], [0.1, 0.35], [0.1, 0.7], [0.35, 1.05], [0.65, 1.05]],
};
const BACK = '#7f858b', RED = '#c22820', WHITE = '#f1eee6', BLUE = '#1f55a4', INK = '#1b1c1f';
const limit = (text) => (b) => {
  post(b, 2.5); plate(b, ringOf(20, 0.42, 2.45), 0.06, RED, BACK); plate(b, ringOf(20, 0.325, 2.45), 0.066, WHITE);
  [...text].forEach((d, i) => stroke(b, DIGITS[d].map(([x, y]) => [-0.215 + i * 0.235 + x * 0.195, 2.27 + y * 0.18]), 0.055, 0.072, INK));
};
const warning = (draw) => (b) => { post(b, 2.5); plate(b, ringOf(3, 0.52, 2.35, Math.PI / 2), 0.06, RED, BACK); plate(b, ringOf(3, 0.37, 2.35, Math.PI / 2), 0.066, WHITE); draw(b); };
const bend = (s) => warning((b) => { const p = [[-0.07, 2.2], [-0.07, 2.36], [0.02, 2.45], [0.1, 2.5]].map(([x, y]) => [x * s, y]); stroke(b, p, 0.055, 0.072, INK); const t = [[0.03, 2.55], [0.12, 2.41], [0.17, 2.55]].map(([x, y]) => [x * s, y]); plate(b, s > 0 ? t : [...t].reverse(), 0.072, INK); });
const arrow = (s) => (b) => {
  post(b, 1.35, -0.3); post(b, 1.35, 0.3); plate(b, [[-0.6, 0.75], [0.6, 0.75], [0.6, 1.45], [-0.6, 1.45]], 0.06, RED, BACK);
  for (const x of [-0.24, 0.24]) stroke(b, [[x - 0.12 * s, 0.84], [x + 0.12 * s, 1.1], [x - 0.12 * s, 1.36]], 0.13, 0.066, WHITE);
};
const BOARDS = {
  limit50: limit('50'), limit80: limit('80'), bendRight: bend(1), bendLeft: bend(-1), arrowRight: arrow(1), arrowLeft: arrow(-1),
  yield: (b) => { post(b, 2.5); plate(b, ringOf(3, 0.55, 2.45, -Math.PI / 2), 0.06, RED, BACK); plate(b, ringOf(3, 0.35, 2.45, -Math.PI / 2), 0.066, WHITE); },
  crossing: (b) => {
    post(b, 2.5); plate(b, [[-0.36, 2.0], [0.36, 2.0], [0.36, 2.72], [-0.36, 2.72]], 0.06, BLUE, BACK); plate(b, [[-0.27, 2.08], [0.27, 2.08], [0, 2.62]], 0.066, WHITE);
    plate(b, ringOf(8, 0.035, 2.46), 0.072, INK); stroke(b, [[0.0, 2.41], [0.0, 2.26], [-0.07, 2.13]], 0.035, 0.072, INK); stroke(b, [[0.0, 2.26], [0.07, 2.13]], 0.03, 0.072, INK); stroke(b, [[-0.06, 2.3], [0, 2.38], [0.07, 2.31]], 0.024, 0.072, INK);
  },
  town: (b) => { // a drawing of the town instead of a name
    for (const x of [-0.75, 0.75]) post(b, 2.3, x, 0.05); plate(b, [[-1.05, 1.2], [1.05, 1.2], [1.05, 2.3], [-1.05, 2.3]], 0.06, INK, BACK); plate(b, [[-1.0, 1.25], [1.0, 1.25], [1.0, 2.25], [-1.0, 2.25]], 0.066, WHITE);
    for (const [x, w, h] of [[-0.78, 0.3, 0.32], [-0.42, 0.24, 0.6], [-0.12, 0.34, 0.4], [0.28, 0.2, 0.72], [0.54, 0.28, 0.36]]) { plate(b, [[x, 1.38], [x + w, 1.38], [x + w, 1.38 + h], [x, 1.38 + h]], 0.072, INK); if (h < 0.5) plate(b, [[x - 0.04, 1.38 + h], [x + w + 0.04, 1.38 + h], [x + w / 2, 1.53 + h]], 0.072, INK); }
  },
  ahead: (b) => { // green board with the way on and the way off
    for (const x of [-0.95, 0.95]) post(b, 3, x, 0.055); plate(b, [[-1.3, 1.5], [1.3, 1.5], [1.3, 3.0], [-1.3, 3.0]], 0.06, WHITE, BACK); plate(b, [[-1.24, 1.56], [1.24, 1.56], [1.24, 2.94], [-1.24, 2.94]], 0.066, '#1c6b45');
    stroke(b, [[-0.5, 1.7], [-0.5, 2.55]], 0.13, 0.072, WHITE); plate(b, [[-0.72, 2.5], [-0.28, 2.5], [-0.5, 2.82]], 0.072, WHITE); stroke(b, [[-0.5, 1.95], [0.05, 2.2], [0.5, 2.2]], 0.1, 0.072, WHITE); plate(b, [[0.48, 2.02], [0.48, 2.38], [0.8, 2.2]], 0.072, WHITE);
  },
};
const WOOD = ['#8d6844', '#9a7350', '#81603f'];
export const PUT = {
  boards: (b, o) => BOARDS[o.kind](b),
  signs: (b) => { // the way to the beach
    post(b, 2.7, 0, 0.055); plate(b, ringOf(24, 0.7, 3.05), 0.06, '#e9e4d6', BACK); plate(b, ringOf(24, 0.62, 3.05), 0.066, '#4b2a9b');
    stroke(b, [[-0.06, 2.62], [0.0, 2.9], [0.02, 3.15]], 0.09, 0.072, WHITE);
    for (const [x, y] of [[-0.44, 3.02], [0.46, 3.02], [-0.36, 3.34], [0.4, 3.34], [-0.08, 3.5], [0.18, 3.5]]) { const m = [(x + 0.02) * 0.55, 3.2 + (y - 3.2) * 0.4 + 0.12]; stroke(b, [[0.02, 3.17], m, [x, y]], 0.07, 0.072, WHITE); }
  },
  benches: (b, o) => {
    for (const x of [-0.75, 0.75]) { b.part(S.metal).box(x, 0.2, 0.16, 0.06, 0.5, 0.06, '#3d4247'); b.box(x, 0.42, -0.18, 0.06, 0.95, 0.06, '#3d4247'); b.box(x, 0.42, 0, 0.06, 0.05, 0.42, '#3d4247'); }
    b.part(S.bark); for (let k = 0; k < 3; k++) b.box(0, 0.47, 0.17 - k * 0.14, 1.8, 0.04, 0.115, WOOD[k]); for (let k = 0; k < 2; k++) b.box(0, 0.68 + k * 0.17, -0.225, 1.8, 0.13, 0.035, WOOD[k + 1]);
  },
  bins: (b) => { b.part(S.metal).cylinder(0, 0.4, 0, 0.2, 0.24, 0.85, 10, '#3f5a48'); b.cylinder(0, 0.85, 0, 0.26, 0.26, 0.06, 10, '#2b3a31'); b.part(S.plain).cylinder(0, 0.885, 0, 0.17, 0.17, 0.01, 8, '#101312'); },
  bollards: (b) => { b.part(S.metal).cylinder(0, 0.4, 0, 0.09, 0.075, 0.95, 8, '#33383d'); b.part(S.plain).cylinder(0, 0.74, 0, 0.082, 0.082, 0.1, 8, '#e4ded0'); b.part(S.metal).cylinder(0, 0.91, 0, 0.1, 0.04, 0.08, 8, '#33383d'); },
  stops: (b) => {
    const G = '#42494f'; b.part(S.metal); for (const x of [-1.5, 1.5]) for (const z of [-0.5, 0.45]) b.box(x, 1.15, z, 0.07, 2.4, 0.07, G);
    b.box(0, 2.42, 0.02, 3.4, 0.1, 1.35, G); b.part(S.glass).box(0, 1.25, -0.52, 2.9, 1.7, 0.03, '#7f98a3'); b.box(-1.52, 1.25, -0.03, 0.03, 1.7, 0.85, '#7f98a3');
    b.part(S.bark).box(-0.2, 0.48, -0.25, 2, 0.05, 0.36, WOOD[0]); b.part(S.metal).box(-1, 0.22, -0.25, 0.06, 0.5, 0.3, G); b.box(0.6, 0.22, -0.25, 0.06, 0.5, 0.3, G);
    b.part(S.plain, 0, 0.9).box(1.53, 1.3, -0.03, 0.12, 1.5, 0.85, '#e8d9b8'); b.part(S.plain).box(1.53, 1.35, -0.03, 0.14, 0.7, 0.6, '#2c7f86');
    b.part(S.metal).box(2.05, 1.3, 0.3, 0.06, 2.9, 0.06, G); b.part(S.plain); b.box(2.05, 2.7, 0.3, 0.06, 0.55, 0.55, '#e2b02e'); b.box(2.05, 2.7, 0.3, 0.075, 0.2, 0.36, '#2f3438');
  },
};
// One piece of fence, 3 metres along +x
export function fence(kind, level) {
  const b = new Kit(), r = random(7);
  if (kind === 'wood') {
    b.part(S.bark); const n = level ? 1 : 2;
    b.box(0, 0.3, 0, 0.13, 1.7, 0.13, WOOD[2]); if (!level) b.box(1.5, 0.28, 0, 0.1, 1.6, 0.1, WOOD[0]);
    for (const y of level ? [0.5, 0.95] : [0.32, 0.65, 0.98]) for (let k = 0; k < n; k++) b.box((3 * (k + 0.5)) / n, y + (r() - 0.5) * 0.05, 0.075, 3 / n + 0.12, 0.1, 0.045, WOOD[(k + Math.round(y * 9)) % 3]);
  } else {
    const at = (s) => (u, y, o = 0) => (s > 0 ? V(u + 1.5, y, 0.24 - y * 0.05 + o) : V(1.5 - u, y, -0.24 + y * 0.05 - o)), rows = level ? 1 : 3, tone = () => hsl(0.09 + r() * 0.03, 0.1 + r() * 0.06, 0.38 + r() * 0.2);
    b.shade = (p) => 0.55 + 0.45 * clamp(p.y / 0.5, 0, 1);
    for (const s of [1, -1]) {
      b.part(S.stone).flat(at(s), -1.52, 1.52, -0.7, 0.88, 0, level ? '#a39885' : '#5d564c');
      if (!level) for (let j = 0; j < rows; j++) for (let u = -1.5 - (j % 2) * 0.2; u < 1.45; ) { const l = Math.min(0.32 + r() * 0.4, 1.5 - u); b.flat(at(s), Math.max(-1.5, u) + 0.02, u + l - 0.02, j * 0.29 + 0.01, j * 0.29 + 0.27, 0.03, tone()); u += l; }
    }
    b.shade = null;
    for (let k = 0, n = level ? 1 : 5; k < n; k++) b.part(S.stone).box((3 * (k + 0.5)) / n, 0.93 + r() * 0.03, 0, 3 / n - (level ? 0 : 0.03), 0.13, 0.52, level ? '#aaa08e' : tone());
  }
  return b.build();
}

/* ---------- On the water ---------- */
export function boat(kind) {
  const b = new Kit(S.paint), W = '#f3f0e8';
  const hull = (l, w, h, colour) => b.loft([{ z: l / 2, y0: -0.35, y1: h, w0: w * 0.32, w1: w * 0.42 }, { z: l * 0.1, y0: -0.45, y1: h, w0: w * 0.36, w1: w * 0.5 }, { z: -l * 0.25, y0: -0.4, y1: h * 1.12, w0: w * 0.24, w1: w * 0.4 }, { z: -l / 2, y0: -0.1, y1: h * 1.35, w0: 0.03, w1: 0.06 }], colour);
  if (kind === 'sail') {
    hull(9, 3, 1, W); b.box(0, 1.25, 0.4, 1.5, 0.5, 3, '#ddd6c6'); b.part(S.metal).cylinder(0, 6.3, -0.7, 0.07, 0.05, 11, 6, '#c9ccd0'); b.box(0, 1.95, 1.4, 0.08, 0.08, 4.2, '#c9ccd0');
    b.part(S.plain); const sail = (f, c) => { for (const s of [1, -1]) b.quad(...(s > 0 ? f : [f[1], f[0], f[3], f[2]]), c); };
    const belly = (y) => 0.55 * Math.sin(clamp((y - 2) / 9.3, 0, 1) * 2.6);
    for (let i = 0; i < 4; i++) { const [p, q] = [2.05 + i * 2.3, 2.05 + (i + 1) * 2.3], back = (y) => -0.65 + 4 * (1 - (y - 2.05) / 9.4) ** 0.8; sail([V(0, p, -0.65), V(belly(p), p, back(p)), V(belly(q), q, back(q)), V(0, q, -0.65)], i % 2 ? '#f6f1e6' : '#efe8d9'); }
    sail([V(0, 1.6, -4.3), V(-0.5, 1.7, -0.3), V(-0.25, 5.5, -0.55), V(0, 9.4, -0.75)], '#e9e2d2');
  } else {
    hull(7.5, 2.7, 0.95, '#27597c'); b.box(0, 1.0, 0.6, 2.3, 0.1, 5, W);
    b.loft([{ z: 1.1, y0: 1, y1: 2.3, w0: 0.95, w1: 0.8 }, { z: -1.2, zt: -0.6, y0: 1, y1: 2.3, w0: 0.85, w1: 0.7 }], W); b.part(S.glass).box(0, 1.85, 0.2, 1.86, 0.45, 1.5, '#33475a'); b.part(S.metal).box(0, 1.2, 3.75, 0.5, 0.9, 0.5, '#2e3338');
  }
  b.part(S.plain, 0, 0.9).box(0, kind === 'sail' ? 11.9 : 2.5, kind === 'sail' ? -0.7 : 0.6, 0.16, 0.18, 0.16, '#fff0cc');
  return b.build();
}
export function buoy() {
  const b = new Kit(S.plain); b.cylinder(0, 0.15, 0, 0.62, 0.7, 0.8, 12, '#c93a24'); b.cylinder(0, 1.0, 0, 0.42, 0.16, 1.0, 10, '#c93a24'); b.cylinder(0, 0.62, 0, 0.5, 0.45, 0.16, 12, '#f0ebdf'); b.part(S.metal).cylinder(0, 1.7, 0, 0.04, 0.04, 0.5, 5, '#3b4046'); b.part(S.plain, 0, 0.95).cylinder(0, 2.0, 0, 0.1, 0.07, 0.18, 8, '#ffcf7a');
  return b.build();
}

/* ---------- Very far trees, a dozen triangles each ---------- */
export function farTree(kind) {
  const b = new Kit(SOFT.leaf);
  const blob = (x, y, z, w, h, colour) => { const c = V(x, y - h * 0.3, z); b.soft = (p) => p.clone().sub(c).normalize(); b.mesh(new THREE.OctahedronGeometry(1, 0), new THREE.Matrix4().makeScale(w, h, w).setPosition(x, y, z), (p) => lin(colour).clone().multiplyScalar(0.62 + 0.38 * clamp((p.y - y) / h + 0.6, 0, 1))); };
  if (kind === 0) { blob(0, 3.0, 0, 2.05, 1.75, '#4f7227'); }
  else if (kind === 1) { b.soft = (p) => V(p.x, 0.6, p.z).normalize(); for (let k = 0; k < 5; k++) { const at = (j) => V(Math.cos((j / 5) * TAU) * 1.55, 0.9, Math.sin((j / 5) * TAU) * 1.55); b.tri(at(k + 1), at(k), V(0, 6.3, 0), '#2f4d25'); } }
  else {
    b.soft = (p) => V(p.x - 0.75, 1, p.z).normalize();
    for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU, d = V(Math.cos(a), 0, Math.sin(a)), s = V(-d.z, 0, d.x), top = V(0.75, 6.5, 0), mid = top.clone().addScaledVector(d, 1.5).add(V(0, 0.25, 0)), tip = top.clone().addScaledVector(d, 2.7).add(V(0, -1.2, 0)); b.tri(top, mid.clone().addScaledVector(s, 0.5), tip, '#5f7a30'); b.tri(top, tip, mid.clone().addScaledVector(s, -0.5), '#54702b'); }
  }
  b.soft = () => V(0, 0, 1); const lean = kind === 2 ? 0.75 : 0, h = [2, 1, 6.4][kind], w = 0.17;
  b.quad(V(-w, -0.3, 0), V(w, -0.3, 0), V(w * 0.7 + lean, h, 0), V(-w * 0.7 + lean, h, 0), kind === 2 ? '#8a7055' : '#5a4433'); b.quad(V(0, -0.3, -w), V(0, -0.3, w), V(lean, h, w * 0.7), V(lean, h, -w * 0.7), kind === 2 ? '#8a7055' : '#5a4433');
  b.soft = null; return b.build();
}

/* ---------- Beach and harbour ---------- */
// An umbrella with two beds and a towel. dye 1 is the colour of its own cloth
export function umbrella(level) {
  const b = new Kit(S.metal), n = level ? 6 : 10, R = 1.35, top = 2.45, rim = 2.0;
  b.cylinder(0, 1.2, 0, 0.025, 0.025, 2.5, level ? 3 : 6, '#d9d6cc');
  for (let k = 0; k < n; k++) {
    const at = (j, r, y) => V(Math.cos((j / n) * TAU) * r, y, Math.sin((j / n) * TAU) * r), plain = k % 2;
    b.part(S.plain, plain ? 0 : 1); const c = plain ? '#f3eee2' : '#ffffff';
    b.tri(at(k + 1, R, rim), at(k, R, rim), V(0, top, 0), c); b.tri(at(k, R, rim), at(k + 1, R, rim), V(0, top - 0.03, 0), plain ? '#a9a498' : '#999999');
    if (!level) b.quad(at(k + 1, R, rim - 0.14), at(k, R, rim - 0.14), at(k, R, rim), at(k + 1, R, rim), c);
  }
  for (const s of [-1, 1]) {
    b.part(S.plain); b.box(s * 0.95, 0.3, 0.1, 0.66, 0.07, 1.3, '#f1ece0'); b.quad(V(s * 0.95 - 0.33, 0.33, -0.5), V(s * 0.95 + 0.33, 0.33, -0.5), V(s * 0.95 + 0.33, 0.8, -1.05), V(s * 0.95 - 0.33, 0.8, -1.05), '#f1ece0');
    b.quad(V(s * 0.95 + 0.33, 0.33, -0.5), V(s * 0.95 - 0.33, 0.33, -0.5), V(s * 0.95 - 0.33, 0.8, -1.05), V(s * 0.95 + 0.33, 0.8, -1.05), '#c9c3b5');
    if (!level) { for (const [x, z] of [[-0.28, -0.4], [0.28, -0.4], [-0.28, 0.65], [0.28, 0.65]]) b.box(s * 0.95 + x, 0.1, z, 0.05, 0.4, 0.05, '#d8d2c4'); b.part(S.plain, 1).box(s * 0.95, 0.345, 0.2, 0.5, 0.03, 0.9, '#ffffff'); }
  }
  return b.build();
}
// 12.2 m long along x, 2.6 m high. dye 2 is its own colour
export function container(level) {
  const b = new Kit(S.metal), X = 6.08, Z = 1.22, H = 2.59, C = '#ffffff', D = '#b9b9b9'; b.part(S.paint, 2);
  b.quad(V(-X, H, Z), V(X, H, Z), V(X, H, -Z), V(-X, H, -Z), '#d6d6d6');
  for (const s of [-1, 1]) {
    const at = (x, y, o) => V(x * s, y, (Z - o) * s), n = level ? 0 : 32;
    if (level) b.quad(at(-X, 0, 0), at(X, 0, 0), at(X, H, 0), at(-X, H, 0), '#dddddd');
    for (let k = 0; k < n; k++) { const x0 = -X + 0.12 + (k * (2 * X - 0.24)) / n, w = (2 * X - 0.24) / n, i = k % 2 ? 0.05 : 0, j = k % 2 ? 0 : 0.05; b.quad(at(x0, 0.16, i), at(x0 + w * 0.7, 0.16, i), at(x0 + w * 0.7, H - 0.12, i), at(x0, H - 0.12, i), k % 2 ? '#d2d2d2' : C); b.quad(at(x0 + w * 0.7, 0.16, i), at(x0 + w, 0.16, j), at(x0 + w, H - 0.12, j), at(x0 + w * 0.7, H - 0.12, i), '#a6a6a6'); }
    if (!level) for (const y of [0.08, H - 0.06]) b.box(0, y, Z * s - 0.03 * s, 2 * X, 0.16, 0.07, D);
    const end = (z, y, o = 0) => V((X + o) * s, y, -z * s); b.quad(end(-Z, 0), end(Z, 0), end(Z, H), end(-Z, H), '#e2e2e2');
    if (!level) { for (const z of [-Z + 0.06, Z - 0.06]) b.box(X * s, H / 2, z, 0.12, H, 0.12, D); if (s > 0) { b.part(S.metal); for (const z of [-0.75, -0.25, 0.25, 0.75]) b.box(X + 0.05, H / 2, z, 0.04, H - 0.3, 0.04, '#c9ccd0'); b.part(S.paint, 2); } }
  }
  return b.build();
}

/* ---------- Under the bridges ---------- */
export function pillar() { const b = new Kit(S.stone); b.shade = (p) => 0.75 + 0.25 * p.y; b.cylinder(0, 0.5, 0, 0.9, 0.9, 1, 12, '#a89f92'); return b.build(); }
export function pillarHead() {
  const b = new Kit(S.stone), at = (s) => (x, y) => V(x * s, y, 0.8 * s), c = '#aaa194';
  for (const s of [-1, 1]) { const p = at(s); b.quad(p(-1.1, -1.5), p(1.1, -1.5), p(4.2, -0.4), p(-4.2, -0.4), c); b.quad(p(-4.2, -0.4), p(4.2, -0.4), p(4.2, 0.05), p(-4.2, 0.05), c);
    b.quad(V(s * 1.1, -1.5, -0.8 * s), V(s * 4.2, -0.4, -0.8 * s), V(s * 4.2, -0.4, 0.8 * s), V(s * 1.1, -1.5, 0.8 * s), '#847b70'); b.quad(V(s * 4.2, -0.4, 0.8 * s), V(s * 4.2, -0.4, -0.8 * s), V(s * 4.2, 0.05, -0.8 * s), V(s * 4.2, 0.05, 0.8 * s), c); }
  b.quad(V(-1.1, -1.5, -0.8), V(1.1, -1.5, -0.8), V(1.1, -1.5, 0.8), V(-1.1, -1.5, 0.8), '#6f675d');
  return b.build();
}
