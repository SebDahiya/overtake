import * as THREE from './vendor/three.min.js';
import { createSim, TOP, CRUISE } from './sim.js';
import { vehicleGeometries, chunkGeometry, CHUNK } from './models.js';
import * as audio from './audio.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const sim = createSim();

/* ---------- Scene ---------- */
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9dc4a');
scene.fog = new THREE.Fog('#c5e27a', 70, 260);
const camera = new THREE.PerspectiveCamera(52, 1, 2, 420);

scene.add(new THREE.HemisphereLight('#fff8ea', '#a3a77e', 1.7));
const sun = new THREE.DirectionalLight('#fff0d2', 2.5);
sun.position.set(-50, 72, -8);
sun.target.position.set(4, 0, -44);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -72, right: 72, top: 66, bottom: -66, near: 5, far: 220 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.06;
scene.add(sun, sun.target);

const world = new THREE.MeshLambertMaterial({ vertexColors: true });
const paint = new THREE.MeshPhongMaterial({ vertexColors: true, specular: '#4a4a48', shininess: 40 });
const geo = vehicleGeometries();

const mesh = (g, m) => {
  const o = new THREE.Mesh(g, m);
  o.castShadow = o.receiveShadow = true;
  return o;
};

// Road: a loop of chunks. When one is behind the camera it goes back into the pile.
let seed = 7;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const pile = Array.from({ length: 8 }, (_, i) => {
  const c = mesh(chunkGeometry(rand, i), world);
  c.visible = false;
  scene.add(c);
  return c;
});
const road = [];
function extendRoad() {
  while (!road.length || road[road.length - 1].position.z - CHUNK > -260) {
    const c = pile.splice(Math.floor(rand() * Math.max(1, pile.length - 1)), 1)[0];
    c.position.z = road.length ? road[road.length - 1].position.z - CHUNK : 45;
    c.visible = true;
    road.push(c);
  }
}
extendRoad();

const player = new THREE.Group();
const playerBody = new THREE.Group();
player.add(playerBody);
scene.add(player);

// The car is a real model (see assets/LICENSE.txt). It needs something to reflect,
// so a tiny sky and ground are baked into a reflection map for it.
function reflections() {
  const sky = new THREE.Scene();
  const ball = new THREE.SphereGeometry(10, 24, 16), p = ball.attributes.position, c = [];
  const stops = [[-1, '#4f5a2c'], [-0.05, '#7d8a45'], [0.02, '#fff3dc'], [0.35, '#bfe0f5'], [1, '#6fb2e6']].map(([y, k]) => [y, new THREE.Color(k)]);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 10, n = Math.max(1, stops.findIndex((s) => s[0] >= y - 1e-6));
    const [a, b] = [stops[n - 1], stops[n]];
    const k = a[1].clone().lerp(b[1], (y - a[0]) / (b[0] - a[0]));
    c.push(k.r, k.g, k.b);
  }
  ball.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  sky.add(new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.4, 7.2) }));
  lamp.position.set(-5, 7, 1);
  sky.add(lamp);
  const maker = new THREE.PMREMGenerator(renderer), map = maker.fromScene(sky, 0.02).texture;
  maker.dispose();
  return map;
}
const FINISH = {
  paint: { color: '#bd0a06', metalness: 0, roughness: 0.34, envMapIntensity: 0.42 },
  window: { color: '#0b1116', metalness: 0.4, roughness: 0.12, envMapIntensity: 0.9 },
  glass: { color: '#aab6bf', metalness: 0.25, roughness: 0.12, envMapIntensity: 0.8 },
  lights: { color: '#e8eef2', metalness: 0.3, roughness: 0.1 },
  silver: { color: '#b9bdc2', metalness: 0.85, roughness: 0.32 },
  plastic: { color: '#101012', metalness: 0.1, roughness: 0.55 },
  full_black: { color: '#050505', metalness: 0, roughness: 0.9 },
  rubber: { color: '#141414', metalness: 0, roughness: 0.85 },
  'Material.001': { color: '#f0a500', metalness: 0.2, roughness: 0.5 },
};
const wheels = [];
let tail = null;
const carReady = new THREE.GLTFLoader().loadAsync('assets/car.glb').then(({ scene: car }) => {
  const envMap = reflections(), made = {};
  car.traverse((o) => {
    if (o.name.startsWith('wheels')) wheels.push(o);
    if (!o.isMesh) return;
    o.castShadow = true;
    const name = o.material.name;
    if (!made[name]) {
      const look = FINISH[name];
      made[name] = look
        ? new THREE.MeshStandardMaterial({ ...look, envMap })
        : new THREE.MeshStandardMaterial({ map: o.material.map, color: name === 'tail' ? '#ff3a2a' : '#ffffff', emissive: name === 'tail' ? '#ff2a18' : '#ffffff', emissiveMap: o.material.map, emissiveIntensity: 0.35, roughness: 0.3, envMap });
      if (name === 'tail') tail = made[name];
    }
    o.material = made[name];
  });
  playerBody.add(car);
}).catch((e) => {
  // No model, no problem: drive the simple car instead.
  console.warn('Car model did not load', e);
  playerBody.add(mesh(geo.player, paint));
});

