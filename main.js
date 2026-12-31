import * as THREE from './vendor/three.min.js';
import { createWorld, bed } from './world.js';
import { createDrive, RADIUS } from './drive.js';
import { vehicleGeometries, createTraffic } from './models.js';
import { createScenery } from './scenery.js';
import { createCity } from './city.js';
import { lightCity } from './city-models.js';
import { createDriveway } from './driveway.js';
import { createSky, TIMES } from './sky.js';
import { createPost } from './post.js';
import { loadSurfaceTexture, surfaceMaterial } from './surface.js';
import { finishCar, finishModel } from './car-finish.js';
import { CARS } from './cars.js';
import { createCockpit } from './cockpit.js';
import * as audio from './audio.js';
import { createInput } from './input.js';
import { light } from './light.js';
import { createQuality } from './quality.js';
import { createCamera } from './camera.js';
import { createParticles } from './particles.js';
import { createPeople, createWalker } from './people.js';
import { createPeopleView } from './people-models.js';
import { createDoor } from './doors.js';
import { createUI } from './ui.js';
import { createHall } from './garage.js';
import { PARTS, partsOf, choiceOf, tuned, chart } from './tune.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)'), weak = matchMedia('(pointer: coarse)').matches;
const manual = new URLSearchParams(location.search).has('manual');
const store = {
  get(k, or) { try { const v = JSON.parse(localStorage['overtake.' + k]) ?? or; return typeof v === typeof or && Array.isArray(v) === Array.isArray(or) ? v : or; } catch { return or; } }, // a broken value counts as none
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
// Between the big steps the browser gets a moment to draw the bar
const step = (part) => { $('load').hidden = false; $('load').firstChild.style.transform = `scaleX(${part})`; return new Promise((done) => setTimeout(done, 20)); };
await step(0.05); const world = createWorld(), sim = createDrive(world);
await step(0.15); const sky = createSky(renderer, scene), post = createPost(renderer, sky, { light: weak });
await step(0.2);
const people = createPeople(world), walker = sim.walker = createWalker(world); if (weak) people.most = 12;
const maps = loadSurfaceTexture(renderer, weak ? 256 : 512);
sky.set(store.get('time', 'evening') in TIMES ? store.get('time', 'evening') : 'evening');
const seen = { sky: sky.uniforms }; // glass and wet ground show the sky
const material = surfaceMaterial(maps.texture, { ...seen }), paint = surfaceMaterial(maps.texture, { ...seen, envMap: sky.env, envMapIntensity: 0.6 });
const roadMaterial = surfaceMaterial(maps.texture, { ...seen }, 'road'), landMaterial = surfaceMaterial(maps.texture, { ...seen }, 'land');
await step(0.25); const scenery = createScenery(world, { scene, material, road: roadMaterial, land: landMaterial, sky, weak });
await step(0.35); const city = createCity(world, { scene, material, sky, weak });
lightCity(world, city.parts.glowing); // the light of all lamps, shops and neon on the ground
await step(0.45);
const geo = vehicleGeometries();
const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };

