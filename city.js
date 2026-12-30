// Puts the models of the city into the world: buildings, stations, the home, lamps, traffic lights, boards, wires and small furniture.
// Everything that exists once or a few times lies in one big buffer and is drawn with one call (a BatchedMesh whose lists we fill
// ourselves), so nothing is built while driving. Things that repeat hundreds of times are instanced. The lights on the ground at
// night are flat shapes that the graphics card places alone, without real lamps.
import * as THREE from './vendor/three.min.js';
import { light } from './light.js';
import { SURFACE } from './textures.js';
import { Kit, PUT, lamp } from './scenery-models.js';
import { FADE, fadeReach, cityMaterial, signMaterial, cityBuilding, buildingKey, joined, trafficLight, billboard, pole, poleTurn, wires, arch, Shape, fuelSign } from './city-models.js';
import { station, stationPlan } from './stations.js';
import { home, homePlan } from './home.js';
import { skyline, solidHeight } from './hidden.js';

const MEDIUM = 0.75, SMOOTH = 1 + FADE, STATES = { red: 1, yellow: 2, green: 3 }, HEAD = 6.56, INSET = 1.2; // height of a street lamp; how much smaller houses count when they hide things

/* ---------- Joining many geometries into one buffer ---------- */
const FIELDS = [['position', 3, Float32Array, 1], ['normal', 3, Int8Array, 127], ['color', 3, Uint16Array, 65535], ['surface', 1, Float32Array, 1], ['glow', 1, Float32Array, 1], ['grid', 4, Float32Array, 1], ['lamp', 1, Float32Array, 1], ['uv', 2, Float32Array, 1]];
// parts: { geometry, from, to }. Each part gets start and count, its place in the index.
function pack(parts, names) {
  let points = 0, corners = 0; for (const p of parts) { points += p.geometry.attributes.position.count; corners += p.geometry.index ? p.geometry.index.count : p.geometry.attributes.position.count; }
  const out = new THREE.BufferGeometry(), index = new Uint32Array(corners), range = new Float32Array(points * 2);
  for (const [name, size, Type, scale] of FIELDS) {
    if (!names.includes(name)) continue;
    const wide = Type === Float32Array ? size : 4, data = new Type(points * wide); let o = 0; // the card wants steps of four bytes
    for (const { geometry: g } of parts) {
      const from = g.attributes[name], n = g.attributes.position.count;
      if (from) { const a = from.array; if (wide === size && scale === 1) data.set(a, o * size); else for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) { const v = a[i * size + k] * scale; data[(o + i) * wide + k] = Math.max(scale === 127 ? -scale : 0, Math.min(scale, Math.round(v))); } }
      o += n;
    }
    if (name === 'color') for (let i = 3; i < data.length; i += 4) data[i] = scale; // three.js takes the fourth number for opacity
    out.setAttribute(name, new THREE.BufferAttribute(data, wide, scale !== 1));
  }
  let base = 0, at = 0;
  for (const p of parts) {
    const g = p.geometry, n = g.attributes.position.count, count = g.index ? g.index.count : n;
    for (let i = 0; i < count; i++) index[at + i] = base + (g.index ? g.index.array[i] : i);
    for (let i = 0; i < n; i++) { range[(base + i) * 2] = p.from; range[(base + i) * 2 + 1] = p.to; }
    p.start = at; p.count = count; base += n; at += count;
  }
  out.setAttribute('range', new THREE.BufferAttribute(range, 2)); out.setIndex(new THREE.BufferAttribute(index, 1)); out.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return out;
}
const SOLID = ['position', 'normal', 'color', 'surface', 'glow', 'grid', 'lamp'], LETTERS = ['position', 'normal', 'color', 'glow', 'uv'];

