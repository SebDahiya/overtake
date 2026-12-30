import * as THREE from './vendor/three.min.js';
import { createWorld, bed } from './world.js';
import { createDrive } from './drive.js';
import { vehicleGeometries } from './models.js';
import { createScenery } from './scenery.js';
import { createSky, TIMES } from './sky.js';
import { createPost } from './post.js';
import { loadSurfaceTexture, surfaceMaterial } from './surface.js';
import { finishCar, finishModel } from './car-finish.js';
import { CARS, TRAFFIC } from './cars.js';
import * as audio from './audio.js';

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
const material = surfaceMaterial(maps.texture), paint = surfaceMaterial(maps.texture, { envMap: sky.env, envMapIntensity: 0.6 });
const roadMaterial = surfaceMaterial(maps.texture, {}, 'road'), landMaterial = surfaceMaterial(maps.texture, {}, 'land');
const scenery = createScenery(world, { scene, material, road: roadMaterial, land: landMaterial, sky, weak });
const geo = vehicleGeometries();
const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };

const player = new THREE.Group(), body = new THREE.Group();
player.rotation.order = 'YXZ'; player.add(body); scene.add(player);
let wheels = [], front = [], tail = [], shiny = [];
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
      const m = new THREE.Mesh(cut, o.material); m.castShadow = true; spin.add(m);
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
    const env = sky.env;
    if (id !== 'porsche') return { model, env, ...finishModel(model, env, CARS[id]) };
    const done = finishCar(model, env), all = { model, env, wheels: [], front: [], tail: done.tail ? [done.tail] : [], materials: done.materials };
    for (const w of done.wheels) if (w.name.includes('front')) { all.front = splitWheels(w); all.wheels.push(...all.front.map((f) => f.spin)); } else all.wheels.push(w);
    return all;
  }).catch((e) => { delete garage[id]; throw e; });
}
function light(car) { for (const m of car.materials) if ('envMap' in m) { m.envMap = sky.env; m.needsUpdate = true; } car.env = sky.env; }
async function pick(id) {
  const turn = ++picked, spec = CARS[id];
  $('carName').textContent = spec.name; $('carFacts').textContent = 'Loading the car';
  try {
    const car = await loadCar(id);
    if (turn !== picked) return; // another car was chosen in the meantime
    if (car.env !== sky.env) light(car);
    body.clear(); body.add(car.model);
    sim.car = spec; ({ wheels, front, tail, materials: shiny } = car); look.car = id; store.set('car', id);
    $('carFacts').textContent = `Top speed ${Math.round((spec.top * 3.6) / 10) * 10} km/h`;
  } catch (e) {
    console.warn('Car model did not load', e);
    if (turn !== picked) return;
    if (!body.children.length) body.add(mesh(geo.player, paint));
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
  sky.set(key); store.set('time', key);
  paint.envMap = sky.env; paint.needsUpdate = true;
  if (garage[look.car]) garage[look.car].then(light);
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
const spare = {}, shown = new Map();
function drawTraffic() {
  const alive = new Set();
  for (const c of sim.cars) {
    alive.add(c.id);
    let o = shown.get(c.id);
    if (!o) {
      const list = geo[c.type];
      if (!list) continue; // still loading
      const key = c.type + '/' + (c.id % list.length);
      o = spare[key]?.pop() ?? mesh(list[c.id % list.length], paint);
      o.userData.key = key; o.rotation.order = 'YXZ'; o.visible = true; shown.set(c.id, o); scene.add(o);
    }
    o.position.set(c.x, c.y, c.z); o.rotation.set(c.pitch, c.h, 0);
  }
  for (const [id, o] of shown) if (!alive.has(id)) { o.visible = false; (spare[o.userData.key] ??= []).push(o); shown.delete(id); }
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
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8;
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
      d.scale.setScalar(p.size * (1 + p.grow * (1 - t)) * Math.min(1, t * 2.2)); d.updateMatrix(); this.mesh.setMatrixAt(n++, d.matrix);
    }
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const puff = (colour, opacity) => new THREE.MeshLambertMaterial({ color: colour, transparent: true, opacity, depthWrite: false });
const ball = new THREE.IcosahedronGeometry(0.34, 1);
const smoke = new Bits(ball, puff('#e9e4de', 0.2), 160), dust = new Bits(ball, puff('#b79c70', 0.22), 130), spray = new Bits(ball, puff('#e8f4f6', 0.6), 60);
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
let due = 0, skidWait = 0;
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
  skidWait -= dt;
  if (k > 0.2 && sim.onRoad && skidWait <= 0) { skidWait = 0.09; audio.skid(k); }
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
  audio.wake();
  if (paused) { paused = false; phase('playing'); $('go').blur(); return; }
  $('pops').replaceChildren(); sim.start(); look.snap = true; phase('playing'); $('go').blur();
}
function pause() {
  if (sim.phase !== 'playing' || paused) return;
  paused = true; release();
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
const keys = new Set(), touches = new Map(), pedal = { gas: false, brake: false };
const MAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'hand' };
function release() { keys.clear(); touches.clear(); pedal.gas = pedal.brake = false; document.querySelectorAll('#pedals .on').forEach((b) => b.classList.remove('on')); }
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const running = sim.phase === 'playing' && !paused;
  if (!e.repeat) {
    if (e.code === 'KeyM') return audio.toggle();
    if (e.code === 'KeyP' || e.code === 'Escape') return paused ? begin() : pause();
    if (e.code === 'KeyT') { const k = Object.keys(TIMES); return setTime(k[(k.indexOf(sky.key) + 1) % k.length]); }
    if (running && e.code === 'KeyR') { sim.reset(); look.snap = true; return; }
    if (running && e.code === 'KeyC') { look.view = (look.view + 1) % VIEWS.length; store.set('view', look.view); return; }
  }
  if (!running) { const free = document.activeElement === document.body || document.activeElement === $('go');
    if (e.code === 'Enter' && !e.repeat && document.activeElement === document.body) begin();
    if (free && e.code === 'ArrowLeft') step(-1); if (free && e.code === 'ArrowRight') step(1);
    return;
  }
  if (MAP[e.code]) { keys.add(MAP[e.code]); e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(MAP[e.code]));
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => document.hidden && pause());
$('go').addEventListener('click', begin);
canvas.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && sim.phase === 'playing' && !paused) touches.set(e.pointerId, e.clientX < innerWidth / 2 ? -1 : 1); });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => touches.delete(e.pointerId));
for (const id of ['gas', 'brake']) {
  const b = $(id), set = (v) => { pedal[id] = v; b.classList.toggle('on', v); };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); set(true); });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => set(false));
}
addEventListener('contextmenu', (e) => e.preventDefault());
document.querySelectorAll('[name=time]').forEach((o) => { o.checked = o.value === sky.key; o.addEventListener('change', () => setTime(o.value)); });
function readInput() {
  let steer = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
  for (const side of touches.values()) steer += side;
  const brake = keys.has('brake') || pedal.brake, gas = keys.has('gas') || pedal.gas || (weak && !brake && sim.speed < 24); // phones cruise by themselves
  return { steer: clamp(steer, -1, 1), gas: gas ? 1 : 0, brake: brake ? 1 : 0, hand: keys.has('hand') };
}

