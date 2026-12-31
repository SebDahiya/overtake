// Cuts the driver's door out of a car model, so that it can swing open, and puts a simple inside behind it.
// The models are one closed shell. The outline of the door is in cars.js, along the gaps of the real door.
// While the door is shut the untouched model is drawn, so nothing of this can be seen or costs anything.
import * as THREE from './vendor/three.min.js';
import { DOORS } from './cars.js';

const DEEP = -0.34; // only what lies further to the left than this belongs to the door (metres from the middle of the car)
/* ---------- Cutting ---------- */
// The sides of a convex outline as [a, b, c]: a * z + b * y + c > 0 is inside
export function sides(points) {
  let area = 0; points.forEach(([z, y], i) => { const [q, r] = points[(i + 1) % points.length]; area += z * r - q * y; }); const s = Math.sign(area);
  return points.map(([z, y], i) => { const [q, r] = points[(i + 1) % points.length], l = Math.hypot(q - z, r - y) || 1; return [(-(r - y) / l) * s, ((q - z) / l) * s, ((z * (r - y) - y * (q - z)) / l) * s]; });
}
const mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// Cuts a flat polygon at one side: [the part inside, the part outside]. A corner is a list of numbers that starts with x, y, z.
function halve(poly, [a, b, c]) {
  const d = poly.map((p) => a * p[2] + b * p[1] + c), inner = [], outer = [];
  poly.forEach((p, i) => { const j = (i + 1) % poly.length, q = poly[j]; if (d[i] >= 0) inner.push(p); if (d[i] <= 0) outer.push(p); if (d[i] * d[j] < 0) { const m = mixed(p, q, d[i] / (d[i] - d[j])); inner.push(m); outer.push(m); } });
  return [inner.length > 2 ? inner : null, outer.length > 2 ? outer : null];
}
// Everything of a triangle that lies in one of the outlines, and the rest
export function carve(corners, outlines) {
  const door = []; let rest = [corners];
  for (const lines of outlines) { const next = []; for (const poly of rest) { let left = poly; for (const l of lines) { const [i, o] = halve(left, l); if (o) next.push(o); left = i; if (!left) break; } if (left) door.push(left); } rest = next; }
  return { door, rest };
}

function cutMesh(o, matrix, outlines, box) {
  const g = o.geometry, names = Object.keys(g.attributes), at = names.map((n) => g.attributes[n]), index = g.index, n = (index ?? g.attributes.position).count, keep = [], doors = [], scraps = [], v = new THREE.Vector3(), spot = [];
  const p = g.attributes.position, X = new Float32Array(p.count), Y = new Float32Array(p.count), Z = new Float32Array(p.count); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(matrix); X[i] = v.x; Y[i] = v.y; Z[i] = v.z; }
  const corner = (i) => { const c = [X[i], Y[i], Z[i]]; for (const a of at) for (let k = 0; k < a.itemSize; k++) c.push(a.getComponent(i, k)); return c; };
  const add = (list, poly) => { for (let i = 1; i < poly.length - 1; i++) list.push(poly[0], poly[i], poly[i + 1]); };
  for (let i = 0; i < n; i += 3) {
    const a = index ? index.getX(i) : i, b = index ? index.getX(i + 1) : i + 1, c = index ? index.getX(i + 2) : i + 2;
    if ((X[a] + X[b] + X[c]) / 3 > DEEP || Math.max(Z[a], Z[b], Z[c]) < box[0] || Math.min(Z[a], Z[b], Z[c]) > box[1] || Math.max(Y[a], Y[b], Y[c]) < box[2] || Math.min(Y[a], Y[b], Y[c]) > box[3]) { keep.push(a, b, c); continue; }
    const cut = carve([corner(a), corner(b), corner(c)], outlines); if (!cut.door.length) { keep.push(a, b, c); continue; }
    for (const q of cut.door) { add(doors, q); for (const w of q) spot.push([w[0], w[1], w[2]]); } for (const q of cut.rest) add(scraps, q);
  }
  if (!doors.length) return null;
  const build = (list) => { const made = new THREE.BufferGeometry(); let from = 3; for (let k = 0; k < at.length; k++) { const size = at[k].itemSize, d = new Float32Array(list.length * size); for (let i = 0; i < list.length; i++) for (let q = 0; q < size; q++) d[i * size + q] = list[i][from + q]; from += size; made.setAttribute(names[k], new THREE.BufferAttribute(d, size)); } return made; };
  const open = new THREE.BufferGeometry(); for (const k of names) open.setAttribute(k, g.attributes[k]); open.setIndex(keep); open.boundingSphere = g.boundingSphere; open.boundingBox = g.boundingBox;
  return { open, door: build(doors), scraps: scraps.length ? build(scraps) : null, spot };
}

