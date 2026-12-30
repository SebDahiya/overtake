import * as THREE from './vendor/three.min.js';
import { createWorld, bed } from './world.js';
import { createDrive, RADIUS } from './drive.js';
import { vehicleGeometries, createTraffic } from './models.js';
import { createScenery } from './scenery.js';
import { createSky, TIMES } from './sky.js';
import { createPost } from './post.js';
import { loadSurfaceTexture, surfaceMaterial } from './surface.js';
import { finishCar, finishModel } from './car-finish.js';
import { CARS, TRAFFIC } from './cars.js';
import { createCockpit } from './cockpit.js';
import * as audio from './audio.js';
import { createInput } from './input.js';
import { light } from './light.js';
import { createQuality } from './quality.js';
import { createUI } from './ui.js';
import { createHall } from './garage.js';
import { PARTS, partsOf, choiceOf, tuned, chart } from './tune.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)'), weak = matchMedia('(pointer: coarse)').matches;
const manual = new URLSearchParams(location.search).has('manual');
const store = {
  get(k, or) { try { return JSON.parse(localStorage['overtake.' + k]) ?? or; } catch { return or; } },
  set(k, v) { try { localStorage['overtake.' + k] = JSON.stringify(v); } catch {} },
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (k, dt) => 1 - Math.exp(-k * dt), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/* ---------- Scene ---------- */
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1, 0.4, 5000);
const world = createWorld(), sim = createDrive(world);
const sky = createSky(renderer, scene), post = createPost(renderer, sky, { light: weak });
const maps = loadSurfaceTexture(renderer, weak ? 256 : 512);
sky.set(store.get('time', 'evening') in TIMES ? store.get('time', 'evening') : 'evening');
const seen = { sky: sky.uniforms }; // glass and wet ground show the sky
const material = surfaceMaterial(maps.texture, { ...seen }), paint = surfaceMaterial(maps.texture, { ...seen, envMap: sky.env, envMapIntensity: 0.6 });
const roadMaterial = surfaceMaterial(maps.texture, { ...seen }, 'road'), landMaterial = surfaceMaterial(maps.texture, { ...seen }, 'land');
const scenery = createScenery(world, { scene, material, road: roadMaterial, land: landMaterial, sky, weak });
const geo = vehicleGeometries();
const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };

const player = new THREE.Group(), body = new THREE.Group();
player.rotation.order = 'YXZ'; player.add(body); scene.add(player); sky.nearOnly.push(player);
const cockpit = createCockpit(light), shell = new THREE.Group(); body.add(shell, cockpit.group); // the car from outside, and from the driver's seat
let wheels = [], front = [], tail = [], headLamps = [];
// The front wheels come as a pair. Cut them apart so each one can steer.
function splitWheels(pair) {
  const out = [];
  for (const side of [-1, 1]) {
    const hub = new THREE.Group(), spin = new THREE.Group();
    hub.position.copy(pair.position); hub.position.x += side * 0.79; hub.add(spin);
    pair.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.toNonIndexed(), p = g.attributes.position, keep = [];
      for (let i = 0; i < p.count; i += 3) if ((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) * side > 0) keep.push(i, i + 1, i + 2);
      const cut = new THREE.BufferGeometry();
      for (const [n, a] of Object.entries(g.attributes)) { const d = new Float32Array(keep.length * a.itemSize); keep.forEach((v, i) => { for (let k = 0; k < a.itemSize; k++) d[i * a.itemSize + k] = a.getComponent(v, k); }); cut.setAttribute(n, new THREE.BufferAttribute(d, a.itemSize)); }
      cut.translate(-side * 0.79, 0, 0);
      const m = new THREE.Mesh(cut, o.material); m.receiveShadow = true; spin.add(m);
    });
    pair.parent.add(hub); out.push({ hub, spin });
  }
  pair.removeFromParent();
  return out;
}
// Loaded cars are kept, so going back to one is instant
const garage = {}, ids = Object.keys(CARS);
let picked = 0;
function loadCar(id) {
  return garage[id] ??= new THREE.GLTFLoader().loadAsync(CARS[id].file).then(({ scene: model }) => {
    if (id !== 'porsche') return { model, ...finishModel(model, sky.env, CARS[id]) };
    const done = finishCar(model, sky.env), all = { model, wheels: [], front: [], tail: done.tail ? [done.tail] : [], headLamps: done.headLamps ? [done.headLamps] : [], materials: done.materials };
    for (const w of done.wheels) if (w.name.includes('front')) { all.front = splitWheels(w); all.wheels.push(...all.front.map((f) => f.spin)); } else all.wheels.push(w);
    return all;
  }).catch((e) => { delete garage[id]; throw e; });
}
const tunes = store.get('tunes', {}), hall = createHall(renderer);
const colours = (car, names) => car.materials.filter((m) => names.includes(m.name.split('~')[0]));
const has = (car) => ({ rim: colours(car, ['rim', 'silver wheel']).length > 0, glass: colours(car, ['glass', 'window']).length > 0 });
let raise = 0, current = null;
// Lets the wheels stay on the ground when the body stands higher or lower
function stance() { for (const w of wheels) if (!front.some((f) => f.spin === w)) w.position.y = (w.userData.y ??= w.position.y) - raise; for (const f of front) f.hub.position.y = (f.y ??= f.hub.position.y) - raise; }
// Puts the chosen parts on a loaded car. choice may be something that is only being looked at.
function wear(car, spec, choice) {
  const can = partsOf(spec, has(car));
  for (const [part, names] of [['paint', ['paint']], ['wheels', ['rim', 'silver wheel']], ['tint', ['glass', 'window']]]) {
    const id = can.includes(part) ? choiceOf(choice, part) : 'own';
    if (part === 'tint') names.push(...(spec.id === 'porsche' ? [] : []));
    for (const m of colours(car, names)) { if (spec.id === 'porsche' && m.name === 'glass') continue; m.userData.own ??= m.color.clone(); id === 'own' ? m.color.copy(m.userData.own) : m.color.set(id); }
  }
  raise = tuned(spec, choice).raise; stance();
}
async function pick(id) {
  const turn = ++picked, spec = CARS[id];
  try {
    const car = await loadCar(id);
    if (turn !== picked) return; // another car was chosen in the meantime
    hall.leave(); shell.clear(); shell.add(car.model); current = car;
    ({ wheels, front, tail, headLamps } = car); look.car = id; store.set('car', id); dress();
  } catch (e) {
    console.warn('Car model did not load', e);
    if (turn !== picked) return;
    if (!shell.children.length) { shell.add(mesh(geo.player, paint)); cockpit.fit(sim.car); }
    look.want = look.car ?? 'porsche'; look.failed = spec.name;
  }
  if (ui.screen === 'garage') hallCar(); tiles();
}
// The saved parts of the chosen car, on the car and in its numbers
function dress() {
  const spec = CARS[look.car], mine = tunes[look.car]; if (!current) return;
  wear(current, spec, mine); sim.car = tuned(spec, mine);
  let colour = null; current.model.traverse((o) => { if (o.isMesh && !colour && o.material.name.startsWith('paint')) colour = o.material.color; }); cockpit.fit(spec, colour);
}