const crowd = createPeopleView(scene, { sky }); people.fill(sim); // also behind the menu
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
// The last few cars are kept, so going back to one of them is instant
const garage = {}, ids = Object.keys(CARS);
let picked = 0, atHome = null; // atHome: resolves when the cars in front of the house are there
function loadCar(id) {
  return garage[id] ??= new THREE.GLTFLoader().loadAsync(CARS[id].file).then(({ scene: model }) => {
    if (id !== 'porsche') return { model, ...finishModel(model, sky.env, CARS[id]) };
    const done = finishCar(model, sky.env), all = { model, wheels: [], front: [], tail: done.tail ? [done.tail] : [], headLamps: done.headLamps ? [done.headLamps] : [], materials: done.materials };
    for (const w of done.wheels) if (w.name.includes('front')) { all.front = splitWheels(w); all.wheels.push(...all.front.map((f) => f.spin)); } else all.wheels.push(w);
    return all;
  }).catch((e) => { delete garage[id]; throw e; });
}
// Frees the memory of cars that are neither driven, nor parked at home, nor driven lately
async function forget(keep) {
  for (const id of Object.keys(garage)) {
    if (keep.includes(id)) continue;
    const loading = garage[id], car = await loading.catch(() => null);
    if (!car || garage[id] !== loading || look.want === id || look.car === id || driveway.stand.some((s) => s?.id === id)) continue;
    delete garage[id]; car.model.removeFromParent();
    car.model.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    for (const m of car.materials) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); }
  }
}
// The lamps above the player (overhead below) light only the car that is being driven
function underLamps(car, on) { for (const m of car.materials) if (on !== 'UNDER_LAMPS' in (m.defines ??= {})) { if (on) m.defines.UNDER_LAMPS = ''; else delete m.defines.UNDER_LAMPS; m.needsUpdate = true; } }
const driveway = createDriveway(scene, world, surfaceMaterial(maps.texture, { ...seen, envMap: sky.env, envMapIntensity: 0.6, side: THREE.DoubleSide }), weak ? null : parkedCar);
// A car as it stands in front of the house: in its own colours, wheels straight, lamps off
async function parkedCar(id) {
  const car = await loadCar(id); if (look.car === id) return null;
  const up = tuned(CARS[id], tunes[id]).raise; paintCar(car, CARS[id], tunes[id]); underLamps(car, false);
  for (const w of car.wheels) if (!car.front.some((f) => f.spin === w)) w.position.y = (w.userData.y ??= w.position.y) - up;
  for (const f of car.front) { f.hub.position.y = (f.y ??= f.hub.position.y) - up; f.hub.rotation.y = 0; }
  for (const m of car.tail) m.emissiveIntensity = 0.15; for (const m of car.headLamps) m.emissiveIntensity = 0;
  if (!manual) { const was = renderer.getRenderTarget(); renderer.setRenderTarget(post.main); renderer.compile(car.model, camera, scene); renderer.setRenderTarget(was); await post.warm(); }
  return { model: car.model, up };
}
const tunes = store.get('tunes', {}), hall = createHall(renderer);
const colours = (car, names) => car.materials.filter((m) => names.includes(m.name.split('~')[0]));
const has = (car) => ({ rim: colours(car, ['rim', 'silver wheel']).length > 0, glass: colours(car, ['glass', 'window']).length > 0 });
let raise = 0, current = null;
// Lets the wheels stay on the ground when the body stands higher or lower
function stance() { for (const w of wheels) if (!front.some((f) => f.spin === w)) w.position.y = (w.userData.y ??= w.position.y) - raise; for (const f of front) f.hub.position.y = (f.y ??= f.hub.position.y) - raise; }
// Puts the chosen parts on a loaded car. choice may be something that is only being looked at.
function wear(car, spec, choice) { paintCar(car, spec, choice); raise = tuned(spec, choice).raise; stance(); }
function paintCar(car, spec, choice) {
  const can = partsOf(spec, has(car));
  for (const [part, names] of [['paint', ['paint']], ['wheels', ['rim', 'silver wheel']], ['tint', ['glass', 'window']]]) {
    const id = can.includes(part) ? choiceOf(choice, part) : 'own';
    if (part === 'tint') names.push(...(spec.id === 'porsche' ? [] : []));
    for (const m of colours(car, names)) { if (spec.id === 'porsche' && m.name === 'glass') continue; m.userData.own ??= m.color.clone(); id === 'own' ? m.color.copy(m.userData.own) : m.color.set(id); }
  }
}
// Builds the shaders of a car in the background, for the road and for the hall, so that nothing stands still meanwhile
async function prepare(model) {
  if (manual || model.userData.prepared) return; model.userData.prepared = true;
  const was = renderer.getRenderTarget(); renderer.setRenderTarget(post.main); renderer.compile(model, camera, scene); renderer.compile(model, hall.camera, hall.scene); renderer.compile(hall.scene, hall.camera); renderer.setRenderTarget(was);
  await post.warm();
}
async function pick(id) {
  const turn = ++picked, spec = CARS[id];
  try {
    const car = await loadCar(id);
    if (turn !== picked) return; // another car was chosen in the meantime
    underLamps(car, true);
    if (car.door === undefined) car.door = createDoor(car.model, id); // before the shaders, so that the first opening does not wait for them
    await prepare(car.model); if (turn !== picked) return;
    hall.leave(); shell.clear(); shell.add(car.model); current = car;
    ({ wheels, front, tail, headLamps } = car); look.car = id; store.set('car', id); dress();
    const recent = [id, ...store.get('recent', []).filter((c) => c !== id && c in CARS)].slice(0, 4); store.set('recent', recent); atHome = driveway.show(id, recent, tunes); atHome.then(() => forget(recent));
  } catch (e) {
    console.warn('Car model did not load', e);
    if (turn !== picked) return;
    if (!shell.children.length) { shell.add(mesh(geo.player, paint)); cockpit.fit(sim.car); }
    look.want = look.car ?? 'porsche'; look.failed = spec.name;
  }
  if (ui.screen === 'garage') hallCar(); else snapshot(); tiles();
}
// The saved parts of the chosen car, on the car and in its numbers
function dress() {
  const spec = CARS[look.car], mine = tunes[look.car]; if (!current) return;
  wear(current, spec, mine); sim.car = tuned(spec, mine);
  let colour = null; current.model.traverse((o) => { if (o.isMesh && !colour && o.material.name.startsWith('paint')) colour = o.material.color; }); cockpit.fit(spec, colour);
}

