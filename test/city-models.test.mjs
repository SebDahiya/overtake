import test from 'node:test';
import assert from 'node:assert/strict';
import { cityBuilding, LOOKS, SIGNS, ATLAS, signAtlas, joined, buildingKey, trafficLight, billboard, BILLBOARDS, pole, wires, divider, arch } from '../city-models.js';
import { station, stationPlan, LAYOUTS, BRANDS } from '../stations.js';
import { home, homePlan, HOME } from '../home.js';

const count = (g) => g.index.count / 3;
const total = (m) => count(m.geometry) + m.neon.reduce((s, n) => s + count(n.geometry), 0) + (m.signs ? count(m.signs) : 0);
const SIZE = { position: 3, normal: 3, color: 3, surface: 1, glow: 1, grid: 4, lamp: 1 };
function sound(g, name, sizes = SIZE) {
  const n = g.attributes.position.count; assert.ok(g.index.count > 0, name + ' is empty');
  for (const k in sizes) { const a = g.attributes[k]; assert.ok(a, `${name} has no ${k}`); assert.equal(a.itemSize, sizes[k]); assert.equal(a.count, n); assert.ok(a.array.every(Number.isFinite), `${name}: ${k} is not a number`); }
  for (const i of g.index.array) assert.ok(i < n, name + ': index');
  const p = g.attributes.position.array, q = g.attributes.normal.array;
  for (let i = 0; i < q.length; i += 3) assert.ok(Math.abs(Math.hypot(q[i], q[i + 1], q[i + 2]) - 1) < 1e-3, name + ': normal length');
  let wrong = 0; // the winding agrees with the normals
  for (let t = 0; t < g.index.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => g.index.array[t + k] * 3), u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
    const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...x);
    if (l > 1e-5 && (x[0] * q[a] + x[1] * q[a + 1] + x[2] * q[a + 2]) / l < 0) wrong++;
  }
  assert.equal(wrong, 0, `${name}: ${wrong} triangles face the wrong way`);
}
function whole(m, name) {
  sound(m.geometry, name); for (const n of m.neon) { sound(n.geometry, name + ' neon'); assert.equal(typeof n.colour, 'string'); }
  if (m.signs) sound(m.signs, name + ' signs', { position: 3, normal: 3, color: 3, glow: 1, uv: 2 });
}
const SIZES = { house: [[10, 10, 1], [13, 11, 2]], shop: [[9, 10, 1], [14, 12, 3]], block: [[18, 14, 4], [26, 16, 7]], hotel: [[20, 16, 5], [28, 18, 7]], office: [[24, 18, 6], [34, 24, 11]], tower: [[24, 24, 20], [30, 28, 34]], warehouse: [[24, 18, 1], [44, 26, 2]], tank: [[14, 14, 3], [22, 22, 4]], crane: [[14, 18, 9]], barn: [[14, 12, 1], [10, 10, 1]], lighthouse: [[8, 8, 8]], watertower: [[8, 8, 8]], mast: [[6, 6, 19]], wheel: [[24, 8, 7]] };