/* ---------- Camera ---------- */
const VIEWS = [{ back: 5.7, up: 1.95, aim: 0.95 }, { back: 9, up: 3.5, aim: 0.9 }, { back: -0.55, up: 1.12, aim: 1.05 }]; // close, far, bonnet
const look = { h: sim.h, y: sim.y, fov: 60, view: store.get('view', 0) % VIEWS.length, snap: true, base: clamp(store.get('fov', 70), 55, 95), shake: 0, wide: 0 };
$('fov').value = look.base; $('fovNow').textContent = look.base + '°';
$('fov').addEventListener('input', () => { look.base = +$('fov').value; $('fovNow').textContent = look.base + '°'; store.set('fov', look.base); });
const eye = new THREE.Vector3(), aimAt = new THREE.Vector3();
let time = 0;
function inside(x, z, y) { return world.solids(x, z).some((o) => { if (!o.box) return false; const c = Math.cos(o.turn), q = Math.sin(o.turn), dx = x - o.x, dz = z - o.z; return Math.abs(dx * c - dz * q) < o.hw + 0.4 && Math.abs(dx * q + dz * c) < o.hd + 0.4 && y < o.y + 3.5 + (o.type > 2 ? 30 : 0); }); }
function aim(dt) {
  let fov = look.base;
  if (sim.phase === 'ready') {
    const a = sim.h + 2.5 + Math.sin(time * 0.12) * 0.55, r = (camera.aspect < 0.8 ? 11 : 6.6) + (sim.car.length - 4.6) + Math.max(0, sim.car.tall - 1.3) * 1.6;
    eye.set(sim.x - Math.sin(a) * r, 0, sim.z - Math.cos(a) * r); eye.y = Math.max(world.ground(eye.x, eye.z) + 0.5, sim.y + 1.25);
    const off = camera.aspect > 1.2 ? 1.7 : 0; aimAt.set(sim.x + Math.cos(a) * off, sim.y + (camera.aspect < 0.8 ? -3.1 : 0.7), sim.z - Math.sin(a) * off); fov = 48;
    camera.position.copy(eye); look.wide = 0;
  } else {
    const hood = look.view === 2, base = VIEWS[look.view], tall = sim.car.tall - 1.3, v = hood ? { back: -sim.car.eye[1], up: sim.car.eye[0], aim: sim.car.eye[0] - 0.07 } : { back: base.back + Math.max(0, tall) * 1.3 + (sim.car.length - 4.6) * 0.6, up: base.up + Math.max(0, tall) * 0.75, aim: base.aim + Math.max(0, tall) * 0.6 }, k = clamp(sim.speed / sim.car.top, 0, 1), away = sim.speed > 5 && sim.ahead > 0 ? wrap(Math.atan2(-sim.vx, -sim.vz) - sim.h) : 0;
    const want = sim.h + clamp(away, -0.7, 0.7) * 0.45;
    look.h += look.snap ? wrap(want - look.h) : wrap(want - look.h) * ease(look.view === 2 ? 22 : 5.5 + 3 * k, dt);
    look.y += look.snap ? sim.y - look.y : (sim.y - look.y) * ease(look.view === 2 ? 40 : 11, dt);
    look.wide += (k ** 1.4 * 21 + (sim.gas ? 2.5 * k : 0) - look.wide) * ease(3, dt);
    if (look.snap) look.wide = 0;
    look.snap = false;
    fov = look.base + look.wide;
    const fx = -Math.sin(look.h), fz = -Math.cos(look.h);
    let back = v.back + (look.view === 2 ? 0 : (camera.aspect < 0.8 ? 1.4 : 0) - k * 0.5);
    if (back > 0) for (let d = 2.2; d <= back; d += 0.6) if (inside(sim.x - fx * d, sim.z - fz * d, look.y + v.up)) { back = Math.max(1.8, d - 0.7); break; }
    eye.set(sim.x - fx * back, look.y + v.up, sim.z - fz * back);
    if (look.view !== 2) eye.y = Math.max(eye.y, world.land(eye.x, eye.z) + 0.75, world.ground(eye.x, eye.z) + 0.75, 0.6);
    const lift = Math.tan(clamp(sim.pitch, -0.4, 0.4)) * 7 * (look.view === 2 ? 1 : 0.55);
    aimAt.set(sim.x + fx * 7, look.y + v.aim + lift + (camera.aspect < 0.8 ? 0.4 : 0), sim.z + fz * 7);
    look.shake = Math.max(0, look.shake - dt * 1.7);
    const j = calm.matches ? 0 : look.shake ** 2 * 0.28 + (sim.air ? 0 : (sim.onRoad ? 0.007 * k * k : 0.03 * Math.min(1, sim.speed / 20)));
    camera.position.set(eye.x + spread(j), eye.y + spread(j), eye.z + spread(j));
  }
  camera.up.set(0, 1, 0); camera.lookAt(aimAt);
  if (sim.phase !== 'ready' && !calm.matches) camera.rotateZ(clamp(sim.yaw * sim.speed * 0.0009, -0.03, 0.03));
  // On narrow screens keep at least 50 degrees from side to side
  const tall = (2 * Math.atan(Math.tan((50 * Math.PI) / 360) / camera.aspect) * 180) / Math.PI;
  camera.fov = clamp(Math.max(fov, camera.aspect < 1 ? tall + look.wide * 0.6 : 0), 30, 112);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}

