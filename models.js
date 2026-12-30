// Everything on screen is built here from plain polygons with a colour per face.
import * as THREE from './vendor/three.min.js';
import { SURFACE as S } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const colours = new Map();
const col = (c) => {
  if (c.isColor) return c;
  if (!colours.has(c)) colours.set(c, new THREE.Color(c));
  return colours.get(c);
};

class Builder {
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

/* ---------- Vehicles. Front points to negative z. ---------- */

const GLASS = '#27343f', TYRE = '#1b1b1e', HUB = '#8d9096', DARK = '#202126';
const RED_LIGHT = '#ff3b1f', AMBER = '#ffb02e';

function wheels(b, x, zBack, zFront, r = 0.37) {
  for (const z of [zBack, zFront]) for (const side of [-1, 1]) {
    b.on(S.rubber).cylinder(side * x, r, z, r, r, 0.3, 12, TYRE, 'x');
    b.on(S.metal).cylinder(side * (x + 0.03), r, z, r * 0.55, r * 0.55, 0.28, 8, HUB, 'x');
  }
}

function cabin(b, { back, front, roofBack, roofFront, y0, y1, w0, w1, paint, glass = GLASS }) {
  const c = b.on(S.paint).loft([
    { z: back, zt: roofBack, y0, y1, w0, w1 },
    { z: front, zt: roofFront, y0, y1, w0, w1 },
  ], paint);
  // The end faces lean, so point them out by hand from the middle.
  const mid = V(0, (y0 + y1) / 2, (back + front) / 2);
  b.face(c.back, paint, mid);
  b.face(c.front, paint, mid);
  b.on(S.glass);
  b.patch(c.back, 0.09, 0.91, 0.12, 0.86, glass, mid);
  b.patch(c.front, 0.07, 0.93, 0.08, 0.9, glass, mid);
  for (const s of [c.left[0], c.right[0]]) {
    b.patch(s, 0.1, 0.5, 0.16, 0.86, glass, mid);
    b.patch(s, 0.54, 0.9, 0.16, 0.86, glass, mid);
  }
  b.on(S.paint);
  return { ...c, mid };
}

function playerCar() {
  const b = new Builder(S.paint), P = '#e3241c', DEEP = '#b51612';
  const body = b.loft([
    { z: 2.3, y0: 0.42, y1: 0.9, w0: 0.95, w1: 0.95 },
    { z: 1.3, y0: 0.24, y1: 0.98, w0: 1.06, w1: 1.0 },
    { z: -0.6, y0: 0.24, y1: 0.86, w0: 1.02, w1: 0.95 },
    { z: -1.9, y0: 0.26, y1: 0.68, w0: 1.0, w1: 0.88 },
    { z: -2.32, y0: 0.32, y1: 0.54, w0: 0.88, w1: 0.76 },
  ], P);
  const c = V(0, 0.5, 0);
  b.patch(body.tops[2], 0.16, 0.2, 0.05, 0.95, DEEP, c);
  b.patch(body.tops[2], 0.8, 0.84, 0.05, 0.95, DEEP, c);
  b.on(S.plain);
  for (const s of [body.left[0], body.right[0], body.left[1], body.right[1]]) b.patch(s, 0, 1, 0.08, 0.2, DARK, c);
  b.on(S.paint);
  for (const s of [body.left[1], body.right[1]]) for (const v of [0.4, 0.52, 0.64]) b.patch(s, 0.04, 0.34, v, v + 0.06, DEEP, c);

  const top = cabin(b, { back: 1.75, front: -0.95, roofBack: 0.55, roofFront: -0.15, y0: 0.86, y1: 1.34, w0: 0.9, w1: 0.68, paint: P });
  // Rear window louvres
  b.on(S.plain);
  b.patch(top.back, 0.13, 0.87, 0.04, 0.94, '#0c0c0f', top.mid, 0.02);
  for (let i = 0; i < 5; i++) b.patch(top.back, 0.13, 0.87, 0.07 + i * 0.175, 0.17 + i * 0.175, '#34353b', top.mid, 0.06);

  // Spoiler
  b.on(S.paint);
  b.box(0, 1.2, 2.14, 2.12, 0.08, 0.42, P);
  b.box(0, 1.245, 2.32, 2.12, 0.05, 0.07, DEEP);
  for (const x of [-0.92, 0.92]) b.box(x, 1.03, 2.12, 0.09, 0.32, 0.34, P);
  // Back end
  b.on(S.plain);
  b.box(0, 0.7, 2.31, 1.76, 0.24, 0.06, '#17171a');
  for (const s of [-1, 1]) {
    b.box(s * 0.62, 0.7, 2.35, 0.46, 0.16, 0.04, RED_LIGHT);
    b.box(s * 0.3, 0.7, 2.35, 0.14, 0.16, 0.04, AMBER);
    b.on(S.metal).cylinder(s * 0.45, 0.36, 2.34, 0.08, 0.08, 0.2, 8, '#6d7076', 'z');
    b.on(S.paint).box(s * 1.06, 0.98, -0.62, 0.26, 0.15, 0.2, P);
    b.on(S.plain).box(s * 0.6, 0.56, -2.2, 0.36, 0.08, 0.1, '#ffe9b0');
  }
  b.box(0, 0.44, 2.28, 1.8, 0.2, 0.12, DARK);
  wheels(b, 0.96, 1.42, -1.42, 0.38);
  return b.build();
}

function sedan(P, { hatch = false } = {}) {
  const b = new Builder(S.paint);
  b.loft([
    { z: 2.35, y0: 0.4, y1: 0.95, w0: 0.96, w1: 0.92 },
    { z: 1.2, y0: 0.26, y1: 1.0, w0: 1.04, w1: 0.97 },
    { z: -1.0, y0: 0.26, y1: 0.98, w0: 1.04, w1: 0.96 },
    { z: -2.35, y0: 0.38, y1: 0.86, w0: 0.97, w1: 0.9 },
  ], P);
  cabin(b, { back: hatch ? 2.2 : 1.5, front: -1.15, roofBack: hatch ? 1.7 : 0.95, roofFront: -0.4, y0: 0.97, y1: 1.56, w0: 0.92, w1: 0.74, paint: P });
  b.on(S.metal);
  for (const z of [2.38, -2.38]) b.box(0, 0.5, z, 2.0, 0.16, 0.16, '#c9ccd0');
  for (const s of [-1, 1]) {
    b.on(S.plain).box(s * 0.72, 0.76, 2.36, 0.4, 0.17, 0.05, RED_LIGHT);
    b.box(s * 0.66, 0.7, -2.36, 0.36, 0.18, 0.05, '#fff3cf');
    b.on(S.paint).box(s * 1.06, 1.08, -0.75, 0.2, 0.14, 0.14, P);
  }
  b.on(S.plain).box(0, 0.74, 2.37, 0.52, 0.16, 0.04, '#eeeeea');
  wheels(b, 0.95, 1.45, -1.45);
  return b.build();
}

function coupe(P, stripe) {
  const b = new Builder(S.paint), c = V(0, 0.5, 0);
  const body = b.loft([
    { z: 2.2, y0: 0.4, y1: 0.98, w0: 0.92, w1: 0.86 },
    { z: 1.3, y0: 0.25, y1: 1.0, w0: 1.02, w1: 0.95 },
    { z: -0.8, y0: 0.25, y1: 0.93, w0: 0.99, w1: 0.92 },
    { z: -2.2, y0: 0.34, y1: 0.74, w0: 0.92, w1: 0.82 },
  ], P);
  const top = cabin(b, { back: 1.75, front: -0.95, roofBack: 0.75, roofFront: -0.2, y0: 0.94, y1: 1.42, w0: 0.87, w1: 0.68, paint: P });
  if (stripe) {
    for (const t of body.tops) b.patch(t, 0.36, 0.64, 0, 1, stripe, c, 0.014);
    b.patch(top.tops[0], 0.32, 0.68, 0, 1, stripe, top.mid, 0.014);
    b.patch(body.back, 0.38, 0.62, 0.1, 1, stripe, c, 0.014);
  }
  b.box(0, 1.06, 2.1, 1.7, 0.06, 0.26, P);
  b.on(S.plain).box(0, 0.45, 2.2, 1.74, 0.16, 0.1, DARK);
  for (const s of [-1, 1]) {
    b.on(S.plain).box(s * 0.62, 0.76, 2.21, 0.4, 0.15, 0.05, RED_LIGHT);
    b.box(s * 0.6, 0.6, -2.18, 0.34, 0.14, 0.06, '#fff3cf');
    b.on(S.paint).box(s * 1.0, 1.02, -0.6, 0.2, 0.13, 0.15, P);
  }
  wheels(b, 0.92, 1.36, -1.36);
  return b.build();
}

function truck() {
  const b = new Builder(S.paint), W = '#f3efe4', T = '#2f9c95';
  const cargo = b.box(0, 1.85, 1.0, 2.24, 2.2, 5.2, W);
  const c = V(0, 1.85, 1.0);
  b.patch(cargo.back, 0.05, 0.485, 0.05, 0.95, '#dcd6c6', c);
  b.patch(cargo.back, 0.515, 0.95, 0.05, 0.95, '#dcd6c6', c);
  for (const s of [cargo.left[0], cargo.right[0]]) b.patch(s, 0, 1, 0.2, 0.42, T, c);
  b.patch(cargo.tops[0], 0.05, 0.95, 0.03, 0.97, '#fffcf3', c);
  b.on(S.metal).box(0, 0.62, 0.2, 1.7, 0.3, 7.0, DARK);
  b.on(S.paint).loft([
    { z: -1.75, y0: 0.45, y1: 2.2, w0: 1.06, w1: 0.95 },
    { z: -3.65, zt: -3.05, y0: 0.45, y1: 2.2, w0: 1.06, w1: 0.95 },
  ], T);
  b.on(S.metal).box(0, 0.6, 3.62, 2.1, 0.18, 0.12, '#c9ccd0');
  b.on(S.plain);
  for (const s of [-1, 1]) b.box(s * 0.85, 0.62, 3.7, 0.3, 0.14, 0.04, RED_LIGHT);
  wheels(b, 1.0, 2.3, -2.5, 0.48);
  return b.build();
}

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

export function vehicleGeometries() {
  return {
    player: playerCar(),
    sedan: [sedan('#f0a11d'), sedan('#e9e4d6'), sedan('#7fb8d6', { hatch: true })],
    coupe: [coupe('#f4dc14'), coupe('#f4dc14'), coupe('#ff7f32')],
    muscle: [coupe('#2456d8', '#ffffff')],
    truck: [truck()],
    fuel: [fuelCan()],
  };
}

/* ---------- Scenery. One chunk is one mesh, 60 m long. ---------- */

export const CHUNK = 60;
const ROAD = '#6f6763', LINE = '#fbf6ea', STONE = '#d8cbb8';

function tree(b, r, x, z, size, detail) {
  b.at(x, 0, z, r() * 6.28, size);
  b.on(S.bark).cylinder(0, 0.9, 0, 0.26, 0.17, 1.8, 5, '#8a5530');
  const hue = 0.245 + r() * 0.05, light = 0.29 + r() * 0.06;
  const blobs = detail ? [[0, 2.9, 0, 1.55], [0.85, 2.35, 0.35, 1.05], [-0.75, 2.45, -0.45, 1.1]] : [[0, 2.7, 0, 1.75]];
  const shape = new THREE.IcosahedronGeometry(1, 1);
  const p = shape.attributes.position, moved = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => n.toFixed(2)).join();
    if (!moved.has(key)) moved.set(key, 0.9 + r() * 0.2);
    const k = moved.get(key);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  b.on(S.foliage);
  for (const [bx, by, bz, s] of blobs) {
    const m = new THREE.Matrix4().compose(V(bx, by, bz), new THREE.Quaternion(), V(s, s * 0.9, s));
    b.mesh(shape, m, (q) => new THREE.Color().setHSL(hue, 0.62, light + (q.y - 2.6) * 0.035));
  }
}