for (const kind in LOOKS) test(`${kind}: every look, size and level`, () => {
  for (let look = 0; look < LOOKS[kind]; look++) for (const [w, d, floors] of SIZES[kind]) for (const level of [0, 1, 2]) {
    const m = cityBuilding({ kind, w, d, floors, look }, level), name = `${kind} ${look} ${w}x${d}x${floors} level ${level}`; whole(m, name);
    const n = total(m), most = level === 2 ? 60 : level === 1 ? 1400 : kind === 'house' ? 900 : 2500; assert.ok(n <= most, `${name}: ${n} triangles`);
    const p = m.geometry.attributes.position.array, out = kind === 'crane' ? 40 : 1.3; let wide = 0, deep = 0;
    for (let i = 0; i < p.length; i += 3) {
      const x = Math.abs(p[i]), z = Math.abs(p[i + 2]); assert.ok(x <= w / 2 + out && z <= d / 2 + out, `${name} reaches ${x.toFixed(2)}, ${z.toFixed(2)}`);
      if (p[i + 1] > 0.6 && p[i + 1] < 2) assert.ok(x <= w / 2 + 0.05 && z <= d / 2 + 0.05, `${name} stands in the way at ${x.toFixed(2)}, ${p[i + 1].toFixed(2)}, ${z.toFixed(2)}`);
      wide = Math.max(wide, x); deep = Math.max(deep, z);
    }
    assert.ok(wide > w / 2 - (kind === 'tank' ? 2 : 1.2) && deep > d / 2 - 1.6, `${name} is too small: ${wide.toFixed(2)}, ${deep.toFixed(2)}`);
  }
});
test('the same key gives the same model', () => {
  const a = { kind: 'hotel', w: 20, d: 16, floors: 5, look: 1 }; assert.equal(buildingKey(a), buildingKey({ ...a, look: 1 + LOOKS.hotel }));
  assert.deepEqual(cityBuilding(a).geometry.attributes.position.array, cityBuilding({ ...a, x: 9, turn: 2 }).geometry.attributes.position.array);
});
test('neon can be joined into the geometry', () => { const m = cityBuilding({ kind: 'hotel', w: 20, d: 16, floors: 5, look: 0 }); assert.ok(m.neon.length); const g = joined(m); sound(g, 'joined'); assert.equal(count(g), total({ ...m, signs: null })); });
test('things beside the road', () => {
  for (const level of [0, 1, 2]) { whole(trafficLight(6, level), 'traffic light'); whole(pole(level), 'pole'); whole(arch(27, 1, level), 'arch'); whole(divider([[0, 0, 0], [0, 1, 20], [5, 1, 40]], level), 'divider'); for (let i = 0; i < BILLBOARDS; i++) whole(billboard(i, 12, 4, level), 'billboard'); }
  whole(wires([[0, 0, 0], [0, 0, 40], [10, 3, 80]]), 'wires');
  assert.deepEqual([...new Set(trafficLight().geometry.attributes.lamp.array)].sort(), [0, 1, 2, 3]);
});
test('stations: three layouts, three brands, any place in the world', () => {
  assert.equal(BRANDS.length, 3); for (let l = 0; l < 3; l++) for (let v = 0; v < 3; v++) { const m = station(l, l, v); whole(m, `station ${l} level ${v}`); assert.ok(total(m) < [4800, 1000, 140][v], `station ${l} level ${v}: ${total(m)}`); }
  const L = LAYOUTS[0], turn = 0.7, put = (o) => ({ ...o, x: 100 + o.x * Math.cos(turn) + o.z * Math.sin(turn), z: -50 - o.x * Math.sin(turn) + o.z * Math.cos(turn) });
  const p = stationPlan({ x: 100, z: -50, turn, canopy: put(L.canopy), pumps: L.pumps.map(put), shop: put(L.shop), sign: put(L.sign) });
  assert.ok(Math.abs(p.sign.x - L.sign.x) < 1e-9 && Math.abs(p.sign.z - L.sign.z) < 1e-9); whole(station(0, 1, 0, p), 'station with a plan');
});
test('the home', () => {
  for (const v of [0, 1, 2]) { const m = home(v); whole(m, 'home level ' + v); assert.ok(total(m) < [5000, 600, 140][v]); }
  const turn = -1.1, put = (o) => ({ ...o, x: 7 + o.x * Math.cos(turn) + o.z * Math.sin(turn), z: 3 - o.x * Math.sin(turn) + o.z * Math.cos(turn), h: o.h + turn });
  const p = homePlan({ x: 7, z: 3, turn, hw: HOME.hw, hd: HOME.hd, garage: put(HOME.garage), parking: HOME.parking.map(put), start: put(HOME.start) }); assert.ok(Math.abs(p.garage.x - HOME.garage.x) < 1e-9 && Math.abs(p.garage.h) < 1e-9);
});
test('the picture with the letters', () => {
  assert.equal(signAtlas(), null); const all = Object.entries(SIGNS);
  for (const [a, r] of all) { assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= ATLAS && r.y + r.h <= ATLAS, a); for (const [b, q] of all) assert.ok(a === b || r.x + r.w <= q.x || q.x + q.w <= r.x || r.y + r.h <= q.y || q.y + q.h <= r.y, a + ' lies on ' + b); }
});
test('building one of each takes under 400 ms', () => {
  const t = performance.now(); for (const kind in LOOKS) for (let look = 0; look < LOOKS[kind]; look++) for (const l of [0, 1, 2]) { const [w, d, floors] = SIZES[kind][0]; cityBuilding({ kind, w, d, floors, look }, l); }
  for (let i = 0; i < 3; i++) for (const l of [0, 1, 2]) { station(i, i, l); home(l); } const ms = performance.now() - t; assert.ok(ms < 400, ms.toFixed(0) + ' ms');
});

