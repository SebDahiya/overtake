// Draws people: the ones on the pavements and the player on foot. Everybody is made of the same few rounded parts,
// moved by the legs and arms of one walking pattern. One batch, so it is one drawing call, and one more for the shadows.
import * as THREE from './vendor/three.min.js';
import { swing } from './people.js';

/* ---------- Shapes ---------- */
// A closed skin over rings from top to bottom: [height, half width, half depth, forward]. -z is forward.
function skin(rings, n = 9, tint = null) {
  const pos = [], colour = [], index = [], put = (x, y, z) => { pos.push(x, y, z); const c = tint?.(x, y, z) ?? 1; colour.push(...(Array.isArray(c) ? c : [c, c, c])); };
  put(0, rings[0][0] + Math.min(rings[0][1], rings[0][2]) * 0.35, -(rings[0][3] ?? 0));
  for (const [y, rx, rz, f = 0] of rings) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; put(Math.sin(a) * rx, y, -Math.cos(a) * rz - f); }
  const l = rings.at(-1); put(0, l[0] - Math.min(l[1], l[2]) * 0.35, -(l[3] ?? 0)); const end = pos.length / 3 - 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; index.push(0, 1 + i, 1 + j);
    for (let r = 0; r < rings.length - 1; r++) { const a = 1 + r * n + i, b = 1 + r * n + j, c = a + n, d = b + n; index.push(a, c, b, b, c, d); }
    index.push(end, end - n + j, end - n + i);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3)); g.setIndex(index);
  if (facing(g) < 0) for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]]; g.setIndex(index); g.computeVertexNormals(); return g;
}
// The volume: below zero when the triangles look inwards
function facing(g) { const p = g.attributes.position, ix = g.index.array; let v = 0; for (let i = 0; i < ix.length; i += 3) { const a = new THREE.Vector3().fromBufferAttribute(p, ix[i]), b = new THREE.Vector3().fromBufferAttribute(p, ix[i + 1]), c = new THREE.Vector3().fromBufferAttribute(p, ix[i + 2]); v += a.dot(b.cross(c)); } return v; }
function join(list) {
  const g = new THREE.BufferGeometry(), index = []; let from = 0;
  for (const q of list) { for (const i of q.index.array) index.push(i + from); from += q.attributes.position.count; }
  for (const name of ['position', 'normal', 'color']) g.setAttribute(name, new THREE.Float32BufferAttribute(list.flatMap((q) => [...q.attributes[name].array]), 3));
  g.setIndex(index); return g;
}
const move = (g, x, y, z) => g.translate(x, y, z), dark = () => 0.05;
const angle = (c) => Math.acos(Math.max(-1, Math.min(1, c)));
// Hip and knee of somebody whose hips are only `high` above the ground: the leg goes forward as far as needed, so that the foot does not sink in
export const legFor = (high, hip, knee) => { hip = Math.max(hip, angle((high - SOLE) / (THIGH + SHIN))); return [hip, Math.min(0, Math.max(knee, angle((high - SOLE - THIGH * Math.cos(hip)) / SHIN) - hip))]; };
export const THIGH = 0.43, SHIN = 0.41, SOLE = 0.075, UPPER = 0.28; // lengths of a person of 1.75 m
const eyes = [-1, 1].map((s) => move(skin([[0.012, 0.011, 0.006], [-0.012, 0.011, 0.006]], 5, dark), s * 0.034, 0.142, -0.091));
export const SHAPES = {
  // From the hips up to the neck
  torso: () => skin([[0.535, 0.054, 0.056], [0.512, 0.09, 0.07], [0.485, 0.15, 0.085], [0.445, 0.183, 0.1, 0.004], [0.36, 0.18, 0.118, 0.01], [0.24, 0.163, 0.112, 0.008], [0.1, 0.155, 0.107], [-0.04, 0.17, 0.122], [-0.135, 0.182, 0.138, -0.002]], 14, (x, y) => (y < -0.1 ? 0.82 : 1)),
  hips: () => skin([[0.03, 0.155, 0.108], [-0.05, 0.168, 0.122, -0.006], [-0.12, 0.15, 0.11, -0.006]], 10),
  thigh: () => skin([[0.05, 0.06, 0.075], [-0.02, 0.075, 0.087], [-0.16, 0.075, 0.08], [-0.36, 0.058, 0.063], [-0.44, 0.055, 0.058]], 8),
  shin: () => skin([[0.02, 0.055, 0.058], [-0.12, 0.056, 0.063, -0.01], [-0.3, 0.044, 0.048, -0.004], [-0.42, 0.045, 0.052]], 8),
  shoe: () => skin([[0.02, 0.04, 0.045, 0], [-0.02, 0.046, 0.095, 0.035], [-0.045, 0.05, 0.128, 0.055], [-0.072, 0.05, 0.13, 0.055]], 9, (x, y) => (y < -0.05 ? 1.7 : 1)),
  upper: () => skin([[0.042, 0.03, 0.038], [0.024, 0.047, 0.053], [-0.02, 0.054, 0.059], [-0.09, 0.051, 0.055], [-0.18, 0.047, 0.051], [-0.29, 0.042, 0.044]], 10),
  fore: () => skin([[0.02, 0.041, 0.043], [-0.1, 0.04, 0.042], [-0.23, 0.031, 0.033]], 7),
  hand: () => skin([[0.02, 0.026, 0.028], [-0.04, 0.022, 0.042, 0.004], [-0.1, 0.018, 0.036, 0.008], [-0.15, 0.012, 0.022, 0.012]], 7),
  // The neck starts at 0
  head: () => join([skin([[0.235, 0.05, 0.06, -0.005], [0.205, 0.076, 0.092, -0.002], [0.15, 0.081, 0.099, 0.002], [0.09, 0.074, 0.092, 0.008], [0.045, 0.054, 0.068, 0.02], [0.02, 0.046, 0.05, 0], [-0.05, 0.05, 0.052, -0.005]], 11), move(skin([[0.018, 0.009, 0.01], [-0.012, 0.014, 0.016]], 5), 0, 0.115, -0.1), ...eyes, move(skin([[0.004, 0.022, 0.004], [-0.004, 0.02, 0.004]], 5, () => [0.55, 0.3, 0.3]), 0, 0.076, -0.098)]),
  short: () => skin([[0.252, 0.05, 0.062, -0.012], [0.222, 0.083, 0.1, -0.008], [0.178, 0.09, 0.096, -0.02], [0.12, 0.084, 0.06, -0.052], [0.075, 0.062, 0.035, -0.062]], 11),
  long: () => skin([[0.255, 0.052, 0.066, -0.01], [0.222, 0.087, 0.104, -0.008], [0.175, 0.095, 0.092, -0.026], [0.09, 0.094, 0.062, -0.056], [-0.02, 0.088, 0.045, -0.072], [-0.1, 0.06, 0.028, -0.082]], 11),
  bag: () => join([skin([[0.44, 0.1, 0.05, -0.15], [0.4, 0.13, 0.075, -0.16], [0.18, 0.135, 0.085, -0.165], [0.1, 0.12, 0.065, -0.155]], 9)]),
};