/* ---------- The inside ---------- */
const DARK = '#191a1e', SOFT = '#2b2c32', TRIM = '#3b3d44';
function inside(shape, [front, back, low, high], belt) {
  const pos = [], normal = [], colour = [], put = (g, c, x, y, z, rx = 0) => { const q = (g.index ? g.toNonIndexed() : g).applyMatrix4(new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z)), k = new THREE.Color(c); pos.push(...q.attributes.position.array); normal.push(...q.attributes.normal.array); for (let i = 0; i < q.attributes.position.count; i++) colour.push(k.r, k.g, k.b); };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), soft = (w, h, d) => new THREE.CapsuleGeometry(0.5, 0.55, 3, 10).rotateZ(Math.PI / 2).scale(w / 1.55, h, d); const seat = shape.seat, sill = shape.window.reduce((n, p) => (p[0] < n[0] ? p : n))[1], wall = back + (shape.wall ?? 0.33); // sill: how high the car is at the foot of the windscreen, nothing inside may stick out above it there
  put(box(1.36, 0.03, back - front + 0.5), DARK, 0, low + 0.03, (front + back) / 2 + 0.1); // floor
  put(box(0.24, 0.24, back - front), SOFT, 0, low + 0.14, (front + back) / 2);
  const top = sill - 0.07; put(box(1.36, top - low, 0.05), DARK, 0, (top + low) / 2, front - 0.02);
  put(box(1.18, belt - low - 0.06, 0.05), DARK, 0, (belt + low) / 2 - 0.03, wall); put(box(0.8, high - belt - 0.05, 0.05), DARK, 0, (high + belt) / 2 - 0.07, wall); // narrow above, where the cars lean in
  put(soft(1.34, 0.24, 0.42), SOFT, 0, sill - 0.13, front + 0.17); // dashboard
  for (const x of [seat[0], -seat[0]]) { // seats with sides
    put(soft(0.5, 0.17, 0.52), SOFT, x, seat[1] - 0.17, seat[2] - 0.1); put(soft(0.48, 0.62, 0.17), SOFT, x, seat[1] + 0.12, seat[2] + 0.24, 0.24); put(soft(0.25, 0.17, 0.1), TRIM, x, Math.min(seat[1] + 0.56, high - 0.14), seat[2] + 0.35, 0.2);
    for (const s of [-1, 1]) put(box(0.05, 0.11, 0.42), TRIM, x + s * 0.24, seat[1] - 0.11, seat[2] - 0.1);
  }
  const wheel = Math.min(belt - 0.06, sill + 0.02); put(new THREE.TorusGeometry(0.17, 0.017, 6, 20), TRIM, seat[0], wheel, front + 0.46, -0.35); put(box(0.3, 0.035, 0.02), TRIM, seat[0], wheel, front + 0.46, -0.35);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3)); return g;
}
// The thickness: a band along the outline, from the skin inwards. spot: points of the door skin, to know how far out it is there
function band(outline, spot, deep, more = 0) {
  const ring = []; outline.forEach(([z, y], i) => { const [q, r] = outline[(i + 1) % outline.length], n = Math.max(1, Math.round(Math.hypot(q - z, r - y) / 0.05)); for (let k = 0; k < n; k++) ring.push([z + ((q - z) * k) / n, y + ((r - y) * k) / n]); });
  const at = ring.map(([z, y]) => { let best = 9, x = -0.85; for (const s of spot) { const d = (s[2] - z) ** 2 + (s[1] - y) ** 2 + Math.max(0, s[0] + 0.98) * 1e-3 + (s[0] < -0.99 ? 0.01 : 0); if (d < best) { best = d; x = s[0]; } } return [Math.min(x, -0.45), y, z]; }), pos = [], raw = at.map((p) => p[0]);
  at.forEach((p, i) => { const near = []; for (let k = -6; k <= 6; k++) near.push(raw[(i + k + raw.length * 6) % raw.length]); const usual = near.sort((a, b) => a - b)[6]; if (Math.abs(p[0] - usual) > 0.05) p[0] = usual; }); // a mirror or a loose part near the edge is not the skin
  const mz = outline.reduce((n, p) => n + p[0], 0) / outline.length, my = outline.reduce((n, p) => n + p[1], 0) / outline.length, inner = at.map(([x, y, z]) => [x + deep, y + (my - y) * more, z + (mz - z) * more]);
  for (let i = 0; i < at.length; i++) { const j = (i + 1) % at.length; pos.push(...at[i], ...inner[i], ...at[j], ...at[j], ...inner[i], ...inner[j]); }
  return { pos, inner };
}
// flat: lit as one smooth panel that looks into the car
function sheet(pos, material, flat = false, tone = DARK) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (flat) g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => [0.96, 0.28, 0][i % 3]), 3)); else g.computeVertexNormals(); const c = new THREE.Color(tone); g.setAttribute('color', new THREE.Float32BufferAttribute(pos.map((_, i) => [c.r, c.g, c.b][i % 3]), 3)); return new THREE.Mesh(g, material); }