// Lighter versions of the same cars for traffic: points, normals, colours and surfaces in one small file each
async function loadTraffic(id) {
  const file = await (await fetch(`assets/cars/${id}.far`)).arrayBuffer(), [n, count] = new Uint32Array(file, 0, 2), pad = (b) => Math.ceil(b / 4) * 4;
  let at = 8; const part = (T, k) => { const a = new T(file, at, n * k); at += pad(a.byteLength); return a; };
  const p = part(Int16Array, 3), q = part(Int8Array, 3), c = part(Uint8Array, 3), s = part(Uint8Array, 1), ix = new Uint16Array(file, at, count);
  const base = new Float32Array(c.length); for (let i = 0; i < c.length; i++) base[i] = (c[i] / 255) ** 2;
  const shared = { position: new THREE.BufferAttribute(Float32Array.from(p, (v) => v / 4000), 3), normal: new THREE.BufferAttribute(Float32Array.from(q, (v) => v / 127), 3), surface: new THREE.BufferAttribute(Float32Array.from(s), 1) }, index = new THREE.BufferAttribute(ix, 1);
  geo[id] = TRAFFIC[id].map((hex) => {
    const g = new THREE.BufferGeometry(), col = base.slice(), tint = hex && new THREE.Color(hex);
    if (tint) for (let i = 0; i < n; i++) if (s[i] === 8) { col[i * 3] = tint.r; col[i * 3 + 1] = tint.g; col[i * 3 + 2] = tint.b; }
    for (const k in shared) g.setAttribute(k, shared[k]);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(index); g.computeBoundingSphere(); return g;
  });
}
const trafficReady = Promise.all(Object.keys(TRAFFIC).map((id) => loadTraffic(id).catch((e) => console.warn('Traffic car did not load', id, e))));
function setTime(key) {
  sky.set(key); store.set('time', key); lit(); ui.refresh(); tiles();
}

// A soft dark patch under each car, so nothing seems to float
const underGeo = new THREE.PlaneGeometry(2.7, 5.5).rotateX(-Math.PI / 2), under = new THREE.InstancedMesh(underGeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4( position, 1.0 ); }',
  fragmentShader: 'varying vec2 vUv; void main() { vec2 p = abs( vUv ); float d = length( max( p - vec2( 0.45, 0.62 ), 0.0 ) / vec2( 0.55, 0.38 ) ); gl_FragColor = vec4( 0.0, 0.0, 0.0, 0.62 * smoothstep( 1.0, 0.0, d ) ); }',
}), 48);
under.frustumCulled = false; under.renderOrder = 6; scene.add(under);