/* ---------- How they look ---------- */
const SKINS = ['#f0c8a8', '#dba982', '#b97f56', '#96603c', '#6e4429', '#4d2f1e'], HAIR = ['#15110f', '#231914', '#3a261b', '#5e3d25', '#8d6b45', '#87857f'];
const TOPS = ['#e8e6e0', '#23262c', '#2d4a6b', '#7c2f2c', '#4e6a4d', '#c79a3a', '#8b8f96', '#a9c0cf', '#5b3f63', '#d5785a', '#33566a', '#f1d9c4'], LEGS = ['#222b3a', '#35465e', '#1c1d20', '#6d6250', '#8c8577', '#42464c'], SHOES = ['#e4e4e2', '#1b1b1d', '#4a3426', '#8a8d92'];
const paint = (c) => new THREE.Color(c), from = (list, r) => list[Math.floor(r * 0.9999 * list.length)];
const palette = new Map(), tone = (c) => { let q = palette.get(c); if (!q) palette.set(c, (q = paint(c))); return q; };
export const PLAYER = { skin: '#b97f56', hair: '#15110f', top: '#d8492b', legs: '#26303f', shoes: '#e4e4e2', sleeves: true, long: false, bag: false, tall: 1.02, wide: 1.04 };
export function lookOf(seed) {
  const r = (n) => { const v = Math.sin(seed * 9173.7 + n * 127.1) * 43758.5453; return v - Math.floor(v); }, long = r(1) < 0.48;
  return { skin: from(SKINS, r(2)), hair: from(HAIR, r(3) ** 1.4), top: from(TOPS, r(4)), legs: from(LEGS, r(5)), shoes: from(SHOES, r(6)), sleeves: r(7) < 0.5, long, bag: r(8) < 0.22, tall: (long ? 0.93 : 0.99) + r(9) * 0.09, wide: (long ? 0.88 : 0.96) + r(10) * 0.16 };
}