/* ---------- Traffic ---------- */
const spare = {}, shown = new Map();
const blinkGeo = new THREE.BoxGeometry(0.34, 0.2, 0.12);
const blinkMat = new THREE.MeshBasicMaterial({ color: '#ffb020' });
function takeCar(c) {
  const kinds = geo[c.type], key = c.type + (c.id % kinds.length);
  let o = spare[key]?.pop();
  if (!o) {
    o = mesh(kinds[c.id % kinds.length], paint);
    o.userData.key = key;
    if (c.weaves) o.userData.blink = [-1, 1].map((side) => {
      const l = new THREE.Mesh(blinkGeo, blinkMat);
      l.position.set(side * 0.86, 0.8, 2.24);
      o.add(l);
      return l;
    });
    scene.add(o);
  }
  o.visible = true;
  return o;
}
function drawTraffic(time) {
  const alive = new Set();
  for (const c of sim.cars) {
    alive.add(c.id);
    if (!shown.has(c.id)) shown.set(c.id, takeCar(c));
    const o = shown.get(c.id);
    o.position.set(c.x, c.type === 'fuel' ? 0.25 + Math.sin(time * 4) * 0.15 : 0, c.z);
    o.rotation.y = c.type === 'fuel' ? Math.sin(time * 2) * 0.5 : c.yaw;
    if (o.userData.blink) o.userData.blink.forEach((l, i) => { l.visible = c.signal === (i ? 1 : -1) && time % 0.28 < 0.16; });
  }
  for (const [id, o] of shown) if (!alive.has(id)) {
    o.visible = false;
    (spare[o.userData.key] ??= []).push(o);
    shown.delete(id);
  }
}