function setTime(key) {
  sky.set(key); store.set('time', key); ui.refresh(); tiles();
}

// A soft dark patch under each car, so nothing seems to float. It lies above the paving at home, which is 4 cm high
const underGeo = new THREE.PlaneGeometry(2.7, 5.5).rotateX(-Math.PI / 2), under = new THREE.InstancedMesh(underGeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4( position, 1.0 ); }',
  fragmentShader: 'varying vec2 vUv; void main() { vec2 p = abs( vUv ); float d = length( max( p - vec2( 0.45, 0.62 ), 0.0 ) / vec2( 0.55, 0.38 ) ); gl_FragColor = vec4( 0.0, 0.0, 0.0, 0.62 * smoothstep( 1.0, 0.0, d ) ); }',
}), 64);
under.frustumCulled = false; under.renderOrder = 6; scene.add(under);

/* ---------- Traffic, and shadows under cars ---------- */
await step(0.5); const traffic = createTraffic(scene, { envMap: sky.env }), dummy = new THREE.Object3D(); traffic.setParked?.(world.parked ?? []);
function drawSmall() {
  let n = 0;
  const patch = (x, y, z, h, p, r, l, lift) => { dummy.position.set(x, y + 0.055, z); dummy.rotation.set(p, h, r, 'YXZ'); dummy.scale.set(1 + lift * 0.4, 1, (l / 4.6) * (1 + lift * 0.3)); dummy.updateMatrix(); under.setMatrixAt(n++, dummy.matrix); };
  if (sim.air < 0.5) patch(sim.x, world.ground(sim.x, sim.z, sim.y), sim.z, sim.h, sim.pitch, sim.roll, sim.car.length, sim.air * 2);
  for (const c of sim.cars) if (n < 64) patch(c.x, c.y, c.z, c.h, c.pitch, 0, c.l, 0);
  for (const s of driveway.stand) if (s && n < 64) { const { x, y, z } = s.group.position; patch(x, y - 0.03, z, s.group.rotation.y, 0, 0, CARS[s.id].length, 0); }
  under.count = n; under.instanceMatrix.needsUpdate = true; dummy.rotation.order = 'XYZ';
}

