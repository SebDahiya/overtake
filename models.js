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
