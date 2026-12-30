// The home of the player: a modern house by the coast with a driveway, parking places and an open garage that is clean and bright inside.
// home() returns { geometry, signs, neon } like city-models.js and is drawn the same way.
import { SURFACE as S } from './textures.js';
import { Shape, KIND, plan, band, lid, parapet, front, win, door, clad, glassWall, plant, shade, blend } from './city-models.js';

const { PI, sin, cos, min, max, abs, hypot } = Math, TAU = PI * 2;
// Where things are when no plan is given. The front, the driveway and the open side of the garage look to +z.
// garage is the floor inside. h is the heading of a car, 0 looks to -z, so a car that drove in has 0.
export const HOME = { hw: 15, hd: 13, garage: { x: 7.4, z: -5, h: 0, hw: 3.7, hd: 4.4 }, parking: [{ x: 0.6, z: 4.6, h: 0 }, { x: -2.8, z: 4.6, h: 0 }], start: { x: 7.4, z: 6.5, h: PI } };
// world.home in the local space of the model. Draw the model at x, y, z turned by turn.
export function homePlan(home) {
  const c = cos(home.turn), s = sin(home.turn), at = (o) => { const dx = o.x - home.x, dz = o.z - home.z; return { ...o, x: dx * c - dz * s, z: dx * s + dz * c, h: o.h - home.turn }; };
  return { hw: home.hw, hd: home.hd, garage: at(home.garage), parking: home.parking.map(at), start: at(home.start) };
}
const WHITE = '#f4f3ee', DARK = '#33393d', WOOD = '#a77a50', Y = 0.04, IN = 3.05; // IN: height of the ceiling in the garage

