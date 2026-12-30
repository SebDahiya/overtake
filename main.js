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
    const done = finishCar(model, sky.env), all = { model, wheels: [], front: [], tail: done.tail ? [done.tail] : [], headLamps: done.headLamps ? [done.headLamps] : [] };
    for (const w of done.wheels) if (w.name.includes('front')) { all.front = splitWheels(w); all.wheels.push(...all.front.map((f) => f.spin)); } else all.wheels.push(w);
    return all;
  }).catch((e) => { delete garage[id]; throw e; });
}
async function pick(id) {
  const turn = ++picked, spec = CARS[id];
  $('carName').textContent = spec.name; $('carFacts').textContent = 'Loading the car';
  try {
    const car = await loadCar(id);
    if (turn !== picked) return; // another car was chosen in the meantime
    shell.clear(); shell.add(car.model);
    let colour = null; car.model.traverse((o) => { if (o.isMesh && !colour && o.material.name.startsWith('paint')) colour = o.material.color; }); cockpit.fit(spec, colour);
    sim.car = spec; ({ wheels, front, tail, headLamps } = car); look.car = id; store.set('car', id);
    $('carFacts').textContent = `Top speed ${Math.round((spec.top * 3.6) / 10) * 10} km/h`;
  } catch (e) {
    console.warn('Car model did not load', e);
    if (turn !== picked) return;
    if (!shell.children.length) { shell.add(mesh(geo.player, paint)); cockpit.fit(sim.car); }
    look.want = look.car ?? 'porsche'; $('carName').textContent = sim.car.name; $('carFacts').textContent = `The ${spec.name} did not load. Please try again.`;
  }
}
function step(d) { look.want = ids[(ids.indexOf(look.want) + d + ids.length) % ids.length]; pick(look.want); }
$('prevCar').addEventListener('click', () => step(-1)); $('nextCar').addEventListener('click', () => step(1));
$('credits').innerHTML = Object.values(CARS).map((c) => `<li><a href="${c.from}" target="_blank" rel="noopener">${c.name}</a> by ${c.by}, modified, <a href="${c.license[1]}" target="_blank" rel="noopener">${c.license[0]}</a></li>`).join('');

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
  sky.set(key); store.set('time', key); lit();
  document.querySelectorAll('[name=time]').forEach((o) => { o.checked = o.value === key; });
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
const last = {};
const write = (id, v) => { if (last[id] !== v) $(id).textContent = last[id] = v; };
function hud() {
  write('score', String(sim.score).padStart(6, '0')); write('speed', String(Math.round(sim.speed * 3.6))); write('dist', (sim.distance / 1000).toFixed(1));
  const f = Math.ceil(sim.fuel);
  if (last.fuel !== String(f)) $('bar').style.transform = `scaleX(${f / 100})`;
  write('fuel', String(f)); $('fuelPanel').classList.toggle('low', f <= 25);
  if (sim.can) {
    write('canFar', sim.canFar < 1000 ? Math.round(sim.canFar / 10) * 10 + ' m' : (sim.canFar / 1000).toFixed(1) + ' km');
    const a = wrap(Math.atan2(-(sim.can.x - sim.x), -(sim.can.z - sim.z)) - look.h); $('arrow').style.transform = `rotate(${(-a * 180) / Math.PI}deg)`;
  }
  const d = Math.round(sim.drift / 10) * 10;
  write('drift', d >= 30 ? `Drift ${d}` : '');
}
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
let paused = false;
const phase = (p) => { document.body.dataset.phase = p; };
function begin() {
  audio.wake(); quality.settle();
  if (controls.tilt && input.tilt !== 'on') tilting(); else input.calibrate();
  if (paused) { paused = false; phase('playing'); $('go').blur(); return; }
  $('pops').replaceChildren(); sim.start(); look.snap = true; phase('playing'); $('go').blur();
}
function pause() {
  if (sim.phase !== 'playing' || paused) return;
  paused = true; release(); audio.quiet();
  $('title').textContent = 'Paused'; $('lead').textContent = 'The car stays where it is.'; $('lead').hidden = false; $('results').hidden = true; $('go').textContent = 'Keep driving';
  phase('paused'); $('go').focus({ preventScroll: true });
}
function finish() {
  const record = sim.score > store.get('best', 0);
  if (record) store.set('best', sim.score);
  $('title').textContent = 'Out of fuel'; $('lead').textContent = 'That is a new best score.'; $('lead').hidden = !record;
  $('rScore').textContent = sim.score.toLocaleString('en'); $('rDist').textContent = (sim.distance / 1000).toFixed(1) + ' km';
  $('rCars').textContent = sim.passed; $('rBest').textContent = store.get('best', 0).toLocaleString('en');
  $('results').hidden = false; $('go').textContent = 'Drive again';
  phase('over'); $('go').focus({ preventScroll: true });
}