function house(b, r, x, z, ry) {
  b.at(x, 0, z, ry);
  const wall = ['#f3dfb8', '#f6e7cb', '#ecd2a6'][Math.floor(r() * 3)];
  const roof = ['#f2622b', '#e9552a', '#f5722f'][Math.floor(r() * 3)];
  const hip = (cx, cz, w, l, y, h) => {
    const [a, c] = [w / 2 + 0.45, l / 2 + 0.45];
    const base = [V(cx - a, y, cz + c), V(cx + a, y, cz + c), V(cx + a, y, cz - c), V(cx - a, y, cz - c)];
    const ridge = Math.max(0.3, c - a * 0.85);
    const [t0, t1] = [V(cx, y + h, cz + ridge), V(cx, y + h, cz - ridge)];
    const mid = V(cx, y + 0.2, cz);
    b.on(S.roof);
    b.face([base[0], base[1], t0], roof, mid);
    b.face([base[1], base[2], t1, t0], roof, mid);
    b.face([base[2], base[3], t1], roof, mid);
    b.face([base[3], base[0], t0, t1], roof, mid);
    b.on(S.plaster).face(base, '#c9b48e', mid);
  };
  const main = b.on(S.plaster).box(0, 1.6, 0, 7, 3.2, 9, wall);
  hip(0, 0, 7, 9, 3.2, 2.7);
  b.box(4.1, 1.35, 1.6, 3, 2.7, 4.2, wall);
  hip(4.1, 1.6, 3, 4.2, 2.7, 1.7);
  b.on(S.stone).box(-1.7, 5.2, -1.4, 0.75, 1.7, 0.75, '#c98f63');
  const c = V(0, 1.6, 0);
  b.on(S.glass);
  b.patch(main.back, 0.14, 0.38, 0.38, 0.74, '#3d5f80', c, 0.03);
  b.patch(main.back, 0.6, 0.84, 0.38, 0.74, '#3d5f80', c, 0.03);
  b.on(S.plain).patch(main.right[0], 0.62, 0.74, 0.0, 0.62, '#9a4f2b', c, 0.03);
  b.on(S.glass).patch(main.right[0], 0.8, 0.93, 0.38, 0.74, '#3d5f80', c, 0.03);
  for (const s of [0.3, 1.2, 2.2]) {
    b.face([V(5.62, 0.9 + 0, s), V(5.62, 0.9, s + 0.6), V(5.62, 1.8, s + 0.6), V(5.62, 1.8, s)], '#3d5f80', c);
  }
}