/* ---------- Loop ---------- */
let quality = Math.min(devicePixelRatio || 1, weak ? 1.25 : 1.5), scrapeWait = 0, accel = 0, wasAhead = 0;
function resize() {
  renderer.setPixelRatio(quality); renderer.setSize(innerWidth, innerHeight, false);
  post.size(Math.round(innerWidth * quality), Math.round(innerHeight * quality), quality); camera.aspect = innerWidth / innerHeight;
}
addEventListener('resize', resize); resize();
function advance(dt) {
  time += dt;
  sim.step(dt, readInput());
  for (const e of sim.events.splice(0)) {
    if (e.type === 'crash') {
      audio.crash(); look.shake = clamp(e.force / 22, 0.5, 1.1);
      for (let i = 0; i < 20; i++) sparks.add(e.x, e.y, e.z, sim.vx * 0.4 + spread(12), 2 + Math.random() * 5, sim.vz * 0.4 + spread(12), 1.1, 0.4 + Math.random() * 0.4, 0);
      for (let i = 0; i < 8; i++) smoke.add(e.x + spread(1), e.y, e.z + spread(1), spread(3), 1.4, spread(3), 1.1, 1.1, 2.4, 1);
    } else if (e.type === 'scrape') {
      if ((scrapeWait -= 1) <= 0) { scrapeWait = 3; audio.scrape(); }
      for (let i = 0; i < 3; i++) sparks.add(e.x, e.y - 0.1, e.z, sim.vx * 0.5 + spread(4), 1 + Math.random() * 2, sim.vz * 0.5 + spread(4), 0.9, 0.35, 0);
    } else if (e.type === 'fuel') { audio.pickup(); pop('Fuel +35', e.x, e.y, e.z, '#8dffb4'); }
    else if (e.type === 'close') { audio.close(); pop('Close pass +100', e.x, e.y, e.z, '#ffe27a'); }
    else if (e.type === 'drift') pop(`Drift +${e.points}`, e.x, e.y + 0.8, e.z, '#ffe27a');
    else if (e.type === 'jump') pop(`Jump +${e.points}`, e.x, e.y + 0.8, e.z, '#ffe27a');
    else if (e.type === 'land') { audio.thud(e.force); look.shake = Math.max(look.shake, e.force * 0.7); for (let i = 0; i < 10; i++) (sim.onRoad ? smoke : dust).add(e.x + spread(2), e.y + 0.2, e.z + spread(2), sim.vx * 0.3 + spread(4), 0.8, sim.vz * 0.3 + spread(4), 0.9, 0.8, 2.4, 1.5); }
    else if (e.type === 'splash') { audio.splash(); for (let i = 0; i < 34; i++) spray.add(e.x + spread(2.5), 0.1, e.z + spread(2.5), sim.vx * 0.3 + spread(7), 4 + Math.random() * 6, sim.vz * 0.3 + spread(7), 0.6 + Math.random() * 0.6, 1.1, 0.8, 0.4); }
    else if (e.type === 'back') look.snap = true;
    else if (e.type === 'over') { audio.over(); finish(); }
  }
  tyres(dt); smoke.update(dt, -0.5); dust.update(dt, -0.1); spray.update(dt, 11); sparks.update(dt, 14);
}
function draw(dt) {
  sky.uniforms.clock.value = time;
  accel += ((sim.ahead - wasAhead) / Math.max(dt, 0.004) - accel) * ease(7, dt); wasAhead = sim.ahead;
  player.position.set(sim.x, sim.y, sim.z); player.rotation.set(sim.pitch, sim.h, sim.roll);
  const lean = sim.car.lean;
  body.rotation.set(clamp(accel * 0.0022, -0.045, 0.035) * lean, 0, clamp(-sim.yaw * sim.speed * 0.0036, -0.07, 0.07) * lean);
  body.position.y = 0.012 + (sim.onRoad ? 0.004 : 0.02) * Math.sin(time * 41) * Math.min(1, sim.speed / 15);
  player.visible = sim.phase === 'ready' || look.view !== 2;
  if (!paused) for (const w of wheels) w.rotation.x -= (sim.ahead * dt) / (w.userData.radius ?? 0.346);
  for (const f of front) f.hub.rotation.y = -sim.steer * 0.48 * (1 - 0.6 * Math.min(1, sim.speed / 50));
  for (const m of tail) m.emissiveIntensity = sim.brake || sim.hand ? 5 : 0.9;
  drawTraffic(); drawSmall(time); aim(dt); hud();
  const ahead = 34 * Math.min(1, camera.aspect); sky.follow(sim.x - Math.sin(look.h) * ahead, sim.y, sim.z - Math.cos(look.h) * ahead);
  scenery.update(camera, manual || !!look.fresh); look.fresh = false;
  audio.drive(sim.speed, !!sim.gas, sim.phase === 'playing' && !paused, sim.car);
  renderer.info.reset();
  const blur = calm.matches || weak || look.view === 2 ? 0 : clamp((sim.speed - 30) / 45, 0, 1) * 0.055;
  post.render(scene, camera, { blur, wet: sim.wet > 0 ? 0.6 : 0 });
}
let before = performance.now(), slow = 0.016, frames = 0;
function frame(now) {
  const gap = (now - before) / 1000; before = now;
  const dt = clamp(gap, 0.001, 0.05);
  if (!paused) advance(dt);
  // If the computer cannot keep up, draw fewer pixels.
  if (gap < 0.5 && ++frames > 90) { slow += (gap - slow) * 0.03; if (slow > 0.0215 && quality > 0.65) { quality = Math.max(0.65, quality * 0.86); slow = 0.016; frames = 0; resize(); } }
  draw(dt);
  requestAnimationFrame(frame);
}
const carReady = pick(look.want = store.get('car', 'porsche') in CARS ? store.get('car', 'porsche') : 'porsche');
const mapsReady = Promise.all([maps.ready, trafficReady]);
$('go').disabled = false;
if (manual) Promise.all([carReady, mapsReady]).then(() => draw(0.016)); else requestAnimationFrame(frame);

// Handles for the browser tests
window.__game = { THREE, scene, camera, renderer, post, sky, scenery, world, sim, look, begin, pause, keys, setTime, pick, ids, carReady, mapsReady, draw, run(seconds) { for (let t = 0; t < seconds; t += 1 / 60) { advance(1 / 60); aim(1 / 60); } draw(1 / 60); }, get quality() { return quality; }, set quality(v) { quality = v; resize(); } };