/* ---------- Smoke, dust, spray, sparks and tyre marks ---------- */
const particles = createParticles(scene, { light, sky, world });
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
    const x = sim.x - fx * 1.3 - fz * 0.8 * side, z = sim.z - fz * 1.3 + fx * 0.8 * side, y = world.ground(x, z, sim.y) + 0.015, ox = sim.pivot ? (x - sim.x) * 0.085 : wx, oz = sim.pivot ? (z - sim.z) * 0.085 : wz, now = [x + ox, y, z + oz, x - ox, y, z - oz], was = markAt[i];
    if (was && Math.hypot(was[0] - now[0], was[2] - now[2]) < 0.35) return;
    if (was) { markPos.set(was, markNext * 12); markPos.set(now, markNext * 12 + 6); markNext = (markNext + 1) % MARKS; markGeo.attributes.position.needsUpdate = true; }
    markAt[i] = now;
  });
}
function tyres(dt) {
  const ground = !sim.air && sim.wet <= 0, launch = sim.gas && sim.ahead < 9 && sim.ahead > 0.2, lock = (sim.hand || sim.brake > 0.5) && sim.speed > 8;
  particles.trail(sim, dt); tyreMarks(ground && sim.onRoad && (sim.slip > 0.12 || launch || lock || Math.abs(sim.pivot) > 0.3));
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
let loaded = new URLSearchParams(location.search).has('manual'), eager = false; // eager: Drive was pressed before everything was loaded
let paused = false, results = null, bare = false, came = null; // came: from where the garage was opened
const phase = (p) => { document.body.dataset.phase = p; };
const bestKey = () => 'best.' + sim.mode, best = () => store.get(bestKey(), sim.mode === 'fuel' ? store.get('best', 0) : 0);
function keepBest() { const record = sim.score > best(); if (record) store.set(bestKey(), sim.score); return record; }
sim.mode = store.get('mode', 'infinite') === 'fuel' ? 'fuel' : 'infinite'; sim.traffic = store.get('traffic', true);
const TIME_NAMES = { noon: 'Noon', evening: 'Evening', dusk: 'Dusk', night: 'Night' };
function tiles() {
  const spec = CARS[look.car ?? look.want ?? 'porsche'];
  ui.menu({ car: spec.name, facts: look.failed ? `The ${look.failed} did not load. Please try again.` : `Top speed ${Math.round(spec.top * 3.6)} km/h${spec.pivot ? ', can spin on the spot' : ''}`,
    credit: `<a href="${spec.from}" target="_blank" rel="noopener">${spec.name}</a> by ${spec.by}, modified, <a href="${spec.license[1]}" target="_blank" rel="noopener">${spec.license[0]}</a>. <button>All credits</button>`,
    mode: sim.mode, traffic: sim.traffic, time: TIME_NAMES[sky.key] + (store.get('rain', false) ? ', rain' : ', dry'), best: best().toLocaleString('en'), phase: document.body.dataset.phase, results });
}
// Phones drive off by themselves, so there the first drive starts in the lane in front of the house, not across the street
function onRoad() {
  const { home } = world, e = home && world.edges[home.edge]; if (!e) return;
  const dir = home.side < 0 && !e.oneway ? -1 : 1, p = world.along(e, home.s), k = world.laneAt(e, dir, 0) * dir;
  sim.place(p.x - p.tz * k, p.z + p.tx * k, Math.atan2(-p.tx * dir, -p.tz * dir));
}
function begin() {
  audio.wake(); quality.settle(); results = null;
  if (controls.tilt && input.tilt !== 'on') tilting(); else input.calibrate();
  if (paused) paused = false; else { $('pops').replaceChildren(); walker.enter(); sim.start(); if (weak) onRoad(); people.fill(sim); }
  look.snap = true; phase('playing'); ui.go('drive');
}
function pause() {
  if (sim.phase !== 'playing' || paused) return;
  paused = true; keepBest(); release(); audio.quiet(); phase('paused'); tiles(); ui.go('menu');
}
function finish() {
  walker.enter();
  keepBest(); results = [sim.score.toLocaleString('en'), (sim.distance / 1000).toFixed(1) + ' km', String(sim.passed), best().toLocaleString('en')];
  release(); phase('over'); tiles(); ui.go('menu');
}
function setMode() {
  keepBest(); sim.score = 0; sim.mode = sim.mode === 'fuel' ? 'infinite' : 'fuel'; store.set('mode', sim.mode); results = null;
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
  const cars = part === 'car', options = cars ? ids.map((id) => ({ id, name: CARS[id].name.replace(/^(Ferrari|Porsche|Toyota|Tata|Mahindra|Honda|Mazda|Datsun|Nissan|BMW|Lancia|Chevrolet|Ford|Dodge|Lamborghini|Aston Martin) /, ''), picture: thumb(id) })) : PARTS[part].options.map((o) => (o.id === 'own' && !o.colour ? { ...o, picture: thumb(look.car) } : o));
  const option = cars ? look.want : choiceOf(looking, part), chosen = options.find((o) => o.id === option);
  ui.garage({ parts: can.map((id) => ({ id, name: id === 'car' ? 'Car' : PARTS[id].name })), part, options, option, now, then,
    name: cars ? spec.name : chosen.name, text: cars ? `Top speed ${Math.round(spec.top * 3.6)} km/h. Model by ${spec.by}, ${spec.license[0]}.` : chosen.text,
    button: cars ? 'Drive this car' : saved ? 'On the car' : 'Select', ready: cars || !saved });
}
function openGarage(from) { came = from; if (from === 'drive') { paused = true; keepBest(); release(); audio.quiet(); phase('paused'); } part = 'car'; hallCar(); ui.go('garage'); }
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
for (const k of ['sensitivity', 'distance', 'blur']) if (!Number.isFinite(controls[k])) controls[k] = k === 'blur' ? 0.6 : 1;
Object.assign(sim.assists, store.get('assists', {}));
const input = createInput({ canvas, pedals: { gas: $('gas'), brake: $('brake') }, coarse: weak, settings: controls }), { keys, release } = input;
function act(a) {
  if (ui.action(a)) return;
  if (a === 'pause') paused ? begin() : pause();
  else if (a === 'sound') audio.toggle();
  else if (a === 'time') { const k = Object.keys(TIMES); setTime(k[(k.indexOf(sky.key) + 1) % k.length]); }
  else if (a === 'reset') { if (walker.on) walker.leave(sim); else { sim.reset(); people.fill(sim); } look.snap = true; }
  else if (a === 'door') door();
  else if (a === 'camera') setView((look.view + 1) % NAMES.length);
  else if (a === 'traffic') setTraffic();
  else if (a === 'display') { bare = !bare; ui.bare(bare); }
}
input.onAction(act);
// Out of the car and in again
const REACH = 1.7; let stood = 0; // metres from the side of the car, and how long it has been standing
function door() {
  if (!driving() || walker.trip) return;
  if (walker.on) { if (walker.gap(sim) < REACH) { if (!walker.board(sim)) { walker.enter(); audio.thud(0.2); look.snap = true; } } else pop('Walk to your car to get in.', walker.x, walker.y, walker.z); }
  else if (sim.speed > 1.5 || sim.air || sim.wet > 0) pop('Stop the car to get out.', sim.x, sim.y, sim.z);
  else if (walker.leave(sim, true)) { if (!walker.trip) audio.thud(0.2); look.snap = true; stood = 0; } else pop('There is no room to get out here.', sim.x, sim.y, sim.z);
}
$('door').addEventListener('click', () => { $('door').blur(); door(); });
function doorSign(dt) {
  stood = sim.speed < 1 ? stood + dt : 0; const text = walker.trip ? '' : walker.on ? (walker.gap(sim) < REACH ? 'Get in' : '') : stood > 1.2 && !sim.pivot ? 'Get out' : '';
  if ($('door').dataset.text !== text) { $('door').dataset.text = text; $('door').hidden = !text; $('door').lastChild.textContent = text; }
  document.body.classList.toggle('walking', walker.on);
}
let turning = null; // on foot the mouse turns the view while a button is held
canvas.addEventListener('pointerdown', (e) => { if (walker.on && e.pointerType === 'mouse') turning = e.clientX; });
addEventListener('pointermove', (e) => { if (turning === null) return; walker.turn((turning - e.clientX) * 0.006); turning = e.clientX; });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { turning = null; });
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
  controls: () => ({ title: 'Controls', rows: weak ? [{ html: 'Drag a finger left or right to steer.' }, { html: 'The car drives by itself. The buttons brake or go faster. Press both for the handbrake.' }, { html: 'G-Turn in the Fortuner: stop, press both buttons and steer. The car spins on the spot.' }] : [
    { head: 'Keyboard' }, key('↑ ↓', 'Gas and brake'), key('← →', 'Steer'), key('Space', 'Handbrake'), key('Space + ← →', 'G-Turn: spin on the spot, standing still in the Fortuner'), key('C', 'Change the camera'), key('R', 'Back to the road'), key('F', 'Get out of the car, and in again'), key('N', 'Traffic on or off'), key('T', 'Time of day'), key('H', 'Hide or show the display'), key('M', 'Sound on or off'), key('Esc', 'Menu'),
    { head: 'On foot' }, key('↑ ↓ ← →', 'Walk'), key('Shift', 'Run'), key('Space', 'Jump'), { html: 'Hold a mouse button and move the mouse to look around.' },
    { head: 'Gamepad' }, key('RT LT', 'Gas and brake'), key('LS', 'Steer'), key('A', 'Handbrake'), key('A + LS', 'G-Turn: spin on the spot, standing still in the Fortuner'), key('Y', 'Change the camera'), key('X', 'Back to the road'), key('B', 'Get out of the car, and in again'), key('RT + A', 'On foot: run and jump'), key('RS', 'On foot: look around'), key('Start', 'Menu')] }),
  credits: () => ({ title: 'Credits', rows: [{ head: 'Cars' }, ...Object.values(CARS).map((c) => ({ html: `<a href="${c.from}" target="_blank" rel="noopener">${c.name}</a> by ${c.by}, modified, <a href="${c.license[1]}" target="_blank" rel="noopener">${c.license[0]}</a>` })), { head: 'Type' }, { html: 'Saira by Omnibus-Type, SIL Open Font License 1.1' }, { head: '3D engine' }, { html: 'Three.js, MIT License' }] }),
};
const ui = createUI({ device: () => input.device, lists, sound: audio, on: {
  drive: () => { if (!loaded) { eager = true; $('goNote').textContent = 'Starting in a moment'; } else if (current || look.failed) begin(); }, mode: setMode, traffic: setTraffic, garage: () => current && openGarage('menu'), leave: closeGarage,
  part: (id) => { part = id; looking = { ...tunes[look.car] }; wear(current, CARS[look.car], looking); hall.lift(raise); rack(); },
  option: (id) => { if (part === 'car') { look.failed = null; look.want = id; pick(id); rack(); } else { looking = { ...looking, [part]: id }; wear(current, CARS[look.car], looking); hall.lift(raise); rack(); } },
  select: () => { if (part === 'car') return closeGarage(); tunes[look.car] = { ...looking }; store.set('tunes', tunes); dress(); hall.lift(raise); rack(); },
} });