/* ---------- Traffic and fuel cans ---------- */
const traffic = createTraffic(scene, { envMap: sky.env });
// Cars with a loaded model: one mesh for each paint, drawn many times. Those out of sight and far away are left out.
// Some parts of these models face inwards, so both sides are drawn. Otherwise roofs and doors have holes.
const bothSides = surfaceMaterial(maps.texture, { ...seen, envMap: sky.env, envMapIntensity: 0.6, side: THREE.DoubleSide });
const loaded = {}, sight = new THREE.Frustum(), lens = new THREE.Matrix4(), round = new THREE.Sphere(new THREE.Vector3(), 3.2), spot = new THREE.Object3D(); spot.rotation.order = 'YXZ';
function drawLoaded() {
  for (const id in loaded) for (const o of loaded[id]) o.count = 0;
  sight.setFromProjectionMatrix(lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (const c of sim.cars) {
    if (!TRAFFIC[c.type] || !geo[c.type]) continue; // not one of these, or still loading
    const list = loaded[c.type] ??= geo[c.type].map((g) => { const o = new THREE.InstancedMesh(g, bothSides, 48); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.count = 0; scene.add(o); return o; });
    round.center.set(c.x, c.y + 0.8, c.z);
    if (Math.hypot(c.x - camera.position.x, c.z - camera.position.z) > 45 && !sight.intersectsSphere(round)) continue; // near ones may still throw a shadow into the picture
    const o = list[c.id % list.length]; if (o.count >= 48) continue;
    spot.position.set(c.x, c.y, c.z); spot.rotation.set(c.pitch, c.h, c.roll ?? 0); spot.updateMatrix(); o.setMatrixAt(o.count++, spot.matrix);
  }
  for (const id in loaded) for (const o of loaded[id]) { o.visible = o.count > 0; o.instanceMatrix.needsUpdate = o.visible; }
}
const cans = new THREE.InstancedMesh(geo.fuel[0], paint, world.cans.length), dummy = new THREE.Object3D();
cans.castShadow = true; cans.frustumCulled = false; scene.add(cans);
function drawSmall(time) {
  world.cans.forEach((c, i) => {
    dummy.position.set(c.x, c.y + 0.25 + Math.sin(time * 2.5 + i) * 0.12, c.z); dummy.rotation.set(0, time * 1.4 + i, 0);
    dummy.scale.setScalar(c.gone > 0 || Math.abs(c.x - sim.x) + Math.abs(c.z - sim.z) > 700 ? 0 : 1.05); dummy.updateMatrix(); cans.setMatrixAt(i, dummy.matrix);
  });
  cans.instanceMatrix.needsUpdate = true;
  let n = 0;
  const patch = (x, y, z, h, p, r, l, lift) => { dummy.position.set(x, y + 0.02, z); dummy.rotation.set(p, h, r, 'YXZ'); dummy.scale.set(1 + lift * 0.4, 1, (l / 4.6) * (1 + lift * 0.3)); dummy.updateMatrix(); under.setMatrixAt(n++, dummy.matrix); };
  if (sim.air < 0.5) patch(sim.x, world.ground(sim.x, sim.z), sim.z, sim.h, sim.pitch, sim.roll, sim.car.length, sim.air * 2);
  for (const c of sim.cars) if (n < 48) patch(c.x, c.y, c.z, c.h, c.pitch, 0, c.l, 0);
  under.count = n; under.instanceMatrix.needsUpdate = true; dummy.rotation.order = 'XYZ';
}

/* ---------- Smoke, dust, spray, sparks and tyre marks ---------- */
class Bits {
  constructor(geometry, material_, count) {
    this.mesh = new THREE.InstancedMesh(geometry, material_, count);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.soft = material_.isShaderMaterial;
    if (this.soft) { this.fade = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage); this.mesh.geometry.setAttribute('fade', this.fade); }
    this.items = Array.from({ length: count }, () => ({ life: 0 })); this.next = 0; this.dummy = new THREE.Object3D();
    scene.add(this.mesh);
  }
  add(x, y, z, vx, vy, vz, size, life, grow, drag = 0) {
    Object.assign(this.items[this.next], { x, y, z, vx, vy, vz, size, life, full: life, grow, drag, spin: Math.random() * 6 });
    this.next = (this.next + 1) % this.items.length;
  }
  update(dt, gravity) {
    const d = this.dummy; let n = 0;
    for (const p of this.items) {
      if (p.life <= 0) continue;
      p.life -= dt; const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k - gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const t = Math.max(0, p.life / p.full);
      d.position.set(p.x, p.y, p.z); d.rotation.set(p.spin, p.spin * 2, 0);
      d.scale.setScalar(p.size * (1 + p.grow * (1 - t)) * (this.soft ? 1 : Math.min(1, t * 2.2))); d.updateMatrix();
      if (this.soft) this.fade.setXY(n, t * Math.min(1, (1 - t) * 8), p.spin); // thins out instead of shrinking
      this.mesh.setMatrixAt(n++, d.matrix);
    }
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true;
    if (this.soft) this.fade.needsUpdate = true;
  }
}
// Soft clouds that always face the camera. air is the colour of the light, set with the time of day.
const air = { value: new THREE.Color(1, 1, 1) };
const puff = (colour, opacity) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { air, tone: { value: new THREE.Color(colour) }, strength: { value: opacity } },
  vertexShader: `attribute vec2 fade; varying vec2 vAt; varying float vFade; void main() {
    vec4 middle = viewMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ); float size = length( instanceMatrix[ 0 ].xyz ), c = cos( fade.y ), s = sin( fade.y );
    vAt = mat2( c, s, - s, c ) * position.xy; vFade = fade.x * smoothstep( 0.8, 2.5, - middle.z ); gl_Position = projectionMatrix * ( middle + vec4( position.xy * size, 0.0, 0.0 ) );
    vec4 near = projectionMatrix * ( middle + vec4( 0.0, 0.0, min( size, - middle.z * 0.5 ), 0.0 ) ); gl_Position.z = near.z / near.w * gl_Position.w; }`, // counts as a little closer, so the road does not cut it
  fragmentShader: `uniform vec3 air, tone; uniform float strength; varying vec2 vAt; varying float vFade; void main() {
    float r = length( vAt ) * 1.9, lumps = 0.5 + 0.25 * sin( vAt.x * 9.0 + 2.0 * sin( vAt.y * 7.0 ) ) + 0.25 * sin( vAt.y * 11.0 + 1.7 * sin( vAt.x * 8.0 ) );
    float a = smoothstep( 1.0, 0.1, r + 0.35 * ( lumps - 0.5 ) ) * strength * vFade; if ( a < 0.004 ) discard;
    gl_FragColor = vec4( tone * air * ( 0.85 + 0.25 * lumps ), a ); }`,
});
const lit = () => { const t = sky.time; air.value.copy(t.sun).multiplyScalar(t.sunPower * 0.16); air.value.r += t.skyLight.r * t.soft * 0.3; air.value.g += t.skyLight.g * t.soft * 0.3; air.value.b += t.skyLight.b * t.soft * 0.3; };
lit();
const ball = () => new THREE.PlaneGeometry(1.1, 1.1);
const smoke = new Bits(ball(), puff('#e9e4de', 0.34), 160), dust = new Bits(ball(), puff('#b79c70', 0.36), 130), spray = new Bits(ball(), puff('#e8f4f6', 0.75), 60);
const sparks = new Bits(new THREE.BoxGeometry(0.05, 0.05, 0.22), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5, 1.6) }), 80);
const spread = (n) => (Math.random() - 0.5) * n;