test('the whole city is built at once and draws only what is near, without new meshes while driving', async () => {
  globalThis.document ??= { createElement: () => ({ getContext: () => new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => {}), set: () => true }) }) };
  const { createCity } = await import('../city.js'), { createWorld } = await import('../world.js'), THREE = await import('../vendor/three.min.js');
  const world = createWorld(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 2, 0.4, 5000), t = performance.now();
  const city = createCity(world, { scene, material: new THREE.MeshStandardMaterial(), sky: { nearOnly: [] } }), took = performance.now() - t;
  assert.ok(took < 2500, `built in ${took} ms`); assert.equal(city.ready, 1);
  const { lists, walls, groups } = city.parts, meshes = scene.children.length, corners = walls.geometry.index.count; let most = 0;
  assert.ok(meshes < 40, `${meshes} meshes`);
  for (const e of world.edges) {
    const p = world.along(e, e.len / 2); camera.position.set(p.x, p.y + 3, p.z); camera.rotation.y = Math.atan2(-p.tx, -p.tz); city.update(camera, 0.016, e.id, true);
    for (const l of [lists.wallList, lists.softList]) for (let i = 0; i < l.n; i++) assert.ok(l.counts[i] > 0 && l.starts[i] / 4 + l.counts[i] <= corners);
    most = Math.max(most, lists.wallList.n);
    for (const g of groups) for (const q of g.meshes) assert.ok(q.m.count <= g.items.length);
  }
  assert.ok(most > 100 && most < 1500, `${most} models at most`); assert.equal(scene.children.length, meshes);
  city.showStation(world.stations[0], true); city.update(camera, 0.1, 1); city.showStation(null); city.update(camera, 0.1, 1);
});
test('the light of the city: bright under lamps, dark at sea, other colours in other places', async () => {
  const { lightCity } = await import('../city-models.js'), { light } = await import('../light.js'), { createWorld } = await import('../world.js'), w = createWorld(), pools = { geometry: { instanceCount: 9 } };
  const map = lightCity(w, pools), { data, width: n } = map.image, at = (x, z) => { const o = (Math.floor((z / 4800 + 0.5) * n) * n + Math.floor((x / 4800 + 0.5) * n)) * 4; return [...data.slice(o, o + 3)]; };
  assert.equal(light.cityLamps.value, map); assert.equal(pools.geometry.instanceCount, 0); assert.deepEqual(at(-2350, 2350), [0, 0, 0]);
  const mean = (area) => { const s = [0, 0, 0]; let k = 0; for (const l of w.lamps) if (w.edges[l.edge]?.area === area) { at(l.x, l.z).forEach((v, i) => { s[i] += v; }); k++; } return s.map((v) => v / k); };
  const homes = mean('homes'), town = mean('downtown'), harbour = mean('harbour'); for (const m of [homes, town, harbour]) assert.ok(Math.max(...m) > 60, String(m));
  assert.ok(homes[0] > homes[2] * 1.2 && harbour[0] > harbour[2] * 1.3 && town[2] > town[0], `${homes} / ${town} / ${harbour}`);
});