/* ---------- Camera ---------- */
const NAMES = ['Behind the car', 'Far behind the car', 'On the bonnet', 'Inside the car'];
const look = { h: sim.h, view: store.get('view', 0) % NAMES.length, snap: true, base: clamp(store.get('fov', 70), 55, 95), get shake() { return cam.kick; }, set shake(v) { cam.kick = v; } };
const cam = createCamera({ camera, world, calm, settings: { get fov() { return look.base; }, get distance() { return controls.distance; } }, seat: { group: cockpit.group, body } });
let time = 0;
// The player on foot as the camera sees them: it looks where the player turned the view, not where the body points
const afoot = Object.create(walker, { h: { get: () => walker.view }, car: { get: () => walker.car } }), here = () => (walker.on ? walker : sim);
const driving = () => sim.phase === 'playing' && !paused;
function aim(dt) {
  if (look.snap) { cam.cut(); look.snap = false; }
  cam.update(walker.on && driving() ? afoot : sim, dt, look.view, driving() ? 'playing' : 'ready'); look.h = cam.h;
  if (cam.fresh) { look.fresh = true; cam.fresh = false; }
}

/* ---------- Loop ---------- */
const heard = {}, asked = new URLSearchParams(location.search).get('quality');
let sharp = 1, whole = 1, canvasWas = ''; // size of the drawn picture against the screen, and of the canvas
function resize() {
  const most = Math.min(devicePixelRatio || 1, weak ? 1.7 : 1.5) /* phones use low, which draws 0.6 of this */, ratio = most * sharp, now = [innerWidth, innerHeight, most * whole].join();
  // A new size of the canvas stops everything for about 60 ms. So while driving only the picture behind it gets smaller
  if (now !== canvasWas) { canvasWas = now; renderer.setDrawingBufferSize(innerWidth, innerHeight, most * whole); }
  post.size(Math.round(innerWidth * ratio), Math.round(innerHeight * ratio), ratio); camera.aspect = innerWidth / innerHeight;
}
const quality = createQuality(renderer.getContext(), {
  choice: asked ?? store.get('quality', 'auto'), last: store.get('autoQuality', weak ? 'low' : 'medium'), save: (tier) => store.set('autoQuality', tier),
  apply(q, scale, all) { sharp = scale; whole = q.scale; if (all) { for (const part of [sky, post, scenery, city, traffic, particles]) part.setQuality?.(q); people.most = weak ? 12 : Math.round(16 + 24 * clamp(q.detail ?? 0.75, 0, 1)); } resize(); },
});
addEventListener('resize', resize); quality.start();
if (store.get('rain', false)) sky.setWeather(1, true);
const STANDING = { steer: 0, gas: 0, brake: 0, hand: true }; // the car while nobody sits in it
function advance(dt) {
  time += dt;
  sim.grip = 1 - 0.3 * light.wetness.value;
  sim.night = light.night.value; // fewer cars at night
  const wish = input.read(sim, walker.on);
  if (walker.on) {
    if (input.lookX) walker.turn(-input.lookX * dt * 2.6);
    const steps = walker.steps, open = walker.door; sim.step(dt, STANDING); walker.step(dt, wish, sim, people.list);
    if (walker.steps !== steps) audio.step(walker.v / 6); if (walker.landed) { walker.landed = false; audio.step(1); }
    if (!open && walker.door) audio.step(1); else if (open && !walker.door) audio.thud(0.25); // the door
    if (walker.seatedNow) { walker.seatedNow = false; look.snap = true; }
  } else { sim.step(dt, wish); input.vibrate(sim, sim.events); }
  people.night = light.night.value; people.rain = light.rainfall.value; people.step(dt, walker.on ? afoot : sim, sim, walker.on ? walker : null);
  for (const e of sim.events.splice(0)) {
    if (e.type === 'crash') {
      audio.crash(e.force); look.shake = clamp(e.force / 22, 0.5, 1.1);
      particles.emit('spark', e.x, e.y, e.z, sim.vx * 0.4, 2, sim.vz * 0.4, 36);
      particles.emit('smoke', e.x, e.y, e.z, 0, 0.8, 0, 8);
    } else if (e.type === 'scrape') {
      audio.scrape(e.force);
      particles.emit('spark', e.x, e.y - 0.1, e.z, sim.vx * 0.5, 0.6, sim.vz * 0.5, 5);
    } else if (e.type === 'close') { audio.close(); pop('Close pass +100', e.x, e.y, e.z, '#ffe27a'); }
    else if (e.type === 'drift') pop(`Drift +${e.points}`, e.x, e.y + 0.8, e.z, '#ffe27a');
    else if (e.type === 'jump') pop(`Jump +${e.points}`, e.x, e.y + 0.8, e.z, '#ffe27a');
    else if (e.type === 'land') { audio.thud(e.force); look.shake = Math.max(look.shake, e.force * 0.7); for (let i = 0; i < 10; i++) particles.emit(sim.onRoad ? 'smoke' : 'dust', e.x + spread(2), e.y + 0.2, e.z + spread(2), sim.vx * 0.3, 0.5, sim.vz * 0.3); }
    else if (e.type === 'kerb') { audio.kerb(e.force); look.shake = Math.max(look.shake, 0.12 * e.force); }
    else if (e.type === 'splash') { audio.splash(); for (let i = 0; i < 44; i++) particles.emit('spray', e.x + spread(2.5), 0.1, e.z + spread(2.5), sim.vx * 0.3 + spread(5), 3 + Math.random() * 6, sim.vz * 0.3 + spread(5), 1, 1.8); }
    else if (e.type === 'back') look.snap = true;
    else if (e.type === 'over') { audio.over(); finish(); }
    else if (e.type === 'garage') { if (current) openGarage('drive'); }
    else if (e.type === 'pump') audio.pump(true);
    else if (e.type === 'filled') { audio.pump(false, true); pop('The tank is full.', sim.x, sim.y, sim.z); }
  }
  tyres(dt); particles.update(dt, camera);
}
function draw(dt) {
  if (hall.open) { light.roofLight.value.setRGB(0, 0, 0); if (input.lookX) hall.turn(input.lookX * dt * 1.8); renderer.info.reset(); hall.draw(dt, sim.car, calm.matches); return; }
  sky.uniforms.clock.value = time;
  player.position.set(sim.x, sim.y, sim.z); player.rotation.set(sim.pitch, sim.h, sim.roll);
  body.rotation.set(sim.leanPitch, 0, sim.leanRoll); body.position.y = 0.012 + sim.heave + raise;
  const foot = walker.on && driving(), seat = driving() && look.view === 3 && !foot; document.body.classList.toggle('seat', seat);
  player.visible = !driving() || look.view !== 2 || foot; shell.visible = !seat; cockpit.group.visible = seat; sky.roof(seat && !sim.car.open);
  if (seat) cockpit.update(sim);
  current?.door?.swing(walker.on ? walker.door : 0);
  // The two rear wheels are one part of the model, the front ones are cut apart
  for (const w of wheels) if (!front.some((f) => f.spin === w)) { if (!paused) w.rotation.x -= (sim.wheels[w.name === 'wheel_rear_right' ? 3 : 2].spin * dt * RADIUS) / (w.userData.radius ?? RADIUS); w.position.y = (w.userData.y ??= w.position.y) + (sim.wheels[2].travel + sim.wheels[3].travel) / 2 - raise; }
  front.forEach((f, i) => { if (!paused) f.spin.rotation.x -= (sim.wheels[i].spin * dt * RADIUS) / (f.spin.userData.radius ?? RADIUS); f.hub.rotation.y = -sim.wheelAngle; f.hub.position.y = (f.y ??= f.hub.position.y) + sim.wheels[i].travel - raise; });
  for (const m of tail) m.emissiveIntensity = (sim.brake || sim.hand) && !walker.on ? 5 : 0.9;
  overhead(dt); drawSmall(); aim(dt); if (ui.screen === 'drive') hud(); doorSign(dt); crowd.update(people.list, walker.on && !(foot && look.view > 1) ? walker : null, camera); traffic.update(sim.cars, camera, dt);
  driveway.update(camera.position); sky.update(dt, camera); // also in the menu, so that rain can start there
  sky.headlights(sim.x, sim.y, sim.z, sim.h, sim.pitch, sky.time.night > 0.3 || light.rainfall.value > 0.3 ? 1 : 0);
  for (const m of headLamps) m.emissiveIntensity = light.headOn.value * 5;
  const ahead = 34 * Math.min(1, camera.aspect); sky.follow(here().x - Math.sin(look.h) * ahead, here().y, here().z - Math.cos(look.h) * ahead);
  city.showStation(sim.station && sim.station.far < 120 ? sim.station.station : null, sim.filling || 0); city.update(camera, dt, sim.clock, manual || !!look.fresh);
  scenery.update(camera, manual || !!look.fresh); look.fresh = false;
  Object.assign(heard, { car: sim.car.engine, rush: cam.rush, inside: driving() && !foot ? (look.view === 3 ? 1 : look.view === 2 ? 0.25 : 0) : 0, rpm: foot ? 0 : sim.rpm, gear: sim.gear, shift: sim.shift, load: sim.load, gas: sim.gas, speed: Math.max(sim.speed, Math.abs(sim.pivot) * 6), slipF: sim.slipF, slipR: sim.slipR, surface: sim.surface, onRoad: sim.onRoad, air: sim.air, rain: light.rainfall.value, on: sim.phase === 'playing' && !paused });
  audio.frame(heard, dt);
  if (heard.on) { audio.traffic(sim.cars, foot ? afoot : sim, dt); if (!sim.filling) audio.pump(false); }
  renderer.info.reset();
  const blur = calm.matches || weak || !driving() ? 0 : controls.blur * (look.view >= 2 ? 0.6 : 1);
  post.render(scene, camera, { blur, wet: sim.wet > 0 ? 0.6 : 0, dt, rush: cam.rush, car: driving() && !foot ? sim : null, particles });
}
let before = performance.now();
function frame(now) {
  const gap = (now - before) / 1000; before = now;
  const dt = clamp(gap, 0.001, 0.05);
  if (!paused) advance(dt);
  quality.before(); draw(dt); quality.after(gap, sim.phase === 'playing' && !paused);
  requestAnimationFrame(frame);
}
let loadedParts = 0; const loadSteps = 3, loadedOne = () => ui.loading(0.5 + (0.5 * ++loadedParts) / loadSteps);
// Lamps above the car: the roof of a petrol station, the garage, and street lamps at night
const lampsNear = [];
let lampsAt = 0;
function overhead(dt) {
  let r = 0, g = 0, b = 0; const night = light.night.value, dark = 0.12 + 0.88 * Math.min(1, night * 1.2);
  const under = (p, hw, hd, turn) => { const c = Math.cos(turn), q = Math.sin(turn), dx = sim.x - p.x, dz = sim.z - p.z; return clamp(Math.min(hw - Math.abs(dx * c - dz * q), hd - Math.abs(dx * q + dz * c)) / 3 + 0.8, 0, 1); };
  for (const s of world.stations) if (Math.abs(s.x - sim.x) + Math.abs(s.z - sim.z) < 60) { const k = under(s.canopy, s.canopy.hw, s.canopy.hd, s.turn) * dark * 1.05; r += k; g += k * 0.98; b += k * 0.94; }
  if (world.home) { const q = world.home.garage, k = under(q, q.hw, q.hd, world.home.turn) * dark * 1.2; r += k; g += k; b += k; }
  if (night > 0.3) {
    if ((lampsAt -= dt) < 0) { lampsAt = 0.5; lampsNear.length = 0; for (const l of world.lamps) if (Math.abs(l.x - sim.x) < 60 && Math.abs(l.z - sim.z) < 60) lampsNear.push(l); }
    for (const l of lampsNear) { const d = (l.x - sim.x) ** 2 + (l.z - sim.z) ** 2, k = night * 0.75 * Math.max(0, 1 - d / 210) ** 2; r += k; g += k * 0.78; b += k * 0.5; }
  }
  light.roofLight.value.r += (r - light.roofLight.value.r) * ease(12, dt); light.roofLight.value.g += (g - light.roofLight.value.g) * ease(12, dt); light.roofLight.value.b += (b - light.roofLight.value.b) * ease(12, dt);
}
ui.loading(0.5); tiles(); ui.go('menu');
const carReady = pick(look.want = store.get('car', 'porsche') in CARS ? store.get('car', 'porsche') : 'porsche').then(() => { snapshot(); loadedOne(); });
const mapsReady = maps.ready;
// Build every shader before the first drive, also those of smoke and sparks
// The graphics card does this in the background, so the menu and its progress bar stay alive.
function build() { const was = renderer.getRenderTarget(); post.sort(scene); renderer.setRenderTarget(post.main); renderer.compile(scene, camera); renderer.compile(particles.clouds, camera); renderer.setRenderTarget(was); return post.warm(); }
const shadersReady = manual ? Promise.resolve() : (aim(0.016), build());
mapsReady.then(loadedOne);
if (manual) Promise.all([carReady, mapsReady]).then(() => draw(0.016));
// If a step fails, the game starts anyway. Whoever pressed Drive too early sets off now.
const ready = manual ? Promise.all([carReady, mapsReady]) : Promise.all([shadersReady, carReady]).then(() => Promise.race([atHome, new Promise((r) => setTimeout(r, 4000))])).then(build).catch((e) => console.warn('Could not prepare everything', e)).then(() => { loaded = true; ui.loading(1); requestAnimationFrame(frame); $('goNote').textContent = ''; if (eager && ui.screen === 'menu') begin(); });

// Handles for the browser tests
window.__game = { people, walker, crowd, door, THREE, scene, camera, renderer, post, sky, scenery, city, traffic, world, sim, look, begin, pause, keys, input, setTime, pick, ids, carReady, mapsReady, ready, draw, run(seconds) { for (let t = 0; t < seconds; t += 1 / 60) { advance(1 / 60); aim(1 / 60); } draw(1 / 60); }, quality, light, particles, cam, ui, hall, snapshot, openGarage, closeGarage, act, tunes, dress, driveway, model: () => current.model };