/* ---------- Input ---------- */
const controls = { sensitivity: 1, touch: 'drag', tilt: false, vibration: true, distance: 1, ...store.get('controls', {}) };
Object.assign(sim.assists, store.get('assists', {}));
const input = createInput({ canvas, pedals: { gas: $('gas'), brake: $('brake') }, coarse: weak, settings: controls }), { keys, release } = input;
input.onAction((a) => {
  if (a === 'pause') paused ? begin() : pause();
  else if (a === 'confirm') { if (sim.phase !== 'playing' || paused) begin(); }
  else if (a === 'sound') audio.toggle();
  else if (a === 'time') { const k = Object.keys(TIMES); setTime(k[(k.indexOf(sky.key) + 1) % k.length]); }
  else if (a === 'reset') { sim.reset(); look.snap = true; }
  else if (a === 'camera') setView((look.view + 1) % VIEWS.length);
});
addEventListener('keydown', (e) => { // choose a car with the arrow keys on the start screen
  const at = document.activeElement;
  if ((sim.phase !== 'playing' || paused) && (at === document.body || at === $('go'))) { if (e.code === 'ArrowLeft') step(-1); if (e.code === 'ArrowRight') step(1); }
});
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => document.hidden && pause());
$('go').addEventListener('click', begin);
document.querySelectorAll('[name=time]').forEach((o) => { o.checked = o.value === sky.key; o.addEventListener('change', () => setTime(o.value)); });

/* ---------- Settings ---------- */
const keep = () => store.set('controls', controls);
function setView(n) { look.view = n; look.snap = true; store.set('view', n); $('cameraView').value = String(n); }
for (const [id, key] of [['sensitivity', 'sensitivity'], ['distance', 'distance']]) {
  const o = $(id), show = () => { $(id + 'Now').textContent = Math.round(controls[key] * 100) + '%'; };
  o.value = controls[key]; show(); o.addEventListener('input', () => { controls[key] = +o.value; show(); keep(); });
}
for (const o of document.querySelectorAll('[data-assist]')) { o.checked = sim.assists[o.dataset.assist]; o.addEventListener('change', () => { sim.assists[o.dataset.assist] = o.checked; store.set('assists', sim.assists); }); }
$('vibration').checked = controls.vibration; $('vibration').addEventListener('change', (e) => { controls.vibration = e.target.checked; keep(); });
document.querySelectorAll('[name=touchKind]').forEach((o) => { o.checked = o.value === controls.touch; o.addEventListener('change', () => { controls.touch = o.value; keep(); }); });
$('tilt').checked = controls.tilt;
// iPhones only allow this straight from a tap
function tilting() { return input.enableTilt().then((ok) => { $('tilt').checked = ok; $('tiltNote').hidden = ok; keep(); }); }
$('tilt').addEventListener('change', (e) => { if (e.target.checked) tilting(); else { controls.tilt = false; $('tiltNote').hidden = true; keep(); } });

