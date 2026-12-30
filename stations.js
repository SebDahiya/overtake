// Petrol stations in a clean, bright style: a big flat roof full of light panels, a colour band, tidy pumps, a small shop, a tall price sign.
// station() returns { geometry, signs, neon } like city-models.js and is drawn the same way.
import { SURFACE as S } from './textures.js';
import { FOUNDATION } from './world.js';
import { Shape, KIND, BRANDS, FUELS, band, lid, plan, parapet, front, turned, shade, blend, plant, door, garageDoor, glassWall } from './city-models.js';

export { BRANDS };
const { min, max, round, abs } = Math;
// Where things stand when no plan is given, seen from the road (+z): x to the right. way: direction of the lanes beside the pumps
export const LAYOUTS = [
  { hw: 17, hd: 13, canopy: { x: 0, z: 2.5, hw: 11, hd: 5.5 }, pumps: [{ x: -6, z: 2.5 }, { x: 0, z: 2.5 }, { x: 6, z: 2.5 }], shop: { x: 0, z: -9, hw: 7, hd: 3 }, sign: { x: 14.8, z: 10.8 }, way: 'z' },
  { hw: 18, hd: 12, canopy: { x: 4.5, z: 0.5, hw: 9.5, hd: 7 }, pumps: [{ x: 0.5, z: 3.7 }, { x: 8.5, z: 3.7 }, { x: 0.5, z: -2.9 }, { x: 8.5, z: -2.9 }], shop: { x: -12, z: -3.5, hw: 4, hd: 6 }, sign: { x: -15.6, z: 9.8 }, way: 'x' },
  { hw: 13, hd: 11, canopy: { x: -1, z: 3, hw: 7, hd: 4.2 }, pumps: [{ x: -4, z: 3 }, { x: 3, z: 3 }], shop: { x: 0.5, z: -7.2, hw: 5.5, hd: 2.8 }, sign: { x: 11, z: 9 }, way: 'z' },
];
// The plan of an entry of world.stations in the local space of the model. Give it to station() so that the model fits the world exactly.
export function stationPlan(s) {
  const c = Math.cos(s.turn), q = Math.sin(s.turn), at = (o) => { const dx = o.x - s.x, dz = o.z - s.z; return { ...o, x: dx * c - dz * q, z: dx * q + dz * c }; };
  const p = { canopy: at(s.canopy), pumps: s.pumps.map(at), shop: at(s.shop), sign: at(s.sign) }; if (s.hw) { p.hw = s.hw; p.hd = s.hd; }
  return p;
}
const NOZZLE = ['#d8463c', '#e6b32c', '#3f9a58'], WHITE = '#f6f7f4', ROOF = 5.1;