const MARKS = 700, markGeo = new THREE.BufferGeometry(), markPos = new Float32Array(MARKS * 12), markAt = [null, null];
{ const ix = []; for (let i = 0; i < MARKS; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3); markGeo.setIndex(ix); markGeo.setAttribute('position', new THREE.BufferAttribute(markPos, 3).setUsage(THREE.DynamicDrawUsage)); }
const marks = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({ color: '#0b0a0a', transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide }));
marks.frustumCulled = false; marks.renderOrder = 6; scene.add(marks);
let markNext = 0;
function tyreMarks(on) {
  const fx = -Math.sin(sim.h), fz = -Math.cos(sim.h), v = sim.speed || 1, wx = (-sim.vz / v) * 0.13, wz = (sim.vx / v) * 0.13;
  [-1, 1].forEach((side, i) => {
    if (!on) { markAt[i] = null; return; }
    const x = sim.x - fx * 1.3 - fz * 0.8 * side, z = sim.z - fz * 1.3 + fx * 0.8 * side, y = world.ground(x, z) + 0.015, now = [x + wx, y, z + wz, x - wx, y, z - wz], was = markAt[i];
    if (was && Math.hypot(was[0] - now[0], was[2] - now[2]) < 0.35) return;
    if (was) { markPos.set(was, markNext * 12); markPos.set(now, markNext * 12 + 6); markNext = (markNext + 1) % MARKS; markGeo.attributes.position.needsUpdate = true; }
    markAt[i] = now;
  });
}
let due = 0;
function tyres(dt) {
  const fx = -Math.sin(sim.h), fz = -Math.cos(sim.h), ground = !sim.air && sim.wet <= 0;
  const launch = sim.gas && sim.ahead < 9 && sim.ahead > 0.2 ? 0.7 : 0, lock = (sim.hand || sim.brake > 0.5) && sim.speed > 8 ? 0.35 : 0, k = ground ? Math.max(sim.slip, launch, lock) : 0;
  due += dt * (ground ? (sim.onRoad ? k * 55 : Math.min(34, sim.speed * 1.6)) : 0);
  while (due > 1) {
    due--;
    const side = Math.random() < 0.5 ? -0.8 : 0.8, x = sim.x - fx * 1.5 - fz * side, z = sim.z - fz * 1.5 + fx * side;
    (sim.onRoad ? smoke : dust).add(x, sim.y + 0.2, z, sim.vx * 0.35 + spread(1.5), 0.6 + Math.random() * 0.8, sim.vz * 0.35 + spread(1.5), 0.7, 0.8 + Math.random() * 0.6, sim.onRoad ? 3.2 : 2.4, 1.6);
  }
  tyreMarks(ground && sim.onRoad && (sim.slip > 0.12 || launch || lock));
}

/* ---------- Screen text ---------- */
const toStation = ({ station, angle }) => (-wrap((angle ?? Math.atan2(-(station.x - sim.x), -(station.z - sim.z))) - look.h) * 180) / Math.PI, shown = { night: false, turn: toStation };
function hud() { shown.night = light.headOn.value > 0.5; ui.hud(sim, shown); }
const probe = new THREE.Vector3();
function pop(text, x, y, z, colour = '#fff') {
  probe.set(x, y + 1.6, z).project(camera);
  const el = document.createElement('span'), ok = probe.z < 1;
  el.textContent = text;
  el.style.cssText = `left:${ok ? clamp((probe.x + 1) * 50, 12, 88) : 50}%;top:${ok ? clamp((1 - probe.y) * 50, 18, 80) : 60}%;color:${colour}`;
  el.onanimationend = () => el.remove();
  $('pops').append(el);
}

/* ---------- Start, pause, finish ---------- */
let paused = false, results = null, bare = false, came = null; // came: from where the garage was opened
const phase = (p) => { document.body.dataset.phase = p; };
const bestKey = () => 'best.' + sim.mode, best = () => store.get(bestKey(), sim.mode === 'fuel' ? store.get('best', 0) : 0);
function keepBest() { const record = sim.score > best(); if (record) store.set(bestKey(), sim.score); return record; }
sim.mode = store.get('mode', 'infinite') === 'fuel' ? 'fuel' : 'infinite'; sim.traffic = store.get('traffic', true);
const TIME_NAMES = { noon: 'Noon', evening: 'Evening', dusk: 'Dusk', night: 'Night' };
function tiles() {
  const spec = CARS[look.car ?? look.want ?? 'porsche'];
  ui.menu({ car: spec.name, facts: look.failed ? `The ${look.failed} did not load. Please try again.` : `Top speed ${Math.round(spec.top * 3.6)} km/h`,
    credit: `<a href="${spec.from}" target="_blank" rel="noopener">${spec.name}</a> by ${spec.by}, modified, <a href="${spec.license[1]}" target="_blank" rel="noopener">${spec.license[0]}</a>. <button>All credits</button>`,
    mode: sim.mode, traffic: sim.traffic, time: TIME_NAMES[sky.key] + (store.get('rain', false) ? ', rain' : ', dry'), best: best().toLocaleString('en'), phase: document.body.dataset.phase, results });
}
function begin() {
  audio.wake(); quality.settle(); results = null;
  if (controls.tilt && input.tilt !== 'on') tilting(); else input.calibrate();
  if (paused) paused = false; else { $('pops').replaceChildren(); sim.start(); }
  look.snap = true; phase('playing'); ui.go('drive');
}
function pause() {
  if (sim.phase !== 'playing' || paused) return;
  paused = true; keepBest(); release(); audio.quiet(); phase('paused'); tiles(); ui.go('menu');
}
function finish() {
  keepBest(); results = [sim.score.toLocaleString('en'), (sim.distance / 1000).toFixed(1) + ' km', String(sim.passed), best().toLocaleString('en')];
  release(); phase('over'); tiles(); ui.go('menu');
}
function setMode() {
  keepBest(); sim.mode = sim.mode === 'fuel' ? 'infinite' : 'fuel'; store.set('mode', sim.mode); results = null;
  if (paused || sim.phase === 'over') { paused = false; sim.phase = 'ready'; phase('ready'); } // another mode is a new run
  tiles();
}
function setTraffic() { sim.traffic = !sim.traffic; store.set('traffic', sim.traffic); if (!sim.traffic) sim.cars.length = 0; tiles(); }