/* ---------- Smoke and sparks ---------- */
class Bits {
  constructor(geometry, material, count) {
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.frustumCulled = false;
    this.items = Array.from({ length: count }, () => ({ life: 0 }));
    this.next = 0;
    this.dummy = new THREE.Object3D();
    scene.add(this.mesh);
  }
  add(x, y, z, vx, vy, vz, size, life, grow) {
    Object.assign(this.items[this.next], { x, y, z, vx, vy, vz, size, life, full: life, grow, spin: Math.random() * 6 });
    this.next = (this.next + 1) % this.items.length;
  }
  update(dt, gravity) {
    const d = this.dummy;
    this.items.forEach((p, i) => {
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= gravity * dt;
        p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt;
      }
      const t = Math.max(0, p.life / p.full || 0);
      d.position.set(p.x || 0, p.y || 0, p.z || 0);
      d.rotation.set(p.spin || 0, (p.spin || 0) * 2, 0);
      d.scale.setScalar(t > 0 ? p.size * (1 + p.grow * (1 - t)) * Math.min(1, t * 2.2) : 0);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const smoke = new Bits(new THREE.IcosahedronGeometry(0.34, 1),
  new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#6b645e', transparent: true, opacity: 0.3, depthWrite: false }), 110);
const sparks = new Bits(new THREE.BoxGeometry(0.1, 0.1, 0.34), new THREE.MeshBasicMaterial({ color: '#ffd45a' }), 70);
const spread = (n) => (Math.random() - 0.5) * n;

let puff = 0;
function exhaust(dt) {
  puff += dt * (sim.boosting ? 34 : sim.spin ? 44 : sim.v < CRUISE - 4 && sim.fuel > 0 ? 20 : 6);
  while (puff > 1) {
    puff--;
    const side = Math.random() < 0.5 ? -1 : 1;
    smoke.add(sim.x + side * 0.5 + spread(0.2), 0.35, 2.5, side * 0.4 + spread(0.8), 0.9, 3 + sim.v * 0.06, 0.75, 0.6 + Math.random() * 0.35, 1.7);
  }
  if (Math.random() < dt * 7) {
    const c = sim.cars.find((o) => o.type !== 'fuel' && o.z > -45 && Math.random() < 0.4);
    if (c) smoke.add(c.x + spread(0.8), 0.35, c.z + c.l / 2, spread(0.6), 0.7, 5, 0.6, 0.6, 1.6);
  }
}

/* ---------- Screen text ---------- */
const store = { get best() { try { return +localStorage.overtakeBest || 0; } catch { return 0; } }, set best(v) { try { localStorage.overtakeBest = v; } catch {} } };
const last = {};
const write = (id, v) => { if (last[id] !== v) $(id).textContent = last[id] = v; };
function hud() {
  write('score', String(sim.score).padStart(6, '0'));
  write('speed', String(Math.round(sim.v * 3.6)));
  write('dist', (sim.distance / 1000).toFixed(1));
  const f = Math.ceil(sim.fuel);
  if (last.fuel !== String(f).padStart(3, '0')) $('bar').style.transform = `scaleX(${f / 100})`;
  write('fuel', String(f).padStart(3, '0'));
  $('fuelPanel').classList.toggle('low', f <= 25);
}
const probe = new THREE.Vector3();
function pop(text, x, z, colour = '#fff') {
  probe.set(x, 1.6, z).project(camera);
  const el = document.createElement('span');
  el.textContent = text;
  el.style.cssText = `left:${(probe.x + 1) * 50}%;top:${(1 - probe.y) * 50}%;color:${colour}`;
  el.onanimationend = () => el.remove();
  $('pops').append(el);
}

/* ---------- Start, pause, finish ---------- */
let paused = false;
const phase = (p) => { document.body.dataset.phase = p; };
function begin() {
  audio.wake();
  if (paused) { paused = false; phase('playing'); return; }
  $('pops').replaceChildren();
  sim.start();
  phase('playing');
  $('go').blur();
}
function pause() {
  if (sim.phase !== 'playing' || paused) return;
  paused = true;
  release();
  $('title').textContent = 'Paused';
  $('lead').textContent = 'The road will wait for you.';
  $('lead').hidden = false;
  $('results').hidden = true;
  $('go').textContent = 'Keep driving';
  phase('paused');
  $('go').focus({ preventScroll: true });
}
function finish() {
  const record = sim.score > store.best;
  if (record) store.best = sim.score;
  $('title').textContent = 'Out of fuel';
  $('lead').textContent = 'That is a new best score.';
  $('lead').hidden = !record;
  $('rScore').textContent = sim.score.toLocaleString('en');
  $('rDist').textContent = (sim.distance / 1000).toFixed(1) + ' km';
  $('rCars').textContent = sim.passed;
  $('rBest').textContent = store.best.toLocaleString('en');
  $('results').hidden = false;
  $('go').textContent = 'Drive again';
  phase('over');
  $('go').focus({ preventScroll: true });
}

/* ---------- Input ---------- */
const keys = new Set(), touches = new Map(), pedal = { gas: false, brake: false };
const MAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'brake' };
function release() {
  keys.clear(); touches.clear(); pedal.gas = pedal.brake = false;
  document.querySelectorAll('#pedals .on').forEach((b) => b.classList.remove('on'));
}
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const running = sim.phase === 'playing' && !paused;
  if (e.code === 'KeyM' && !e.repeat) return audio.toggle();
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) return paused ? begin() : pause();
  if (!running) {
    if (e.code === 'Enter' && !e.repeat && document.activeElement !== $('go')) begin();
    return;
  }
  if (MAP[e.code]) { keys.add(MAP[e.code]); e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(MAP[e.code]));
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => document.hidden && pause());
$('go').addEventListener('click', begin);
canvas.addEventListener('pointerdown', (e) => {
  if (sim.phase === 'playing' && !paused) touches.set(e.pointerId, e.clientX < innerWidth / 2 ? -1 : 1);
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => touches.delete(e.pointerId));
for (const id of ['gas', 'brake']) {
  const b = $(id), set = (v) => { pedal[id] = v; b.classList.toggle('on', v); };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); set(true); });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => set(false));
}
addEventListener('contextmenu', (e) => e.preventDefault());
function readInput() {
  let steer = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
  for (const side of touches.values()) steer += side;
  return { steer: Math.max(-1, Math.min(1, steer)), gas: keys.has('gas') || pedal.gas, brake: keys.has('brake') || pedal.brake };
}