/* ---------- Drawing ---------- */
const PIECES = 17, NAMES = Object.keys(SHAPES);
export function createPeopleView(scene, { most = 45, sky = null } = {}) {
  const shapes = NAMES.map((n) => SHAPES[n]()), size = most * PIECES, points = shapes.reduce((n, g) => n + g.attributes.position.count, 0), corners = shapes.reduce((n, g) => n + g.index.count, 0);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }), batch = new THREE.BatchedMesh(size, points, corners, material), ids = {};
  batch.name = 'people'; batch.frustumCulled = batch.perObjectFrustumCulled = batch.sortObjects = batch.matrixAutoUpdate = false; batch.castShadow = batch.receiveShadow = true;
  shapes.forEach((g, i) => { ids[NAMES[i]] = batch.addGeometry(g); g.dispose(); });
  for (let i = 0; i < size; i++) { batch.addInstance(0); batch.setVisibleAt(i, false); batch.setColorAt(i, tone('#ffffff')); }
  scene.add(batch); sky?.nearOnly.push(batch);
  const looks = new WeakMap(), base = new THREE.Matrix4(), trunk = new THREE.Matrix4(), one = new THREE.Matrix4(), two = new THREE.Matrix4(), step = new THREE.Matrix4(), frustum = new THREE.Frustum(), view = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.6);
  let used = 0, before = 0;
  function piece(name, matrix, colour) { if (used >= size) return; const i = used++; batch.setGeometryIdAt(i, ids[name]); batch.setMatrixAt(i, matrix); batch.setColorAt(i, tone(colour)); if (i >= before) batch.setVisibleAt(i, true); }
  // The next joint: moved by x, y, z inside the last one and turned round x (a positive angle brings the end forward) and z
  function joint(out, parent, x, y, z, a, side = 0) { step.makeRotationX(a); if (side) { view.makeRotationZ(side); step.premultiply(view); } step.setPosition(x, y, z); return out.multiplyMatrices(parent, step); }

  function person(p, look) {
    const v = p.v, run = Math.min(1, Math.max(0, (v - 2.3) / 2.6)), A = v < 0.05 ? 0 : swing(v), air = p.air > 0.05 ? Math.min(1, p.air * 6) : 0, calm = Math.sin(p.phase * 0.5 + (p.id ?? 0)) * 0.02;
    const sit = p.sit || 0, bow = Math.sin(Math.PI * sit); // 1: in the seat of a car. On the way out they bow under the roof
    const legs = [0, 1].map((i) => { const f = p.phase + i * Math.PI, hip = A * Math.sin(f) * (1 - air) + run * 0.12 + air * (i ? 0.75 : 0.15), knee = -((0.08 + (0.55 + 0.85 * run) * (A / 0.6) * Math.max(0, Math.cos(f))) * (1 - air) + air * (i ? 1.1 : 0.55)); if (sit) return { hip: hip + (1.32 - hip) * sit, knee: knee + (-1.05 - knee) * sit, reach: THIGH + SHIN }; return { hip, knee, reach: THIGH * Math.cos(hip) + SHIN * Math.cos(hip + knee) }; });
    const stand = Math.max(legs[0].reach, legs[1].reach) + SOLE, high = stand + ((p.low ?? stand) - stand) * sit; // the lower foot stands on the ground
    if (sit) for (const l of legs) [l.hip, l.knee] = legFor(high - (p.floor || 0), l.hip, l.knee);
    base.makeRotationY(p.h); base.scale(scaleOf(look)); base.setPosition(p.x, p.y, p.z);
    joint(trunk, base, 0, high, 0, 0); piece('hips', trunk, look.legs);
    legs.forEach((l, i) => { const x = i ? 0.083 : -0.083; joint(one, trunk, x, -0.02, 0, l.hip); piece('thigh', one, look.legs); joint(two, one, 0, -THIGH, 0, l.knee); piece('shin', two, look.legs); joint(one, two, 0, -SHIN, 0, -(l.hip + l.knee) * 0.75); piece('shoe', one, look.shoes); });
    joint(trunk, trunk, 0, 0.05, 0, -(0.03 + 0.2 * run) + calm * 0.3 + 0.24 * sit - 0.85 * bow); piece('torso', trunk, look.top); if (look.bag) piece('bag', trunk, look.legs);
    for (const i of [0, 1]) { // the arms swing against the legs
      const s = i ? 1 : -1, a = -A * Math.sin(p.phase + i * Math.PI) * (0.75 + 0.35 * run) * (1 - air) + calm, bend = 0.16 + 1.25 * run + 0.18 * Math.max(0, a) + air * 0.7 + 0.7 * sit;
      joint(one, trunk, s * 0.18, 0.44, 0, a + air * 0.5 + 0.5 * sit, s * (0.13 + air * 0.5)); piece('upper', one, look.top); joint(two, one, 0, -UPPER, 0, bend); piece('fore', two, look.sleeves ? look.top : look.skin); joint(one, two, 0, -0.245, 0, 0.1); piece('hand', one, look.skin);
    }
    joint(one, trunk, 0, 0.545, 0, 0.03 + 0.17 * run); piece('head', one, look.skin); piece(look.long ? 'long' : 'short', one, look.hair);
  }
  const size3 = new THREE.Vector3(), scaleOf = (l) => size3.set(l.wide * l.tall, l.tall, l.wide * l.tall);
  return {
    batch,
    // list: the people outside. walker: the player on foot, or null when they sit in the car or look out of their own eyes
    update(list, walker, camera) {
      before = used; used = 0; view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(view); const eye = camera.position;
      if (walker) person(walker, PLAYER);
      for (let i = 0; i < list.length; i++) { const p = list[i]; ball.center.set(p.x, p.y + 0.9, p.z); const near = Math.abs(p.x - eye.x) + Math.abs(p.z - eye.z) < 22; ball.radius = near ? 5 : 1.6; if (!frustum.intersectsSphere(ball)) continue; let l = looks.get(p); if (!l) looks.set(p, (l = lookOf(p.seed))); person(p, l); }
      for (let i = used; i < before; i++) batch.setVisibleAt(i, false); batch.visible = used > 0;
    },
  };
}