function pump(b, B, x, z, way) { // two sides, three hoses each
  const { near } = b; b.at(x, 0, z, way === 'x' ? Math.PI / 2 : 0); // here the lanes run along z
  const island = plan(1.25, 4.4, { r: near ? 0.5 : 0, parts: 3 }); b.on(S.stone); band(b, island, 0, 0.19, -0.2, 0, '#d8d6cf'); lid(b, island, 0.19, -0.19, '#c9c7bf'); if (near) { b.on(S.plain); for (const s of [-1, 1]) b.quad([-0.5 * s, 0.195, 2.05 * s], [0.5 * s, 0.195, 2.05 * s], [0.5 * s, 0.195, 1.75 * s], [-0.5 * s, 0.195, 1.75 * s], B.accent); }
  b.on(S.paint).box(0, 0.19, 0, 0.62, 1.95, 1.3, WHITE, 'fklrt'); b.box(0, 2.14, 0, 0.7, 0.3, 1.4, B.main, near ? 'fklrtb' : 'fklrt');
  for (const s of [-1, 1]) {
    const W = { x: s * 0.31, z: 0, ux: 0, uz: -s, nx: s, nz: 0, len: 1.3 }; b.on(S.paint).flat(W, -0.65, 0.65, 0.19, 0.42, 0.006, B.dark); b.flat(W, -0.65, 0.65, 0.95, 1.05, 0.006, B.main);
    b.on(S.glass, 0).flat(W, -0.42, 0.42, 1.52, 2.02, 0.012, '#141d22'); if (!near) continue;
    b.on(S.plain, 0.5); for (const [k, u] of [[0, -0.36], [1, -0.04]]) for (let j = 0; j < 3; j++) b.sign(W, 'digit' + ((+B.prices[k][j] + j + (s > 0 ? 3 : 0)) % 10), u + j * 0.085, u + 0.08 + j * 0.085, 1.78 - k * 0.0, 1.92, 0.016, { glow: 1, colour: '#8dffb0' });
    b.on(S.plain, 0.6).flat(W, -0.36, 0.0, 1.58, 1.72, 0.016, '#bfe8ff'); b.on(S.plain); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) b.flat(W, 0.1 + c * 0.08, 0.16 + c * 0.08, 1.56 + r * 0.055, 1.6 + r * 0.055, 0.016, '#c9d1d2');
    for (let k = 0; k < 3; k++) { // holder, nozzle, hose
      const u = -0.42 + k * 0.42, c = NOZZLE[k]; b.on(S.plain).slab(W, u - 0.12, u + 0.12, 1.08, 1.46, 0, 0.05, '#dfe3e2', 'tblr'); b.on(S.paint).slab(W, u - 0.055, u + 0.055, 1.16, 1.42, 0.05, 0.16, c, 'tblr'); b.bar(b.on3(W, u, 1.18, 0.13), b.on3(W, u, 1.02, 0.2), 0.045, '#3a4044');
      b.on(S.rubber); const pts = [[u + 0.02, 1.4, 0.14], [u + 0.1, 0.95, 0.2], [u + 0.12, 0.6, 0.17], [u + 0.18, 0.58, 0.13], [u + 0.19, 1.1, 0.05]].map(([p, y, o]) => b.on3(W, p, y, o)); for (let j = 0; j < 4; j++) b.bar(pts[j], pts[j + 1], 0.04, '#22272a');
    }
  }
  if (near) for (const s of [-1, 1]) { b.on(S.paint).tube(-0.28 * s, 0.19, s * 1.72, 0.07, 0.85, 8, '#f3c02e'); b.on(S.plain).tube(-0.28 * s, 0.62, s * 1.72, 0.073, 0.14, 8, '#2b3034', { cap: false }); b.on(S.paint).box(0.22 * s, 0.19, s * 1.55, 0.34, 0.62, 0.3, B.dark, 'fklrt', '#cfd4d3'); }
  b.at();
}
function priceSign(b, B, x, z) { // read from both directions of the road
  const { near, far } = b, w = 2.7, H = 8.6; b.at(x, 0, z, 0); b.on(S.stone).box(0, -FOUNDATION, 0, 0.8, FOUNDATION + 0.35, w + 0.5, '#d5d3cb'); b.on(S.paint).box(0, 0.35, 0, 0.42, H - 0.35, w, WHITE, 'fklrt'); b.box(0, H - w, 0, 0.5, w + 0.1, w + 0.1, B.main, far ? 'lrt' : 'fklrtb');
  for (const s of [-1, 1]) {
    const W = { x: s * 0.21, z: 0, ux: 0, uz: -s, nx: s, nz: 0, len: w }; b.sign({ ...W, x: s * 0.255 }, 'logo' + BRANDS.indexOf(B), -w / 2 + 0.05, w / 2 - 0.05, H - w + 0.05, H, 0.012, { glow: 0.9 }); if (far) { b.on(S.plain).flat(W, -w / 2 + 0.1, w / 2 - 0.1, 1.9, H - w - 0.2, 0.01, B.dark); continue; }
    for (let k = 0; k < 3; k++) { const y = H - w - 1.3 - k * 1.22; b.on(S.plain).flat(W, -w / 2 + 0.1, w / 2 - 0.1, y, y + 1.12, 0.012, '#0a0d10'); b.flat(W, -w / 2 + 0.1, w / 2 - 0.1, y + 0.84, y + 1.12, 0.018, NOZZLE[k]); b.sign(W, 'fuel' + k, -0.52, 0.52, y + 0.85, y + 1.11, 0.026, { glow: 0.5 }); for (let j = 0; j < 3; j++) b.sign(W, 'digit' + B.prices[k][j], -0.78 + j * 0.54, -0.28 + j * 0.54, y + 0.05, y + 0.8, 0.022, { glow: 1, colour: k === 2 ? '#7dff9a' : '#ffb03a' }); }
    if (near) { b.on(S.plain, 0.8).flat(W, -w / 2 + 0.1, w / 2 - 0.1, 0.75, 0.9, 0.012, B.accent); b.on(S.plain).flat(W, -w / 2 + 0.1, w / 2 - 0.1, 1.0, 1.12, 0.012, B.main); }
  }
  b.at();
}
function shop(b, B, P, id) {
  const { near, far } = b, H = 3.7, Q = plan(P.hw * 2, P.hd * 2, { x: P.x, z: P.z }), sideways = P.hd > P.hw * 1.2 && P.x !== 0, face = sideways ? Q.walls[P.x < 0 ? 1 : 3] : Q.walls[0]; b.on(S.stone); band(b, Q, -FOUNDATION, 0.04, 0, 0.03, '#bdb9ae');
  for (const W of Q.walls) { const half = W.len / 2; b.on(S.plain); if (W !== face) { b.flat(W, -half, half, 0, H, 0, WHITE); if (!far) { b.flat(W, -half, half, 0, 0.5, 0.012, B.dark); b.flat(W, -half, half, 0.5, 0.62, 0.012, B.main); } continue; } const wash = half > 5.4 ? 3.9 : 0, u1 = half - 0.3 - wash, u0 = -half + 0.3, dw = 1.0, du = (u0 + u1) / 2 + (u1 - u0) * 0.2;
    b.flat(W, -half, u0, 0, H, 0, WHITE); b.flat(W, u1, half, 0, H, 0, WHITE); b.flat(W, u0, u1, 2.9, H, 0, WHITE);
    if (far) { glassWall(b, W, u0, u1, 0.1, 2.9, 0.0, KIND.shop, id); continue; }
    glassWall(b, W, u0, u1, 0.1, 2.9, -0.14, KIND.shop, id); if (wash) { garageDoor(b, W, half - wash / 2 - 0.1, 0.05, 3.1, 2.8, '#dfe5e4', 0.01); b.sign(W, 'wash', half - wash / 2 - 1.1, half - wash / 2 + 0.9, 3.03, 3.63, 0.03, { glow: 0.9, colour: B.main }); }
    if (!near) continue; b.on(S.metal); const F = '#e6eae9'; for (const u of [u0 + 0.03, du - dw, du, du + dw, u1 - 0.03]) b.slab(W, u - 0.035, u + 0.035, 0.05, 2.9, -0.15, -0.03, F, 'lr'); for (let u = u0 + 1.6; u < du - dw - 0.5; u += 1.6) b.slab(W, u - 0.025, u + 0.025, 0.05, 2.9, -0.15, -0.05, F, 'lr'); b.slab(W, u0, u1, 2.3, 2.37, -0.15, -0.05, F, 'tb'); b.slab(W, u0, du - dw, 0.05, 0.35, -0.15, -0.04, B.main, 't'); b.slab(W, du + dw, u1, 0.05, 0.35, -0.15, -0.04, B.main, 't');
    b.quad(b.on3(W, u0, 2.9, -0.15), b.on3(W, u1, 2.9, -0.15), b.on3(W, u1, 2.9, 0), b.on3(W, u0, 2.9, 0), '#c9cdca'); b.flat(turned(W, u0, 1), 0, 0.15, 0, 2.9, 0, '#d5d8d4'); b.flat(turned(W, u1, -1), -0.15, 0, 0, 2.9, 0, '#d5d8d4');
    for (const s of [-1, 1]) b.slab(W, du + s * 0.12 - 0.02, du + s * 0.12 + 0.02, 0.9, 1.5, -0.14, -0.06, '#5a6266', 'lr'); b.on(S.plain).flat(W, du - 0.7, du + 0.7, 1.3, 1.36, -0.12, B.accent); b.sign(W, 'open', u0 + 0.35, u0 + 1.25, 1.9, 2.2, -0.04, { glow: 1, colour: '#ff6a55' });
    // Drinks machines and a bench beside the glass
    const m = (u, c) => { b.on(S.paint).slab(W, u - 0.45, u + 0.45, 0.05, 1.95, 0, 0.62, c, 'tlr'); b.on(S.plain, 0.55).flat(W, u - 0.38, u + 0.38, 0.95, 1.85, 0.63, '#eef6f8'); for (let r = 0; r < 3; r++) for (let k = 0; k < 5; k++) b.on(S.plain, 0.3).flat(W, u - 0.34 + k * 0.14, u - 0.25 + k * 0.14, 1.02 + r * 0.27, 1.2 + r * 0.27, 0.64, ['#d8574a', '#4f9a6a', '#e9c24a', '#4a7fb5', '#8a5a3a'][(k * 2 + r) % 5]); b.on(S.plain).flat(W, u - 0.3, u + 0.3, 0.3, 0.5, 0.63, '#2a3033'); }; m(u1 - 0.55, B.main); m(u1 - 1.5, '#cf5a4c');
  }
  b.on(S.plain); parapet(b, Q, H, 0.35, WHITE, { cap: WHITE, floor: '#c6c6c0' }); if (!far) { b.on(S.paint); band(b, Q, H - 0.12, H + 0.42, 0, 0.09, B.main); b.on(S.plain, 1); const strip = '#fff3da'; b.slab(face, -face.len / 2, face.len / 2, H - 0.2, H - 0.14, 0, 0.07, strip, 'b'); b.letters(face, 'brand' + BRANDS.indexOf(B), sideways ? 0 : -face.len * 0.12, H - 0.06, 0.42, 0.105, { glow: 0.9 }); }
  if (near) { b.on(S.metal).box(P.x + P.hw * 0.4, H + 0.02, P.z - P.hd * 0.3, 1.8, 0.9, 1.1, '#c2c8c7'); b.box(P.x - P.hw * 0.4, H + 0.02, P.z - P.hd * 0.3, 1.3, 0.8, 1.1, '#c2c8c7'); }
}
// layout: 0 to 2. brand: 0 to 2 or an entry of BRANDS. level: 0 near, 1 middle, 2 far. where: a plan from stationPlan(), otherwise LAYOUTS[layout].
// The painted ground lies 4 cm above y = 0.
export function station(layout = 0, brand = 0, level = 0, where) {
  const b = new Shape(level, 31 + layout), B = typeof brand === 'number' ? BRANDS[brand % 3] : brand, L = { ...LAYOUTS[layout % 3], ...where }, C = L.canopy, { near, far } = b, id = BRANDS.indexOf(B);
  const xs = [C.x - C.hw, C.x + C.hw, L.shop.x - L.shop.hw, L.shop.x + L.shop.hw, L.sign.x], zs = [C.z - C.hd, C.z + C.hd, L.shop.z - L.shop.hd, L.shop.z + L.shop.hd, L.sign.z], hw = (where ? where.hw : L.hw) ?? max(...xs.map(abs)) + 1.4, hd = (where ? where.hd : L.hd) ?? max(...zs.map(abs)) + 1.2;
  const gap = (a) => (L.pumps.length < 2 ? 0 : max(...L.pumps.map((p) => p[a])) - min(...L.pumps.map((p) => p[a]))), way = (where ? where.way : L.way) ?? (L.pumps.length > 3 && gap('z') > 3 ? 'x' : gap('x') > 4 ? 'z' : 'x'), y = 0.04;
  // Ground: light concrete slabs, yellow and white paint
  // The lamps of the roof light up the ground, the pumps and the front of the shop
  const soft = (v) => { const t = min(1, max(0, v)); return t * t * (3 - 2 * t); }; b.bright = (px, py, pz) => { const out = Math.hypot(max(0, abs(px - C.x) - C.hw * 0.8), max(0, abs(pz - C.z) - C.hd * 0.8)), k = soft(1 - out / 8.5) * (py > ROOF ? 0.12 : 1); return [0.05 + 0.4 * k, 0.07 * k]; };
  const gx = near ? 14 : far ? 3 : 7, gz = near ? 11 : far ? 3 : 6; b.on(S.stone); for (let i = 0; i < gx; i++) for (let j = 0; j < gz; j++) b.paint(-hw + (2 * hw * i) / gx, -hw + (2 * hw * (i + 1)) / gx, -hd + (2 * hd * j) / gz, -hd + (2 * hd * (j + 1)) / gz, y, '#bcbab2'); if (!far) for (const W of plan(hw * 2, hd * 2).walls) b.flat(W, -W.len / 2, W.len / 2, -0.8, y, 0, '#8f8c84');
  if (near) {
    b.on(S.plain); const line = (x0, x1, z0, z1, c = '#f3f2ea') => b.paint(min(x0, x1), max(x0, x1), min(z0, z1), max(z0, z1), y + 0.012, c);
    for (const p of L.pumps) for (const s of [-1, 1]) { const a = 1.15, w = 2.9, l = 2.9; if (way === 'z') { line(p.x + s * (a + w), p.x + s * (a + w - 0.1), p.z - l, p.z + l, '#f2c23c'); for (const e of [-1, 1]) line(p.x + s * a, p.x + s * (a + w), p.z + e * l, p.z + e * (l - 0.1), '#f2c23c'); } else { line(p.x - l, p.x + l, p.z + s * (a + w), p.z + s * (a + w - 0.1), '#f2c23c'); for (const e of [-1, 1]) line(p.x + e * l, p.x + e * (l - 0.1), p.z + s * a, p.z + s * (a + w), '#f2c23c'); } }
    for (const [n, x] of [['in', -hw * 0.66], ['out', hw * 0.66]]) { if (abs(x - L.sign.x) < 2.5 && abs(L.sign.z - hd) < 4) continue; const z = hd - 1.9, d = n === 'in' ? -1 : 1; b.groundSign(n, x, z + (d > 0 ? -0.2 : 0.2), 2.4, 1.3, y + 0.016); b.tri([x + 0.8 * d, y + 0.012, z - 1.5 * -d - 0.0 * d], [x, y + 0.012, z + (d > 0 ? 2.1 : -2.1) * 1.0], [x - 0.8 * d, y + 0.012, z - 1.5 * -d], '#f3f2ea'); }
    const s = L.shop; if (s.x === 0 || s.hd <= s.hw * 1.2) { const z0 = s.z + s.hd; line(s.x - s.hw, s.x + s.hw, z0 + 0.05, z0 + 1.25, '#d8a08c'); for (let k = 0; k < 6; k++) line(s.x - 1.5 + k * 0.62, s.x - 1.15 + k * 0.62, z0 + 1.4, C.z - C.hd + 1.2); } else { const e = s.x < 0 ? 1 : -1, x0 = s.x + e * s.hw; line(x0, x0 + e * 1.2, s.z - s.hd, s.z + s.hd, '#d8a08c'); }
  }
  for (const p of L.pumps) far ? b.on(S.paint).box(p.x, 0, p.z, way === 'x' ? 1.3 : 0.65, 2.4, way === 'x' ? 0.65 : 1.3, B.main, 'fr') : pump(b, B, p.x, p.z, way);
  // The roof
  const K = plan(C.hw * 2, C.hd * 2, { x: C.x, z: C.z, r: far ? 0 : 0.9, parts: near ? 5 : 2 }); b.on(S.plain); band(b, K, ROOF, ROOF + 0.95, 0, 0, WHITE); b.on(S.paint); if (!far) { band(b, K, ROOF + 0.3, ROOF + 0.78, -0.02, 0.05, B.main); b.on(S.plain); band(b, K, ROOF + 0.16, ROOF + 0.22, 0, 0.05, B.accent); b.on(S.plain, 0.9); band(b, K, ROOF + 0.02, ROOF + 0.09, 0, 0.05, '#ffffff'); } else for (const W of K.walls) b.flat(W, -W.len / 2, W.len / 2, ROOF + 0.25, ROOF + 0.8, 0.04, B.main);
  b.on(S.stone); lid(b, K, ROOF + 0.95, 0, '#d2d3ce'); b.on(S.plain, 0.13, 4); lid(b, K, ROOF, 0, '#f4f6f4', true);
  if (far) b.on(S.plain, 1).quad([C.x - C.hw * 0.8, ROOF - 0.03, C.z - C.hd * 0.7], [C.x + C.hw * 0.8, ROOF - 0.03, C.z - C.hd * 0.7], [C.x + C.hw * 0.8, ROOF - 0.03, C.z + C.hd * 0.7], [C.x - C.hw * 0.8, ROOF - 0.03, C.z + C.hd * 0.7], '#c9d2d4');
  else { const nx = max(2, round(C.hw / 1.6)), nz = max(2, round(C.hd / 1.5)); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = C.x + ((i + 0.5) / nx - 0.5) * C.hw * 1.86, z = C.z + ((j + 0.5) / nz - 0.5) * C.hd * 1.84; b.on(S.plain, 1, 4); b.box(x, ROOF - 0.05, z, 1.5, 0.05, 0.62, '#f4fbff', near ? 'fklrb' : 'b'); if (near) { b.on(S.plain, 0.1, 4); b.quad([x - 0.85, ROOF - 0.012, z - 0.42], [x + 0.85, ROOF - 0.012, z - 0.42], [x + 0.85, ROOF - 0.012, z + 0.42], [x - 0.85, ROOF - 0.012, z + 0.42], '#c6cfd0'); } } b.lamp = 0; }
  const name = 'brand' + id, W = K.walls; if (!far) { b.letters(W[0], name, -W[0].len * 0.24, ROOF + 0.31, 0.46, 0.065, { glow: 1 }); for (const k of [1, 3]) b.letters(W[k], name, 0, ROOF + 0.31, 0.46, 0.065, { glow: 1 }); }
  for (const p of L.pumps) { const o = 1.25, x = p.x + (way === 'x' ? o : 0), z = p.z + (way === 'x' ? 0 : o); b.on(S.paint).box(x, 0, z, 0.4, ROOF, 0.4, WHITE, far ? 'fr' : 'fklr'); if (near) { b.box(x, 2.75, z, 0.42, 0.7, 0.42, B.main, 'fklr'); b.box(x, 0.19, z, 0.44, 0.35, 0.44, B.dark, 'fklrt'); } }
  shop(b, B, L.shop, 500 + layout * 20); priceSign(b, B, L.sign.x, L.sign.z);
  if (near) { // low hedge towards the road, and flags
    const len = hw * 0.62; b.on(S.stone).box(0, y, hd - 0.7, len, 0.32, 0.9, '#d9d6cd'); b.on(S.foliage).box(0, y + 0.3, hd - 0.7, len - 0.2, 0.42, 0.68, '#66804f', 'fklrt', '#7f9760');
    for (let k = 0; k < 4; k++) { const x = -len / 2 + 0.6 + (k * (len - 1.2)) / 3; b.on(S.metal).bar([x, 0, hd - 0.7], [x, 3.3, hd - 0.7], 0.045, '#d9dddc'); b.bar([x, 3.2, hd - 0.7], [x + 0.62, 3.2, hd - 0.7], 0.03, '#d9dddc'); const c = [B.main, B.accent][k % 2]; for (const back of [false, true]) { const F = front(x + 0.33, hd - 0.7, back), s = back ? -1 : 1; b.on(S.plain).flat(F, -0.28, 0.28, 1.35, 3.18, 0.01, c); b.flat(F, -0.28, 0.28, 1.6, 1.72, 0.014, WHITE); b.disc(F, 0, 2.6, 0.19, 0.014, WHITE, 10); } }
  }
  return b.done();
}
