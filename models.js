// Trees, buildings and the fuel can, built from plain polygons with a colour per face.
import * as THREE from './vendor/three.min.js';
import { SURFACE as S } from './textures.js';
import { wholeCar } from './traffic.js';

export { createTraffic } from './traffic.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const colours = new Map();
const col = (c) => {
  if (c.isColor) return c;
  if (!colours.has(c)) colours.set(c, new THREE.Color(c));
  return colours.get(c);
};

export class Builder {
  pos = []; colour = []; surface = []; m = new THREE.Matrix4(); now = S.plain;

  constructor(surface = S.plain) { this.now = surface; }
  // Everything added after this is made of the given surface.
  on(surface) { this.now = surface; return this; }

  at(x = 0, y = 0, z = 0, ry = 0, scale = 1) {
    this.m.compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V(scale, scale, scale));
    return this;
  }
  tri(a, b, c, colour) {
    const C = col(typeof colour === 'function' ? colour(a.clone().add(b).add(c).divideScalar(3)) : colour);
    for (const p of [a, b, c]) {
      const q = p.clone().applyMatrix4(this.m);
      this.pos.push(q.x, q.y, q.z);
      this.colour.push(C.r, C.g, C.b);
      this.surface.push(this.now);
    }
  }
  // Flat polygon. With a centre point it always faces away from that point.
  face(points, colour, centre) {
    let p = points;
    if (centre) {
      const n = new THREE.Vector3();
      for (let i = 1; i < p.length - 1; i++) n.add(p[i].clone().sub(p[0]).cross(p[i + 1].clone().sub(p[0])));
      const mid = p.reduce((s, q) => s.add(q), V(0, 0, 0)).divideScalar(p.length);
      if (n.dot(mid.sub(centre)) < 0) p = [...p].reverse();
    }
    for (let i = 1; i < p.length - 1; i++) this.tri(p[0], p[i], p[i + 1], colour);
  }
  ground(x0, x1, z0, z1, y, colour) {
    this.face([V(x0, y, z0), V(x1, y, z0), V(x1, y, z1), V(x0, y, z1)], colour, V((x0 + x1) / 2, y - 1, (z0 + z1) / 2));
  }
  box(x, y, z, w, h, l, colour) {
    return this.loft([
      { z: z + l / 2, x, y0: y - h / 2, y1: y + h / 2, w0: w / 2, w1: w / 2 },
      { z: z - l / 2, x, y0: y - h / 2, y1: y + h / 2, w0: w / 2, w1: w / 2 },
    ], colour);
  }
  // Cross sections from back to front, joined into one body.
  loft(sections, colour) {
    const ring = sections.map(({ z, x = 0, y0, y1, w0, w1, zt = z }) =>
      [V(x - w0, y0, z), V(x + w0, y0, z), V(x + w1, y1, zt), V(x - w1, y1, zt)]);
    const middle = (r) => r.reduce((s, q) => s.add(q), V(0, 0, 0)).divideScalar(4);
    const tops = [], left = [], right = [];
    for (let i = 0; i < ring.length - 1; i++) {
      const [a, b] = [ring[i], ring[i + 1]];
      const c = middle(a).add(middle(b)).multiplyScalar(0.5);
      this.face([a[0], a[1], b[1], b[0]], colour, c);
      tops.push([a[3], a[2], b[2], b[3]]);
      left.push([a[0], b[0], b[3], a[3]]);
      right.push([a[1], b[1], b[2], a[2]]);
      for (const f of [tops[i], left[i], right[i]]) this.face(f, colour, c);
    }
    const [f, l] = [ring[0], ring[ring.length - 1]];
    this.face(f, colour, middle(f).setZ(f[0].z - 1));
    this.face(l, colour, middle(l).setZ(l[0].z + 1));
    return { tops, left, right, back: f, front: l, centre: middle(f).add(middle(l)).multiplyScalar(0.5) };
  }
  // A smaller patch lying on a four sided face: windows, stripes, lights.
  patch(quad, u0, u1, v0, v1, colour, centre, lift = 0.012) {
    const at = (u, v) => quad[0].clone().lerp(quad[1], u).lerp(quad[3].clone().lerp(quad[2], u), v);
    const n = quad[1].clone().sub(quad[0]).cross(quad[3].clone().sub(quad[0])).normalize();
    if (n.dot(at(0.5, 0.5).sub(centre)) < 0) n.negate();
    this.face([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)].map((p) => p.addScaledVector(n, lift)), colour, centre);
  }
  mesh(geometry, matrix, colour) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = g.attributes.position;
    const get = (i) => V(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(matrix);
    for (let i = 0; i < p.count; i += 3) this.tri(get(i), get(i + 1), get(i + 2), colour);
  }
  cylinder(x, y, z, r0, r1, h, sides, colour, axis = 'y') {
    const e = new THREE.Euler(axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? Math.PI / 2 : 0);
    const m = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(e), V(1, 1, 1));
    this.mesh(new THREE.CylinderGeometry(r1, r0, h, sides), m, colour);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3));
    g.setAttribute('surface', new THREE.Float32BufferAttribute(this.surface, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/* ---------- Vehicles. Front points to negative z. The cars are made in traffic.js. ---------- */

function fuelCan() {
  const b = new Builder(S.paint), G = '#18b85c', c = V(0, 1, 0);
  const can = b.box(0, 1.0, 0, 1.25, 1.5, 0.6, G);
  b.box(0, 1.92, 0, 0.8, 0.12, 0.24, '#0f8f45');
  for (const x of [-0.34, 0.34]) b.box(x, 1.8, 0, 0.12, 0.2, 0.24, '#0f8f45');
  b.box(0.46, 1.84, 0, 0.24, 0.2, 0.24, '#ffd23c');
  // Drop shape on both sides and a light top so it reads from above
  b.on(S.plain);
  for (const q of [can.back, can.front]) {
    const z = q[0].z + Math.sign(q[0].z) * 0.02;
    b.face([V(0, 1.55, z), V(0.32, 0.95, z), V(0.22, 0.62, z), V(-0.22, 0.62, z), V(-0.32, 0.95, z)], '#ffffff', c);
  }
  return b.build();
}

// Every car as one plain mesh. createTraffic draws the same cars with more detail near by and less far away.
export function vehicleGeometries() {
  return {
    player: wholeCar('sport', '#c8140c'),
    sedan: [wholeCar('sedan', '#c3c6c8', 1), wholeCar('suv', '#4a5058', 1), wholeCar('sedan', '#1c2f52', 1), wholeCar('suv', '#e9eae8', 1)],
    coupe: [wholeCar('hatch', '#8e1418', 1), wholeCar('coupe', '#24364a', 1), wholeCar('hatch', '#d8d2c4', 1)],
    muscle: [wholeCar('sport', '#d9a514', 1)],
    truck: [wholeCar('truck', '#1f4f78', 1)],
    fuel: [fuelCan()],
  };
}

/* ---------- Scenery. Each model stands on y = 0 and is drawn many times. ---------- */

function blob(b, r, x, y, z, s, flat, detail, hue, light, sat = 0.5) {
  const shape = new THREE.IcosahedronGeometry(1, detail), p = shape.attributes.position, moved = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => n.toFixed(2)).join();
    if (!moved.has(key)) moved.set(key, 0.88 + r() * 0.24);
    const k = moved.get(key);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  const m = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion(), V(s, s * flat, s));
  // Darker underneath, lighter and warmer on top
  b.on(S.foliage).mesh(shape, m, (q) => { const t = Math.max(-1, Math.min(1, (q.y - y) / (s * flat))); return new THREE.Color().setHSL(hue - t * 0.014, sat + 0.16, light - 0.035 + t * 0.06); });
}
// level 0 is close by, 1 further off, 2 far away
export function roundTree(r, level, hue) {
  const b = new Builder();
  b.on(S.bark).cylinder(0, 0.95, 0, 0.26, 0.15, 2.2, level ? 4 : 7, '#6d4a30');
  if (level === 2) blob(b, r, 0, 2.9, 0, 1.85, 0.92, 0, hue, 0.235);
  else if (level === 1) { blob(b, r, 0, 3.05, 0, 1.6, 0.9, 1, hue, 0.24); blob(b, r, 0.8, 2.35, 0.3, 1.05, 0.85, 0, hue, 0.21); }
  else for (const [x, y, z, s] of [[0, 3.15, 0, 1.5], [0.95, 2.45, 0.35, 1.05], [-0.85, 2.55, -0.45, 1.1], [-0.2, 2.35, 0.95, 0.95], [0.25, 2.6, -1.0, 0.95]]) blob(b, r, x, y, z, s, 0.88, 1, hue + (r() - 0.5) * 0.015, 0.235 + r() * 0.02);
  return b.build();
}
export function pineTree(r, level) {
  const b = new Builder(), sides = [9, 7, 5][level], tiers = [5, 4, 2][level];
  b.on(S.bark).cylinder(0, 0.7, 0, 0.22, 0.14, 1.6, level ? 4 : 6, '#5c4230');
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers, y = 1 + t * 4.6, w = 1.6 * (1 - t * 0.78), h = (4.6 / tiers) * 1.75, turn = r() * 6;
    const ring = Array.from({ length: sides }, (_, k) => { const a = turn + (k / sides) * Math.PI * 2, q = w * (0.88 + r() * 0.24); return V(Math.cos(a) * q, y - r() * 0.12, Math.sin(a) * q); });
    const tip = V(0, y + h, 0), low = V(0, y + h * 0.25, 0);
    b.on(S.foliage);
    ring.forEach((p, k) => {
      const q = ring[(k + 1) % sides], c = V(0, y + h * 0.3, 0);
      b.face([p, q, tip], new THREE.Color().setHSL(0.30 + r() * 0.02, 0.52, 0.135 + t * 0.06 + r() * 0.02), c);
      if (level < 2) b.face([p, q, low], new THREE.Color().setHSL(0.31, 0.4, 0.075), V(0, y + h, 0));
    });
  }
  return b.build();
}
export function palmTree(r, level) {
  const b = new Builder(), parts = level ? 3 : 7, H = 6.4;
  const spine = (t) => V(0.75 * t * t, H * t, 0);
  b.on(S.bark);
  for (let i = 0; i < parts; i++) {
    const [p, q] = [spine(i / parts), spine((i + 1) / parts)], w = (t) => 0.2 - 0.08 * t, n = level ? 4 : 7;
    for (let k = 0; k < n; k++) {
      const at = (c, a, s) => V(c.x + Math.cos(a) * s, c.y, c.z + Math.sin(a) * s), a = (k / n) * 6.2832, d = ((k + 1) / n) * 6.2832;
      const flare = level ? 1 : 1.18;
      b.face([at(p, a, w(i / parts)), at(p, d, w(i / parts)), at(q, d, w((i + 1) / parts) * flare), at(q, a, w((i + 1) / parts) * flare)], i % 2 ? '#8b6f52' : '#9a7d5d', p.clone().lerp(q, 0.5));
    }
  }
  const top = spine(1), fronds = [13, 9, 6][level];
  b.on(S.foliage);
  for (let k = 0; k < fronds; k++) {
    const a = (k / fronds) * 6.2832 + r() * 0.3, long = 2.5 + r() * 0.7, lift = 0.35 + r() * 0.8, dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x), steps = level ? 2 : 4;
    const mid = (t) => top.clone().addScaledVector(dir, long * t).add(V(0, lift * Math.sin(t * 2.4) * 1.1 - 1.9 * t * t, 0)), w = (t) => 0.36 * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) + 0.03;
    for (let i = 0; i < steps; i++) for (const s of [-1, 1]) {
      const [t, u] = [i / steps, (i + 1) / steps], [p, q] = [mid(t), mid(u)], e = (c, x) => c.clone().addScaledVector(side, s * x).add(V(0, -x * 0.55, 0));
      const shade = new THREE.Color().setHSL(0.235 + r() * 0.03, 0.5, 0.2 + r() * 0.05), f = [p, q, e(q, w(u)), e(p, w(t))];
      b.face(f, shade, V(top.x, -40, top.z)); // upper side
      b.face(f, shade.clone().multiplyScalar(0.55), V(top.x, 60, top.z)); // underside
    }
  }
  if (!level) for (let k = 0; k < 4; k++) blob(b, r, top.x + Math.cos(k * 1.6) * 0.2, top.y - 0.16, Math.sin(k * 1.6) * 0.2, 0.15, 1, 0, 0.09, 0.22);
  return b.build();
}
export function rock(r, tone) {
  const b = new Builder(S.stone), g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, moved = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => n.toFixed(2)).join();
    if (!moved.has(key)) moved.set(key, 0.72 + r() * 0.42);
    const k = moved.get(key);
    p.setXYZ(i, p.getX(i) * k * 1.15, Math.max(-0.4, p.getY(i) * k * 0.8), p.getZ(i) * k);
  }
  b.mesh(g, new THREE.Matrix4(), (q) => new THREE.Color(tone).multiplyScalar(0.86 + 0.16 * q.y + r() * 0.06));
  return b.build();
}
export function lamp() {
  const b = new Builder(S.metal), G = '#3b4046';
  b.cylinder(0, 0.35, 0, 0.13, 0.1, 0.7, 7, G);
  b.cylinder(0, 3.4, 0, 0.075, 0.055, 6.2, 6, G);
  b.box(0, 6.5, 0.75, 0.09, 0.09, 1.6, G);
  b.box(0, 6.45, 1.55, 0.3, 0.1, 0.66, G);
  b.on(S.plain).box(0, 6.38, 1.55, 0.22, 0.05, 0.54, '#fff0cc');
  return b.build();
}
export function sign() {
  const b = new Builder();
  b.on(S.metal).cylinder(0, 1.4, 0, 0.06, 0.06, 2.8, 6, '#a9adb3');
  b.on(S.plain).cylinder(0, 3.1, 0, 0.74, 0.74, 0.07, 24, '#e9e4d6', 'z');
  b.cylinder(0, 3.1, 0.03, 0.66, 0.66, 0.07, 24, '#4b2a9b', 'z');
  const f = 0.085, back = V(0, 3.1, -1);
  b.face([V(-0.09, 2.64, f), V(0.04, 2.64, f), V(0.07, 3.2, f), V(0, 3.2, f)], '#ffffff', back);
  for (const [x, y, k] of [[-0.46, 3.06, 0.2], [0.5, 3.06, 0.2], [-0.4, 3.38, 0.1], [0.45, 3.38, 0.1], [-0.13, 3.57, 0], [0.24, 3.57, 0]]) {
    const m = V(x * 0.5 + 0.02, 3.2 + (y - 3.2) * 0.5 + k * 0.7, f);
    b.face([V(0.03, 3.17, f), m, V(x, y, f)], '#ffffff', back); b.face([V(0.03, 3.25, f), m, V(x, y, f)], '#ffffff', back);
  }
  return b.build();
}
function hip(b, cx, cz, w, l, y, h, roof, over = 0.45) {
  const [a, c] = [w / 2 + over, l / 2 + over], base = [V(cx - a, y, cz + c), V(cx + a, y, cz + c), V(cx + a, y, cz - c), V(cx - a, y, cz - c)];
  const wide = a > c, ridge = Math.max(0.3, Math.abs(a - c) + 0.2), mid = V(cx, y + 0.2, cz);
  const [t0, t1] = wide ? [V(cx - ridge, y + h, cz), V(cx + ridge, y + h, cz)] : [V(cx, y + h, cz + ridge), V(cx, y + h, cz - ridge)];
  b.on(S.roof);
  if (wide) { b.face([base[0], base[1], t1, t0], roof, mid); b.face([base[1], base[2], t1], roof, mid); b.face([base[2], base[3], t0, t1], roof, mid); b.face([base[3], base[0], t0], roof, mid); }
  else { b.face([base[0], base[1], t0], roof, mid); b.face([base[1], base[2], t1, t0], roof, mid); b.face([base[2], base[3], t1], roof, mid); b.face([base[3], base[0], t0, t1], roof, mid); }
  b.on(S.plaster).face(base, '#b59f7c', mid);
}
const PANE = '#2c4053', FRAME = '#efe9dc';
function windowOn(b, quad, u0, u1, v0, v1, mid, trim = 0.012) {
  b.on(S.plain).patch(quad, u0 - trim, u1 + trim, v0 - trim, v1 + trim, FRAME, mid, 0.03);
  b.on(S.glass).patch(quad, u0, u1, v0, v1, PANE, mid, 0.055);
}
function home(style) {
  const b = new Builder(), wall = ['#efd9b0', '#f1e6d2', '#e2b99a'][style], roof = ['#c4552e', '#b54a2a', '#c9633a'][style];
  const main = b.on(S.plaster).box(-1.2, 1.55, -0.4, 7.2, 3.5, 8.6, wall), mid = V(-1.2, 1.6, -0.4);
  hip(b, -1.2, -0.4, 7.2, 8.6, 3.3, 2.5, roof);
  const wing = b.on(S.plaster).box(3.5, 1.3, -1.2, 2.8, 3.0, 5, wall), mid2 = V(3.5, 1.3, -1.2);
  hip(b, 3.5, -1.2, 2.8, 5, 2.8, 1.5, roof);
  b.on(S.stone).box(-2.6, 5.1, -1.6, 0.8, 1.9, 0.8, '#a9745a');
  b.on(S.stone).box(-1.2, 0.02, 4.4, 2.6, 0.3, 1.2, '#b8ab98');
  windowOn(b, main.back, 0.08, 0.3, 0.42, 0.74, mid); windowOn(b, main.back, 0.7, 0.92, 0.42, 0.74, mid);
  b.on(S.plain).patch(main.back, 0.42, 0.58, 0.08, 0.72, style === 1 ? '#3f6d78' : '#7a4127', mid, 0.04);
  windowOn(b, wing.back, 0.2, 0.8, 0.42, 0.76, mid2);
  for (const q of [main.left[0], main.right[0], main.front]) { windowOn(b, q, 0.14, 0.32, 0.42, 0.74, mid); windowOn(b, q, 0.62, 0.82, 0.42, 0.74, mid); }
  return b.build();
}
export function building(spec, index) {
  if (spec.houses) return home(index % 3);
  const { w, d, floors } = spec, b = new Builder(), H = floors * 3.2 + 0.9, mid = V(0, H / 2, 0), blockish = floors > 3;
  const wall = ['#d9a441', '#c9694b', '#e8d3ad', '#c7b7a0', '#d98f6a'][index % 5], trim = '#f2e8d6';
  const body = b.on(S.plaster).box(0, H / 2 - 0.3, 0, w, H + 0.6, d, wall), v = (m) => (m + 0.6) / (H + 0.6);
  const faces = [[body.back, w, true], [body.front, w, false], [body.left[0], d, false], [body.right[0], d, false]];
  for (const [q, wide, front] of faces) {
    const n = Math.max(2, Math.round(wide / 3.1));
    for (let f = front ? 1 : 0; f < floors; f++) for (let i = 0; i < n; i++) {
      const c = (i + 0.5) / n, half = (0.62 / wide) * (blockish ? 1.15 : 1);
      windowOn(b, q, c - half, c + half, v(f * 3.2 + 1.35), v(f * 3.2 + 2.95), mid, 0.008);
    }
    if (front) { // shop front with an awning
      b.on(S.plain).patch(q, 0.04, 0.96, v(0.1), v(3.15), '#3a3f45', mid, 0.03);
      for (let i = 0; i < n; i++) b.on(S.glass).patch(q, 0.06 + (0.88 * i) / n + 0.006, 0.06 + (0.88 * (i + 1)) / n - 0.006, v(0.45), v(2.75), '#4a5c66', mid, 0.06);
    }
  }
  const shades = ['#c33b2e', '#2d7f86', '#e6b13d'][index % 3], n = Math.round(w / 1.1), z = d / 2;
  for (let i = 0; i < n; i++) {
    const [x0, x1] = [-w * 0.46 + (w * 0.92 * i) / n, -w * 0.46 + (w * 0.92 * (i + 1)) / n], q = [V(x0, 2.55, z + 1.5), V(x1, 2.55, z + 1.5), V(x1, 3.2, z + 0.05), V(x0, 3.2, z + 0.05)];
    b.on(S.plain).face(q, i % 2 ? trim : shades, V(0, -50, z)); b.face(q, i % 2 ? '#9a9080' : '#5b2a24', V(0, 80, z));
  }
  for (let f = 1; f < floors; f += blockish ? 1 : 2) b.on(S.stone).box(0, f * 3.2 + 0.55, 0, w + 0.24, 0.16, d + 0.24, trim);
  if (blockish) {
    for (let f = 1; f < floors; f++) for (const x of [-w * 0.25, w * 0.25]) {
      b.on(S.stone).box(x, f * 3.2 + 0.62, z + 0.6, 3.1, 0.14, 1.2, trim);
      b.on(S.metal).box(x, f * 3.2 + 1.2, z + 1.17, 3.1, 0.08, 0.06, '#4a5058'); b.box(x, f * 3.2 + 0.92, z + 1.17, 3.1, 0.05, 0.04, '#4a5058');
    }
    b.on(S.stone).box(0, H + 0.2, 0, w + 0.5, 0.45, d + 0.5, trim);
    b.on(S.plaster).box(-w * 0.2, H + 1.4, -d * 0.15, 4, 2.4, 4, '#b8ab98');
    b.on(S.metal).cylinder(w * 0.25, H + 1.5, -d * 0.2, 1.05, 1.05, 2, 10, '#8c9298');
  } else hip(b, 0, 0, w, d, H - 0.02, 2.4, '#bd5630', 0.6);
  return b.build();
}