/* ---------- Garage ---------- */
let part = 'car', looking = null; // looking: the parts on the car in the hall, saved or not
const thumb = (id) => `assets/thumbs/${id}.webp`;
function hallCar() { if (!current) return; looking = { ...tunes[look.car] }; wear(current, CARS[look.car], looking); hall.enter(current.model, CARS[look.car], raise); rack(); }
function rack() {
  const spec = CARS[look.car], can = ['car', ...partsOf(spec, has(current))]; if (!can.includes(part)) part = 'car';
  const now = chart(tuned(spec, tunes[look.car])), then = chart(tuned(spec, looking)), saved = part === 'car' || choiceOf(looking, part) === choiceOf(tunes[look.car], part);
  const cars = part === 'car', options = cars ? ids.map((id) => ({ id, name: CARS[id].name.replace(/^(Ferrari|Porsche|Toyota|Mahindra) /, ''), picture: thumb(id) })) : PARTS[part].options;
  const option = cars ? look.want : choiceOf(looking, part), chosen = options.find((o) => o.id === option);
  ui.garage({ parts: can.map((id) => ({ id, name: id === 'car' ? 'Car' : PARTS[id].name })), part, options, option, now, then,
    name: cars ? spec.name : chosen.name, text: cars ? `Top speed ${Math.round(spec.top * 3.6)} km/h. Model by ${spec.by}, ${spec.license[0]}.` : chosen.text,
    button: cars ? 'Drive this car' : saved ? 'On the car' : 'Select', ready: cars || !saved });
}
function openGarage(from) { came = from; if (from === 'drive') { paused = true; keepBest(); release(); audio.quiet(); phase('paused'); } part = 'car'; ui.go('garage'); hallCar(); }
function closeGarage() {
  dress(); hall.leave(); shell.add(current.model); snapshot();
  if (came === 'drive') { const s = world.home?.start ?? world.start; sim.place?.(s.x, s.z, s.h); begin(); } else { tiles(); ui.go('menu'); }
}
// The picture on the large tile
function snapshot() { if (!current || hall.open) return; hall.enter(current.model, sim.car, raise); hall.snapshot(sim.car, $('shot'), { near: 1.5 }); hall.leave(); }
let drag = null;
canvas.addEventListener('pointerdown', (e) => { if (ui.screen === 'garage') drag = e.clientX; });
addEventListener('pointermove', (e) => { if (drag === null) return; hall.turn((e.clientX - drag) * 0.007); drag = e.clientX; });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { drag = null; });