function roll(b, W, u, y, r, o0, o1, n, colour, face = colour) { // a wheel or a can that lies with its axis out of the wall
  const i = b.s.length, C = shade(colour, 1); for (let k = 0; k <= n; k++) { const a = (k / n) * TAU, x = cos(a), v = sin(a); for (const o of [o0, o1]) { const p = b.on3(W, u + x * r, y + v * r, o); b.v(p[0], p[1], p[2], W.ux * x, v, W.uz * x, C); } }
  for (let k = 0; k < n; k++) { const q = i + k * 2; b.ix.push(q, q + 2, q + 3, q, q + 3, q + 1); } b.disc(W, u, y, r, o1, face, n);
}
function garage(b, G) {
  const { near } = b, { x, z, hw, hd } = G, x0 = x - hw, x1 = x + hw, zb = z - hd, zf = z + hd;
  const left = { x: x0, z, ux: 0, uz: -1, nx: 1, nz: 0 }, right = { x: x1, z, ux: 0, uz: 1, nx: -1, nz: 0 }, back = front(x, zb);
  // Soft light: bright under the lamps, a little darker in the corners and low on the walls
  const old = b.bright; b.bright = (px, py, pz) => { const e = min(px - x0, x1 - px, pz - zb), k = 0.62 + 0.38 * min(1, max(0, e) / 1.4), f = min(1, max(0, (zf + 1.5 - pz) / 3)), n = (0.3 + 0.12 * min(1, py / 2)) * k * (0.45 + 0.55 * f); return [n, n * 1.15]; };
  const N = near ? 7 : 2; b.on(S.paint); for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) b.paint(x0 + (2 * hw * i) / N, x0 + (2 * hw * (i + 1)) / N, zb + (2 * hd * j) / N, zb + (2 * hd * (j + 1)) / N, Y, '#c3c7c7');
  b.on(S.plain); for (const [W, l] of [[left, hd], [right, hd], [back, hw]]) { for (let i = 0; i < (near ? 4 : 1); i++) { const m = near ? 4 : 1, u0 = -l + (2 * l * i) / m, u1 = u0 + (2 * l) / m; b.flat(W, u0, u1, 1.1, IN, 0, '#eceeec'); b.flat(W, u0, u1, 0, 1.1, 0, '#8f999d'); } if (near) { b.flat(W, -l, l, 1.08, 1.14, 0.012, '#d8693f'); b.slab(W, -l, l, 0, 0.12, 0, 0.02, '#4a5256', 't'); } }
  b.quad([x0, IN, zb], [x1, IN, zb], [x1, IN, zf], [x0, IN, zf], '#dfe3e2');
  // Lamps: a net of six sided rings on the ceiling. They burn by day too
  const R = 0.62, cx = R * 1.732, cy = R * 1.5, yl = IN - 0.03; b.on(S.plain, 1, 4);
  if (!near) for (const s of [-1, 1]) b.quad([x + s * hw * 0.5 - 0.2, yl, zb + 0.8], [x + s * hw * 0.5 + 0.2, yl, zb + 0.8], [x + s * hw * 0.5 + 0.2, yl, zf - 0.8], [x + s * hw * 0.5 - 0.2, yl, zf - 0.8], '#f2f8ff');
  else { const seen = new Set(), rows = Math.floor((hd * 2 - 1.2) / cy), cols = Math.floor((hw * 2 - 0.9) / cx); for (let j = 0; j < rows; j++) for (let i = 0; i < cols - (j % 2); i++) { const mx = x + (i - (cols - (j % 2) - 1) / 2) * cx, mz = z + (j - (rows - 1) / 2) * cy; for (let k = 0; k < 6; k++) { const a = PI / 6 + (k * PI) / 3, a2 = a + PI / 3, p = [mx + cos(a) * R, mz + sin(a) * R], q = [mx + cos(a2) * R, mz + sin(a2) * R], key = `${((p[0] + q[0]) * 20).toFixed(0)} ${((p[1] + q[1]) * 20).toFixed(0)}`; if (seen.has(key)) continue; seen.add(key); const dx = (q[0] - p[0]) / R, dz = (q[1] - p[1]) / R, w = 0.035; b.quad([p[0] + dz * w, yl, p[1] - dx * w], [q[0] + dz * w, yl, q[1] - dx * w], [q[0] - dz * w, yl, q[1] + dx * w], [p[0] - dz * w, yl, p[1] + dx * w], '#f2f8ff'); } } }
  b.lamp = 0; if (!near) { b.bright = old; return; }
  // Floor: a darker field for the car with a thin line round it, and a drain
  const fx = min(hw - 0.75, 1.45), z0 = zb + 1.5, z1 = zf - 0.7, line = 0.05; b.on(S.paint); for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) b.paint(x - fx + fx * i, x - fx + fx * (i + 1), z0 + ((z1 - z0) * j) / 4, z0 + ((z1 - z0) * (j + 1)) / 4, Y + 0.004, '#8d9497'); b.on(S.plain);
  for (const s of [-1, 1]) { b.paint(x + s * fx - line, x + s * fx + line, z0, z1, Y + 0.008, '#d8693f'); b.paint(x - fx, x + fx, (s < 0 ? z0 : z1) - line, (s < 0 ? z0 : z1) + line, Y + 0.008, '#d8693f'); } b.on(S.metal).paint(x0 + 0.2, x1 - 0.2, zf - 0.32, zf - 0.18, Y + 0.004, '#6a7275');
  // Back wall: bench with drawers, tools on a board, cupboards
  const bw = min(2.2, hw - 1.1), bu = -hw + 0.35 + bw; b.on(S.paint).slab(back, bu - bw, bu + bw, Y + 0.08, 0.86, 0, 0.6, '#b8402f', 'lr'); b.on(S.plain).flat(back, bu - bw, bu + bw, Y, Y + 0.08, 0.55, '#23282b'); b.on(S.bark).slab(back, bu - bw - 0.05, bu + bw + 0.05, 0.86, 0.93, 0, 0.66, '#b98d5e', 'tblr');
  for (let k = 0; k < 4; k++) for (let r = 0; r < 4; r++) { const u = bu - bw + (k + 0.5) * (bw / 2), w = bw / 4 - 0.03, y = 0.16 + r * 0.175; b.on(S.paint).flat(back, u - w, u + w, y, y + 0.155, 0.612, '#c44c39'); b.on(S.metal).slab(back, u - w * 0.7, u + w * 0.7, y + 0.115, y + 0.135, 0.612, 0.64, '#d7dbdb', 'tb'); }
  b.on(S.metal).flat(back, bu - bw, bu + bw, 1.2, 2.32, 0.02, '#5b666b'); b.on(S.plain); for (let i = 0; i < 22; i++) for (let j = 0; j < 5; j++) if ((i + j) % 2) b.flat(back, bu - bw + 0.12 + (i * (bw * 2 - 0.24)) / 21 - 0.012, bu - bw + 0.12 + (i * (bw * 2 - 0.24)) / 21 + 0.012, 1.32 + j * 0.22, 1.344 + j * 0.22, 0.023, '#39434a');
  const steel = '#dfe3e3', tool = (u, y, l, w, c) => b.slab(back, u - w / 2, u + w / 2, y, y + l, 0.03, 0.055, c, 'tblr'); let u = bu - bw + 0.2;
  b.on(S.metal); for (let k = 0; k < 8; k++) { const l = 0.52 - k * 0.04; tool(u, 1.6, l, 0.034, steel); for (const e of [1.6, 1.6 + l]) roll(b, back, u, e, 0.042, 0.03, 0.06, 6, steel); u += 0.13; } u += 0.1; // spanners
  for (let k = 0; k < 6; k++) { b.on(S.metal); tool(u, 1.5, 0.3, 0.018, steel); b.on(S.plain); tool(u, 1.8, 0.16, 0.05, ['#e2b13a', '#d0503c', '#3e8f9e'][k % 3]); u += 0.12; } u += 0.12; // screwdrivers
  for (const c of ['#3a4146', '#d0503c']) { b.on(S.bark); tool(u, 1.45, 0.42, 0.04, WOOD); b.on(S.metal).slab(back, u - 0.1, u + 0.1, 1.84, 1.93, 0.03, 0.11, c === '#3a4146' ? '#8c9599' : c, 'tblr'); u += 0.3; } // hammers
  for (let k = 0; k < 3; k++) { b.on(S.metal); if (u + 0.1 < bu + bw) { roll(b, back, u + 0.02, 1.85, 0.12 - k * 0.02, 0.03, 0.05, 12, '#c7cccc', '#aeb5b6'); b.on(S.plain).disc(back, u + 0.02, 1.85, 0.03, 0.055, '#d8693f', 8); } u += 0.3; }
  b.on(S.plain, 0.9, 4).slab(back, bu - bw, bu + bw, 2.34, 2.38, 0, 0.09, '#f4f9ff', 'b'); b.lamp = 0; // a lamp over the bench
  b.on(S.metal).box(x + bu + bw - 0.45, 0.93, zb + 0.4, 0.2, 0.14, 0.3, '#2f6f8a'); b.box(x + bu + bw - 0.45, 1.07, zb + 0.5, 0.26, 0.05, 0.05, steel); for (const [k, c] of [[0, '#d8693f'], [1, '#2f6f8a'], [2, '#e2b13a']]) b.on(S.paint).tube(x + bu - bw + 0.4 + k * 0.16, 0.93, zb + 0.22, 0.055, 0.2, 8, c, { caps: '#dfe3e3' });
  b.on(S.paint).box(x + bu - 0.2, 0.93, zb + 0.32, 0.5, 0.24, 0.26, '#c44c39'); b.bar([x + bu - 0.36, 1.23, zb + 0.32], [x + bu - 0.04, 1.23, zb + 0.32], 0.025, DARK);
  const cu = bu + bw + 0.12, cw = (hw - 0.15 - cu) / 2; if (cw > 0.35) for (let k = 0; k < 2; k++) { const a = cu + k * cw; b.on(S.paint).slab(back, a + 0.01, a + cw - 0.01, Y + 0.05, 2.3, 0, 0.55, '#e9ebe9', 'tlr'); b.on(S.metal).slab(back, a + (k ? 0.08 : cw - 0.11), a + (k ? 0.11 : cw - 0.08), 1.0, 1.4, 0.55, 0.59, DARK, 'lr'); }
  // Left wall: tyres on a rack, a shelf with boxes, a car drawn with a tube of light
  const tyre = (W, a, y) => { b.on(S.rubber); roll(b, W, a, y, 0.33, 0.06, 0.3, 18, '#24282a'); b.on(S.metal).disc(W, a, y, 0.215, 0.303, '#8f989b', 14); for (let k = 0; k < 5; k++) { const t = (k / 5) * TAU + 0.3; b.bar(b.on3(W, a, y, 0.31), b.on3(W, a + cos(t) * 0.2, y + sin(t) * 0.2, 0.31), 0.055, '#d9dedf'); } b.on(S.plain).disc(W, a, y, 0.045, 0.342, '#d8693f', 8); };
  for (const y of [0.5, 1.62]) { b.on(S.metal); for (const o of [0.08, 0.28]) b.bar(b.on3(left, -hd + 1.0, y - 0.34, o), b.on3(left, -hd + 3.0, y - 0.34, o), 0.035, DARK); tyre(left, -hd + 1.45, y); tyre(left, -hd + 2.4, y); }
  for (const a of [-hd + 0.98, -hd + 2.95]) b.on(S.metal).slab(left, a, a + 0.05, Y, 2.1, 0, 0.32, DARK, 'tlr');
  const nu = hd * 0.2, car = [[-1.25, 0], [-1.28, 0.18], [-0.95, 0.27], [-0.5, 0.56], [0.2, 0.58], [0.72, 0.32], [1.2, 0.24], [1.28, 0], [0.98, 0], [0.9, 0.12], [0.74, 0.17], [0.58, 0.12], [0.5, 0], [-0.52, 0], [-0.6, 0.12], [-0.76, 0.17], [-0.92, 0.12], [-1.0, 0], [-1.25, 0]].map(([p, v]) => b.on3(left, nu + p, 1.75 + v, 0.05)); b.neon('#4fe3ff', car, 0.028);
  b.on(S.bark).slab(left, hd - 2.3, hd - 0.5, 2.0, 2.05, 0, 0.35, WOOD, 'tblr'); [['#d8693f', 0.32], ['#e9ebe9', 0.42], ['#2f6f8a', 0.28], ['#e2b13a', 0.36]].reduce((a, [c, w]) => { b.on(S.plain).slab(left, a, a + w, 2.05, 2.05 + w * 0.75, 0.04, 0.3, c, 'tlr'); return a + w + 0.06; }, hd - 2.22);
  // Right wall: tool chest, compressor, charger, pictures
  for (let r = 0; r < 6; r++) { b.on(S.paint).slab(right, -hd + 1.55 - 0.0, -hd + 2.65, 0.16 + r * 0.155, 0.3 + r * 0.155, 0, 0.56, r === 5 ? '#23282b' : '#2f6f8a', 'lr'); b.on(S.metal).slab(right, -hd + 1.62, -hd + 2.58, 0.265 + r * 0.155, 0.282 + r * 0.155, 0.56, 0.585, '#d7dbdb', 'tb'); } b.on(S.rubber).slab(right, -hd + 1.52, -hd + 2.68, 1.09, 1.13, 0, 0.6, '#2a2f32', 'tblr'); for (const a of [-hd + 1.65, -hd + 2.5]) roll(b, right, a, 0.09, 0.05, 0.42, 0.5, 8, '#23282b');
  const cz = z - hd + 4.1; b.on(S.paint).tube(x1 - 0.35, 0.18, cz, 0.24, 0.62, 12, '#d8693f'); b.on(S.metal).tube(x1 - 0.35, 0.8, cz, 0.12, 0.2, 8, DARK); b.box(x1 - 0.35, Y, cz, 0.4, 0.14, 0.4, DARK);
  b.sign(right, 'poster0', hd - 3.3, hd - 2.1, 1.35, 2.55, 0.03, { glow: 0.22 }); b.sign(right, 'poster1', hd - 1.85, hd - 0.65, 1.35, 2.55, 0.03, { glow: 0.22 }); b.on(S.plain); for (const a of [hd - 3.3, hd - 1.85]) b.slab(right, a - 0.04, a + 1.24, 1.31, 2.59, 0, 0.024, DARK, 'tblr');
  b.on(S.paint).slab(right, -0.18, 0.18, 1.2, 1.72, 0, 0.12, WHITE, 'tblr'); b.on(S.plain, 0.9, 4).flat(right, -0.1, 0.1, 1.55, 1.58, 0.123, '#5dffb0'); b.lamp = 0; b.on(S.rubber); const loop = Array.from({ length: 10 }, (_, k) => b.on3(right, 0.02 + sin((k / 9) * PI) * 0.2 * (k < 5 ? 1 : -1) * 0 + sin((k / 9) * TAU) * 0.16, 1.2 - sin((k / 9) * PI) * 0.62, 0.09)); for (let k = 0; k < 9; k++) b.bar(loop[k], loop[k + 1], 0.035, '#2a2f32');
  b.bright = old;
}