function palmSign(b, x, z) {
  b.at(x, 0, z, -0.12);
  b.on(S.metal).cylinder(0, 1.6, 0, 0.07, 0.07, 3.2, 6, '#b9b6c4');
  b.on(S.plain).cylinder(0, 3.9, 0, 1.08, 1.08, 0.12, 20, '#c9b7f2', 'z');
  b.cylinder(0, 3.9, 0.05, 0.96, 0.96, 0.12, 20, '#5b1fb0', 'z');
  const white = '#ffffff', f = 0.125, back = V(0, 3.9, -1);
  b.face([V(-0.12, 3.22, f), V(0.06, 3.22, f), V(0.1, 4.05, f), V(0.0, 4.05, f)], white, back);
  for (const [tx, ty, bend] of [[-0.68, 3.86, 0.3], [0.74, 3.86, 0.3], [-0.6, 4.3, 0.16], [0.66, 4.3, 0.16], [-0.2, 4.6, 0.0], [0.34, 4.6, 0.0]]) {
    const mid = V(tx * 0.5 + 0.03, 4.05 + (ty - 4.05) * 0.5 + bend * 0.7, f);
    b.face([V(0.05, 4.0, f), mid, V(tx, ty, f)], white, back);
    b.face([V(0.05, 4.12, f), mid, V(tx, ty, f)], white, back);
  }
}