/* ---------- Camera ---------- */
const VIEWS = [{ back: 5.7, up: 1.95, aim: 0.95 }, { back: 9, up: 3.5, aim: 0.9 }, { back: -0.55, up: 1.12, aim: 1.05 }, { back: 0, up: 1.1, aim: 1.05 }]; // close, far, bonnet, driver's seat
const NAMES = ['Behind the car', 'Far behind the car', 'On the bonnet', 'Inside the car'];
const look = { h: sim.h, y: sim.y, fov: 60, view: store.get('view', 0) % VIEWS.length, snap: true, base: clamp(store.get('fov', 70), 55, 95), shake: 0, wide: 0 };
$('fov').value = look.base; $('fovNow').textContent = look.base + '°';
$('fov').addEventListener('input', () => { look.base = +$('fov').value; $('fovNow').textContent = look.base + '°'; store.set('fov', look.base); });
const eye = new THREE.Vector3(), aimAt = new THREE.Vector3();
let time = 0;
$('cameraView').innerHTML = NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
$('cameraView').value = String(look.view); $('cameraView').addEventListener('change', (e) => setView(+e.target.value));
const head = new THREE.Quaternion(), nod = new THREE.Euler();
function inside(x, z, y) { return world.solids(x, z).some((o) => { if (!o.box) return false; const c = Math.cos(o.turn), q = Math.sin(o.turn), dx = x - o.x, dz = z - o.z; return Math.abs(dx * c - dz * q) < o.hw + 0.4 && Math.abs(dx * q + dz * c) < o.hd + 0.4 && y < o.y + 3.5 + (o.type > 2 ? 30 : 0); }); }
function aim(dt) {
  let fov = look.base;
  if (sim.phase === 'ready') {
    const a = sim.h + 2.5 + Math.sin(time * 0.12) * 0.55, r = (camera.aspect < 0.8 ? 11 : 6.6) + (sim.car.length - 4.6) + Math.max(0, sim.car.tall - 1.3) * 1.6;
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
  const seated = sim.phase !== 'ready' && look.view === 3, close = seated ? 0.2 : 0.4;
  if (camera.near !== close) camera.near = close;
  if (seated) { // the eyes move with the car, look a little into the bend, and sway with the forces
    const s = cockpit.group.position, away = sim.speed > 5 && sim.ahead > 0 ? wrap(Math.atan2(-sim.vx, -sim.vz) - sim.h) : 0, still = calm.matches ? 0 : 1, j = still * (look.shake ** 2 * 0.05 + (sim.air ? 0 : 0.0012 * Math.min(1, sim.speed / 30) + 0.006 * (sim.rough || 0)));
    look.turn = look.snap ? 0 : (look.turn || 0) + (clamp(away * 0.6 - sim.steer * 0.1, -0.5, 0.5) - (look.turn || 0)) * ease(6, dt);
    player.updateMatrixWorld(true);
    camera.position.set(s.x + look.swing * 0.09, s.y + spread(j), s.z + look.push * 0.06).applyMatrix4(body.matrixWorld);
    body.getWorldQuaternion(camera.quaternion); camera.quaternion.multiply(head.setFromEuler(nod.set(-0.055, look.turn, 0, 'YXZ')));
  } else if (sim.phase !== 'ready' && !calm.matches) camera.rotateZ(clamp(sim.yaw * sim.speed * 0.0009, -0.03, 0.03));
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
$('quality').value = quality.choice; $('quality').addEventListener('change', (e) => { store.set('quality', e.target.value); quality.choose(e.target.value); });
$('rain').checked = store.get('rain', false); if ($('rain').checked) sky.setWeather(1, true);
$('rain').addEventListener('change', (e) => { store.set('rain', e.target.checked); sky.setWeather(e.target.checked ? 1 : 0); });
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
  }
  tyres(dt); smoke.update(dt, -0.5); dust.update(dt, -0.1); spray.update(dt, 11); sparks.update(dt, 14);
}
function draw(dt) {
  sky.uniforms.clock.value = time;
  player.position.set(sim.x, sim.y, sim.z); player.rotation.set(sim.pitch, sim.h, sim.roll);
  body.rotation.set(sim.leanPitch, 0, sim.leanRoll); body.position.y = 0.012 + sim.heave;
  const seat = sim.phase !== 'ready' && look.view === 3;
  player.visible = sim.phase === 'ready' || look.view !== 2; shell.visible = !seat; cockpit.group.visible = seat; sky.roof(seat && !sim.car.open);
  if (seat) cockpit.update(sim);
  // The two rear wheels are one part of the model, the front ones are cut apart
  for (const w of wheels) if (!front.some((f) => f.spin === w)) { if (!paused) w.rotation.x -= (sim.wheels[2].spin * dt * RADIUS) / (w.userData.radius ?? RADIUS); w.position.y = (w.userData.y ??= w.position.y) + (sim.wheels[2].travel + sim.wheels[3].travel) / 2; }
  front.forEach((f, i) => { if (!paused) f.spin.rotation.x -= (sim.wheels[i].spin * dt * RADIUS) / (f.spin.userData.radius ?? RADIUS); f.hub.rotation.y = -sim.wheelAngle; f.hub.position.y = (f.y ??= f.hub.position.y) + sim.wheels[i].travel; });
  for (const m of tail) m.emissiveIntensity = sim.brake || sim.hand ? 5 : 0.9;
  drawSmall(time); aim(dt); hud(); traffic.update(sim.cars, camera, dt); drawLoaded();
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
const carReady = pick(look.want = store.get('car', 'porsche') in CARS ? store.get('car', 'porsche') : 'porsche');
const mapsReady = Promise.all([maps.ready, trafficReady]);
// Build every shader before the first drive, also those of smoke and sparks
carReady.then(() => { const was = renderer.getRenderTarget(); renderer.setRenderTarget(post.main); renderer.compile(scene, camera); renderer.setRenderTarget(was); });
$('go').disabled = false;
if (manual) Promise.all([carReady, mapsReady]).then(() => draw(0.016)); else requestAnimationFrame(frame);

// Handles for the browser tests
window.__game = { THREE, scene, camera, renderer, post, sky, scenery, world, sim, look, begin, pause, keys, input, setTime, pick, ids, carReady, mapsReady, draw, run(seconds) { for (let t = 0; t < seconds; t += 1 / 60) { advance(1 / 60); aim(1 / 60); } draw(1 / 60); }, quality, light };