/* ---------- Camera ---------- */
let far = 1, quality = Math.min(devicePixelRatio || 1, 1.5), push = 0, shake = 0;
function resize() {
  const aspect = innerWidth / innerHeight;
  renderer.setPixelRatio(quality);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  far = Math.max(1, Math.min(2.1, 0.94 / aspect)); // narrow screens step back to fit the road
}
addEventListener('resize', resize);
resize();
function aim(dt) {
  const boost = Math.max(0, (sim.v - CRUISE) / (TOP - CRUISE));
  push += (boost - push) * (1 - Math.exp(-3 * dt));
  shake = Math.max(0, shake - dt * 1.8);
  const k = far * (1 + push * 0.09), j = calm.matches ? 0 : shake * shake * 0.7;
  camera.position.set(sim.x * 0.35 + spread(j), 11 * k + spread(j), 12.2 * k);
  camera.rotation.set(-0.558, 0, 0);
}

/* ---------- Loop ---------- */
let lean = 0, scrapeWait = 0, time = 0;
function advance(dt) {
  time += dt;
  sim.step(dt, readInput());
  const move = sim.v * dt;
  for (const c of road) c.position.z += move;
  while (road[0].position.z - CHUNK > 28) { const c = road.shift(); c.visible = false; pile.push(c); }
  extendRoad();

  for (const e of sim.events.splice(0)) {
    if (e.type === 'crash') {
      audio.crash(); shake = 1;
      for (let i = 0; i < 22; i++) sparks.add(e.x, 0.8, e.z, spread(14), 3 + Math.random() * 5, spread(14), 1.2, 0.5 + Math.random() * 0.3, 0);
      for (let i = 0; i < 12; i++) smoke.add(e.x + spread(2), 0.6, e.z + spread(2), spread(4), 1.5, 4 + spread(4), 1.5, 0.9, 1.6);
      pop('−10 fuel', e.x, e.z, '#ff9a8c');
    } else if (e.type === 'fuel') { audio.pickup(); pop('+28 fuel', e.x, e.z - 2, '#7dffac'); }
    else if (e.type === 'close') { audio.close(); pop('Close! +100', e.x, -1, '#ffe35c'); }
    else if (e.type === 'pass') { audio.pass(); pop('+50', e.x, -1); }
    else if (e.type === 'over') { audio.over(); finish(); }
  }
  scrapeWait -= dt;
  if (sim.scraping && sim.v > 8 && scrapeWait <= 0) {
    scrapeWait = 0.05;
    audio.scrape();
    for (let i = 0; i < 2; i++) sparks.add(sim.x + sim.scraping * 1.05, 0.6, spread(3), -sim.scraping * 3 + spread(3), 2 + Math.random() * 2, 12, 0.9, 0.35, 0);
  }
  exhaust(dt);
  smoke.update(dt, -0.4);
  sparks.update(dt, 16);
}
function draw(dt) {
  lean += (sim.vx - lean) * (1 - Math.exp(-10 * dt));
  player.position.x = sim.x;
  const turn = sim.spin ? (1 - sim.spin / 1.1) : 0;
  player.rotation.y = -lean * 0.022 - (turn ? (1 - (1 - turn) ** 2) * Math.PI * 4 : 0);
  playerBody.rotation.z = lean * 0.007;
  playerBody.position.y = Math.sin(time * 38) * 0.008;
  if (!paused) for (const w of wheels) w.rotation.x -= (sim.v * dt) / 0.36;
  if (tail) tail.emissiveIntensity = readInput().brake && sim.phase === 'playing' ? 2.2 : 0.5;
  player.visible = !(sim.safe > 0 && !sim.spin && time % 0.18 < 0.07);
  drawTraffic(time);
  aim(dt);
  hud();
  audio.drive(sim.v, sim.boosting, sim.phase === 'playing' && !paused);
  renderer.render(scene, camera);
}

let before = performance.now(), slow = 0, frames = 0;
const manual = new URLSearchParams(location.search).has('manual');
function frame(now) {
  const gap = (now - before) / 1000;
  before = now;
  const dt = Math.min(0.05, gap);
  if (!paused) {
    if (dt > 0) { advance(dt / 2); advance(dt / 2); }
    // If the computer cannot keep up, draw fewer pixels.
    if (gap < 0.5 && ++frames > 60) {
      slow += (gap - slow) * 0.03;
      if (slow > 0.024 && quality > 0.75) { quality = Math.max(0.75, quality - 0.25); slow = 0; frames = 0; resize(); }
    }
  }
  draw(dt);
  requestAnimationFrame(frame);
}
if (manual) carReady.then(() => draw(0.016)); else requestAnimationFrame(frame);

// Handles for the browser tests
window.__game = { THREE, scene, camera, carReady, sim, begin, pause, keys, renderer, run(seconds) { for (let t = 0; t < seconds; t += 1 / 60) advance(1 / 60); draw(1 / 60); }, get quality() { return quality; }, get slow() { return slow; } };