export function chunkGeometry(r, index) {
  const b = new Builder(), L = CHUNK;
  // Local z runs from 0 back to minus L.
  b.at().on(S.grass);
  b.ground(-190, -6.4, 0, -L, -0.02, '#8bc926');
  b.ground(6.0, 190, 0, -L, -0.02, '#8ecc28');
  for (let i = 0; i < 16; i++) {
    const side = r() < 0.5 ? -1 : 1, x = side * (12 + r() * 90), z = -r() * (L - 14) - 2, w = 4 + r() * 9;
    b.ground(x - w, x + w, z, z - 4 - r() * 8, 0.0, r() < 0.5 ? '#82c022' : '#97d333');
  }

  b.on(S.asphalt).ground(-6.4, 6.0, 0, -L, 0.01, ROAD);
  b.on(S.plain);
  for (const x of [-5.25, 5.25]) b.ground(x - 0.09, x + 0.09, 0, -L, 0.035, LINE);
  for (let z = 0; z < L; z += 10) for (const x of [-1.65, 1.65]) b.ground(x - 0.09, x + 0.09, -z - 3, -z - 7, 0.035, LINE);

  // Guard rail on the left
  b.on(S.metal);
  b.box(-6.15, 0.8, -L / 2, 0.1, 0.34, L, '#c3c6cd');
  b.box(-6.09, 0.8, -L / 2, 0.06, 0.1, L, '#8d929d');
  for (let z = 2; z < L; z += 4) b.box(-6.3, 0.45, -z, 0.14, 0.9, 0.18, '#8b8f99');

  // Kerb on the right, with a parking bay in most chunks
  b.on(S.stone);
  const bay = index % 3 !== 2;
  const [z0, z1] = [-12, -36];
  const kerb = (x, a, c) => {
    b.box(x, 0.07, (a + c) / 2, 0.55, 0.18, Math.abs(a - c), STONE);
    for (let z = a; z > c + 1; z -= 2) b.box(x, 0.165, z - 0.03, 0.55, 0.01, 0.06, '#b3a591');
  };
  const flat = (xa, xb, z) => b.box((xa + xb) / 2, 0.07, z, xb - xa, 0.18, 0.5, STONE);
  if (bay) {
    kerb(6.25, 0, z0); kerb(6.25, z1, -L); kerb(10.4, z0, z1);
    flat(6.0, 10.65, z0); flat(6.0, 10.65, z1);
    b.on(S.asphalt).ground(5.95, 10.2, z0, z1, 0.015, '#746c68');
    b.on(S.plain);
    for (const z of [z0 - 8, z0 - 16]) b.ground(6.1, 10.0, z + 0.09, z - 0.09, 0.03, LINE);
    const greys = [sedan('#8b8d90', { hatch: true }), sedan('#9c9ea0'), sedan('#77797d', { hatch: true })];
    [0, 1, 2].filter(() => r() < 0.8).forEach((i) => {
      const g = greys[Math.floor(r() * 3)], p = g.attributes.position, k = g.attributes.color, s = g.attributes.surface;
      const [dx, dz] = [8.1 + r() * 0.2, z0 - 4 - i * 8 + r() * 0.6];
      for (let n = 0; n < p.count; n++) {
        b.pos.push(p.getX(n) + dx, p.getY(n), p.getZ(n) + dz);
        b.colour.push(k.getX(n), k.getY(n), k.getZ(n));
        b.surface.push(s.getX(n));
      }
    });
  } else kerb(6.25, 0, -L);
  palmSign(b, 8.4, -7);
  palmSign(b, 8.4, -43);

  // Homes and trees, thinning out away from the road
  for (let z = 9; z < L; z += 17) {
    house(b, r, -16.5 - r() * 1.5, -z - r() * 2, 0);
    tree(b, r, -9.2 - r() * 0.8, -z - 8.5, 0.85 + r() * 0.3, true);
    if (r() < 0.7) tree(b, r, -8.7, -z + 2, 0.55 + r() * 0.2, true);
    tree(b, r, -26 - r() * 2, -z - r() * 6, 1.2 + r() * 0.4, true);
    if (r() < 0.75) house(b, r, -37 - r() * 3, -z, 0);
    if (r() < 0.6) house(b, r, 38 + r() * 3, -z, Math.PI);
  }
  for (let z = 3; z < L; z += 6.5) {
    tree(b, r, 14 + r() * 2.4, -z - r() * 2, 1 + r() * 0.45, true);
    tree(b, r, 20.5 + r() * 4, -z - r() * 3, 1.1 + r() * 0.5, true);
    if (r() < 0.6) tree(b, r, 28 + r() * 4, -z, 1.1 + r() * 0.5, false);
  }
  for (let i = 0; i < 46; i++) {
    const side = r() < 0.5 ? -1 : 1;
    tree(b, r, side * (47 + r() * 75), -r() * L, 1.2 + r() * 0.7, false);
  }
  return b.build();
}