/* ---------- Input ---------- */
const controls = { sensitivity: 1, touch: 'drag', tilt: false, vibration: true, distance: 1, blur: 0.6, ...store.get('controls', {}) };
Object.assign(sim.assists, store.get('assists', {}));
const input = createInput({ canvas, pedals: { gas: $('gas'), brake: $('brake') }, coarse: weak, settings: controls }), { keys, release } = input;
function act(a) {
  if (ui.action(a)) return;
  if (a === 'pause') paused ? begin() : pause();
  else if (a === 'sound') audio.toggle();
  else if (a === 'time') { const k = Object.keys(TIMES); setTime(k[(k.indexOf(sky.key) + 1) % k.length]); }
  else if (a === 'reset') { sim.reset(); look.snap = true; }
  else if (a === 'camera') setView((look.view + 1) % VIEWS.length);
  else if (a === 'traffic') setTraffic();
  else if (a === 'display') { bare = !bare; ui.bare(bare); }
}
input.onAction(act);
$('stop').addEventListener('click', pause);
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => document.hidden && pause());
/* ---------- Settings ---------- */
const keep = () => store.set('controls', controls);
function setView(n) { look.view = n; look.snap = true; store.set('view', n); }
// iPhones only allow this straight from a tap
function tilting() { return input.enableTilt().then((ok) => { look.noTilt = !ok; keep(); ui.refresh(); }); }
const round_ = (d, name, get, set, names) => ({ name, value: () => names[get()], change: (k) => { const l = Object.keys(names); set(l[(l.indexOf(String(get())) + k + l.length) % l.length]); } });
const pickOne = (name, names, get, set) => round_(0, name, get, set, names);
const yes = (name, get, set) => ({ name, value: () => (get() ? 'On' : 'Off'), change: () => set(!get()) });
const amount = (name, get, set, low, high, step, show) => ({ name, value: () => show(get()), change: (d) => set(Math.round(clamp(get() + d * step, low, high) / step) * step) });
const percent = (v) => Math.round(v * 100) + '%';
const dial = (name, key, low, high) => amount(name, () => controls[key], (v) => { controls[key] = v; keep(); }, low, high, 0.05, percent);
const setRain = (v) => { store.set('rain', v); sky.setWeather(v ? 1 : 0); tiles(); };
const help = (name, key) => yes(name, () => sim.assists[key], (v) => { sim.assists[key] = v; store.set('assists', sim.assists); });
const key = (k, text) => ({ key: true, html: `<span>${k.split(' ').map((c) => `<kbd>${c}</kbd>`).join('')}</span><span>${text}</span>` });
const lists = {
  time: () => ({ title: 'Time and weather', rows: [pickOne('Time of day', TIME_NAMES, () => sky.key, setTime), yes('Rain', () => store.get('rain', false), setRain)] }),
  settings: () => ({ title: 'Settings', rows: [
    { head: 'Picture' }, pickOne('Graphics quality', { auto: 'Automatic', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' }, () => quality.choice, (v) => { store.set('quality', v); quality.choose(v); }),
    amount('Motion blur', () => controls.blur, (v) => { controls.blur = v; keep(); }, 0, 1, 0.1, (v) => (calm.matches ? 'Off for reduced motion' : v < 0.05 ? 'Off' : percent(v))),
    { head: 'Camera' }, pickOne('View', NAMES, () => String(look.view), (v) => setView(+v)), amount('Field of view', () => look.base, (v) => { look.base = v; store.set('fov', v); }, 55, 95, 1, (v) => v + '°'), dial('Distance', 'distance', 0.8, 1.6),
    { head: 'Driving' }, dial('Steering sensitivity', 'sensitivity', 0.5, 1.5), help('Brakes do not lock', 'abs'), help('Wheels do not spin under power', 'traction'), help('Car catches itself', 'stability'), help('Slides are easier to hold', 'drift'), yes('Vibration', () => controls.vibration, (v) => { controls.vibration = v; keep(); }),
    ...(weak ? [{ head: 'Phone' }, pickOne('Steering', { drag: 'Drag', sides: 'Left or right side' }, () => controls.touch, (v) => { controls.touch = v; keep(); }), yes(look.noTilt ? 'Tilt is not available' : 'Tilt to steer', () => controls.tilt, (v) => { if (v) tilting(); else { controls.tilt = false; keep(); } })] : [])] }),
  controls: () => ({ title: 'Controls', rows: weak ? [{ html: 'Drag a finger left or right to steer.' }, { html: 'The car drives by itself. The buttons brake or go faster. Press both for the handbrake.' }] : [
    { head: 'Keyboard' }, key('↑ ↓', 'Gas and brake'), key('← →', 'Steer'), key('Space', 'Handbrake'), key('C', 'Change the camera'), key('R', 'Back to the road'), key('N', 'Traffic on or off'), key('T', 'Time of day'), key('H', 'Hide or show the display'), key('M', 'Sound on or off'), key('Esc', 'Menu'),
    { head: 'Gamepad' }, key('RT LT', 'Gas and brake'), key('LS', 'Steer'), key('A', 'Handbrake'), key('Y', 'Change the camera'), key('X', 'Back to the road'), key('Start', 'Menu')] }),
  credits: () => ({ title: 'Credits', rows: [{ head: 'Cars' }, ...Object.values(CARS).map((c) => ({ html: `<a href="${c.from}" target="_blank" rel="noopener">${c.name}</a> by ${c.by}, modified, <a href="${c.license[1]}" target="_blank" rel="noopener">${c.license[0]}</a>` })), { head: 'Type' }, { html: 'Saira by Omnibus-Type, SIL Open Font License 1.1' }, { head: '3D engine' }, { html: 'Three.js, MIT License' }] }),
};
const ui = createUI({ device: () => input.device, lists, on: {
  drive: () => { if (current || look.failed) begin(); }, mode: setMode, traffic: setTraffic, garage: () => current && openGarage('menu'), leave: closeGarage,
  part: (id) => { part = id; looking = { ...tunes[look.car] }; wear(current, CARS[look.car], looking); hall.lift(raise); rack(); },
  option: (id) => { if (part === 'car') { look.failed = null; look.want = id; pick(id); rack(); } else { looking = { ...looking, [part]: id }; wear(current, CARS[look.car], looking); hall.lift(raise); rack(); } },
  select: () => { if (part === 'car') return closeGarage(); tunes[look.car] = { ...looking }; store.set('tunes', tunes); dress(); hall.lift(raise); rack(); },
} });

/* ---------- Camera ---------- */
const VIEWS = [{ back: 5.7, up: 1.95, aim: 0.95 }, { back: 9, up: 3.5, aim: 0.9 }, { back: -0.55, up: 1.12, aim: 1.05 }, { back: 0, up: 1.1, aim: 1.05 }]; // close, far, bonnet, driver's seat
const NAMES = ['Behind the car', 'Far behind the car', 'On the bonnet', 'Inside the car'];
const look = { h: sim.h, y: sim.y, fov: 60, view: store.get('view', 0) % VIEWS.length, snap: true, base: clamp(store.get('fov', 70), 55, 95), shake: 0, wide: 0 };
const eye = new THREE.Vector3(), aimAt = new THREE.Vector3();
let time = 0;
const head = new THREE.Quaternion(), nod = new THREE.Euler();
function inside(x, z, y) { return world.solids(x, z).some((o) => { if (!o.box) return false; const c = Math.cos(o.turn), q = Math.sin(o.turn), dx = x - o.x, dz = z - o.z; return Math.abs(dx * c - dz * q) < o.hw + 0.4 && Math.abs(dx * q + dz * c) < o.hd + 0.4 && y < o.y + 3.5 + (o.type > 2 ? 30 : 0); }); }
const driving = () => sim.phase === 'playing' && !paused;
function aim(dt) {
  let fov = look.base;
  if (sim.phase !== 'playing' || paused) {
    const a = sim.h + 0.62 + Math.sin(time * 0.12) * 0.55, r = (camera.aspect < 0.8 ? 11 : 5.6) + (sim.car.length - 4.6) + Math.max(0, sim.car.tall - 1.3) * 1.6;
    eye.set(sim.x - Math.sin(a) * r, 0, sim.z - Math.cos(a) * r); eye.y = Math.max(world.ground(eye.x, eye.z) + 0.5, sim.y + 1.25);
    const off = camera.aspect > 1.2 ? 1.7 : 0; aimAt.set(sim.x + Math.cos(a) * off, sim.y + (camera.aspect < 0.8 ? -3.1 : 0.7), sim.z - Math.sin(a) * off); fov = 48;
    camera.position.copy(eye); look.wide = 0;
  } else {
    const base = VIEWS[look.view], c = sim.car, tall = Math.max(0, c.tall - 1.3), k = clamp(sim.speed / c.top, 0, 1);
    const v = look.view >= 2 ? { back: -c.eye[1], up: c.eye[0], aim: c.eye[0] - 0.07 } : { back: base.back + tall * 1.3 + (c.length - 4.6) * 0.6, up: base.up + tall * 0.75, aim: base.aim + tall * 0.6 };
    const away = sim.speed > 5 && sim.ahead > 0 ? wrap(Math.atan2(-sim.vx, -sim.vz) - sim.h) : 0;
    const want = sim.h + clamp(away, -0.7, 0.7) * 0.6; // in a slide look where the car goes, so its side shows
    look.h += look.snap ? wrap(want - look.h) : wrap(want - look.h) * ease(look.view >= 2 ? 22 : 5.5 + 3 * k, dt);
    look.y += look.snap ? sim.y - look.y : (sim.y - look.y) * ease(look.view >= 2 ? 40 : 11, dt);
    look.wide += (k ** 1.4 * 21 + (sim.gas ? 2.5 * k : 0) - look.wide) * ease(3, dt);
    // The camera has weight: it falls back when you speed up, closes in when you brake, and swings to the outside of a bend
    const moves = calm.matches || look.view === 2 ? 0 : 1; // the head of the driver moves a little too
    look.push = look.snap ? 0 : (look.push || 0) + (moves * clamp(sim.ax * (sim.ax > 0 ? 0.085 : 0.05), -0.75, 0.9) - (look.push || 0)) * ease(sim.ax > 0 ? 3.2 : 5, dt);
    look.swing = look.snap ? 0 : (look.swing || 0) + (moves * clamp(-sim.ay * 0.028, -0.42, 0.42) - (look.swing || 0)) * ease(4, dt);
    if (look.snap) look.wide = 0;
    if (look.snap) look.fresh = true; // the view jumped: sort trees and buildings again at once
    look.snap = false;
    fov = look.base + look.wide * (look.view === 3 ? 0.45 : 1) + look.push * (look.view === 3 ? 0 : 4);
    const fx = -Math.sin(look.h), fz = -Math.cos(look.h);
    let back = v.back * (look.view >= 2 ? 1 : controls.distance) + (look.view >= 2 ? 0 : (camera.aspect < 0.8 ? 1.4 : 0) - k * 0.5 + look.push);
    if (back > 0) for (let d = 2.2; d <= back; d += 0.6) if (inside(sim.x - fx * d, sim.z - fz * d, look.y + v.up)) { back = Math.max(1.8, d - 0.7); break; }
    eye.set(sim.x - fx * back - fz * look.swing, look.y + v.up, sim.z - fz * back + fx * look.swing);
    if (look.view < 2) eye.y = Math.max(eye.y, world.land(eye.x, eye.z) + 0.75, world.ground(eye.x, eye.z) + 0.75, 0.6);
    const lift = Math.tan(clamp(sim.pitch, -0.4, 0.4)) * 7 * (look.view >= 2 ? 1 : 0.55);
    aimAt.set(sim.x + fx * 7, look.y + v.aim + lift + (camera.aspect < 0.8 ? 0.4 : 0), sim.z + fz * 7);
    look.shake = Math.max(0, look.shake - dt * 1.7);
    const j = calm.matches ? 0 : look.shake ** 2 * 0.28 + (sim.air ? 0 : (sim.onRoad ? 0.007 * k * k : 0.03 * Math.min(1, sim.speed / 20)));
    camera.position.set(eye.x + spread(j), eye.y + spread(j), eye.z + spread(j));
  }
  camera.up.set(0, 1, 0); camera.lookAt(aimAt);
  const seated = driving() && look.view === 3, close = seated ? 0.2 : 0.4;
  if (camera.near !== close) camera.near = close;
  if (seated) { // the eyes move with the car, look a little into the bend, and sway with the forces
    const s = cockpit.group.position, away = sim.speed > 5 && sim.ahead > 0 ? wrap(Math.atan2(-sim.vx, -sim.vz) - sim.h) : 0, still = calm.matches ? 0 : 1, j = still * (look.shake ** 2 * 0.05 + (sim.air ? 0 : 0.0012 * Math.min(1, sim.speed / 30) + 0.006 * (sim.rough || 0)));
    look.turn = look.snap ? 0 : (look.turn || 0) + (clamp(away * 0.6 - sim.steer * 0.1, -0.5, 0.5) - (look.turn || 0)) * ease(6, dt);
    player.updateMatrixWorld(true);
    camera.position.set(s.x + look.swing * 0.09, s.y + spread(j), s.z + look.push * 0.06).applyMatrix4(body.matrixWorld);
    body.getWorldQuaternion(camera.quaternion); camera.quaternion.multiply(head.setFromEuler(nod.set(-0.055, look.turn, 0, 'YXZ')));
  } else if (driving() && !calm.matches) camera.rotateZ(clamp(sim.yaw * sim.speed * 0.0009, -0.03, 0.03));
  // On narrow screens keep at least 50 degrees from side to side
  const tall = (2 * Math.atan(Math.tan((50 * Math.PI) / 360) / camera.aspect) * 180) / Math.PI;
  camera.fov = clamp(Math.max(fov, camera.aspect < 1 ? tall + look.wide * 0.6 : 0), 30, 112);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}

/* ---------- Loop ---------- */
const heard = {}, asked = new URLSearchParams(location.search).get('quality');
let sharp = 1; // size of the drawn picture against the screen
function resize() {
  const ratio = Math.min(devicePixelRatio || 1, weak ? 1.25 : 1.5) * sharp;
  renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false);
  post.size(Math.round(innerWidth * ratio), Math.round(innerHeight * ratio), ratio); camera.aspect = innerWidth / innerHeight;
}
const quality = createQuality(renderer.getContext(), {
  choice: asked ?? store.get('quality', 'auto'), last: store.get('autoQuality', weak ? 'low' : 'medium'), save: (tier) => store.set('autoQuality', tier),
  apply(q, scale, all) { sharp = scale; if (all) for (const part of [sky, post, scenery, traffic]) part.setQuality?.(q); resize(); },
});
addEventListener('resize', resize); quality.start();
if (store.get('rain', false)) sky.setWeather(1, true);
function advance(dt) {
  time += dt;
  sim.grip = 1 - 0.3 * light.wetness.value;
  sim.step(dt, input.read(sim)); input.vibrate(sim, sim.events);
  for (const e of sim.events.splice(0)) {
    if (e.type === 'crash') {
      audio.crash(e.force); look.shake = clamp(e.force / 22, 0.5, 1.1);
      for (let i = 0; i < 20; i++) sparks.add(e.x, e.y, e.z, sim.vx * 0.4 + spread(12), 2 + Math.random() * 5, sim.vz * 0.4 + spread(12), 1.1, 0.4 + Math.random() * 0.4, 0);
      for (let i = 0; i < 8; i++) smoke.add(e.x + spread(1), e.y, e.z + spread(1), spread(3), 1.4, spread(3), 1.1, 1.1, 2.4, 1);
    } else if (e.type === 'scrape') {
      audio.scrape(e.force);
      for (let i = 0; i < 3; i++) sparks.add(e.x, e.y - 0.1, e.z, sim.vx * 0.5 + spread(4), 1 + Math.random() * 2, sim.vz * 0.5 + spread(4), 0.9, 0.35, 0);
    } else if (e.type === 'fuel') { audio.pickup(); pop('Fuel +35', e.x, e.y, e.z, '#8dffb4'); }
    else if (e.type === 'close') { audio.close(); pop('Close pass +100', e.x, e.y, e.z, '#ffe27a'); }
    else if (e.type === 'drift') pop(`Drift +${e.points}`, e.x, e.y + 0.8, e.z, '#ffe27a');
    else if (e.type === 'jump') pop(`Jump +${e.points}`, e.x, e.y + 0.8, e.z, '#ffe27a');
    else if (e.type === 'land') { audio.thud(e.force); look.shake = Math.max(look.shake, e.force * 0.7); for (let i = 0; i < 10; i++) (sim.onRoad ? smoke : dust).add(e.x + spread(2), e.y + 0.2, e.z + spread(2), sim.vx * 0.3 + spread(4), 0.8, sim.vz * 0.3 + spread(4), 0.9, 0.8, 2.4, 1.5); }
    else if (e.type === 'kerb') { audio.kerb(e.force); look.shake = Math.max(look.shake, 0.12 * e.force); }
    else if (e.type === 'splash') { audio.splash(); for (let i = 0; i < 34; i++) spray.add(e.x + spread(2.5), 0.1, e.z + spread(2.5), sim.vx * 0.3 + spread(7), 4 + Math.random() * 6, sim.vz * 0.3 + spread(7), 0.6 + Math.random() * 0.6, 1.1, 0.8, 0.4); }
    else if (e.type === 'back') look.snap = true;
    else if (e.type === 'over') { audio.over(); finish(); }
    else if (e.type === 'garage') openGarage('drive');
    else if (e.type === 'pump') audio.pickup();
    else if (e.type === 'filled') { audio.pickup(); pop('The tank is full.', sim.x, sim.y, sim.z); }
  }
  tyres(dt); smoke.update(dt, -0.5); dust.update(dt, -0.1); spray.update(dt, 11); sparks.update(dt, 14);
}
function draw(dt) {
  if (hall.open) { renderer.info.reset(); hall.draw(dt, sim.car, calm.matches); return; }
  sky.uniforms.clock.value = time;
  player.position.set(sim.x, sim.y, sim.z); player.rotation.set(sim.pitch, sim.h, sim.roll);
  body.rotation.set(sim.leanPitch, 0, sim.leanRoll); body.position.y = 0.012 + sim.heave + raise;
  const seat = driving() && look.view === 3;
  player.visible = !driving() || look.view !== 2; shell.visible = !seat; cockpit.group.visible = seat; sky.roof(seat && !sim.car.open);
  if (seat) cockpit.update(sim);
  // The two rear wheels are one part of the model, the front ones are cut apart
  for (const w of wheels) if (!front.some((f) => f.spin === w)) { if (!paused) w.rotation.x -= (sim.wheels[2].spin * dt * RADIUS) / (w.userData.radius ?? RADIUS); w.position.y = (w.userData.y ??= w.position.y) + (sim.wheels[2].travel + sim.wheels[3].travel) / 2 - raise; }
  front.forEach((f, i) => { if (!paused) f.spin.rotation.x -= (sim.wheels[i].spin * dt * RADIUS) / (f.spin.userData.radius ?? RADIUS); f.hub.rotation.y = -sim.wheelAngle; f.hub.position.y = (f.y ??= f.hub.position.y) + sim.wheels[i].travel - raise; });
  for (const m of tail) m.emissiveIntensity = sim.brake || sim.hand ? 5 : 0.9;
  drawSmall(time); aim(dt); if (ui.screen === 'drive') hud(); traffic.update(sim.cars, camera, dt); drawLoaded();
  sky.update(dt, camera); // also in the menu, so that rain can start there
  sky.headlights(sim.x, sim.y, sim.z, sim.h, sim.pitch, sky.time.night > 0.3 || light.rainfall.value > 0.3 ? 1 : 0);
  for (const m of headLamps) m.emissiveIntensity = light.headOn.value * 5;
  const ahead = 34 * Math.min(1, camera.aspect); sky.follow(sim.x - Math.sin(look.h) * ahead, sim.y, sim.z - Math.cos(look.h) * ahead);
  scenery.update(camera, manual || !!look.fresh); look.fresh = false;
  Object.assign(heard, { note: sim.car.note, rpm: sim.rpm, gear: sim.gear, shift: sim.shift, load: sim.load, gas: sim.gas, speed: sim.speed, slipF: sim.slipF, slipR: sim.slipR, surface: sim.surface, onRoad: sim.onRoad, air: sim.air, rain: light.rainfall.value, on: sim.phase === 'playing' && !paused });
  audio.frame(heard, dt);
  renderer.info.reset();
  const blur = calm.matches || weak || look.view >= 2 ? 0 : clamp((sim.speed - 30) / 45, 0, 1) * 0.055;
  post.render(scene, camera, { blur, wet: sim.wet > 0 ? 0.6 : 0 });
}
let before = performance.now();
function frame(now) {
  const gap = (now - before) / 1000; before = now;
  const dt = clamp(gap, 0.001, 0.05);
  if (!paused) advance(dt);
  quality.before(); draw(dt); quality.after(gap, sim.phase === 'playing' && !paused);
  requestAnimationFrame(frame);
}
let loadedParts = 0; const loadSteps = 2, loadedOne = () => ui.loading(++loadedParts / loadSteps);
ui.loading(0.1); tiles(); ui.go('menu');
const carReady = pick(look.want = store.get('car', 'porsche') in CARS ? store.get('car', 'porsche') : 'porsche').then(() => { snapshot(); loadedOne(); });
const mapsReady = Promise.all([maps.ready, trafficReady]);
// Build every shader before the first drive, also those of smoke and sparks
carReady.then(() => { const was = renderer.getRenderTarget(); renderer.setRenderTarget(post.main); renderer.compile(scene, camera); renderer.setRenderTarget(was); });
mapsReady.then(loadedOne);
if (manual) Promise.all([carReady, mapsReady]).then(() => draw(0.016)); else requestAnimationFrame(frame);

// Handles for the browser tests
window.__game = { THREE, scene, camera, renderer, post, sky, scenery, world, sim, look, begin, pause, keys, input, setTime, pick, ids, carReady, mapsReady, draw, run(seconds) { for (let t = 0; t < seconds; t += 1 / 60) { advance(1 / 60); aim(1 / 60); } draw(1 / 60); }, quality, light, ui, hall, snapshot, openGarage, closeGarage, act, tunes, dress, model: () => current.model };