export function createCity(world, { scene, material, sky, weak = false }) {
  const solid = cityMaterial(material), soft = cityMaterial(material), letters = signMaterial();
  for (const m of [soft, letters]) m.defines = { ...m.defines, CITY_FADE: '' };
  // The sky may change its mirror picture; ours follow the material they come from
  const follow = () => { for (const m of [solid, soft]) if (m.envMap !== material.envMap || m.envMapIntensity !== material.envMapIntensity) { m.envMap = material.envMap; m.envMapIntensity = material.envMapIntensity; m.needsUpdate = true; } };

  /* ---------- Things that stand alone or a few times ---------- */
  const models = new Map(), objects = [], shine = []; // shine: lights that wet ground mirrors
  // cuts: up to which distance each level is used, in metres. make(level) gives { geometry, signs, neon }
  function model(key, cuts, make, plan = null) {
    let m = models.get(key); if (m) return m;
    m = { cuts: cuts.slice(), parts: [], signs: [], low: 0, high: 0, wide: 0, neon: [] }; models.set(key, m);
    cuts.forEach((_, l) => {
      const made = make(l), given = made.geometry ? made : { geometry: made, neon: [] }, geometry = given.neon.length ? joined(given) : given.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      if (!l) { const b = geometry.boundingBox, x = Math.max(-b.min.x, b.max.x), z = Math.max(-b.min.z, b.max.z); m.wide = Math.hypot(x, z); m.low = b.min.y; m.high = b.max.y; m.neon = given.neon.map((n) => { n.geometry.computeBoundingBox(); return { colour: n.colour, at: n.geometry.boundingBox.getCenter(new THREE.Vector3()) }; }); }
      if (plan && l === 1) { const w = plan.w / 2 - INSET, d = plan.d / 2 - INSET, top = w > 1 && d > 1 ? solidHeight(geometry, w, d) : 0; if (top > 3) m.solid = { w, d, top }; }
      m.parts.push({ geometry }); m.signs.push(given.signs ? { geometry: given.signs } : null);
    });
    // Large things keep their details for longer, and tall ones can be seen from further away
    m.cuts = m.cuts.map((c) => (typeof c === 'function' ? c(m) : c));
    m.parts.forEach((p, l) => { p.from = l ? m.cuts[l - 1] : 0; p.to = m.cuts[l]; if (m.signs[l]) Object.assign(m.signs[l], { from: p.from, to: p.to }); });
    return m;
  }
  const add = (m, o, turn = o.turn ?? 0) => {
    objects.push({ m, x: o.x, y: o.y, z: o.z, turn });
    const c = Math.cos(turn), s = Math.sin(turn); for (const n of m.neon) shine.push({ x: o.x + n.at.x * c + n.at.z * s, y: o.y + n.at.y, z: o.z - n.at.x * s + n.at.z * c, ground: o.y, colour: new THREE.Color(n.colour), power: 0.7 });
  };
  const near = (m) => 50 + m.wide, middle = (m) => 170 + m.wide * 4, end = (m) => Math.min(2500, 260 + m.high * 130);
  for (const b of world.buildings) add(model(buildingKey(b), [near, middle, end], (l) => cityBuilding(b, l), b), b);
  const rounded = (o) => JSON.stringify(o, (k, v) => (typeof v === 'number' ? Math.round(v * 20) / 20 : v));
  for (const s of world.stations) { const where = stationPlan(s); add(model('station' + s.layout + s.brand + rounded(where), [near, 260, 1100], (l) => station(s.layout, s.brand, l, where)), s); }
  { const where = homePlan(world.home); add(model('home', [near, 260, 1300], (l) => home(l, where)), world.home); }
  for (const b of world.billboards ?? []) add(model(`billboard ${b.look} ${b.w} ${b.h}`, [70, 260, 1100], (l) => billboard(b.look, b.w, b.h, l)), b);
  (world.arches ?? []).forEach((a, i) => add(model(`arch ${a.width} ${i % 4}`, [80, 260, 1300], (l) => arch(a.width, i % 4, l)), a));
  for (const b of world.boards ?? []) add(model('board ' + b.kind, [230], () => { const k = new Kit(); PUT.boards(k, b); return k.build(); }), b);
  for (const o of world.fuelSigns ?? []) add(model(`fuel ${o.label} ${o.way} ${o.big}`, [45, 330], (l) => fuelSign(o.label, o.way, o.big, l)), o);
  let piece = 0; // Long things are cut into pieces, each around its own middle
  const cut = (points, size, cuts, make) => {
    for (let i = 0; i < points.length - 1; i += size) { const p = points.slice(i, i + size + 1), c = p[p.length >> 1], o = { x: c[0], y: c[1], z: c[2] }, own = p.map((q) => [q[0] - o.x, q[1] - o.y, q[2] - o.z]); add(model('piece' + piece++, cuts, (l) => make(own, l)), o); }
  };
  for (const line of world.poles ?? []) {
    cut(line, 3, [650], (p) => wires(p));
    line.forEach((p, i) => add(model('pole', [60, 700], (l) => pole(l)), { x: p[0], y: p[1], z: p[2] }, poleTurn(line, i)));
  }

  const all = [...models.values()], total = objects.length, blank = new THREE.BufferGeometry();
  const solidParts = all.flatMap((m) => m.parts), signParts = all.flatMap((m) => m.signs.filter(Boolean));
  const body = pack(solidParts, SOLID), signs = pack(signParts, LETTERS);
  for (const p of [...solidParts, ...signParts]) p.geometry = null; // only the joined buffers stay

  // Which parts to draw, as the BatchedMesh wants it: places in the index and which object each one belongs to
  class List {
    constructor(most) {
      const side = Math.ceil(Math.sqrt(most)); this.starts = new Int32Array(most); this.counts = new Int32Array(most); this.n = 0; this.most = most;
      this.ids = new THREE.DataTexture(new Uint32Array(side * side), side, side, THREE.RedIntegerFormat, THREE.UnsignedIntType); this.ids.needsUpdate = true;
    }
    add(part, id) { if (this.n >= this.most) return; this.starts[this.n] = part.start * 4; this.counts[this.n] = part.count; this.ids.image.data[this.n++] = id; }
    done() { this.ids.needsUpdate = true; }
  }
  const use = (mesh, list) => { mesh._multiDrawStarts = list.starts; mesh._multiDrawCounts = list.counts; mesh._multiDrawCount = list.n; mesh._indirectTexture = list.ids; };
  const places = new THREE.BatchedMesh(total, 3, 3, solid), put = places._matricesTexture.image.data;
  objects.forEach((o, i) => {
    const c = Math.cos(o.turn), s = Math.sin(o.turn); put.set([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, o.x, o.y, o.z, 1], i * 16);
    o.middle = o.y + (o.m.low + o.m.high) / 2; o.r = Math.hypot(o.m.wide, (o.m.high - o.m.low) / 2); o.d = 0; o.id = i;
  });
  places._matricesTexture.needsUpdate = true;
  function many(geometry, skin, most) {
    const m = new THREE.BatchedMesh(1, 3, 3, skin), list = new List(most);
    m.geometry = geometry; m._matricesTexture = places._matricesTexture; m._geometryInitialized = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true;
    m.onBeforeRender = m.onBeforeShadow = m.onAfterShadow = () => {}; use(m, list); scene.add(m); return [m, list];
  }
  const [walls, wallList] = many(body, solid, total), [softWalls, softList] = many(body, soft, total * 2), [text, textList] = many(signs, letters, total * 2);
  walls.name = 'city'; softWalls.name = 'city, changing'; text.name = 'city letters'; walls.renderOrder = -1;
  // The numbers of all objects side by side, which is much quicker to go through: middle and radius, and up to where it is drawn
  const at = new Float32Array(total * 4), ends = new Float32Array(total), wide = Float32Array.from(objects, (o) => o.m.wide), tops = Float32Array.from(objects, (o) => o.y + o.m.high), simple = objects.map((o) => o.m.parts[Math.min(1, o.m.parts.length - 1)]);
  objects.forEach((o, i) => { at.set([o.x, o.middle, o.z, o.r], i * 4); ends[i] = o.m.parts[o.m.parts.length - 1].to * SMOOTH; });
  const planes = new Float64Array(24), sides = (f) => { for (let k = 0; k < 6; k++) { const { normal: n, constant } = f.planes[k]; planes[k * 4] = n.x; planes[k * 4 + 1] = n.y; planes[k * 4 + 2] = n.z; planes[k * 4 + 3] = constant; } };
  const inside = (x, y, z, r) => { for (let k = 0; k < 24; k += 4) if (planes[k] * x + planes[k + 1] * y + planes[k + 2] * z + planes[k + 3] < -r) return false; return true; };
  // Shadows come from the simple level, and from everything the sun's picture covers, seen or not
  const shadeLists = [new List(total), new List(total)], box = new THREE.Frustum(), both = new THREE.Matrix4(), ball = new THREE.Sphere();
  walls.castShadow = true; walls.customDepthMaterial = new THREE.MeshDepthMaterial();
  walls.onBeforeShadow = (r, o, c, from) => {
    const list = shadeLists[light.farOn.value && from.right < 100 ? 0 : 1]; list.n = 0;
    box.setFromProjectionMatrix(both.multiplyMatrices(from.projectionMatrix, from.matrixWorldInverse));
    sides(box); for (let i = 0; i < total; i++) if (inside(at[i * 4], at[i * 4 + 1], at[i * 4 + 2], at[i * 4 + 3])) list.add(simple[i], i);
    list.done(); use(walls, list);
  };
  walls.onAfterShadow = () => use(walls, wallList);

  /* ---------- Things that repeat ---------- */
  const groups = [], kit = (put_) => { const k = new Kit(); put_(k, {}); return k.build(); };
  function group(items, levels, { cast = true, state = false, detail = true } = {}) { // levels: [geometry, up to]
    if (!items.length) return;
    let r = 0;
    const meshes = levels.map(([geometry, to], l) => {
      const part = { geometry, from: l ? levels[l - 1][1] : 0, to }, g = pack([part], SOLID); geometry.computeBoundingSphere(); geometry.computeBoundingBox(); r = Math.max(r, geometry.boundingSphere.center.length() + geometry.boundingSphere.radius);
      if (state) { g.setAttribute('state', new THREE.InstancedBufferAttribute(new Float32Array(items.length), 1)); g.attributes.state.setUsage(THREE.DynamicDrawUsage); }
      const m = new THREE.InstancedMesh(g, soft, items.length); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; m.count = 0; m.castShadow = cast && !l; scene.add(m);
      if (m.castShadow) sky.nearOnly?.push(m); // the wide shadows do without the small things
      return { m, from: part.from, to, list: new Int32Array(items.length).fill(-1), n: 0 };
    });
    const data = new Float32Array(items.length * 16); items.forEach((o, i) => { const c = Math.cos(o.turn ?? 0), s = Math.sin(o.turn ?? 0); data.set([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, o.x, o.y, o.z, 1], i * 16); });
    groups.push({ items, spots: Float32Array.from(items.flatMap((o) => [o.x, o.y, o.z])), meshes, data, r, tall: levels[0][0].boundingBox.max.y, state, detail, end: levels[levels.length - 1][1] });
  }
  const farLamp = (twin) => { const b = new Shape(2); b.on(SURFACE.metal).bar([0, -0.3, 0], [0, 6.5, 0], 0.13, '#3b4046'); for (const s of twin ? [1, -1] : [1]) { b.bar([0, 6.4, 0], [0, 6.65, s * 1.9], 0.12, '#3b4046'); b.on(0, 1).box(0, 6.5, s * 1.55, 0.26, 0.09, 0.62, '#fff0cc', 'fklrb'); } return b.done().geometry; };
  const single = lamp(), double = (() => { const a = lamp(), b = lamp().rotateY(Math.PI), parts = [{ geometry: a }, { geometry: b }]; return pack(parts, SOLID.slice(0, 5)); })();
  // The joined twin lamp comes back with packed numbers; pack() below wants plain ones
  for (const n of ['normal', 'color']) { const a = double.attributes[n], f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); } double.setAttribute(n, new THREE.BufferAttribute(f, 3)); }
  const lamps = world.lamps ?? [];
  group(lamps.filter((l) => !l.twin), [[single, 70], [farLamp(false), 800]]); group(lamps.filter((l) => l.twin), [[double, 70], [farLamp(true), 1100]]);
  const lights = world.lights ?? [], short = (o) => (world.edges[o.edge]?.half ?? 8) < 7;
  for (const [arm, list] of [[4, lights.filter(short)], [6, lights.filter((o) => !short(o))]]) group(list, [[trafficLight(arm, 0).geometry, 55], [trafficLight(arm, 1).geometry, 420]], { state: true, detail: false });
  group(world.benches ?? [], [[kit(PUT.benches), 90]]); group(world.bins ?? [], [[kit(PUT.bins), 110]]); group(world.bollards ?? [], [[kit(PUT.bollards), 90]]); group(world.stops ?? [], [[kit(PUT.stops), 260]]);

  /* ---------- Light on the ground at night ---------- */
  const seen = { fadeReach, ...light }, flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const own = (geometry, name, size, data) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(data), size); geometry.setAttribute(name, a); return a; };
  const spread = (list) => { const g = new THREE.InstancedBufferGeometry(); g.index = flat.index; g.setAttribute('position', flat.attributes.position); g.instanceCount = list; return g; };
  const pools = [];
  const pool = (x, y, z, rx, rz, turn, colour, power, square) => {
    const at = (a, b) => { const h = world.ground(a, b, y + 1); return Math.abs(h - y) < 2 ? h : y; }, k = 5; // it lies on the slope
    pools.push({ x, y, z, rx, rz, turn, colour, power, square, sx: (at(x + k, z) - at(x - k, z)) / (2 * k), sz: (at(x, z + k) - at(x, z - k)) / (2 * k) });
  };
  const WARM = new THREE.Color('#ffd9a0'), COOL = new THREE.Color('#eaf3ff');
  // The light of a street lamp lies along its road, a hand above the pavement. Measured over the kerb it would lean and sink into the road
  const onRoad = (p, l) => {
    const e = world.edges[l.edge], r = e && world.road(l.x, l.z, 2, l.y); if (!r || r.edge !== e) return;
    const c = world.along(e, r.s), a = world.along(e, Math.max(0, r.s - 6)).y, b = world.along(e, Math.min(e.len, r.s + 6)).y, k = (b - a) / 12; p.y = c.y + 0.14; p.sx = c.tx * k; p.sz = c.tz * k;
  };
  for (const l of lamps) for (const s of l.twin ? [1, -1] : [1]) {
    const c = Math.cos(l.turn), q = Math.sin(l.turn), far = s * (l.twin ? 5 : 3), town = !l.twin && world.edges[l.edge]?.area === 'downtown', x = l.x + q * far, z = l.z + c * far; pool(x, l.y, z, l.twin ? 17 : town ? 19 : 13, l.twin || town ? 13 : 11, l.turn, WARM, 1, 0); onRoad(pools[pools.length - 1], l);
    shine.push({ x: l.x + q * 1.55 * s, y: l.y + HEAD, z: l.z + c * 1.55 * s, ground: l.y, colour: WARM, power: 1 });
  }
  for (const s of world.stations) { pool(s.canopy.x, s.y, s.canopy.z, s.canopy.hw + 11, s.canopy.hd + 11, s.turn, COOL, 0.05, 1); shine.push({ x: s.canopy.x, y: s.y + 5, z: s.canopy.z, ground: s.y, colour: COOL, power: 2.5 }); }
  const lit = (geometry, uniforms, vertex, fragment, blending) => {
    const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: { ...seen, ...uniforms }, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, side: THREE.DoubleSide, ...blending }));
    m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 5; scene.add(m); return m;
  };
  const poolShape = spread(pools.length); own(poolShape, 'spot', 4, pools.flatMap((p) => [p.x, p.y, p.z, p.turn])); own(poolShape, 'size', 4, pools.flatMap((p) => [p.rx, p.rz, p.sx, p.sz])); own(poolShape, 'tone', 4, pools.flatMap((p) => [p.colour.r * p.power, p.colour.g * p.power, p.colour.b * p.power, p.square]));
  // The ground that is already there becomes brighter, so paint and wet spots stay visible in the light
  const glowing = lit(poolShape, {}, `attribute vec4 spot, size, tone; uniform float fadeReach; varying vec2 vAt; varying vec4 vTone;
    void main() { float far = distance( spot.xz, cameraPosition.xz ), c = cos( spot.w ), s = sin( spot.w ), keep = smoothstep( 520.0, 380.0, far ); vAt = position.xz; vTone = vec4( tone.rgb * keep, tone.w );
      vec2 p = position.xz * size.xy; p = vec2( p.x * c + p.y * s, p.y * c - p.x * s );
      gl_Position = keep <= 0.0 ? vec4( 0.0, 0.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( spot.x + p.x, spot.y + 0.07 + dot( p, size.zw ), spot.z + p.y, 1.0 ); }`,
  `uniform float night; varying vec2 vAt; varying vec4 vTone;
    void main() { vec2 e = max( vec2( 0.0 ), abs( vAt ) - 0.45 * vTone.w ) / ( 1.0 - 0.45 * vTone.w ); float d = dot( e, e ); if ( d >= 1.0 ) discard; float k = ( 1.0 - d ) * ( 1.0 - d ) / ( 1.0 + 3.0 * d );
      gl_FragColor = vec4( vTone.rgb * ( night * k * 7.0 ), 1.0 ); }`, { blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor });
  // Wet ground draws every light into a long streak towards the eye. It lies where a mirror would show the light.
  lights.forEach((o) => { const c = Math.cos(o.turn), s = Math.sin(o.turn), arm = short(o) ? 4 : 6, x = 0.35 - arm; shine.push({ light: o, x: o.x + x * c + 0.12 * s, y: o.y + 5.8, z: o.z - x * s + 0.12 * c, ground: o.y, colour: new THREE.Color(0, 0, 0), power: 1 }); });
  const streakShape = spread(shine.length); own(streakShape, 'spot', 4, shine.flatMap((p) => [p.x, p.y, p.z, p.ground]));
  const tones = own(streakShape, 'tone', 3, shine.flatMap((p) => [p.colour.r * p.power, p.colour.g * p.power, p.colour.b * p.power])), firstLight = shine.length - lights.length, floor = { value: 0 };
  const streaks = lit(streakShape, { floorAt: floor }, `attribute vec4 spot; attribute vec3 tone; uniform float floorAt; varying vec2 vAt; varying vec3 vTone, vPlace;
    void main() { vec2 to = spot.xz - cameraPosition.xz; float far = length( to ), high = cameraPosition.y - floorAt, up = spot.y - spot.w, keep = smoothstep( 14.0, 30.0, far ) * smoothstep( 330.0, 200.0, far );
      if ( high < 0.3 || keep <= 0.0 || up < 0.5 ) { gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); vAt = vec2( 0.0 ); vTone = vPlace = vec3( 0.0 ); return; }
      float mirror = high / ( high + up ), t = position.z < 0.0 ? mirror * 0.62 : min( 0.98, mirror * 1.75 ); vec2 dir = to / far, side = vec2( - dir.y, dir.x );
      vAt = vec2( position.x, position.z ); vTone = tone * keep;
      vPlace = vec3( cameraPosition.x + to.x * t, mix( floorAt, spot.w, t ) + 0.08, cameraPosition.z + to.y * t ); vPlace.xz += side * position.x * ( 0.22 + 0.008 * far * t );
      gl_Position = projectionMatrix * viewMatrix * vec4( vPlace, 1.0 ); }`,
  `uniform float night, wetness; varying vec2 vAt; varying vec3 vTone, vPlace;
    void main() { float across = 1.0 - vAt.x * vAt.x, along = 1.0 - vAt.y * vAt.y, grain = 0.72 + 0.28 * sin( vPlace.x * 5.1 + 2.0 * sin( vPlace.z * 3.7 ) ) * sin( vPlace.z * 6.3 + 1.7 * sin( vPlace.x * 2.9 ) );
      gl_FragColor = vec4( vTone * ( across * across * along * along * grain * wetness * night * 0.42 ), 1.0 ); }`, { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });

  /* ---------- The station that is in use: a ring of light around its pumps ---------- */
  let shown = null, busy = false, pulse = 0;
  const ringShape = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), strength = { value: 0 }, turnNow = { value: 0 }, ringTone = { value: new THREE.Color('#0a8cff') };
  const rings = new THREE.InstancedMesh(ringShape, new THREE.ShaderMaterial({ uniforms: { strength, turnNow, ringTone }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -60,
    vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `varying vec2 vAt; uniform float strength, turnNow; uniform vec3 ringTone;
      void main() { float r = length( vAt ), line = smoothstep( 0.86, 0.9, r ) * smoothstep( 0.98, 0.94, r ), run = 0.65 + 0.35 * cos( 3.0 * atan( vAt.y, vAt.x ) - turnNow ); gl_FragColor = vec4( ringTone * 1.4, min( 1.0, ( line * run + 0.12 * smoothstep( 0.2, 0.9, r ) * step( r, 0.9 ) ) * strength * 1.2 ) ); }` }), 8);
  rings.frustumCulled = false; rings.count = 0; rings.renderOrder = 6; rings.visible = false; scene.add(rings);

  /* ---------- Every frame ---------- */
  const order = Int32Array.from(objects, (_, i) => i), away = new Float32Array(total), eye = new THREE.Vector3(), view = new THREE.Frustum(); let placed = false, colours = 0;
  const lists = [[walls, wallList], [softWalls, softList], [text, textList]];
  const blocks = objects.filter((o) => o.m.solid).map((o) => ({ x: o.x, z: o.z, c: Math.cos(o.turn), s: Math.sin(o.turn), w: o.m.solid.w, d: o.m.solid.d, top: o.y + o.m.solid.top }));
  function outline() { // the houses near the eye hide what is behind them
    skyline.start(eye.x, eye.y, eye.z);
    for (let i = 0; i < blocks.length; i++) { const b = blocks[i], dx = b.x - eye.x, dz = b.z - eye.z; if (dx * dx + dz * dz < 160000) skyline.add(b.x, b.z, b.c, b.s, b.w, b.d, b.top); }
    skyline.done();
  }
  function choose() { // near things first, so that walls behind them cost nothing
    wallList.n = softList.n = textList.n = 0; const reach = 1 / fadeReach.value, ex = eye.x, ez = eye.z;
    for (let i = 0; i < total; i++) { const dx = at[i * 4] - ex, dz = at[i * 4 + 2] - ez; away[i] = Math.sqrt(dx * dx + dz * dz) * reach; }
    for (let i = 1; i < total; i++) { const o = order[i], d = away[o]; let k = i - 1; while (k >= 0 && away[order[k]] > d) { order[k + 1] = order[k]; k--; } order[k + 1] = o; } // nearly sorted already
    for (let i = 0; i < total; i++) {
      const id = order[i], d = away[id]; if (d > ends[id] || !inside(at[id * 4], at[id * 4 + 1], at[id * 4 + 2], at[id * 4 + 3]) || skyline.hides(at[id * 4], at[id * 4 + 2], wide[id], tops[id])) continue;
      const { parts, signs: text_ } = objects[id].m;
      for (let l = 0; l < parts.length; l++) {
        const p = parts[l]; if (d < p.from || d > p.to * SMOOTH) continue;
        (d < p.from * SMOOTH || d > p.to ? softList : wallList).add(p, id); if (text_[l]) textList.add(text_[l], id);
      }
    }
    for (const [m, list] of lists) { list.done(); use(m, list); }
    softWalls.visible = softList.n > 0; text.visible = textList.n > 0; // the walls stay, they also throw the shadows
  }
  function fill(g, time) {
    const reach = fadeReach.value, last = g.end * SMOOTH, { spots, r } = g, ex = eye.x, ez = eye.z, most = (last * reach) ** 2; let changed = false;
    for (const q of g.meshes) q.n = 0;
    for (let i = 0; i < g.items.length; i++) {
      const dx = spots[i * 3] - ex, dz = spots[i * 3 + 2] - ez, d2 = dx * dx + dz * dz; if (d2 > most) continue;
      const d = Math.sqrt(d2) / reach; if (d > 45 && !inside(spots[i * 3], spots[i * 3 + 1] + 3, spots[i * 3 + 2], r)) continue; if (d > 45 && skyline.hides(spots[i * 3], spots[i * 3 + 2], r, spots[i * 3 + 1] + g.tall)) continue; // near ones may still throw a shadow into the picture
      for (const q of g.meshes) {
        if (d < q.from || d > q.to * SMOOTH) continue;
        if (q.list[q.n] !== i) { q.list[q.n] = i; changed = true; const a = q.m.instanceMatrix.array, p = q.n * 16, f = i * 16; for (let m = 0; m < 16; m++) a[p + m] = g.data[f + m]; }
        if (g.state) q.m.geometry.attributes.state.array[q.n] = g.items[i].shows ?? 3;
        q.n++;
      }
    }
    for (const q of g.meshes) { q.m.count = q.n; q.m.visible = q.n > 0; if (!q.n) continue; if (changed) part(q.m.instanceMatrix, 0, q.n * 16); if (g.state) part(q.m.geometry.attributes.state, 0, q.n); }
  }
  const part = (a, from, n) => { a.clearUpdateRanges(); a.addUpdateRange(from, n); a.needsUpdate = true; };
  const LAMP = [null, new THREE.Color('#ff3524'), new THREE.Color('#ffb92e'), new THREE.Color('#33d06a')];
  function signals(time) {
    let changed = false;
    for (let i = 0; i < lights.length; i++) { const o = lights[i], now = STATES[world.signalOf(o.node, o.edge, time)]; if (now === o.shows) continue; o.shows = now; changed = true; const c = LAMP[now], p = (firstLight + i) * 3; tones.array[p] = c.r * 1.3; tones.array[p + 1] = c.g * 1.3; tones.array[p + 2] = c.b * 1.3; }
    if (changed) part(tones, firstLight * 3, lights.length * 3);
  }
  const city = {
    get ready() { return 1; }, // everything is built before the first picture
    update(camera, dt, time = 0, now = false) {
      follow(); camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld);
      view.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      if (now || !placed || (colours += dt) > 0.1) { signals(time); colours = 0; placed = true; }
      sides(view); outline(); choose(); for (const g of groups) fill(g);
      const night = light.night.value; glowing.visible = night > 0.02; streaks.visible = night > 0.02 && light.wetness.value > 0.05;
      if (streaks.visible) floor.value = world.ground(eye.x, eye.z, eye.y);
      pulse += dt; turnNow.value = pulse * (busy ? 7 : 1.5); strength.value += ((shown ? (busy ? 1.6 : 0.8) : 0) - strength.value) * Math.min(1, dt * 6); rings.visible = strength.value > 0.01;
    },
    // detail: how far away the details of the city are drawn
    setQuality(q) { fadeReach.value = 0.55 + 0.6 * (q.detail ?? MEDIUM); placed = false; },
    // Shows where to stop: rings at the pumps of a station, or null for none. They run faster while filling.
    showStation(s = null, filling = false) {
      busy = !!filling; if (s === shown) return; shown = s; if (!s) return;
      rings.count = Math.min(8, s.pumps.length); for (let i = 0; i < rings.count; i++) { const p = s.pumps[i]; rings.setMatrixAt(i, both.makeScale(4.2, 1, 4.2).setPosition(p.x, s.y + 0.1, p.z)); } rings.instanceMatrix.needsUpdate = true;
    },
    // for tests and for measuring
    parts: { walls, softWalls, text, glowing, streaks, groups, lists: { wallList, softList, textList, shadeLists } },
  };
  city.setQuality({ detail: weak ? 0.5 : MEDIUM });
  return city;
}
