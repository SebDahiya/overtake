// The view from the driver's seat. The car models have no inside, so one is made here: dashboard, dials with moving
// needles, a steering wheel that turns, door, roof, mirror and the bonnet in the colour of the car.
// Everything is placed around the eyes of the driver, which are at 0, 0, 0. Front points to negative z.
import * as THREE from './vendor/three.min.js';
import { Builder } from './models.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), DARK = '#3a3c41', SOFT = '#4b4d53', TRIM = '#a9afb6', HIDE = '#8a5f42', BLACK = '#131417', SWEEP = 4.1; // how far a needle turns, radians

// A bar between two points
function bar(b, from, to, wide, thick, colour) {
  const way = to.clone().sub(from), m = new THREE.Matrix4().compose(from.clone().lerp(to, 0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way.clone().normalize()), V(1, 1, 1));
  b.mesh(new THREE.BoxGeometry(wide, way.length(), thick), m, colour);
}
// A round bar along some points
function tube(b, points, r, colour, wide = 1) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 5, r, 10); if (wide !== 1) g.scale(1, wide, 1); b.mesh(g, new THREE.Matrix4(), colour);
}
// The face of a dial, painted once: numbers from 0 to most, red from the value hot
function face(most, step, hot, word) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#08090b'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.lineWidth = 5; g.strokeStyle = '#5b6068'; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let v = 0; v <= most + 1e-6; v += step / 2) {
    const a = -Math.PI / 2 - SWEEP / 2 + (v / most) * SWEEP, x = Math.cos(a), y = Math.sin(a), big = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    g.strokeStyle = g.fillStyle = v >= hot ? '#ff4a35' : '#f1f3f5'; g.lineWidth = big ? 5 : 2.5;
    g.beginPath(); g.moveTo(128 + x * 116, 128 + y * 116); g.lineTo(128 + x * (big ? 98 : 106), 128 + y * (big ? 98 : 106)); g.stroke();
    if (big) { g.font = `600 ${most > 20 ? 21 : 30}px Saira, sans-serif`; g.fillText(String(v), 128 + x * 77, 128 + y * 77); }
  }
  g.fillStyle = '#aab0b8'; g.font = '500 19px Saira, sans-serif'; g.fillText(word, 128, 196);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createCockpit(light) {
  const group = new THREE.Group(), stuff = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), paint = new THREE.MeshStandardMaterial({ color: '#c00a05', roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide });
  const part = (build, material = stuff, parent = group) => { const b = new Builder(); build(b); const m = new THREE.Mesh(b.build(), material); parent.add(m); return m; };
  const closed = new THREE.Group(), open = new THREE.Group(), front = new THREE.Group(); group.add(closed, open, front); // a normal car, and a racing car without a roof

  /* ---------- A normal car: the driver sits on the left ---------- */
  part((b) => {
    b.loft([{ z: -0.66, x: 0.36, y0: -0.41, y1: -0.35, w0: 0.92, w1: 0.92 }, { z: -0.72, x: 0.36, y0: -0.41, y1: -0.3, w0: 0.92, w1: 0.91 }, { z: -0.84, x: 0.36, y0: -0.41, y1: -0.272, w0: 0.92, w1: 0.9 }, { z: -1.05, x: 0.36, y0: -0.41, y1: -0.28, w0: 0.9, w1: 0.88 }, { z: -1.28, x: 0.36, y0: -0.41, y1: -0.315, w0: 0.9, w1: 0.84 }], DARK);
    b.loft([{ z: -0.7, x: 0.36, y0: -0.95, y1: -0.62, w0: 0.92, w1: 0.92 }, { z: -0.665, x: 0.36, y0: -0.62, y1: -0.415, w0: 0.92, w1: 0.92 }, { z: -0.9, x: 0.36, y0: -0.62, y1: -0.415, w0: 0.92, w1: 0.92 }], HIDE); // leather
    b.box(0.36, -0.412, -0.655, 1.82, 0.008, 0.02, TRIM);
    b.box(0.36, -0.55, -0.645, 0.27, 0.2, 0.04, BLACK); b.box(0.36, -0.449, -0.63, 0.28, 0.006, 0.02, TRIM); b.box(0.36, -0.651, -0.63, 0.28, 0.006, 0.02, TRIM);
    for (const x of [0.28, 0.36, 0.44]) b.cylinder(x, -0.6, -0.62, 0.021, 0.021, 0.03, 18, TRIM, 'z');
    for (const x of [-0.42, 0.24, 0.48, 1.12]) { b.cylinder(x, -0.363, -0.655, 0.045, 0.045, 0.03, 26, TRIM, 'z'); b.cylinder(x, -0.363, -0.65, 0.038, 0.038, 0.03, 26, BLACK, 'z'); b.box(x, -0.363, -0.632, 0.074, 0.006, 0.006, SOFT); }
    b.box(0.36, -0.72, -0.2, 0.24, 0.2, 1, SOFT); b.box(0.36, -0.617, -0.2, 0.2, 0.008, 0.9, TRIM); // between the seats
    for (const [x, s] of [[-0.6, -1], [1.32, 1]]) { // doors
      b.box(x, -0.66, 0, 0.1, 0.62, 1.8, HIDE); b.box(x, -0.32, 0, 0.13, 0.06, 1.8, DARK); b.box(x - s * 0.06, -0.52, -0.1, 0.05, 0.03, 0.4, TRIM);
      tube(b, [V(x, -0.34, -1.0), V(x - s * 0.05, -0.05, -0.76), V(x - s * 0.12, 0.2, -0.5), V(x - s * 0.17, 0.33, -0.25), V(x - s * 0.18, 0.36, 0.2), V(x - s * 0.18, 0.36, 0.7)], 0.03, SOFT);
      tube(b, [V(x, -0.3, 0.55), V(x - s * 0.17, 0.35, 0.45)], 0.05, SOFT);
    }
    b.box(0.36, 0.375, 0.3, 1.6, 0.03, 1.3, SOFT); b.box(0.36, 0.352, -0.34, 1.56, 0.05, 0.07, DARK); // roof
    b.box(0.3, 0.185, -0.5, 0.2, 0.058, 0.022, BLACK); b.box(0.3, 0.185, -0.488, 0.188, 0.046, 0.002, '#8fa3b3'); bar(b, V(0.3, 0.21, -0.5), V(0.33, 0.34, -0.4), 0.012, 0.012, BLACK); // mirror
  }, stuff, closed);
  /* ---------- A racing car: narrow, open, with a ring round the head ---------- */
  part((b) => {
    b.loft([{ z: -0.55, y0: -0.6, y1: -0.36, w0: 0.34, w1: 0.31 }, { z: -0.95, y0: -0.6, y1: -0.3, w0: 0.3, w1: 0.22 }], DARK);
    const ring = []; for (let i = -9; i <= 9; i++) { const a = (i / 9) * 1.5; ring.push(V(0.36 * Math.sin(a), 0.185 - 0.02 * Math.abs(i / 9), -0.68 * Math.cos(a) + 0.02)); }
    tube(b, ring, 0.024, DARK); tube(b, [V(0, 0.18, -0.66), V(0, 0, -0.76), V(0, -0.3, -0.92)], 0.012, DARK);
    for (const s of [-1, 1]) b.box(s * 0.37, -0.45, 0, 0.1, 0.3, 1.3, SOFT);
  }, stuff, open);

  /* ---------- Dials and steering wheel ---------- */
  const lit = [], needles = [], shine = new THREE.MeshBasicMaterial({ color: '#ff5a3c' });
  part((b) => { // a rounded hood over the dials
    const arch = (r, z0, z1, colour) => { for (let i = 0; i < 24; i++) { const p = (k, z) => V(Math.cos((k / 24) * Math.PI) * r * 2.15, -0.3 + Math.sin((k / 24) * Math.PI) ** 0.7 * r * 1.62, z); b.face([p(i, z0), p(i + 1, z0), p(i + 1, z1), p(i, z1)], colour); } };
    arch(0.105, -0.66, -0.9, DARK); arch(0.1, -0.66, -0.82, BLACK);
    for (let i = 0; i < 24; i++) { const p = (k, r) => V(Math.cos((k / 24) * Math.PI) * r * 2.15, -0.3 + Math.sin((k / 24) * Math.PI) ** 0.7 * r * 1.62, -0.66); b.face([p(i, 0.105), p(i + 1, 0.105), p(i + 1, 0.1), p(i, 0.1)], SOFT); }
    for (let i = 0; i < 24; i++) { const p = (k) => V(Math.cos((k / 24) * Math.PI) * 0.215, -0.3 + Math.sin((k / 24) * Math.PI) ** 0.7 * 0.162, -0.815); b.face([V(0, -0.3, -0.815), p(i), p(i + 1)], BLACK); }
  });
  for (const x of [-0.088, 0.088]) {
    const m = new THREE.MeshBasicMaterial({ transparent: true }), disc = new THREE.Mesh(new THREE.CircleGeometry(0.07, 40), m), n = new THREE.Group();
    disc.position.set(x, -0.226, -0.79); disc.rotation.x = -0.2; const stick = new THREE.Mesh(new THREE.PlaneGeometry(0.004, 0.058).translate(0, 0.024, 0.004), shine), cap = new THREE.Mesh(new THREE.CircleGeometry(0.009, 16).translate(0, 0, 0.005), new THREE.MeshBasicMaterial({ color: '#111214' }));
    n.add(stick); disc.add(n, cap); group.add(disc); lit.push(m); needles.push(n);
  }
  lit[0].map = face(8, 1, 7, 'x1000');
  const wheel = new THREE.Group(), hold = new THREE.Group(); hold.position.set(0, -0.345, -0.5); hold.rotation.x = -0.36; hold.add(wheel); group.add(hold);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.178, 0.0165, 14, 56), new THREE.MeshStandardMaterial({ color: '#2b2d31', roughness: 0.6 })); wheel.add(rim);
  part((b) => {
    b.cylinder(0, 0, -0.012, 0.05, 0.05, 0.04, 30, DARK, 'z'); b.cylinder(0, 0, 0.004, 0.026, 0.026, 0.012, 24, TRIM, 'z');
    for (const s of [-1, 1]) b.loft([{ z: 0, x: s * 0.108, y0: -0.018, y1: 0.018, w0: 0.066, w1: 0.066 }, { z: -0.012, x: s * 0.108, y0: -0.018, y1: 0.018, w0: 0.066, w1: 0.066 }], TRIM);
    b.box(0, -0.108, -0.006, 0.03, 0.125, 0.012, TRIM); b.box(0, 0.178, 0, 0.018, 0.035, 0.035, '#c2281c');
  }, stuff, wheel);

  /* ---------- Bonnet ---------- */
  const bonnet = part((b) => b.loft([{ z: -1.3, y0: -0.6, y1: -0.31, w0: 0.86, w1: 0.8 }, { z: -1.7, y0: -0.7, y1: -0.335, w0: 0.88, w1: 0.76 }, { z: -2.1, y0: -0.8, y1: -0.42, w0: 0.86, w1: 0.7 }, { z: -2.4, y0: -0.85, y1: -0.58, w0: 0.82, w1: 0.6 }], '#ffffff'), paint, front);

  let car = null, most = 0; group.visible = false; group.traverse((o) => { o.castShadow = o.receiveShadow = false; });
  return {
    group,
    // spec: the entry of cars.js. colour: of its paint.
    fit(spec, colour) {
      if (car !== spec) {
        car = spec; const single = !!spec.open; closed.visible = !single; open.visible = single;
        group.position.set(single ? 0 : -0.36, spec.tall * (single ? 0.8 : 0.85), single ? 0.05 : 0.12);
        bonnet.position.x = single ? 0 : 0.36; bonnet.scale.x = single ? 0.3 : 1;
        most = Math.ceil((spec.top * 3.6 + 15) / 80) * 80; lit[1].map?.dispose(); lit[1].map = face(most, most > 240 ? 80 : 40, 1e9, 'km/h'); lit[1].needsUpdate = true;
      }
      if (colour) paint.color.copy(colour);
    },
    update(sim) {
      wheel.rotation.z = -THREE.MathUtils.clamp(sim.steer * 0.75 + sim.wheelAngle * 2.4, -2.3, 2.3);
      needles[0].rotation.z = SWEEP / 2 - Math.min(1, sim.rpm / 8000) * SWEEP; needles[1].rotation.z = SWEEP / 2 - Math.min(1, (sim.speed * 3.6) / most) * SWEEP;
      const glow = 0.75 - 0.4 * light.night.value; for (const m of lit) m.color.setScalar(glow); shine.color.set('#ff5a3c').multiplyScalar(0.5 + glow);
    },
  };
}