let lining = null;
// model: a finished car. Gives { swing(k), 0 shut to 1 open }, or null when the car has no doors
export function createDoor(model, id) {
  const shape = DOORS[id]; if (!shape?.lower) return null;
  lining ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  const all = [...shape.lower, ...shape.window], zs = all.map((p) => p[0]), ys = all.map((p) => p[1]), box = [Math.min(...zs), Math.max(...zs), Math.min(...ys), Math.max(...ys)], outlines = [sides(shape.lower), sides(shape.window)];
  const parent = model.parent; model.updateMatrixWorld(true); const home = model.matrixWorld.clone().invert(), hinge = new THREE.Group(), leaf = new THREE.Group(), rest = new THREE.Group(), parts = [], spot = [], list = [];
  model.traverse((o) => { if (o.isMesh && o.name !== 'shadow') { let q = o, wheel = false; while (q && q !== model) { if (/^wheel/.test(q.name)) wheel = true; q = q.parent; } if (!wheel) list.push(o); } });
  for (const o of list) {
    const matrix = home.clone().multiply(o.matrixWorld), cut = cutMesh(o, matrix, outlines, box); if (!cut) continue; spot.push(...cut.spot);
    const own = (g, to) => { const m = new THREE.Mesh(g, o.material); m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder; m.matrixAutoUpdate = false; m.matrix.copy(matrix); to.add(m); };
    own(cut.door, leaf); if (cut.scraps) own(cut.scraps, rest); parts.push({ o, shut: o.geometry, open: cut.open });
  }
  if (!parts.length) return null;
  const belt = Math.max(...shape.lower.map((p) => p[1])), skin = spot.filter((s) => s[1] < belt), low = band(shape.lower, skin, 0.075, 0.015), pane = [];
  low.inner.forEach((p, i) => { const q = low.inner[(i + 1) % low.inner.length], mid = [low.inner.reduce((n, a) => n + a[0], 0) / low.inner.length, (box[2] + belt) / 2, (box[0] + box[1]) / 2]; pane.push(...p, ...mid, ...q); });
  leaf.add(sheet(low.pos, lining), sheet(pane, lining, true, SOFT));
  const long = box[1] - box[0], deep = low.inner.reduce((n, a) => Math.max(n, a[0]), -9), rest_ = new THREE.CapsuleGeometry(0.5, 1, 3, 10).rotateX(Math.PI / 2).scale(0.09, 0.06, long * 0.27), pull = new THREE.BoxGeometry(0.02, 0.025, 0.13); // armrest and handle
  for (const [g, y, z, c] of [[rest_, belt - 0.24, box[0] + long * 0.56, TRIM], [pull, belt - 0.12, box[0] + long * 0.4, '#a9abb0']]) { const k = new THREE.Color(c); g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count * 3 }, (_, i) => [k.r, k.g, k.b][i % 3]), 3)); const m = new THREE.Mesh(g, lining); m.position.set(deep + 0.02, y, z); leaf.add(m); } rest.add(sheet([...band(shape.lower, skin, 0.13).pos], lining), new THREE.Mesh(inside(shape, box, belt), lining)); for (const m of rest.children) m.receiveShadow = true;
  const at = [skin.reduce((n, s) => (s[2] < box[0] + 0.08 && s[0] < n ? s[0] : n), -0.7) + 0.03, box[0] + 0.02]; hinge.position.set(at[0], 0, at[1]); leaf.position.set(-at[0], 0, -at[1]); hinge.add(leaf);
  hinge.visible = rest.visible = false; model.add(hinge, rest); hinge.name = rest.name = 'door'; if (parent) model.updateMatrixWorld(true);
  let shown = false;
  return { hinge, swing(k) { const open = k > 0; if (open !== shown) { shown = open; hinge.visible = rest.visible = open; for (const p of parts) p.o.geometry = open ? p.open : p.shut; } hinge.rotation.y = -1.12 * k; } };
}