// level: 0 near, 1 middle, 2 far. where: a plan from homePlan(), otherwise HOME. The ground is painted 4 cm above y = 0.
export function home(level = 0, where = HOME) {
  const b = new Shape(level, 9), { near, far } = b, L = { ...HOME, ...where }, G = L.garage, t = 0.28, H = 3.5, x0 = G.x - G.hw - t, x1 = G.x + G.hw + t, zb = G.z - G.hd - t, zf = G.z + G.hd;
  const mw = min(11, x0 + L.hw - 1), m0 = x0 - mw, md = zf - 1.6 - zb, M = plan(mw, md, { x: m0 + mw / 2, z: zb + md / 2 }), W = M.walls[0]; b.bright = (x, y, z) => { const d = max(0, z - zf), k = Math.exp(-(d * d) / 14) * (abs(x - G.x) < G.hw + 2.5 ? 1 : 0.35); return [0.03 + 0.2 * k * (y < 3.4 ? 1 : 0.2), 0]; };
  // Ground: grass is left to the world. Pale slabs for the driveway, darker ones for the parking places
  const slabs = (a0, a1, c0, c1, size, colour) => { const n = far ? 1 : max(1, Math.round((a1 - a0) / size)), m = far ? 1 : max(1, Math.round((c1 - c0) / size)), j = near ? 0.03 : 0; b.on(S.stone); if (near) b.paint(a0, a1, c0, c1, Y - 0.015, shade(colour, 0.62)); for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) b.paint(a0 + ((a1 - a0) * i) / n + j, a0 + ((a1 - a0) * (i + 1)) / n - j, c0 + ((c1 - c0) * k) / m + j, c0 + ((c1 - c0) * (k + 1)) / m - j, Y, shade(colour, 0.95 + 0.1 * b.r())); };
  const px = L.parking.map((p) => p.x), pz = L.parking.map((p) => p.z), left = min(x0 - 0.4, ...px.map((v) => v - 1.7)), z0 = min(zf, ...pz.map((v) => v - 2.9)); slabs(x0 - 0.2, x1 + 0.2, zf, L.hd, 2, '#c9c5ba'); if (left < x0 - 0.5) slabs(left, x0 - 0.2, max(z0, zf - 1.5), L.hd, 2, '#c1bdb2');
  if (!far) { b.on(S.plain); for (const p of L.parking) for (const s of [-1, 1]) b.paint(p.x + s * 1.65 - 0.05, p.x + s * 1.65 + 0.05, p.z - 2.6, p.z + 2.6, Y + 0.008, '#f3f2ea'); }
  b.on(S.stone); const pad = plan(L.hw * 2 - 0.4, 0.01); void pad;
  // Garage: outer walls with the open front
  b.on(S.plain); const O = plan(x1 - x0, zf - zb, { x: (x0 + x1) / 2, z: (zb + zf) / 2 }); b.on(S.stone); for (const E of O.walls) if (E.id) b.flat(E, -E.len / 2, E.len / 2, -4.5, 0.02, 0, '#8d8a82'); b.on(S.plain);
  for (const E of O.walls) if (E.id) b.flat(E, -E.len / 2, E.len / 2, 0, H, 0, WHITE); const F = O.walls[0], half = F.len / 2; for (const s of [-1, 1]) { b.flat(F, s < 0 ? -half : half - t, s < 0 ? -half + t : half, 0, H, 0, DARK); } b.flat(F, -half + t, half - t, IN - 0.25, H, 0, DARK);
  if (near) { const back = front(G.x, zf - 0.3, true); b.flat(back, -G.hw, G.hw, IN - 0.25, IN, 0, '#dfe3e2'); b.quad([G.x - G.hw, IN - 0.25, zf - 0.3], [G.x + G.hw, IN - 0.25, zf - 0.3], [G.x + G.hw, IN - 0.25, zf], [G.x - G.hw, IN - 0.25, zf], '#dfe3e2'); b.on(S.plain, 0.9, 4).flat(F, -half + t, half - t, IN - 0.24, IN - 0.2, 0.01, '#fff1d2'); b.lamp = 0; }
  if (far) { b.on(S.plain).flat(F, -half + t, half - t, 0, IN - 0.25, -0.02, '#b9b6ab'); } else garage(b, G);
  b.on(S.plain); parapet(b, O, H, 0.35, WHITE, { cap: DARK, floor: '#b9b5aa' });
  // Main house: glass, wood and white walls
  b.on(S.stone); for (const E of M.walls) if (E.id !== 1) b.flat(E, -E.len / 2, E.len / 2, -4.5, 0.02, 0, '#8d8a82'); b.on(S.plain); const mh = mw / 2, g0 = -mh + 0.5, g1 = mh - 3.4;
  for (const E of [M.walls[2], M.walls[3]]) b.flat(E, -E.len / 2, E.len / 2, 0, H, 0, WHITE); b.flat(W, -mh, g0, 0, H, 0, WHITE); b.flat(W, g0, g1, 2.85, H, 0, WHITE); b.flat(W, g1, g1 + 0.35, 0, H, 0, WHITE); glassWall(b, W, g0, g1, 0.12, 2.85, far ? 0 : -0.25, KIND.lobby, 71, 2.6); clad(b, W, g1 + 0.35, mh, 0, H, 0, WOOD, KIND.boards);
  if (!far) { door(b, W, mh - 1.55, 0.14, 1.25, 2.45, DARK, { frame: DARK, glass: true, o: 0.01 }); for (const E of [M.walls[2], M.walls[3]]) for (const u of E.len > 8 ? [-0.3, 0.05, 0.35] : [-0.25, 0.25]) win(b, E, u * E.len, 0.9, 1.4, 1.6, { frame: DARK, kind: KIND.home }); }
  if (near) { b.on(S.metal); for (let u = g0; u <= g1 + 0.01; u += (g1 - g0) / Math.round((g1 - g0) / 2.6)) b.slab(W, u - 0.04, u + 0.04, 0.12, 2.85, -0.26, -0.12, DARK, 'lr'); b.slab(W, g0, g1, 0.05, 0.12, -0.26, 0.02, '#c9c5ba', 't'); b.quad(b.on3(W, g0, 2.85, -0.25), b.on3(W, g1, 2.85, -0.25), b.on3(W, g1, 2.85, 0), b.on3(W, g0, 2.85, 0), WHITE);
    b.on(S.plain, 1).slab(W, mh - 0.62, mh - 0.54, 1.3, 2.2, 0, 0.08, '#ffe6b4', 'tblr'); }
  // Terrace in front of the glass, in the shade of the upper floor
  const tz = zf - 1.6; if (!far) { const T = { x: m0 + mw / 2, z: tz }, d = min(3.2, max(1.4, z0 - tz - 0.4)); b.on(S.stone).box(T.x, -0.5, tz + d / 2, mw - 0.3, 0.62, d, '#d8d3c7', 'flrt'); if (near) { // two chairs, a table, plants
      const cx = m0 + mw * 0.28; for (const s of [-1, 1]) { b.on(S.bark).box(cx + s * 0.95, 0.42, tz + d * 0.5, 0.75, 0.08, 0.8, WOOD, 'fklrtb'); b.on(S.plain).box(cx + s * 0.95, 0.5, tz + d * 0.5, 0.68, 0.12, 0.72, '#e6ddcc'); b.box(cx + s * 1.25, 0.5, tz + d * 0.5, 0.12, 0.45, 0.72, '#e6ddcc'); for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.on(S.metal).box(cx + s * 0.95 + i * 0.32, 0.12, tz + d * 0.5 + j * 0.34, 0.05, 0.3, 0.05, DARK, 'fklr'); } b.on(S.metal).tube(cx, 0.12, tz + d * 0.5, 0.05, 0.38, 6, DARK); b.on(S.bark).tube(cx, 0.5, tz + d * 0.5, 0.36, 0.05, 14, WOOD);
      for (const [u, r] of [[mw * 0.06, 0.45], [mw * 0.93, 0.4]]) { b.on(S.plain).box(m0 + u + 0.3, 0.12, tz + d - 0.5, 0.62, 0.55, 0.62, DARK, 'fklrt', '#4a3d30'); plant(b, m0 + u + 0.3, 0.62, tz + d - 0.5, r); } } }
  // Upper floor: a white frame that stands out over the terrace and half of the garage
  const ux0 = m0 + 1.2, ux1 = x0 + G.hw * 1.15, uw = ux1 - ux0, uz0 = zb + 0.5, uz1 = zf - 0.55, U = plan(uw, uz1 - uz0, { x: (ux0 + ux1) / 2, z: (uz0 + uz1) / 2 }), T = H + 3.2, V = U.walls[0], vh = uw / 2; b.on(S.plain);
  for (const E of U.walls) if (E.id) b.flat(E, -E.len / 2, E.len / 2, H - 0.02, T, 0, WHITE); lid(b, U, H - 0.02, 0, '#e3e0d6', true); const deep = 1.25, e = 0.26;
  if (far) glassWall(b, V, -vh + e, vh - e, H + e, T - e, 0.0, KIND.home, 40, 2.8); else { // the frame, and the rooms behind the balcony
    glassWall(b, V, -vh + e, vh - e - 2.2, H + e, T - e, -deep, KIND.home, 40, 2.5); clad(b, V, vh - e - 2.2, vh - e, H + e, T - e, -deep, WOOD, KIND.boards); b.on(S.plain); const q = (u, y, o) => b.on3(V, u, y, o); b.quad(q(-vh + e, H + e, 0), q(vh - e, H + e, 0), q(vh - e, H + e, -deep), q(-vh + e, H + e, -deep), '#cfc9bb'); b.quad(q(-vh + e, T - e, -deep), q(vh - e, T - e, -deep), q(vh - e, T - e, 0), q(-vh + e, T - e, 0), WHITE); b.quad(q(-vh + e, H + e, 0), q(-vh + e, H + e, -deep), q(-vh + e, T - e, -deep), q(-vh + e, T - e, 0), WHITE); b.quad(q(vh - e, H + e, -deep), q(vh - e, H + e, 0), q(vh - e, T - e, 0), q(vh - e, T - e, -deep), WHITE);
    b.on(S.glass).slab(V, -vh + e, vh - e, H + e + 0.05, H + e + 0.95, -0.12, -0.08, '#a9c4c8', ''); b.on(S.metal).slab(V, -vh + e, vh - e, H + e + 0.95, H + e + 1.0, -0.13, -0.06, DARK, 'tb'); if (near) { b.on(S.plain, 1); for (let u = -vh + 1.2; u < vh - 0.8; u += 1.9) b.quad(q(u - 0.09, T - e - 0.01, -0.75), q(u + 0.09, T - e - 0.01, -0.75), q(u + 0.09, T - e - 0.01, -0.57), q(u - 0.09, T - e - 0.01, -0.57), '#ffe9c0'); b.on(S.metal); for (let u = -vh + e + 2.5; u < vh - e - 2.3; u += 2.5) b.slab(V, u - 0.035, u + 0.035, H + e, T - e, -deep, -deep + 0.08, DARK, 'lr'); }
    for (const E of [U.walls[1], U.walls[2], U.walls[3]]) for (const u of E.id === 2 ? [-0.32, 0, 0.32] : [-0.15, 0.22]) win(b, E, u * E.len, H + 0.95, 1.3, 1.5, { frame: DARK, kind: KIND.home }); }
  b.on(S.plain); if (!far) { b.flat(V, -vh, vh, H - 0.02, H + e, 0, WHITE); b.flat(V, -vh, vh, T - e, T, 0, WHITE); for (const s of [-1, 1]) b.flat(V, s < 0 ? -vh : vh - e, s < 0 ? -vh + e : vh, H + e, T - e, 0, WHITE); } parapet(b, U, T, 0.28, WHITE, { cap: DARK, floor: '#b9b5aa' }); const R = { ...M, groups: M.groups }; b.on(S.stone); lid(b, R, H, 0, '#b9b5aa'); if (!far) { b.on(S.plain); band(b, M, H - 0.02, H + 0.2, -0.2, 0.06, DARK, (g) => g.id !== 1); }
  if (near) { // panels for the sun, lamps by the way, a letter box, a low hedge
    for (let k = 0; k < 5; k++) { const X = U.x - 2.6 + k * 1.25; b.on(S.glass).quad([X, T + 0.12, U.z + 0.9], [X + 1.15, T + 0.12, U.z + 0.9], [X + 1.15, T + 0.75, U.z - 0.8], [X, T + 0.75, U.z - 0.8], '#1e2f49'); b.on(S.metal).quad([X + 1.15, T + 0.1, U.z - 0.82], [X, T + 0.1, U.z - 0.82], [X, T + 0.75, U.z - 0.82], [X + 1.15, T + 0.75, U.z - 0.82], '#8f979a'); }
    for (let z = zf + 2; z < L.hd - 1; z += 3.2) { const X = x1 + 0.55; b.on(S.metal).box(X, 0, z, 0.12, 0.62, 0.12, DARK); b.on(S.plain, 1).box(X, 0.5, z, 0.125, 0.07, 0.125, '#ffe9c0', 'fklr'); }
    const hx0 = -L.hw + 0.6, hx1 = left - 0.5; if (hx1 - hx0 > 1.5) { b.on(S.stone).box((hx0 + hx1) / 2, -0.4, L.hd - 0.7, hx1 - hx0, 0.75, 0.9, '#dcd8cd', 'fklrt'); b.on(S.foliage).box((hx0 + hx1) / 2, 0.33, L.hd - 0.7, hx1 - hx0 - 0.2, 0.5, 0.66, '#66804f', 'fklrt', '#7f9760'); } b.on(S.metal).box(x1 + 0.75, 0, L.hd - 0.8, 0.08, 1.05, 0.08, DARK); b.on(S.paint).box(x1 + 0.75, 1.05, L.hd - 0.8, 0.26, 0.26, 0.46, '#d8693f', 'fklrtb');
  }
  return b.done();
}
