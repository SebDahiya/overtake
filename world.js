// The city: heights, roads, buildings and trees. Pure data, no drawing, so it runs in Node too.
// Metres everywhere. y is up, x goes east and z goes south. The beach is in the south, the hills are in the north.

import { infill, gardens, yards, banks, bankFloor, fuelSigns } from './places.js';
import { views, pierPlan, pierFloor, landmarks, lots, pier as buildPier, beachLife, countryside, freeway, kerbside } from './outskirts.js';

export const HALF = 2400, CELL = 6, N = 801; // height map: N by N points, CELL apart
export const SEA = 0;
export const BUILDINGS = [ // footprints of the first building models. Buildings of the city carry their own size and a `kind`
  { name: 'house', w: 10, d: 10, houses: true, looks: 2 }, { name: 'house', w: 10, d: 10, houses: true, looks: 2 }, { name: 'house', w: 10, d: 10, houses: true, looks: 2 },
  { name: 'shop', w: 14, d: 11, floors: 2, looks: 2 }, { name: 'shop', w: 18, d: 12, floors: 3, looks: 2 },
  { name: 'block', w: 16, d: 14, floors: 5, looks: 2 }, { name: 'block', w: 20, d: 14, floors: 7, looks: 1 }, { name: 'block', w: 15, d: 15, floors: 10, looks: 1 },
];
export const FOUNDATION = 4.5; // every building model reaches this far below its floor, so none floats on a slope

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
export const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const GX = new Float32Array(256), GZ = new Float32Array(256);
for (let i = 0; i < 256; i++) { GX[i] = Math.cos(i * 0.0245436926); GZ[i] = Math.sin(i * 0.0245436926); }
const hash = (x, z) => { let n = (Math.imul(x, 374761393) + Math.imul(z, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return (n ^ (n >>> 16)) & 255; };
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  const p = u * u * u * (u * (u * 6 - 15) + 10), q = v * v * v * (v * (v * 6 - 15) + 10);
  return 1.5 * mix(mix(GX[a] * u + GZ[a] * v, GX[b] * (u - 1) + GZ[b] * v, p), mix(GX[c] * u + GZ[c] * (v - 1), GX[d] * (u - 1) + GZ[d] * (v - 1), p), q);
}

// Height of the top road of the newest world, or of the land beside it. For old callers: use world.ground and edge.y.
let newest = null;
export function bed(x, z) { return newest ? newest(x, z) : 0; }

/* ---------- The plan: where the coast, the water and the roads run ---------- */
const COAST = [[-1950, -200], [-1905, 400], [-1655, 850], [-1255, 1130], [-800, 1270], [-300, 1335], [200, 1400], [560, 1490], [760, 1640], [1050, 1690], [1400, 1665], [1680, 1500], [1850, 1150], [1960, 750], [1985, 300], [1950, -200], [1850, -800], [1560, -1350], [1100, -1700], [500, -1890], [-200, -1900], [-850, -1800], [-1370, -1520], [-1720, -1020]];
const CANAL = [[660, 1700], [690, 1480], [705, 1300], [745, 1080], [730, 850], [700, 700]], CANAL_HALF = 17;
// The grid of the downtown lies along the beach: u runs east, v runs away from the sea
const grid = (u, v) => [-290 + 0.9917 * u + 0.1288 * v, 1205 + 0.1288 * u - 0.9917 * v];
const eastward = (u0, u1, v) => [grid(u0, v), grid((u0 + u1) / 2, v), grid(u1, v)], northward = (u, v0, v1) => [grid(u, v0), grid(u, (v0 + v1) / 2), grid(u, v1)];
const HIGHWAY = [[-900, 240], [-500, 338], [-60, 398], [372, 458], [800, 455], [1200, 330], [1440, -80], [1420, -560], [1060, -870], [560, -930], [100, -830], [-380, -860], [-880, -910], [-1270, -640], [-1300, -130]];
const VIADUCT = [[-900, 240], [800, 455]]; // from here to there the highway runs over the streets of the downtown
const HOME = { x: -1790, z: -330, kind: 'country' };
const STATION = [ // canopy, shop: middle and half sizes. pumps and sign: middle. All seen from the middle of the lot, v towards the road. way: do cars stand along u or along v?
  { hw: 17, hd: 13, way: 'z', canopy: [0, 2.5, 11, 5.5], pumps: [[-6, 2.5], [0, 2.5], [6, 2.5]], shop: [0, -9, 7, 3], sign: [14.8, 10.8] },
  { hw: 18, hd: 12, way: 'x', canopy: [4.5, 0.5, 9.5, 7], pumps: [[0.5, 3.7], [8.5, 3.7], [0.5, -2.9], [8.5, -2.9]], shop: [-12, -3.5, 4, 6], sign: [-15.6, 9.8] },
  { hw: 13, hd: 11, way: 'z', canopy: [-1, 3, 7, 4.2], pumps: [[-4, 3], [3, 3]], shop: [0.5, -7.2, 5.5, 2.8], sign: [11, 9] },
];
// Buildings come in a limited number of sizes, so that the same model can be drawn many times: width, depth, floors
const SIZES = {
  house: [[9, 8, 1], [10, 9, 1], [12, 11, 1], [10, 10, 2], [12, 9, 2], [13.5, 10, 2], [11, 9, 2], [9.5, 10, 2]], shop: [[12, 11, 1], [14, 10, 2], [18, 12, 2], [22, 12, 3], [16, 12, 3], [12, 12, 4], [10, 8, 1]],
  block: [[16, 14, 4], [20, 14, 5], [24, 15, 6], [28, 16, 7], [18, 16, 9], [22, 14, 3]], hotel: [[28, 16, 7], [34, 17, 9], [42, 18, 12], [30, 20, 15]], office: [[20, 18, 5], [26, 20, 8], [32, 22, 7], [24, 24, 13], [34, 24, 16]],
  tower: [[26, 24, 18], [28, 26, 24], [36, 28, 28], [26, 26, 34], [32, 28, 40], [30, 30, 50]], warehouse: [[28, 20, 1], [36, 24, 1], [46, 26, 1], [32, 18, 2]], tank: [[14, 14, 1], [18, 18, 1]], barn: [[14, 11, 1], [17, 12, 1]], crane: [[14, 11, 10]],
};
const OUT = 46, RAMP = 290; // how far from the highway a ramp meets the road, and how long it is
// Roads end where they meet another one: ends reach a little too far and are cut
const ROADS = [
  { name: 'ring', closed: true, kind: (x, z) => (z > 0 && x < 640 ? 'coast' : x > 640 && z > 700 ? 'street' : 'country'), pts: [[-1800, -180], [-1765, 380], [-1540, 770], [-1180, 1010], [-760, 1144], [-290, 1205], [200, 1269], [560, 1335], [900, 1345], [1300, 1255], [1600, 1070], [1770, 800], [1840, 330], [1800, -220], [1690, -760], [1420, -1230], [1010, -1560], [470, -1735], [-210, -1760], [-790, -1650], [-1230, -1370], [-1560, -930]] },
  { name: 'west', exits: true, kind: (x, z) => (z > -900 ? 'avenue' : 'country'), pts: [grid(-330, -15), grid(-330, 330), grid(-330, 640), grid(-330, 830), [-560, 180], [-680, -60], [-760, -380], [-800, -820], [-830, -1130], [-800, -1400], [-745, -1690]] },
  { name: 'middle', exits: (x, z) => z < 0, kind: (x, z) => (z > -920 ? 'avenue' : 'country'), pts: [grid(110, -15), grid(110, 330), grid(110, 640), grid(110, 830), [-60, 200], [20, -100], [140, -450], [180, -850], [150, -1150], [260, -1450], [330, -1790]] },
  { name: 'east', exits: true, kind: (x, z) => (z > -200 ? 'avenue' : z > -900 ? 'street' : 'country'), pts: [grid(560, -15), grid(560, 330), grid(560, 640), grid(560, 830), [425, 200], [560, -60], [760, -330], [950, -600], [1040, -860], [1080, -1100], [1000, -1350], [900, -1650]] },
  { name: 'across', exits: true, kind: (x) => (x < -1180 || x > 1400 ? 'country' : 'avenue'), pts: [[-1830, -90], [-1500, -160], [-1210, -160], [-950, -130], [-680, -60], [-350, -125], [20, -100], [300, -145], [600, -110], [1000, -200], [1420, -250], [1640, -160], [1830, -200]] },
  { name: 'harbour', exits: true, kind: () => 'avenue', pts: [[1000, -215], [1050, 50], [1110, 360], [1095, 600], [1060, 900], [1040, 1300], [1030, 1610]] },
  { name: 'central', kind: (x) => (x < 1420 ? 'avenue' : 'country'), pts: [[-1710, 550], [-1350, 640], [-1000, 745], grid(-330, 330), grid(110, 330), grid(560, 330), [700, 960], [1060, 905], [1400, 850], [1780, 830]] },
  // Downtown
  { pts: northward(-215, -15, 740) }, { pts: northward(-110, 85, 740) }, { pts: northward(0, -15, 540) }, { pts: northward(215, -15, 740) }, { pts: northward(330, 190, 740) }, { pts: northward(440, -15, 655) },
  { pts: [...eastward(-345, 560, 205), [430, 1090], [560, 1080]] }, { pts: eastward(-345, 575, 430) }, { pts: [...eastward(-345, 560, 640), [450, 655], [560, 670]] }, { pts: eastward(-230, 345, 735) },
  { pts: [[545, 1350], [530, 1200], [555, 1000], [590, 800], [540, 640], [455, 560], [345, 560]] },
  // Between the beach and the first hills in the west
  { pts: [[-1440, 600], [-1400, 760], [-1120, 915], [-820, 1025], grid(-330, 100), grid(-200, 100), grid(100, 100), grid(455, 100)] }, { pts: [[-1265, 650], [-1260, 800], [-1225, 1000]] }, { pts: [[-1010, 730], [-990, 900], [-955, 1100]] }, { pts: [[-800, 780], [-790, 950], [-800, 1150]] },
  { pts: [grid(345, 525), grid(100, 525), grid(-200, 525), grid(-330, 525), [-760, 600], [-930, 490], [-1130, 430], [-1400, 385], [-1790, 330]] }, { pts: [[-880, 790], [-900, 640], [-870, 500]] }, { pts: [[-1200, 700], [-1170, 560], [-1190, 400]] }, { pts: [[-1560, 605], [-1600, 480], [-1560, 340]] },
  { pts: [[-1400, 400], [-1490, 120], [-1470, -160], [-1530, -450], [-1430, -750], [-1540, -990]] }, { pts: [[-1840, 80], [-1650, 130], [-1455, 100]] }, { pts: [[-1750, -520], [-1640, -430], [-1520, -430], [-1390, -480], [-1360, -330], [-1370, -140]] }, { pts: [[-1650, -740], [-1540, -700], [-1420, -760]] },
  // Homes inside the highway
  { pts: [[-770, -330], [-450, -385], [-150, -345], [110, -345], [440, -410], [790, -350]] }, { pts: [[-800, -600], [-500, -625], [-200, -560], [150, -600], [500, -660], [940, -580], [1100, -520], [1200, -390], [1215, -210]] },
  { pts: [[-380, 95], [-400, -110], [-460, -380], [-480, -640]] }, { pts: [[-180, -100], [-155, -350], [-215, -580]] }, 
  { pts: [[-960, -115], [-1020, -350], [-930, -560], [-770, -520]] }, { pts: [[-920, -140], [-930, 40], [-790, 120], [-595, 113], [-380, 78], [-200, 125], [-40, 150]] },
  { pts: [[-60, 50], [220, 75], [460, 90], [760, 60], [1070, 80]] }, { pts: [[240, 95], [290, -140], [340, -400], [310, -640]] }, { pts: [[760, 80], [790, -160], [870, -360], [830, -440]] },
  { pts: [[-950, 520], [-935, 405], [-810, 395], [-735, 480], [-750, 625]] }, { pts: [[-820, -735], [-500, -745], [-200, -700], [195, -735]] },
  // Harbour
  { area: 'harbour', pts: [[1290, 1620], [1290, 1400], [1270, 1100], [1250, 850]] }, { area: 'harbour', pts: [[860, 1110], [1060, 1095], [1300, 1080], [1460, 1040]] },
  { area: 'harbour', pts: [[885, 900], [870, 1100], [862, 1345], [862, 1500], [950, 1580], [1200, 1590], [1420, 1560], [1560, 1420], [1600, 1240], [1590, 1050]] },
  // Country and hills
  { kind: () => 'country', pts: [[-1520, -1060], [-1200, -1080], [-830, -1130], [-450, -1250], [-100, -1190], [150, -1150], [600, -1240], [1080, -1100], [1390, -900], [1720, -730]] },
  { kind: () => 'country', pts: [[-460, -1235], [-530, -1420], [-380, -1570], [-320, -1790]] },
  { kind: (x, z) => (z > 850 ? 'street' : 'country'), pts: [[1325, -945], [1375, -770], [1550, -540], [1620, -200], [1630, 180], [1560, 520], [1455, 840], [1440, 1000], [1470, 1190]] }, { kind: (x) => (x < 1095 ? 'street' : 'country'), pts: [[890, 960], [860, 780], [930, 650], [1095, 604], [1300, 610], [1560, 520], [1860, 470]] },
];
const KIND = { // lanes each way, their width, room between the divider and the first lane, room at the side, divider, pavement, speed in m/s
  highway: { lanes: 3, wide: 3.6, gap: 0.4, side: 1.6, median: 0.9, walk: 0, limit: 33 }, avenue: { lanes: 2, wide: 3.4, gap: 0.3, side: 0.6, median: 0.8, walk: 4, limit: 16.7 }, coast: { lanes: 2, wide: 3.4, gap: 0.3, side: 0.6, median: 0.8, walk: 4, limit: 18 },
  street: { lanes: 1, wide: 3.4, gap: 0.3, side: 0.7, median: 0, walk: 3, limit: 12.5 }, country: { lanes: 1, wide: 3.4, gap: 0.3, side: 0.7, median: 0, walk: 0, limit: 22 }, ramp: { lanes: 1, wide: 3.6, gap: 0, side: 0.8, median: 0, walk: 0, limit: 15 },
};

/* ---------- Curves ---------- */
// Smooth curve through the points, as points about 5 m apart
function through(pts, closed) {
  const n = pts.length, at = (i) => (closed ? pts[(i + n) % n] : i < 0 ? [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]] : i >= n ? [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]] : pts[i]), out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p = [at(i - 1), at(i), at(i + 1), at(i + 2)], k = [0];
    for (let j = 1; j < 4; j++) k.push(k[j - 1] + Math.sqrt(Math.hypot(p[j][0] - p[j - 1][0], p[j][1] - p[j - 1][1])));
    const steps = Math.ceil(Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) / 5);
    for (let s = 0; s < steps; s++) {
      const t = mix(k[1], k[2], s / steps), f = (a, b, u, v, c) => (a[c] * (v - t) + b[c] * (t - u)) / (v - u), point = [0, 0];
      for (let c = 0; c < 2; c++) {
        const a = f(p[0], p[1], k[0], k[1], c), b = f(p[1], p[2], k[1], k[2], c), d = f(p[2], p[3], k[2], k[3], c), e = (a * (k[2] - t) + b * (t - k[0])) / (k[2] - k[0]), g = (b * (k[3] - t) + d * (t - k[1])) / (k[3] - k[1]);
        point[c] = (e * (k[2] - t) + g * (t - k[1])) / (k[2] - k[1]);
      }
      out.push(point);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}
// Closed curve near the points, with the gentlest bends: for the highway
function gentle(pts) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) for (let s = 0; s < 90; s++) {
    const t = s / 90, u = 1 - t, w = [u * u * u / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, (t * t * t) / 6];
    out.push([0, 1].map((c) => w.reduce((sum, v, j) => sum + v * pts[(i + j - 1 + n) % n][c], 0)));
  }
  return out;
}
// Points, distances and directions at equal steps
function measured(pts, closed, step = 5) {
  const src = closed ? [...pts, pts[0]] : pts, cum = [0];
  for (let i = 1; i < src.length; i++) cum.push(cum[i - 1] + Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]));
  const len = cum[cum.length - 1], n = Math.max(3, Math.round(len / step) + 1), x = new Float64Array(n), z = new Float64Array(n), tx = new Float64Array(n), tz = new Float64Array(n), w = new Float64Array(n);
  for (let i = 0, k = 1; i < n; i++) {
    const s = (len * i) / (n - 1);
    while (k < cum.length - 1 && cum[k] < s) k++;
    const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
    x[i] = mix(src[k - 1][0], src[k][0], t); z[i] = mix(src[k - 1][1], src[k][1], t); w[i] = mix(src[k - 1][2], src[k][2], t);
  }
  for (let i = 0; i < n; i++) {
    let p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1);
    if (closed && i === 0) p = n - 2; if (closed && i === n - 1) q = 1;
    const l = Math.hypot(x[q] - x[p], z[q] - z[p]) || 1;
    tx[i] = (x[q] - x[p]) / l; tz[i] = (z[q] - z[p]) / l;
  }
  return { x, z, tx, tz, w, n, len, step: len / (n - 1), closed };
}
function sample(c, list, s) {
  if (c.closed) s = ((s % c.len) + c.len) % c.len;
  const f = clamp(s / c.step, 0, c.n - 1.0001), i = Math.floor(f);
  return list[i] + (list[i + 1] - list[i]) * (f - i);
}
// Running average along a curve, three times: close to a bell curve
function blur(list, r, closed) {
  let a = Float64Array.from(list);
  const n = a.length, m = closed ? n - 1 : n;
  for (let pass = 0; pass < 3; pass++) {
    const b = new Float64Array(n), at = (i) => (closed ? a[((i % m) + m) % m] : i < 0 ? 2 * a[0] - a[Math.min(m - 1, -i)] : i >= m ? 2 * a[m - 1] - a[Math.max(0, 2 * m - 2 - i)] : a[i]);
    let sum = 0; for (let i = -r; i <= r; i++) sum += at(i);
    for (let i = 0; i < n; i++) { b[i] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
    a = b;
  }
  return a;
}

// Squared metres from each point of a coarse grid to the coast. A function of its own, because the browser makes small functions fast sooner
function rimDistance(rim, gap2, DN, DC) {
  for (let i = 0; i < rim.n - 1; i++) {
    const x = rim.x[i] + HALF, z = rim.z[i] + HALF, a = Math.round(x / DC), b = Math.round(z / DC), k0 = Math.max(0, a - 21), k1 = Math.min(DN - 1, a + 21), j1 = Math.min(DN - 1, b + 21);
    for (let j = Math.max(0, b - 21); j <= j1; j++) { const dz = j * DC - z, d2 = dz * dz; for (let k = k0; k <= k1; k++) { const dx = k * DC - x, d = dx * dx + d2; if (d < gap2[j * DN + k]) gap2[j * DN + k] = d; } }
  }
}

// How many lanes a new petrol station would help
function newlyReached(least, far, reach) { let n = 0; for (let q = 0; q < far.length; q++) if (least[q] > reach && far[q] <= reach) n += 1; else if (least[q] > 900 && far[q] < 700) n += 0.05; return n; }

export function createWorld(seed = 5) {
  let rand = random(seed);

  /* ---------- The lie of the land, before roads and hills ---------- */
  // Metres from the shore, positive on land: worked out on a coarse grid, read smoothly
  const DC = 24, DN = (2 * HALF) / DC + 1, shore = new Float32Array(DN * DN), gap2 = new Float32Array(DN * DN).fill(500 * 500), rim = measured(through(COAST, true), true, 14);
  rimDistance(rim, gap2, DN, DC);
  for (let j = 0; j < DN; j++) {
    const z = j * DC - HALF, cuts = [];
    for (let i = 0; i < rim.n - 1; i++) if (rim.z[i] <= z !== rim.z[i + 1] <= z) cuts.push(rim.x[i] + ((z - rim.z[i]) / (rim.z[i + 1] - rim.z[i])) * (rim.x[i + 1] - rim.x[i]));
    for (let k = 0; k < DN; k++) {
      const x = k * DC - HALF; let inside = false;
      for (const c of cuts) if (c > x) inside = !inside;
      const rough = Math.max(smooth(-500, -900, z), smooth(1500, 1700, x) * smooth(1000, 700, z)); // bays and points in the north and east
      shore[j * DN + k] = Math.sqrt(gap2[j * DN + k]) * (inside ? 1 : -1) + rough * (60 * noise(x / 330, z / 330 + 5) - 5);
    }
  }
  function fromSea(x, z) {
    const fx = clamp((x + HALF) / DC, 0, DN - 1.001), fz = clamp((z + HALF) / DC, 0, DN - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * DN + i;
    return (shore[k] * (1 - u) + shore[k + 1] * u) * (1 - v) + (shore[k + DN] * (1 - u) + shore[k + DN + 1] * u) * v;
  }
  const quay = (x, z) => smooth(690, 760, x) * smooth(1250, 1330, z);
  const wild = (x, z) => clamp(smooth(-780, -1250, z + 60 * Math.sin(x / 300)) + 0.55 * smooth(1180, 1500, x) * smooth(900, 500, z) + 0.35 * smooth(-1300, -1650, x) * smooth(-300, -700, z), 0, 1); // where hills may stand
  function lie(x, z, far, m = wild(x, z)) { // far: metres from the shore
    const n = noise(x / 660 + 3.1, z / 660), k = smooth(60, 420, far);
    return mix(5, 3.4, quay(x, z)) + 4 * smooth(100, 500, far) + k * (2.5 * n * (1 - m) + (m && k ? m * (18 + 26 * n + 3 * noise(x / 230, z / 230 + 7)) : 0));
  }

  /* ---------- Roads ---------- */
  const nodes = [], edges = [], curves = [], problems = [];
  const node = (x, z) => {
    for (const n of nodes) if (Math.hypot(n.x - x, n.z - z) < 14) return n.id;
    nodes.push({ id: nodes.length, x, z, y: 0, edges: [], signal: null, r: 0 }); return nodes.length - 1;
  };
  function curve(spec, pts, closed, soft) {
    const c = Object.assign(measured(pts, closed), spec, { cuts: [] }), low = new Float64Array(c.n);
    for (let i = 0; i < c.n; i++) low[i] = lie(c.x[i], c.z[i], fromSea(c.x[i], c.z[i]));
    c.y = blur(low, soft, closed); curves.push(c);
    return c;
  }
  const highway = curve({ kind: () => 'highway' }, gentle(HIGHWAY), true, 28);
  for (const r of ROADS) curve({ kind: () => 'street', ...r }, through(r.pts, r.closed), !!r.closed, r.kind?.(0, -2000) === 'country' ? 24 : 14);
  // Every place where two roads meet or pass over each other
  const HX = 40, HM = (2 * HALF) / HX, places = new Map(), over = [];
  curves.forEach((c, ci) => {
    for (let i = 0; i < c.n - 1; i++) {
      const a0 = Math.floor((c.x[i] + HALF) / HX), a1 = Math.floor((c.x[i + 1] + HALF) / HX), b0 = Math.floor((c.z[i] + HALF) / HX), b1 = Math.floor((c.z[i + 1] + HALF) / HX);
      for (let part = 0; part < 4; part++) {
        if ((part & 1 && a1 === a0) || (part & 2 && b1 === b0)) continue; const cell = (part & 1 ? a1 : a0) + HM * (part & 2 ? b1 : b0);
        const list = places.get(cell) ?? places.set(cell, []).get(cell);
        for (const [o, k] of list) if (o !== ci) {
          const d = curves[o], ax = c.x[i], az = c.z[i], bx = c.x[i + 1] - ax, bz = c.z[i + 1] - az, ex = d.x[k + 1] - d.x[k], ez = d.z[k + 1] - d.z[k], det = bx * ez - bz * ex;
          if (Math.abs(det) < 1e-9) continue;
          const px = d.x[k] - ax, pz = d.z[k] - az, t = (px * ez - pz * ex) / det, u = (px * bz - pz * bx) / det;
          if (t < -1e-6 || t > 1.000001 || u < -1e-6 || u > 1.000001) continue;
          const s = (i + t) * c.step, q = (k + u) * d.step;
          if (d === highway) { if (!over.some((v) => v.road === c && Math.abs(v.q - s) < 9)) over.push({ road: c, s: q, q: s, x: ax + bx * t, z: az + bz * t }); continue; }
          const id = node(ax + bx * t, az + bz * t);
          if (!c.cuts.some((v) => v.id === id)) c.cuts.push({ s, id });
          if (!d.cuts.some((v) => v.id === id)) d.cuts.push({ s: q, id });
        }
        list.push([ci, i]);
      }
    }
  });
  // The highway passes over all other roads
  const nearest = ([x, z]) => { let best = 0, d = Infinity; for (let i = 0; i < highway.n; i++) { const q = Math.hypot(highway.x[i] - x, highway.z[i] - z); if (q < d) { d = q; best = i; } } return best * highway.step; };
  const gapOn = (a, b) => { const d = Math.abs(a - b) % highway.len; return Math.min(d, highway.len - d); };
  const [v0, v1] = VIADUCT.map(nearest), needs = over.map((o) => ({ s: o.s, up: sample(o.road, o.road.y, o.q) + 7.6 - sample(highway, highway.y, o.s) }));
  const town = Math.max(...needs.filter((o) => gapOn(o.s, (v0 + v1) / 2) < (v1 - v0) / 2).map((o) => o.up));
  const lift = new Float64Array(highway.n);
  for (let i = 0; i < highway.n; i++) {
    const s = i * highway.step;
    lift[i] = town * smooth((v1 - v0) / 2 + 250, (v1 - v0) / 2, gapOn(s, (v0 + v1) / 2));
    for (const o of needs) lift[i] = Math.max(lift[i], o.up * smooth(340, 40, gapOn(s, o.s)));
  }
  const raised = blur(lift, 5, true); for (let i = 0; i < highway.n; i++) highway.y[i] += raised[i];
  // Ramps: on each side of the highway one leads down to the road and one leads up from it
  const side = KIND.highway.median + KIND.highway.gap + KIND.highway.wide * 2.5, ramps = [];
  for (const o of over) if (o.road.exits === true || o.road.exits?.(o.x, o.z)) for (const way of [1, -1]) {
    const c = o.road, H = (list, s) => sample(highway, list, s);
    let q = o.q, s = o.s, off = 0;
    const dir = (sample(c, c.tx, o.q) * -H(highway.tz, o.s) + sample(c, c.tz, o.q) * H(highway.tx, o.s)) * way > 0 ? 1 : -1;
    while (off < OUT && Math.abs(q - o.q) < 90) {
      q += dir; const x = sample(c, c.x, q), z = sample(c, c.z, q);
      for (let k = 0; k < 3; k++) s += (x - H(highway.x, s)) * H(highway.tx, s) + (z - H(highway.z, s)) * H(highway.tz, s);
      off = ((x - H(highway.x, s)) * -H(highway.tz, s) + (z - H(highway.z, s)) * H(highway.tx, s)) * way;
    }
    const foot = node(sample(c, c.x, q), sample(c, c.z, q)); c.cuts.push({ s: q, id: foot });
    for (const exit of [true, false]) {
      const top = o.s + RAMP * (exit ? -way : way), id = node(H(highway.x, top), H(highway.z, top)), pts = [], ys = [];
      if (!highway.cuts.some((v) => v.id === id)) highway.cuts.push({ s: ((top % highway.len) + highway.len) % highway.len, id });
      for (let k = 0; k <= 80; k++) {
        const t = k / 80, p = mix(top, s, t), a = way * mix(side, off, smooth(0, 0.62, t));
        pts.push([H(highway.x, p) - H(highway.tz, p) * a, H(highway.z, p) + H(highway.tx, p) * a]); ys.push([Math.abs(a), H(highway.y, p)]);
      }
      const split = ys.findIndex((v) => v[0] > 17.6) / 80;
      ramps.push({ exit, id, foot, split, ys: ys.map((v) => v[1]), pts: pts.map((p, k) => [...p, k / 80]) });
    }
  }

  function edge(kind, a, b, c, more = {}) {
    const k = KIND[kind], f = (v) => Float32Array.from(v);
    const e = { id: edges.length, a, b, n: c.n, x: f(c.x), y: f(c.y), z: f(c.z), tx: f(c.tx), tz: f(c.tz), len: c.len, step: c.step, lanes: k.lanes, half: k.median + k.gap + k.wide * k.lanes + k.side, kind, oneway: false, median: k.median, walk: k.walk, limit: k.limit, bridge: [], gaps: [], open: [], area: '', ...more };
    edges.push(e); nodes[a].edges.push(e.id); if (b !== a) nodes[b].edges.push(e.id);
    return e;
  }
  for (const c of curves) {
    c.cuts.sort((p, q) => p.s - q.s);
    const m = c.cuts.length;
    if (m < 2) { problems.push(['alone', c.pts?.[0], m]); continue; }
    if (!c.closed) { if (c.cuts[0].s > 60) problems.push(['loose start', c.pts[0], c.cuts[0].s]); if (c.len - c.cuts[m - 1].s > 60) problems.push(['loose end', c.pts.at(-1), c.len - c.cuts[m - 1].s]); }
    for (let i = 0; i < (c.closed ? m : m - 1); i++) {
      const p = c.cuts[i], q = c.cuts[(i + 1) % m], s0 = p.s, s1 = q.s > p.s ? q.s : q.s + c.len, pts = [];
      if (s1 - s0 < 30) problems.push(['short', nodes[p.id].x, nodes[p.id].z, s1 - s0]);
      const n = Math.max(3, Math.round((s1 - s0) / 5) + 1);
      for (let k = 0; k < n; k++) { const s = mix(s0, s1, k / (n - 1)); pts.push(k === 0 ? [nodes[p.id].x, nodes[p.id].z] : k === n - 1 ? [nodes[q.id].x, nodes[q.id].z] : [sample(c, c.x, s), sample(c, c.z, s)]); }
      const g = measured(pts, false), mid = Math.floor(g.n / 2);
      g.y = new Float64Array(g.n); for (let k = 0; k < g.n; k++) g.y[k] = sample(c, c.y, mix(s0, s1, k / (g.n - 1)));
      // Directions at the ends come from the whole curve, so roads go straight on through a crossing
      for (const [k, s] of [[0, s0], [g.n - 1, s1]]) { const x = sample(c, c.tx, s), z = sample(c, c.tz, s), l = Math.hypot(x, z); g.tx[k] = x / l; g.tz[k] = z / l; }
      edge(c.kind(g.x[mid], g.z[mid]), p.id, q.id, g, c.area ? { area: c.area } : {});
    }
  }
  for (const n of nodes) { const own = n.edges.map((id) => edges[id].y[edges[id].a === n.id ? 0 : edges[id].n - 1]); n.y = own.reduce((a, b) => a + b, 0) / (own.length || 1); }
  for (const r of ramps) {
    const g = measured(r.exit ? r.pts : r.pts.reverse(), false), foot = nodes[r.foot].y; g.y = new Float64Array(g.n);
    for (let k = 0; k < g.n; k++) { const t = g.w[k]; g.y[k] = mix(sample({ step: 1 / 80, n: 81 }, r.ys, t), foot, smooth(r.split, 0.95, t)); }
    r.edge = edge('ramp', r.exit ? r.id : r.foot, r.exit ? r.foot : r.id, g, { oneway: true });
  }

  // How big each crossing is, and flat ground on it
  const dirAt = (e, id) => (e.a === id ? [e.tx[0], e.tz[0]] : [-e.tx[e.n - 1], -e.tz[e.n - 1]]);
  for (const n of nodes) {
    const list = n.edges.map((id) => edges[id]);
    if (list.some((e) => e.kind === 'highway')) { n.r = 5; continue; }
    const arms = list.map((e) => { const [x, z] = dirAt(e, n.id); return { e, a: Math.atan2(z, x) }; }).sort((p, q) => p.a - q.a);
    n.r = Math.max(...list.map((e) => e.half)) * 0.8;
    arms.forEach((p, i) => {
      const q = arms[(i + 1) % arms.length], t = (q.a - p.a + Math.PI * 2) % (Math.PI * 2);
      if (arms.length > 1 && t > 0.2 && t < 2.9) { const f = (a, b) => (a * Math.cos(t) + b) / Math.sin(t); n.r = Math.max(n.r, f(p.e.half, q.e.half), f(q.e.half, p.e.half)); if (t < 0.7) problems.push(['sharp', Math.round(n.x), Math.round(n.z), t]); }
    });
    n.r = Math.min(n.r + 3, 30);
  }
  for (const e of edges) if (e.kind !== 'highway' && e.kind !== 'ramp') {
    const a = nodes[e.a], b = nodes[e.b], da = a.y - e.y[0], db = b.y - e.y[e.n - 1], room = Math.min(80, (e.len - a.r - b.r) / 2 - 1);
    for (let i = 0; i < e.n; i++) { const s = i * e.step, y = e.y[i] + mix(da, db, i / (e.n - 1)), p = 1 - smooth(a.r + 1, a.r + 1 + room, s), q = 1 - smooth(b.r + 1, b.r + 1 + room, e.len - s); e.y[i] = y + p * (a.y - y) + q * (b.y - y); }
    // Too steep somewhere: spread the climb over the whole length
    const first = Math.ceil(a.r / e.step), last = e.n - 1 - Math.ceil(b.r / e.step);
    for (let turn = 0; turn < 60; turn++) {
      let steep = 0; for (let i = 1; i < e.n; i++) steep = Math.max(steep, Math.abs(e.y[i] - e.y[i - 1]) / e.step);
      if (steep < 0.078) break;
      for (let k = 0; k < 8; k++) for (let i = first + 1; i < last; i++) e.y[i] += 0.6 * ((e.y[i - 1] + e.y[i + 1]) / 2 - e.y[i]);
    }
    for (let k = 0; k < 12; k++) for (let i = Math.max(1, first - 2); i < Math.min(e.n - 1, last + 3); i++) e.y[i] += 0.5 * ((e.y[i - 1] + e.y[i + 1]) / 2 - e.y[i]); // no creases
  }

  /* ---------- Look up roads by place ---------- */
  const HC = 25, HN = Math.ceil((2 * HALF) / HC), cellOf = (v) => clamp(Math.floor((v + HALF) / HC), 0, HN - 1);
  const packed = (each) => { // lists for each cell, one behind the other in a single array
    const count = new Uint32Array(HN * HN + 1); each((cell) => { count[cell + 1]++; });
    for (let i = 0; i < HN * HN; i++) count[i + 1] += count[i];
    const fill = count.slice(), id = new Uint16Array(count[HN * HN]), at = new Uint16Array(count[HN * HN]); each((cell, e, i) => { const k = fill[cell]++; id[k] = e; at[k] = i; });
    return { from: count, id, at };
  };
  const middles = packed((add) => { for (const e of edges) for (let i = 0; i < e.n - 1; i++) add(cellOf((e.z[i] + e.z[i + 1]) / 2) * HN + cellOf((e.x[i] + e.x[i + 1]) / 2), e.id, i); });
  const touch = packed((add) => { // every piece of road that reaches into the cell, with its pavement
    for (const e of edges) for (let i = 0; i < e.n - 1; i++) {
      const r = e.half + e.walk + 2, i0 = cellOf(Math.min(e.x[i], e.x[i + 1]) - r), i1 = cellOf(Math.max(e.x[i], e.x[i + 1]) + r), j0 = cellOf(Math.min(e.z[i], e.z[i + 1]) - r), j1 = cellOf(Math.max(e.z[i], e.z[i + 1]) + r);
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) add(j * HN + k, e.id, i);
    }
  });
  // Closest road: distance d to its edge (negative when on it), where along it (s), and its height there (y).
  // With roads above each other it is the highest one not above y + 1.5. The answers are used again after 1024 more calls.
  const answers = Array.from({ length: 1024 }, () => ({ edge: edges[0], i: 0, t: 0, d: 0, s: 0, y: 0 })); let turnOf = 0;
  function road(x, z, reach = 1, y = Infinity) {
    let near = Infinity, high = 0, edge = null, at = 0, part = 0;
    const cx = cellOf(x), cz = cellOf(z), j1 = Math.min(HN - 1, cz + reach), i0 = Math.max(0, cx - reach), i1 = Math.min(HN - 1, cx + reach);
    for (let j = Math.max(0, cz - reach); j <= j1; j++) for (let k = middles.from[j * HN + i0], end = middles.from[j * HN + i1 + 1]; k < end; k++) {
      const e = edges[middles.id[k]], a = middles.at[k], ax = e.x[a], az = e.z[a], dx = e.x[a + 1] - ax, dz = e.z[a + 1] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1), qx = x - ax - dx * t, qz = z - az - dz * t, d = Math.sqrt(qx * qx + qz * qz) - e.half;
      if (d >= near && d > 0) continue;
      const h = e.y[a] + (e.y[a + 1] - e.y[a]) * t;
      if (h > y + 1.5) continue;
      if (d <= 0 && near <= 0 && Math.abs(h - high) > 1 ? h > high : d < near) { near = d; high = h; edge = e; at = a; part = t; }
    }
    if (!edge) return null;
    const o = answers[turnOf = (turnOf + 1) & 1023];
    o.edge = edge; o.i = at; o.t = part; o.d = near; o.s = (at + part) * edge.step; o.y = high;
    return o;
  }
  function along(e, s, out = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }) {
    const f = clamp(s / e.step, 0, e.n - 1.0001), i = Math.floor(f), t = f - i;
    out.x = mix(e.x[i], e.x[i + 1], t); out.y = mix(e.y[i], e.y[i + 1], t); out.z = mix(e.z[i], e.z[i + 1], t); out.tx = mix(e.tx[i], e.tx[i + 1], t); out.tz = mix(e.tz[i], e.tz[i + 1], t);
    return out;
  }
  // Metres to the right of the middle, seen by the driver. Lane 0 is next to the middle.
  const laneAt = (e, way, lane) => { const k = KIND[e.kind]; return e.oneway ? 0 : k.median + k.gap + k.wide * (lane + 0.5); };

  /* ---------- Traffic lights ---------- */
  const GREEN = 13, YELLOW = 3, WAIT = 2, HALFTURN = GREEN + YELLOW + WAIT;
  for (const n of nodes) {
    const list = n.edges.map((id) => edges[id]), big = list.filter((e) => e.kind === 'avenue' || e.kind === 'coast');
    if (list.length < 3 || list.some((e) => e.kind === 'highway') || big.length < 2 || (big.length === 2 && list.length === 3 && hash(n.id, 7) > 150)) continue;
    const main = big.sort((p, q) => q.half - p.half)[0], [mx, mz] = dirAt(main, n.id), groups = [[], []];
    for (const e of list) { const [x, z] = dirAt(e, n.id); groups[Math.abs(x * mx + z * mz) > 0.707 ? 0 : 1].push(e.id); }
    if (groups[1].length) n.signal = { offset: hash(n.id, 3) / 256 * HALFTURN * 2, groups };
  }
  function signalOf(n, edgeId, time) {
    if (typeof n === 'number') n = nodes[n];
    if (!n.signal) return 'green';
    const t = (((time + n.signal.offset) % (HALFTURN * 2)) + HALFTURN * 2) % (HALFTURN * 2), own = t - (n.signal.groups[0].includes(edgeId) ? 0 : HALFTURN);
    return own >= 0 && own < GREEN ? 'green' : own >= GREEN && own < GREEN + YELLOW ? 'yellow' : 'red';
  }

  // The downtown goes on for two blocks north of the highway, along the east avenue. It counts from the second round of building on
  let wider = false;
  const uptown = (x, z) => { const u = (x + 290) * 0.9917 + (z - 1205) * 0.1288, v = (x + 290) * 0.1288 - (z - 1205) * 0.9917; return v >= 800 && v < 1085 && u > 440 && u < 700; };
  function area(x, z) {
    const far = fromSea(x, z); if (far < 0) return 'sea';
    const u = (x + 290) * 0.9917 + (z - 1205) * 0.1288, v = (x + 290) * 0.1288 - (z - 1205) * 0.9917;
    if (far < 160 && x < 640 && z > -100 && (x < 0 || z > 900)) return 'beach';
    if (x > 760 && z > 640 && (z > 870 || x < 1080) && x < 1660) return 'harbour';
    if (u > -350 && u < 660 && v > -30 && v < 800) return 'downtown';
    if (wider && uptown(x, z)) return 'downtown';
    const w = 90 * noise(x / 210 + 20, z / 210); // no straight borders
    if (wild(x + w, z + w) > 0.5) return 'hills';
    if (x + w > 1350 || z + w < -880) return 'country';
    return 'homes';
  }
  for (const e of edges) if (!e.area) e.area = area(e.x[e.n >> 1], e.z[e.n >> 1]);
  const stream = measured(through(CANAL), false, 12), water = (x, z) => { let best = 1e9; for (let i = 0; i < stream.n; i++) best = Math.min(best, (x - stream.x[i]) ** 2 + (z - stream.z[i]) ** 2); return Math.sqrt(best) - CANAL_HALF; };

  /* ---------- Places with a flat floor: the home and the petrol stations ---------- */
  // A place has its own directions: u to the right and v towards the road, seen from above with the front at the road
  const spot = (o, u, v) => ({ x: o.x + u * Math.cos(o.turn) + v * Math.sin(o.turn), z: o.z - u * Math.sin(o.turn) + v * Math.cos(o.turn) });
  const pads = [], stations = [];
  // Is there room for a floor of 2 hw by 2 hd beside the road, off any other road and nearly level?
  function plot(e, s, hand, hw, hd) {
    const nA = nodes[e.a], nB = nodes[e.b];
    if (s - hw < nA.r + 8 || s + hw > e.len - nB.r - 8) return null;
    const p = along(e, s), o = (e.half + e.walk + 0.3 + hd) * hand, at = { x: p.x - p.tz * o, z: p.z + p.tx * o, y: p.y, turn: Math.atan2(p.tz * hand, -p.tx * hand), hw, hd, edge: e.id, s, side: hand };
    for (const k of [-1, -0.5, 0.5, 1]) { const q = along(e, s + hw * k); if (Math.abs(q.y - p.y) > 0.22 || Math.abs((q.x - at.x) * Math.sin(at.turn) + (q.z - at.z) * Math.cos(at.turn) - hd - e.half - e.walk - 0.3) > 0.7) return null; }
    for (let u = -1; u <= 1; u += 0.25) for (const v of [-1, -0.5, 0, 0.5, 0.98]) {
      const q = spot(at, u * hw, v * hd), r = road(q.x, q.z, 2);
      if (r && r.d < (r.edge === e ? e.walk : r.edge.walk + 3)) return null;
      if (fromSea(q.x, q.z) < 25 || (q.x > 600 && q.x < 820 && water(q.x, q.z) < 14)) return null;
    }
    for (const q of pads) if (Math.hypot(q.x - at.x, q.z - at.z) < Math.hypot(hw, hd) + Math.hypot(q.hw, q.hd) + 4) return null;
    return at;
  }
  // Openings in the kerb and in the divider
  function enter(e, hand, from, to) { e.gaps.push({ side: hand, from, to }); if (e.median) e.open.push([from - 3, to + 3]); }
  let home = null;
  { // The home stands in the west, between the road and the sea
    let best = Infinity, at = null, e0 = null;
    for (const e of edges) if (e.kind === HOME.kind) for (let s = 40; s < e.len - 40; s += 10) for (const hand of [-1, 1]) {
      const p = along(e, s), d = Math.hypot(p.x - HOME.x, p.z - HOME.z); if (d > best || false) continue;
      const q = plot(e, s, hand, 15, 13); if (q && fromSea(q.x, q.z) < fromSea(p.x, p.z)) { best = d; at = q; e0 = e; }
    }
    const g = spot(at, 7.4, -5), st = spot(at, 7.4, 6.5), h = spot(at, -2.08, -5.94); // the same places as in home.js
    home = { ...at, house: { ...h, hw: 5.5, hd: 3.74 }, garage: { ...g, h: at.turn, hw: 3.7, hd: 4.4 }, parking: [0.6, -2.8].map((u) => ({ ...spot(at, u, 4.6), h: at.turn })), start: { ...st, h: Math.atan2(Math.sin(at.turn + Math.PI), Math.cos(at.turn + Math.PI)) } };
    pads.push(home); enter(e0, at.side, at.s - 13, at.s + 13);
  }
  { // Stations: as few as it takes so that a driver on any lane finds one within reach, without turning round
    const REACH = 1250, m = edges.length * 2, len = (q) => edges[q >> 1].len, before = Array.from({ length: m }, () => []); // way 1 is 2 * id, way -1 is 2 * id + 1
    for (const n of nodes) for (const i of n.edges) for (const o of n.edges) if (i !== o) {
      const p = edges[i].b === n.id ? 2 * i : 2 * i + 1, q = edges[o].a === n.id ? 2 * o : 2 * o + 1;
      if ((p & 1 && edges[i].oneway) || (q & 1 && edges[o].oneway)) continue;
      if (edges[i].kind === 'highway' && edges[o].kind === 'highway' && (p & 1) !== (q & 1)) continue;
      before[q].push(p);
    }
    const reach = (e, s) => { // metres from the start of each lane to the station
      const far = new Float64Array(m).fill(Infinity), list = [2 * e.id]; far[2 * e.id] = s;
      if (!e.oneway) { far[2 * e.id + 1] = e.len - s; list.push(2 * e.id + 1); }
      for (let k = 0; k < list.length; k++) { const q = list[k]; for (const p of before[q]) { const d = far[q] + len(p); if (d < far[p] - 1e-6 && d < 2200) { far[p] = d; list.push(p); } } }
      return far;
    };
    const sites = [];
    for (const e of edges) if (e.len > 110 && (e.kind === 'avenue' || e.kind === 'coast' || e.kind === 'country' || (e.kind === 'street' && e.area !== 'downtown')) && !(e.kind === 'country' && e.area === 'hills' && e.len < 250)) {
      let found = 0;
      for (const f of [0.5, 0.35, 0.65, 0.22, 0.78]) { if (found > 1) break; for (const hand of hash(e.id, 5) & 1 ? [1, -1] : [-1, 1]) { const layout = hash(e.id, 9) % 3, at = plot(e, e.len * f, hand, STATION[layout].hw, STATION[layout].hd); if (at) { sites.push({ at, e, layout, far: reach(e, e.len * f) }); found++; break; } } }
    }
    const least_ = new Float64Array(m).fill(Infinity), worth = { avenue: 1.12, coast: 1.05, country: 1, street: 0.9 };
    while (stations.length < 24) {
      let best = null, most = 0;
      for (const c of sites) {
        if (pads.some((q) => Math.hypot(q.x - c.at.x, q.z - c.at.z) < 320)) continue;
        let gain = newlyReached(least_, c.far, REACH);
        gain *= worth[c.e.kind]; if (gain > most) { most = gain; best = c; }
      }
      if (!best || (stations.length >= 14 && most < 1)) break;
      const { at, e, layout } = best, id = stations.length, plan = STATION[layout], put = (p) => ({ ...spot(at, p[0], p[1]), hw: p[2], hd: p[3] });
      for (let q = 0; q < m; q++) least_[q] = Math.min(least_[q], best.far[q]);
      const s = { id, ...at, layout, brand: hash(id, 11) % 3, area: e.area, canopy: put(plan.canopy), pumps: plan.pumps.map((p) => spot(at, ...p)), shop: put(plan.shop), sign: spot(at, ...plan.sign), way: plan.way, entrances: [-1, 1].map((k) => spot(at, at.hw * 0.66 * k, at.hd)) };
      stations.push(s); pads.push(s); for (const k of [-1, 1]) enter(e, at.side, at.s + at.hw * 0.66 * k - 4.2, at.s + at.hw * 0.66 * k + 4.2);
    }
    if (stations.length === 24) problems.push(['stations do not reach', [...least_].filter((d, q) => d > REACH && !(q & 1 && edges[q >> 1].oneway)).length]);
  }

  const seats = views({ edges, home, plot, pads, enter, fromSea, along }), jetty = pierPlan({ edges, nodes, along, fromSea, enter }); // viewpoints with parking, and the pier

  /* ---------- Heights ---------- */
  const away = new Float32Array(N * N).fill(200); // metres to the nearest road edge, bridges too
  const near = new Float32Array(N * N).fill(99), roadY = new Float32Array(N * N), least = new Float32Array(N * N).fill(999); // nearest road that lies on the ground, its height, and the lowest one close by
  function stamp(e, i, k, r, lies, from = -99) { // from: places nearer to a road than this know better already
    const x0 = e.x[i], z0 = e.z[i], y0 = e.y[i], dx = e.x[k] - x0, dz = e.z[k] - z0, dy = e.y[k] - y0, l2 = dx * dx + dz * dz || 1, half = e.half, all = r + half;
    const i0 = Math.max(0, Math.ceil((Math.min(x0, x0 + dx) - all + HALF) / CELL)), i1 = Math.min(N - 1, Math.floor((Math.max(x0, x0 + dx) + all + HALF) / CELL));
    const j0 = Math.max(0, Math.ceil((Math.min(z0, z0 + dz) - all + HALF) / CELL)), j1 = Math.min(N - 1, Math.floor((Math.max(z0, z0 + dz) + all + HALF) / CELL));
    for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) {
      const x = q * CELL - HALF - x0, z = j * CELL - HALF - z0, raw = (x * dx + z * dz) / l2, t = raw < 0 ? 0 : raw > 1 ? 1 : raw, px = x - dx * t, pz = z - dz * t, c = j * N + q, d2 = px * px + pz * pz;
      if (!lies) { const far = half + (away[c] > 9 ? away[c] : 9); if (d2 >= far * far) continue; } // nothing new here
      else { if (near[c] < from) continue; const far = half + (near[c] > 9 ? near[c] : 9); if (d2 >= far * far) continue; }
      const d = Math.sqrt(d2) - half;
      if (d < away[c]) away[c] = d;
      if (!lies) { if (d < 9 && y0 + dy * t - 0.4 < least[c]) least[c] = y0 + dy * t - 0.4; continue; }
      if (d < near[c]) { near[c] = d; roadY[c] = y0 + dy * t; }
      if (d < 9 && y0 + dy * t < least[c]) least[c] = y0 + dy * t;
    }
  }
  // First exactly along the roads, then the wide surroundings in longer steps
  const lain = [];
  for (const e of edges) {
    const lies = new Uint8Array(e.n); lain.push(lies);
    for (let i = 0; i < e.n; i++) lies[i] = (e.kind !== 'highway' && e.kind !== 'ramp') || e.y[i] - lie(e.x[i], e.z[i], fromSea(e.x[i], e.z[i])) < 3 ? 1 : 0;
    for (let i = 0; i < e.n - 1; i++) stamp(e, i, i + 1, lies[i] && lies[i + 1] ? 13 : 60, lies[i] && lies[i + 1]);
    if (e.kind === 'country' || e.kind === 'highway' || e.kind === 'ramp') for (let i = 0; i < e.n - 1; i += 8) stamp(e, i, Math.min(e.n - 1, i + 8), 160, false);
  }
  for (const e of edges) for (let i = 0, lies = lain[e.id]; i < e.n - 1;) {
    let k = i + 1; while (k < e.n - 1 && k < i + 4 && lies[i] && lies[k] && lies[k + 1]) k++;
    if (lies[i] && lies[k]) stamp(e, i, k, 60, true, 12); i = k;
  }
  const height = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = i * CELL - HALF, z = j * CELL - HALF;
    if (shore[(j >> 2) * DN + (i >> 2)] < -200) { height[k] = -15; continue; } // far out, without working out how far
    const far = fromSea(x, z), e = away[k]; let h = -15;
    if (far > -140) {
      const m = wild(x, z); h = lie(x, z, far, m);
      if (m > 0.02 && e > 6) {
        const ridge = 1 - Math.abs(noise(x / 340, z / 340 + 40)), big = ridge * ridge * (0.35 + 0.65 * smooth(-0.35, 0.4, noise(x / 760 + 9, z / 760)));
        h += smooth(8, 160, e) * m * smooth(70, 230, far) * (120 * big + 9 * noise(x / 75, z / 75));
        if (e > 13) { const q = noise(x / 165 + 70, z / 165); h += smooth(13, 40, e) * smooth(0.25, 0.6, m) * smooth(60, 120, far) * (12 * smooth(0.04, 0.12, q) + 10 * smooth(-0.3, -0.23, q)); } // steps of rock: cliffs that wind along the slopes
      }
      if (e > 5 && m > 0.02) h += smooth(5, 25, e) * m * 1.3 * noise(x / 26, z / 26 + 3);
      const port = quay(x, z), beach = 95 + 25 * noise(x / 160, z / 160);
      if (far < beach && port < 1) h = mix(mix(0, h, far > 0 ? smooth(0, beach, far) * 0.75 + 0.25 * (far / beach) : 0), h, port);
      if (far < 0) h = mix(-15 * smooth(0, 1, -far / 135) ** 0.8, -9, port * smooth(0, -9, far));
      if (near[k] < 60) { // the ground comes up or down to meet the road
        const d = near[k], y = roadY[k], wide = Math.min(58, 12 + 3 * Math.abs(y - h));
        h = mix(y, h, smooth(6, wide, d));
        h -= 0.32 * (1 - smooth(0.8, 5.5, d));
      }
      if (least[k] < 900) h = Math.min(h, least[k] - (near[k] < 5.5 ? 0.32 * (1 - smooth(0.8, 5.5, near[k])) : 0));
      if (x > 560 && x < 860 && z > 560 && far > -60) { const d = water(x, z); if (d < 14) h = Math.min(h, mix(-3.5, Math.max(h, 3), smooth(-3, 9, d))); }
    }
    height[k] = h;
  }
  // Pads are flat. Their floor lies a little above the land
  const padCell = new Int8Array(HN * HN).fill(-1), padNear = (x, z) => { const k = padCell[cellOf(z) * HN + cellOf(x)]; return k < 0 ? null : pads[k]; };
  const fromPad = (p, x, z) => { const c = Math.cos(p.turn), q = Math.sin(p.turn), dx = x - p.x, dz = z - p.z; const u = Math.max(0, Math.abs(dx * c - dz * q) - p.hw), v = Math.max(0, Math.abs(dx * q + dz * c) - p.hd); return Math.sqrt(u * u + v * v); };
  const inPad = (p, x, z, extra = 0) => fromPad(p, x, z) <= extra;
  pads.forEach((p, id) => {
    const r = Math.hypot(p.hw, p.hd) + 26;
    for (let j = cellOf(p.z - r); j <= cellOf(p.z + r); j++) for (let i = cellOf(p.x - r); i <= cellOf(p.x + r); i++) padCell[j * HN + i] = id;
    for (let j = Math.floor((p.z - r + HALF) / CELL); j <= (p.z + r + HALF) / CELL; j++) for (let i = Math.floor((p.x - r + HALF) / CELL); i <= (p.x + r + HALF) / CELL; i++) {
      const k = j * N + i, d = fromPad(p, i * CELL - HALF, j * CELL - HALF); let h = mix(p.y - 0.06, height[k], smooth(8.5, 26, d));
      if (near[k] < 5.5) h = Math.min(h, roadY[k] - 0.32 * (1 - smooth(0.8, 5.5, near[k])));
      height[k] = h;
    }
  });
  // From a viewpoint one sees the water: the land behind it falls towards the sea, in a wide opening
  for (const p of seats) {
    const c = Math.cos(p.turn), q = Math.sin(p.turn), i0 = Math.ceil((p.x - 190 + HALF) / CELL), j0 = Math.ceil((p.z - 190 + HALF) / CELL);
    for (let j = Math.max(0, j0); j < Math.min(N, j0 + 63); j++) for (let i = Math.max(0, i0); i < Math.min(N, i0 + 63); i++) {
      const k = j * N + i, dx = i * CELL - HALF - p.x, dz = j * CELL - HALF - p.z, back = -(dx * q + dz * c) - p.hd, side = Math.abs(dx * c - dz * q); if (back < 3 || near[k] < 12) continue;
      height[k] = Math.min(height[k], p.y - 0.06 - back * 0.05 + 0.5 * Math.max(0, side - 18 - back * 0.55));
    }
  }
  // Height map between its points, split into the same triangles as the drawn ground
  function land(x, z) {
    const fx = clamp((x + HALF) / CELL, 0, N - 1.001), fz = clamp((z + HALF) / CELL, 0, N - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i;
    const b = height[k + 1], c = height[k + N];
    return u + v <= 1 ? height[k] + (b - height[k]) * u + (c - height[k]) * v : height[k + N + 1] + (c - height[k + N + 1]) * (1 - u) + (b - height[k + N + 1]) * (1 - v);
  }
  const clear = (x, z) => away[clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1)];
  let quays = null; // stone banks of the canal and the harbour, see places.js
  // What the wheels touch: the highest road, pavement or land not above y + 1.5
  const VERGE = 0.9;
  function ground(x, z, y = Infinity) {
    let base = land(x, z);
    const pad = padNear(x, z); if (pad && inPad(pad, x, z)) base = pad.y;
    if (quays) { const q = quays.floor(x, z); if (q !== null) base = q; }
    if (jetty) { const q = pierFloor(jetty, x, z); if (q !== null && q <= y + 1.5 && q > base) base = q; }
    if (clear(x, z) > 12) return base;
    let best = -Infinity, walk = -Infinity, slope = -Infinity;
    const cell = cellOf(z) * HN + cellOf(x);
    for (let k = touch.from[cell], end = touch.from[cell + 1]; k < end;) {
      const id = touch.id[k], e = edges[id], wide = e.half + e.walk + VERGE;
      let l2 = wide * wide, a = -1, t = 0, hand = 1, past = false; // the closest point of this road
      for (; k < end && touch.id[k] === id; k++) {
        const i = touch.at[k], ax = e.x[i], az = e.z[i], dx = e.x[i + 1] - ax, dz = e.z[i + 1] - az, raw = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
        if (e.walk === 0 && ((i === 0 && raw < -0.06) || (i === e.n - 2 && raw > 1.06))) { past = true; continue; } // before or behind it: the next road knows better
        const u = clamp(raw, 0, 1), qx = x - ax - dx * u, qz = z - az - dz * u, q2 = qx * qx + qz * qz;
        if (q2 < l2) { l2 = q2; a = i; t = u; hand = dx * qz - dz * qx > 0 ? 1 : -1; }
      }
      if (a < 0 || (past && (t === 0 || t === 1))) continue;
      const h = e.y[a] + (e.y[a + 1] - e.y[a]) * t, d = Math.sqrt(l2) - e.half;
      if (h > y + 1.5) continue;
      if (d <= 0.05) { if (h > best) best = h; continue; }
      const kerb = e.walk && !(e.gaps.length && lowered(e, (a + t) * e.step, hand)) ? h + 0.13 * Math.min(1, d / 0.3) : h;
      if (d <= e.walk) { if (kerb > walk) walk = kerb; }
      else { const v = h - base > 1.2 ? kerb : mix(kerb, base, (d - e.walk) / VERGE); if (v > slope) slope = v; }
    }
    if (slope > walk + 1) walk = -Infinity; // the edge of a bridge over a pavement
    return best > -Infinity ? best : walk > -Infinity ? walk : slope > -Infinity ? Math.max(slope, Math.min(base, y + 1.5)) : base;
  }
  // Places where the kerb is low: entrances of stations and driveways. side 1 is to the right of the edge
  function lowered(e, s, hand) { for (const g of e.gaps) if (g.side === hand && s > g.from && s < g.to) return true; return false; }
  quays = bankFloor({ stream, rim, water, fromSea, quay, land, road, half: CANAL_HALF });
  newest = (x, z) => { const r = clear(x, z) < 8 ? road(x, z) : null; return r && r.d < 0.9 ? r.y : land(x, z); };
  // Stretches where a road hangs in the air
  for (const e of edges) {
    let from = -1;
    for (let i = 0; i <= e.n; i++) {
      const air = i < e.n && [-0.8, 0, 0.8].some((o) => land(e.x[i] - e.tz[i] * e.half * o, e.z[i] + e.tx[i] * e.half * o) < e.y[i] - 1.3);
      if (air && from < 0) from = i; if (!air && from >= 0) { e.bridge.push([Math.max(0, from - 1) * e.step, Math.min(e.n - 1, i) * e.step]); from = -1; }
    }
  }

  /* ---------- Things that stand around ---------- */
  const solid = Array.from({ length: HN * HN }, () => []);
  const block = (o, reach) => {
    for (let j = cellOf(o.z - reach); j <= cellOf(o.z + reach); j++) for (let i = cellOf(o.x - reach); i <= cellOf(o.x + reach); i++) solid[j * HN + i].push(o);
    return o;
  };
  const solids = (x, z) => solid[cellOf(z) * HN + cellOf(x)];
  const wall = (a, b, r, y0, y1) => block({ wall: true, x0: a[0], z0: a[1], x1: b[0], z1: b[1], x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, r, y0, y1 }, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 3);
  // Metres from a place to the nearest solid thing, measured to its real shape
  const room = (x, z) => {
    let least_ = 99;
    for (const o of solids(x, z)) {
      if (o.wall) { const dx = o.x1 - o.x0, dz = o.z1 - o.z0, t = clamp(((x - o.x0) * dx + (z - o.z0) * dz) / (dx * dx + dz * dz), 0, 1); const u = x - o.x0 - dx * t, v = z - o.z0 - dz * t; least_ = Math.min(least_, Math.sqrt(u * u + v * v) - o.r); continue; }
      if (!o.box) { const u = x - o.x, v = z - o.z; least_ = Math.min(least_, Math.sqrt(u * u + v * v) - o.r); continue; }
      const c = Math.cos(o.turn), q = Math.sin(o.turn), dx = x - o.x, dz = z - o.z;
      const u = Math.max(0, Math.abs(dx * c - dz * q) - o.hw), v = Math.max(0, Math.abs(dx * q + dz * c) - o.hd); least_ = Math.min(least_, Math.sqrt(u * u + v * v));
    }
    return least_;
  };
  // On a flat place, or straight across the road from the driveway of the home, where nothing should stand in the way
  const opposite = { ...home.start, turn: home.turn }, gone = spot(opposite, 0, 32);
  const plots = new Array(HN * HN).fill(null); // paved plots and driveways, by cell
  const taken = (x, z, extra = 0) => { const list = plots[cellOf(z) * HN + cellOf(x)]; if (list) for (const p of list) { const d = p.reach + extra; if ((x - p.x) ** 2 + (z - p.z) ** 2 < d * d && inPad(p, x, z, extra)) return p; } return null; };
  const claim = (p) => { p.reach = Math.hypot(p.hw, p.hd) + 0.1; const reach = p.reach + 3; for (let j = cellOf(p.z - reach); j <= cellOf(p.z + reach); j++) for (let i = cellOf(p.x - reach); i <= cellOf(p.x + reach); i++) (plots[j * HN + i] ??= []).push(p); };
  const onPad = (x, z, extra = 0) => { if (taken(x, z, Math.min(extra, 1))) return true; const p = padNear(x, z); return (!!p && inPad(p, x, z, extra)) || (Math.hypot(x - gone.x, z - gone.z) < 40 + extra && fromPad({ ...gone, turn: home.turn, hw: 9, hd: 26 }, x, z) <= extra); };
  const box = (o, y0, y1, extra) => block({ x: o.x, z: o.z, turn: o.turn, box: true, hw: o.hw, hd: o.hd, r: Math.hypot(o.hw, o.hd), y0, y1, ...extra }, Math.hypot(o.hw, o.hd) + 1);
  // o is metres to the right of the middle of the road when looking along it
  const beside = (e, s, o) => { const p = along(e, s); return { x: p.x - p.tz * o, z: p.z + p.tx * o, y: p.y, tx: p.tx, tz: p.tz }; };
  const toRoad = (p, hand) => Math.atan2(p.tz * hand, -p.tx * hand);
  // Is this part of the kerb an entrance?
  const entrance = (e, s, hand, more = 1) => { for (const g of e.gaps) if (g.side === hand && s > g.from - more && s < g.to + more) return true; return false; };

  // The home: walls round the garage, open to the driveway
  box({ ...home.house, turn: home.turn }, home.y - 1, home.y + 7, { home: true });
  { const g = home.garage, t = 0.14; for (const [u, v, hw, hd] of [[-g.hw - t, 0, t, g.hd + t], [g.hw + t, 0, t, g.hd + t], [0, -g.hd - t, g.hw, t]]) box({ ...spot({ x: g.x, z: g.z, turn: home.turn }, u, v), turn: home.turn, hw, hd }, home.y - 1, home.y + 3.4, { home: true }); }
  const occupy = (p) => box({ ...p, turn: home.turn, hw: 0.95, hd: 2.35 }, home.y - 1, home.y + 1.5, { home: true }); // one of the player's other cars now stands on this parking place
  for (const s of stations) {
    box({ ...s.shop, turn: s.turn }, s.y - 1, s.y + 4.5);
    for (const p of s.pumps) box({ ...p, turn: s.turn, hw: s.way === 'z' ? 0.62 : 1.9, hd: s.way === 'z' ? 1.9 : 0.62 }, s.y - 1, s.y + 2);
    block({ x: s.sign.x, z: s.sign.z, r: 0.35, y0: s.y - 1, y1: s.y + 8 }, 2);
  }

  /* Bridges and the highway: rails, dividers, pillars, signs over the lanes */
  const rails = [], dividers = [], pillars = [], arches = [], lamps = [];
  const aloft = (e, s) => { for (const b of e.bridge) if (s > b[0] && s < b[1]) return true; return false; };
  for (const e of edges) {
    const fast = e.kind === 'highway' || e.kind === 'ramp', bends = Math.max(1, Math.round(10 / e.step));
    const seaside = e.kind === 'country' && (e.area === 'hills' || e.area === 'country') && Math.abs(fromSea(e.x[e.n >> 1], e.z[e.n >> 1]) - fromSea(e.x[1], e.z[1])) < 90 && fromSea(e.x[e.n >> 1], e.z[e.n >> 1]) < 260;
    for (const hand of [-1, 1]) {
      const off = (e.half + e.walk + 0.45) * hand; let list = [];
      const close = () => { if (list.length > 1) { if (!fast && e.walk) list.look = 'parapet'; rails.push(list); for (let i = 0; i < list.length - 1; i++) { const a = list[i], b = list[i + 1]; wall(a, b, 0.2, Math.min(a[2], b[2]) - 1, Math.max(a[2], b[2]) + 1); } } list = []; };
      const p0 = seaside ? beside(e, e.len / 2, 30 * hand) : null, sea = p0 && fromSea(p0.x, p0.z) < fromSea(e.x[e.n >> 1], e.z[e.n >> 1]) - 12;
      for (let i = 0; i < e.n; i += i + bends < e.n ? bends : Math.max(1, e.n - 1 - i)) {
        const s = i * e.step, p = beside(e, s, off), end = Math.min(s - (fast ? 0 : nodes[e.a].r + 3), e.len - s - (fast ? 0 : nodes[e.b].r + 3));
        const free = (fast || aloft(e, s) || sea) && end >= 0 && !entrance(e, s, hand, 2);
        if (!free) { close(); continue; }
        // Open where another road joins at the same height
        let other = false;
        for (let k = touch.from[cellOf(p.z) * HN + cellOf(p.x)], stop = touch.from[cellOf(p.z) * HN + cellOf(p.x) + 1]; k < stop && !other; k++) {
          const q = edges[touch.id[k]], a = touch.at[k]; if (q === e) continue;
          const dx = q.x[a + 1] - q.x[a], dz = q.z[a + 1] - q.z[a], t = clamp(((p.x - q.x[a]) * dx + (p.z - q.z[a]) * dz) / (dx * dx + dz * dz), 0, 1);
          if (Math.hypot(p.x - q.x[a] - dx * t, p.z - q.z[a] - dz * t) < q.half + 0.7 && Math.abs(mix(q.y[a], q.y[a + 1], t) - p.y) < 4) other = !(e.kind === 'highway' && q.kind === 'highway' && (a < 2 || a > q.n - 4));
        }
        if (other) close(); else list.push([p.x, p.z, p.y]);
      }
      close();
    }
    if (e.median) {
      const from = fast ? 0 : nodes[e.a].r + 2.5, to = e.len - (fast ? 0 : nodes[e.b].r + 2.5), n = Math.max(1, Math.round((to - from) / 10)); let list = [];
      const close = () => { if (list.length > 1) { dividers.push(list); for (let i = 0; i < list.length - 1; i++) { const a = list[i], b = list[i + 1]; wall([a[0], a[2]], [b[0], b[2]], e.median - 0.2, Math.min(a[1], b[1]) - 1, Math.max(a[1], b[1]) + 1).divider = true; } } list = []; };
      if (to - from > 12) for (let i = 0; i <= n; i++) { const s = mix(from, to, i / n); if (e.open.some((g) => s > g[0] - 1 && s < g[1] + 1)) { close(); continue; } const p = along(e, s); list.push([p.x, p.y, p.z]); }
      close();
    }
    for (const [from, to] of e.bridge) for (let s = from + (fast ? 14 : 12); s < to - 10; s += fast ? 32 : 15) {
      if (!fast && land(along(e, s).x, along(e, s).z) > -1) continue; // small bridges stand on pillars in the water
      for (const o of e.kind === 'ramp' || (!fast && e.lanes === 1) ? [0] : [-6, 6]) for (const move of [0, 5, -5, 10, -10]) {
        const p = beside(e, s + move, o), low = road(p.x, p.z, 1, p.y - 4), h = land(p.x, p.z);
        if ((low && low.d < 1.6 + low.edge.walk * 0.7) || p.y - h < 2.5) continue;
        const top = p.y - 1.1; pillars.push({ x: p.x, z: p.z, y: h, top, r: 0.9, turn: Math.atan2(-p.tx, -p.tz) }); wall([p.x - 0.1, p.z], [p.x + 0.1, p.z], 0.9, h - 1, top); break;
      }
    }
    if (e.kind === 'highway') {
      for (const way of [1, -1]) { // before each exit
        const at = nodes[way > 0 ? e.b : e.a]; if (e.len < 260 || !at.edges.some((id) => edges[id].kind === 'ramp' && edges[id].a === at.id)) continue;
        const s = way > 0 ? e.len - 110 : 110, p = along(e, s); arches.push({ x: p.x, z: p.z, y: p.y, width: 2 * e.half + 2.2, turn: Math.atan2(-p.tx * way, -p.tz * way), edge: e.id, s });
        for (const o of [-1, 1]) { const q = beside(e, s, (e.half + 1.1) * o); block({ x: q.x, z: q.z, r: 0.3, y0: p.y - 1, y1: p.y + 7 }, 3); }
      }
      for (let s = 25; s < e.len - 10; s += 45) { const p = along(e, s); lamps.push({ x: p.x, z: p.z, y: p.y, turn: Math.atan2(p.tz, -p.tx), r: 0.12, twin: true, edge: e.id }); } // on the divider, with an arm to each side
    }
  }


  /* Buildings */
  const buildings = [];
  // Do two boxes come closer than gap?
  const meets = (a, b, gap) => {
    const dx = b.x - a.x, dz = b.z - a.z;
    if (dx * dx + dz * dz > (a.r + b.r + gap) ** 2) return false;
    for (const o of [a, b]) for (const k of [0, 1]) {
      const ax = k ? Math.sin(o.turn) : Math.cos(o.turn), az = k ? Math.cos(o.turn) : -Math.sin(o.turn);
      const size = (q) => q.hw * Math.abs(Math.cos(q.turn) * ax - Math.sin(q.turn) * az) + q.hd * Math.abs(Math.sin(q.turn) * ax + Math.cos(q.turn) * az);
      if (Math.abs(dx * ax + dz * az) > size(a) + size(b) + gap) return false;
    }
    return true;
  };
  const TYPES = { house: 0, shop: 3, block: 5, hotel: 6, office: 6, tower: 7, warehouse: 4, tank: 3, crane: 7, barn: 3, lighthouse: 7, watertower: 7, mast: 7, wheel: 7 };
  const HIGH = (b) => (b.kind === 'house' ? b.floors * 3 + 3 : b.kind === 'warehouse' || b.kind === 'barn' ? 11 : b.kind === 'tank' ? 12 : b.kind === 'crane' ? 30 : b.kind === 'wheel' ? 27 : b.floors * 3.6 + 2);
  function build(kind, x, z, turn, w, d, floors, zone, look = 0) {
    const o = { kind, type: TYPES[kind] + (kind === 'house' ? buildings.length % 3 : 0), x, z, y: 0, turn, w, d, floors, area: zone, look, r: Math.hypot(w, d) / 2, box: true, hw: w / 2, hd: d / 2 };
    if (fromSea(x, z) < (kind === 'crane' ? 8 : 30) || onPad(x, z, o.r) || (x > 580 && x < 840 && z > 560 && water(x, z) < o.r + 6)) return null;
    for (let j = cellOf(z - o.r - 2); j <= cellOf(z + o.r + 2); j++) for (let i = cellOf(x - o.r - 2); i <= cellOf(x + o.r + 2); i++) for (const q of solid[j * HN + i]) {
      if (q.kind && q.w ? meets(o, q, kind === 'house' ? 1.6 : 0.6) : !q.wall && Math.hypot(q.x - x, q.z - z) < q.r + o.r) return null;
    }
    let low = Infinity, high = -Infinity;
    const n = w < 9 ? 3 : Math.ceil(w / 9), m = d < 9 && w < 9 ? 3 : Math.ceil(d / 9);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const u = (i / n - 0.5) * w, v = (j / m - 0.5) * d, p = spot(o, u, v), h = land(p.x, p.z); low = Math.min(low, h); high = Math.max(high, h);
      if (taken(p.x, p.z, 1)) return null;
      if ((i % n && j % m) || clear(p.x, p.z) > 14) continue;
      const c = road(p.x, p.z); if (c && c.d < c.edge.walk + (c.edge.kind === 'highway' || c.edge.kind === 'ramp' ? 5 : 1)) return null;
    }
    if (high - low > 3 || low < 2) return null;
    o.y = high - 0.05; o.y0 = low - 1; o.y1 = o.y + HIGH(o); o.edge = -1;
    buildings.push(o); block(o, o.r);
    return o;
  }
  const between = (a, b) => a + rand() * (b - a), whole = (a, b) => Math.floor(between(a, b + 1)), pick = (list) => list[Math.floor(rand() * list.length)];
  const HEART = grid(230, 430), big = (e) => e.kind === 'avenue' || e.kind === 'coast';
  // What gets built here: kind, the smallest and largest entry of its SIZES, room to the pavement
  function plan(e, p, zone) {
    const wide = big(e), heart = 1 - smooth(90, 500, Math.hypot(p.x - HEART[0], p.z - HEART[1])), r = rand();
    if (e.kind === 'coast') {
      const sea = fromSea(p.x, p.z) < fromSea(e.x[e.n >> 1], e.z[e.n >> 1]);
      if (sea) return r < 0.12 ? ['shop', 6, 6, 3] : null; // small places on the beach
      return r < 0.5 ? ['hotel', 0, 3, between(4, 9)] : r < 0.75 ? ['block', 0, 4, 1.5] : ['shop', 0, 5, 1.2];
    }
    if (zone === 'downtown') {
      const rest = rand();
      if (r < 0.6 * heart ** 0.7) return ['tower', Math.floor(heart * 2.5), 2 + Math.floor(heart * 3.4), 2];
      if (rest < 0.25 + 0.35 * heart) return ['office', 0, 2 + Math.round(heart * 2), 1.2];
      return rest < 0.7 + 0.1 * heart ? ['block', 0, 5, 1.2] : ['shop', 0, 5, 1.1];
    }
    if (zone === 'harbour') return wide && r < 0.4 ? ['shop', 0, 2, 2] : r < 0.72 ? ['warehouse', 0, 3, between(4, 10)] : r < 0.86 ? ['office', 0, 0, 3] : ['tank', 0, 1, 7];
    if (zone === 'beach' || (zone === 'homes' && wide)) return r < 0.42 ? ['shop', 0, 5, 1.2] : r < 0.8 ? ['block', 0, 5, 1.5] : ['house', 3, 5, 5];
    if (zone === 'homes') return r < 0.03 ? ['shop', 0, 1, 1.1] : r < 0.07 ? ['block', 5, 5, 3] : ['house', 0, 7, pick([3.5, 5, 6.8, 6.8, 9])];
    return r < 0.55 ? ['house', 0, 7, between(6, 14)] : ['barn', 0, 1, between(8, 16)];
  }
  const parked = [], CARS = ['kei', 'sedan', 'hatch', 'suv', 'van', 'pickup', 'hatch', 'suv', 'kei', 'sedan'];
  function park(x, z, y, h, types = CARS, hw = 0.95, hd = 2.35) {
    const o = { x, z, y, h, type: pick(types), seed: Math.floor(rand() * 1e6), hw, hd, r: hd + 0.15 };
    for (const k of [0.15 - hd, 0, hd - 0.15]) if (room(x - Math.sin(h) * k, z - Math.cos(h) * k) < hw + 0.2) return null;
    parked.push(o); box({ x, z, turn: h, hw, hd }, y - 1, y + (hd > 3 ? 3 : 1.5), { car: o });
    return o;
  }
  // Places kept free for landmarks, sports grounds, parks and car dealers, near the ways that are driven most
  const early = { edges, nodes, home, beside, toRoad, spot, area, land, clear, road, along, room, onPad, taken, claim, fromSea, water, build, jetty, seats };
  landmarks(early); const grounds = lots(early);
  const DENSE = { downtown: 1, beach: 0.9, homes: 0.36, harbour: 0.46, country: 0.12, hills: 0.05 };
  // Cranes along the quay
  for (let x = 860; x < 1640; x += 118) { let z = 1750; while (fromSea(x, z) < 15 && z > 1300) z -= 3; const g = [fromSea(x + 12, z) - fromSea(x - 12, z), fromSea(x, z + 12) - fromSea(x, z - 12)]; build('crane', x, z, Math.atan2(-g[0], -g[1]), 14, 11, 10, 'harbour'); }
  for (const e of [...edges].sort((a, b) => (b.lanes - a.lanes) || a.id - b.id)) {
    if (e.kind === 'highway' || e.kind === 'ramp') continue;
    for (const hand of [-1, 1]) for (let s = nodes[e.a].r + 4; s < e.len - nodes[e.b].r - 4;) {
      const p = beside(e, s, (e.half + 12) * hand), zone = area(p.x, p.z), d = DENSE[zone === 'sea' ? 'hills' : zone];
      if (rand() > d || (zone === 'downtown' && rand() < 0.08)) { s += zone === 'country' || zone === 'hills' ? between(25, 60) : between(8, 24); continue; }
      const what = plan(e, p, zone); if (!what) { s += 20; continue; }
      const [kind, from, to, back] = what, id = Math.min(SIZES[kind].length - 1, whole(from, to)), [w, dd, floors] = SIZES[kind][id];
      const c = beside(e, s + w / 2, (e.half + e.walk + back + dd / 2) * hand), turn = toRoad(c, hand);
      if (s + w > e.len - nodes[e.b].r - 3) { s += 5; continue; }
      const b = build(kind, c.x, c.z, turn, w, dd, floors, zone, id + (rand() < 0.5 ? 3 : 0));
      if (!b) { s += 5; continue; }
      b.edge = e.id;
      if (back > 6 && back < 7 && kind === 'house' && rand() < 0.75) { const q = beside(e, s + w * pick([0.25, 0.75]), (e.half + e.walk + 3.4) * hand); if (!entrance(e, s, hand, 9)) park(q.x, q.z, land(q.x, q.z), turn + (rand() < 0.7 ? 0 : Math.PI)); }
      s += w + (zone === 'downtown' ? (rand() < 0.14 ? 24 : between(1.5, 9)) : zone === 'homes' || zone === 'beach' ? (e.kind === 'coast' ? between(5, 15) : big(e) ? between(12, 50) : between(22, 50)) : between(8, 22));
    }
  }
  // Rows of neighbours, and the plots north of the highway. They use their own random numbers, like everything from places.js
  const first = rand; rand = random(seed + 311); wider = true;
  const remove = (o) => { for (let j = cellOf(o.z - 40); j <= cellOf(o.z + 40); j++) for (let i = cellOf(o.x - 40); i <= cellOf(o.x + 40); i++) { const list = solid[j * HN + i], k = list.indexOf(o); if (k >= 0) list.splice(k, 1); } };
  for (let i = buildings.length - 1; i >= 0; i--) if (buildings[i].kind === 'house' && uptown(buildings[i].x, buildings[i].z)) remove(buildings.splice(i, 1)[0]);
  for (let i = parked.length - 1; i >= 0; i--) if (uptown(parked[i].x, parked[i].z)) { const o = parked.splice(i, 1)[0]; remove(solids(o.x, o.z).find((q) => q.car === o)); }
  for (const e of edges) if (e.kind !== 'highway' && e.kind !== 'ramp' && e.x.reduce((n, x, i) => n + uptown(x, e.z[i]), 0) > e.n * 0.4) e.area = 'downtown';
  infill({ edges, nodes, beside, toRoad, build, buildings, SIZES, area, uptown, home, entrance, rand: () => rand(), park, land, road, along });
  rand = first;

  /* Lamps, traffic lights, cars at the kerb */
  const lights = [], signs = [], slabs = [], borders = [], props = [], benches = [], bins = [], bollards = [], boards = [], containers = [], stops = [], umbrellas = [], rocks = [], bushes = [], billboards = [];
  // Puts something thin or small down if nothing is in its way
  function stand(list, p, turn, r, high, extra = {}, shape = null) {
    const c = road(p.x, p.z, 2), wide = shape ? shape.hd : r;
    if ((c && c.d < wide + 0.25) || room(p.x, p.z) < wide + 0.1 || onPad(p.x, p.z, 0.5)) return null;
    if (shape) for (const k of [-1, 1]) if (room(p.x + Math.cos(turn) * shape.hw * k, p.z - Math.sin(turn) * shape.hw * k) < 0.3) return null;
    const y = ground(p.x, p.z, p.y ?? Infinity), o = { x: p.x, z: p.z, y, turn, r, ...extra, y0: y - 1, y1: y + high };
    list.push(o); block(shape ? Object.assign(o, shape) : o, 3);
    return o;
  }
  for (const e of edges) {
    if (e.kind === 'highway' || e.kind === 'ramp') continue;
    const a = nodes[e.a], b = nodes[e.b];
    for (const [n, way] of [[b, 1], [a, -1]]) if (n.signal) {
      const s = way > 0 ? e.len - n.r - 0.5 : n.r + 0.5, p = beside(e, s, (e.half + 0.7) * way), y = ground(p.x, p.z, p.y);
      const o = { x: p.x, z: p.z, y, turn: Math.atan2(-p.tx * way, -p.tz * way), node: n.id, edge: e.id, r: 0.15, y0: y - 1, y1: y + 6 }, c = road(p.x, p.z, 2, p.y); if (c && c.d < 0.4) { problems.push(['light on a road', Math.round(p.x), Math.round(p.z)]); continue; }
      lights.push(o); block(o, 2);
    }
    const paved = e.walk > 0, gap = e.area === 'downtown' ? (e.kind === 'street' ? 21 : 26) : e.kind === 'street' ? 38 : 32;
    if (paved || (e.kind === 'country' && e.area !== 'hills' && e.area !== 'country')) for (let s = a.r + (e.area === 'downtown' ? 4 : 7), k = e.id; s < e.len - b.r - 6; s += gap, k++) for (const hand of e.lanes > 1 ? [-1, 1] : [k % 2 ? 1 : -1]) {
      const at = s + (hand > 0 && e.lanes > 1 ? gap / 2 : 0); if (at > e.len - b.r - 5 || entrance(e, at, hand)) continue;
      const p = beside(e, at, (e.half + 0.6) * hand); stand(lamps, p, toRoad(p, hand), 0.12, 8, { edge: e.id });
    }
    // Parked half on the pavement, where it is wide or the street is quiet
    if (e.walk && e.kind !== 'coast' && e.area !== 'harbour') for (const hand of [-1, 1]) for (let s = a.r + 14; s < e.len - b.r - 14; s += between(5.6, 7.5)) {
      if (rand() > (e.area === 'downtown' ? 0.3 : 0.07) * (e.kind === 'street' ? 1 : 0.4) || aloft(e, s) || entrance(e, s, hand, 9)) continue;
      const p = beside(e, s, (e.half + 1.2) * hand), y = ground(p.x, p.z, p.y); park(p.x, p.z, y, Math.atan2(-p.tx * hand, -p.tz * hand), e.area === 'downtown' ? [...CARS, 'taxi'] : CARS);
    }
  }

  /* Trees and rocks */
  const trees = []; // kind 0 round, 1 pine, 2 palm
  function plant(kind, x, z, size) {
    const o = { kind, x, z, y: ground(x, z) - 0.12, turn: rand() * 6.28, size, r: (kind === 2 ? 0.3 : 0.36) * size }; o.y0 = o.y - 1; o.y1 = o.y + 7 * size;
    trees.push(o); block(o, 2);
  }
  // Driveways, gardens, car parks, small parks, yards in the harbour, walls along the water
  const second = rand; rand = random(seed + 733);
  { const k = { edges, nodes, beside, toRoad, spot, buildings, area, build, home, gone: spot(opposite, 0, 34), rand: () => rand(), park, parked, land, ground, clear, road, along, room, onPad, taken, claim, fromSea, water, quay, wall, box, block, stand, plant, solids, slabs, borders, props, benches, bins, bollards, lamps, containers, stations, quays, entrance };
    gardens(k); yards(k); banks(k);
    Object.assign(k, { jetty, seats, grounds, stops, umbrellas, rocks, buildings, bush, billboards, arches, aloft });
    buildPier(k); beachLife(k); countryside(k); freeway(k); kerbside(k); }
  rand = second;
  const PALMS = new Set(['coast']);
  for (const e of edges) { // along the streets
    if (!e.walk) continue;
    const palms = PALMS.has(e.kind) || (e.kind === 'avenue' && (e.area === 'downtown' || e.area === 'beach') && e.id % 3 !== 0), gap = e.kind === 'coast' ? 15 : palms ? 20 : 17 + (e.id % 4) * 3;
    if (e.area === 'harbour' || (e.kind === 'street' && e.id % 5 === 0)) continue;
    for (const hand of [-1, 1]) for (let s = nodes[e.a].r + 9; s < e.len - nodes[e.b].r - 8; s += gap) {
      const p = beside(e, s, (e.half + 1.35) * hand), c = road(p.x, p.z);
      if (aloft(e, s) || entrance(e, s, hand, 2) || room(p.x, p.z) < 0.9 || (c && c.d < 1.1) || onPad(p.x, p.z, 1)) continue;
      plant(palms ? 2 : 0, p.x, p.z, palms ? 0.95 + rand() * 0.35 : 0.6 + rand() * 0.18);
    }
  }
  for (const e of edges) if (e.kind === 'country') for (let s = 22; s < e.len - 22; s += 11 + rand() * 11) for (const hand of [-1, 1]) { // roadside trees
    if (rand() < 0.45) continue;
    const p = beside(e, s, (e.half + 3.2 + rand() * 7) * hand), c = road(p.x, p.z);
    if ((!c || c.d > 2.6) && room(p.x, p.z) > 1.8 && clear(p.x, p.z) > 2 && land(p.x, p.z) > 2 && !onPad(p.x, p.z, 2)) plant(land(p.x, p.z) > 32 || rand() < 0.15 ? 1 : fromSea(p.x, p.z) < 130 && p.z > -500 ? 2 : 0, p.x, p.z, 0.8 + rand() * 0.8);
  }
  // Woods in the hills, trees in gardens, parks and yards, palms on the beach
  const LIKES = { hills: 1, country: 0.8, homes: 0.34, downtown: 0.4, beach: 0.16, harbour: 0.05, sea: 0 };
  for (let i = 0; i < 90000 && trees.length < 8800; i++) {
    const x = (rand() * 2 - 1) * 2020, z = (rand() * 2 - 1) * 1980, e = clear(x, z);
    if (e < 4) continue;
    const h = land(x, z); if (h < 1.6) continue;
    const zone = area(x, z);
    if (rand() > LIKES[zone] * (e > 120 && zone !== 'homes' ? 0.35 : 1) || e < (zone === 'homes' || zone === 'downtown' ? 5 : 7) || (e > 45 && zone === 'homes' && rand() < 0.5) || (z > 550 && x > 580 && x < 840 && water(x, z) < 18)) continue;
    if (Math.hypot(land(x + 4, z) - land(x - 4, z), land(x, z + 4) - land(x, z - 4)) / 8 > 0.75) continue;
    if ((zone === 'hills' || zone === 'country') && rand() > 0.04 + smooth(-0.08, 0.2, noise(x / 150 + 50, z / 150) + (h > 40 ? 0.12 : 0))) continue;
    if (room(x, z) < (zone === 'hills' ? 2.6 : 2.2) || onPad(x, z, 3)) continue;
    const kind = zone === 'beach' || (z > 0 && x < 700 && fromSea(x, z) < 160) ? 2 : zone === 'downtown' ? (rand() < 0.3 ? 2 : 0) : h > 34 + 14 * noise(x / 90, z / 90) ? 1 : rand() < 0.1 ? 1 : zone === 'homes' && rand() < 0.12 ? 2 : 0;
    plant(kind, x, z, kind === 1 ? 1.1 + rand() * 0.9 : kind === 2 ? 0.9 + rand() * 0.5 : (zone === 'hills' || zone === 'country' ? 1.05 : 0.75) + rand() * 0.7);
  }
  for (let i = 0; i < 9000 && rocks.length < 760; i++) {
    const x = (rand() * 2 - 1) * 2050, z = (rand() * 2 - 1) * 2050, h = land(x, z); if (h < -1.5 || (h > 3 && h < 26) || clear(x, z) < 9) continue;
    const zone = area(x, z); if (zone === 'homes' || zone === 'downtown' || zone === 'harbour' || (zone === 'beach' && rand() < 0.85) || room(x, z) < 3) continue;
    const size = 0.6 + rand() ** 2 * 2.6, o = { x, z, y: h - 0.25 * size, turn: rand() * 6.28, size, r: 0.95 * size, kind: i % 2 };
    rocks.push(o); block(o, 4);
  }

  /* ---------- Small things. They use their own random numbers, so changes here leave the city as it is ---------- */
  const more = random(seed + 977), fences = [], boats = [], buoys = [], poles = [];
  for (const e of edges) if (e.walk) {
    const a = nodes[e.a].r, b = nodes[e.b].r, back = e.walk - 0.35;
    if (e.lanes > 1 || e.id % 6 === 1) for (const hand of [-1, 1]) for (let s = a + 24; s < Math.min(e.len - b - 20, a + 70); s += 4) if (!entrance(e, s, hand, 8) && stand(stops, beside(e, s, (e.half + e.walk - 0.5) * hand), toRoad(beside(e, s, 1), hand), 1.75, 2.6, { edge: e.id }, { box: true, hw: 1.6, hd: 0.6 })) break;
    if (aloft(e, e.len / 2) || e.area === 'harbour') continue;
    for (const hand of [-1, 1]) for (let s = a + 13; s < e.len - b - 10; s += (e.area === 'homes' ? 40 : 16) + more() * 34) {
      if (entrance(e, s, hand, 2)) continue;
      const p = beside(e, s, (e.half + back) * hand), turn = toRoad(p, hand) + (e.kind === 'coast' && fromSea(p.x, p.z) < fromSea(e.x[e.n >> 1], e.z[e.n >> 1]) ? Math.PI : 0); // benches on the coast avenue look at the sea
      if (more() < 0.65 && stand(benches, p, turn, 0.55, 1) && more() < 0.7) stand(bins, beside(e, s + 1.7, (e.half + back) * hand), turn, 0.27, 1.1);
    }
    // Bollards keep cars off the corners of the pavement
    if (e.area === 'downtown' || e.area === 'beach') for (const [at, way] of [[a + 2.5, 1], [e.len - b - 2.5, -1]]) for (const hand of [-1, 1]) if (more() < 0.4) for (let k = 0; k < 3; k++) stand(bollards, beside(e, at + k * 1.5 * way, (e.half + 0.45) * hand), 0, 0.11, 1);
  }
  // Road signs. way 1 is for drivers going along the edge, -1 for the others. They stand on the right.
  const board = (kind, e, s, way, off = e.walk ? 0.75 : 1.9) => { if (s < 8 || s > e.len - 8 || entrance(e, s, way)) return null; const p = beside(e, s, (e.half + off) * way); return stand(boards, p, Math.atan2(-p.tx * way, -p.tz * way), 0.12, 2.8, { kind }); };
  for (const e of edges) {
    if (e.kind === 'highway' || e.kind === 'ramp') continue;
    const a = nodes[e.a], b = nodes[e.b];
    for (const [n, way] of [[a, -1], [b, 1]]) {
      const s = (d) => (way > 0 ? e.len - n.r - d : n.r + d), wide = n.edges.some((i) => edges[i].lanes > e.lanes);
      if (!n.signal) { if (wide) board('yield', e, s(3), way); else if (e.walk && more() < 0.5) board('crossing', e, s(6), way); }
      if (e.kind === 'country' && n.edges.some((i) => edges[i].walk)) { board('limit50', e, s(40), way); if (more() < 0.6) board('town', e, s(60), way, 2.6); board('limit80', e, s(34), -way); }
      if (e.lanes > 1 && e.len > 170 && n.edges.length > 3 && more() < 0.6) board('ahead', e, s(55), way, 0.9);
    }
    // Bends: a warning before them, arrows on their outer side
    if (e.kind === 'country') for (let s = 50; s < e.len - 50; s += 12) {
      const p = along(e, s - 22), q = along(e, s + 22), turn = Math.atan2(p.tx * q.tz - p.tz * q.tx, p.tx * q.tx + p.tz * q.tz); // positive bends right
      if (Math.abs(turn) < 0.3) continue;
      for (const way of [1, -1]) {
        const right = turn * way > 0;
        if (s - 58 * way > 20 && s - 58 * way < e.len - 20) board(right ? 'bendRight' : 'bendLeft', e, s - 58 * way, way);
        for (const k of [-9, 0, 9]) { const o = beside(e, s + k, (e.half + 2.3) * (turn > 0 ? -1 : 1)); stand(boards, o, Math.atan2(-o.tx * way, -o.tz * way) + (right ? 0.5 : -0.5), 0.12, 2, { kind: right ? 'arrowRight' : 'arrowLeft' }); }
      }
      s += 110;
    }
  }
  const fuel = fuelSigns({ edges, nodes, stations, beside, stand, entrance });
  // Fences and field walls, along the country roads behind the first trees
  for (const e of edges) if (e.kind === 'country') for (const hand of [-1, 1]) for (let s = 40; s < e.len - 60;) {
    if (more() < 0.4) { s += 50; continue; }
    const kind = more() < 0.45 ? 'stone' : 'wood', off = (e.half + 11.5 + more() * 3) * hand, end = Math.min(e.len - 40, s + 60 + more() * 90), thick = kind === 'stone' ? 0.28 : 0.1;
    let list = [];
    const close = () => {
      if (list.length > 3) { fences.push({ kind, points: list }); for (let i = 0; i < list.length - 1; i++) { const [a, b] = [list[i], list[i + 1]]; wall([a[0], a[2]], [b[0], b[2]], thick, Math.min(a[1], b[1]) - 1, Math.max(a[1], b[1]) + 1.1); } }
      list = [];
    };
    for (; s < end; s += 3) {
      const p = beside(e, s, off), y = land(p.x, p.z), last = list[list.length - 1], c = road(p.x, p.z, 2);
      if (y < 3 || (c && c.d < 7) || room(p.x, p.z) < 0.9 || onPad(p.x, p.z, 1) || (last && Math.abs(y - last[1]) > 1.6)) { close(); continue; }
      list.push([p.x, y, p.z]);
    }
    close(); s += 14 + more() * 60;
  }
  // Power lines along country roads and quiet streets
  for (const e of edges) if ((e.kind === 'country' && e.id % 3 !== 0) || (e.kind === 'street' && e.area === 'homes' && e.id % 2)) {
    const hand = e.id % 4 < 2 ? 1 : -1; let list = [];
    const close = () => { if (list.length > 2) poles.push(list); list = []; };
    for (let s = nodes[e.a].r + 10; s < e.len - nodes[e.b].r - 6; s += 36) {
      let put = null;
      for (const d of [0, 3, -3, 6]) { const p = beside(e, s + d, (e.half + (e.walk ? e.walk - 0.4 : 5)) * hand), c = road(p.x, p.z, 2), y = ground(p.x, p.z); if (y > 1 && room(p.x, p.z) > 0.5 && (!c || c.d > 0.6) && !onPad(p.x, p.z, 1) && !entrance(e, s + d, hand)) { put = { x: p.x, z: p.z, y, r: 0.18, y0: y - 1, y1: y + 9 }; break; } }
      if (!put) { close(); continue; }
      list.push([put.x, put.y, put.z]); block(put, 2);
    }
    close();
  }
  // Big pictures beside the avenues and the highway
  const boardsBefore = billboards.length;
  for (const e of edges) if (billboards.length < boardsBefore + 30 && (e.kind === 'avenue' || e.kind === 'highway' || (e.kind === 'country' && e.area === 'country'))) for (let s = 70 + more() * 60; s < e.len - 60; s += 380) {
    const way = more() < 0.5 ? 1 : -1, w = 10 + Math.floor(more() * 3) * 2;
    for (const off of [9, 14, 20, 27, 34]) {
      const p = beside(e, s, (e.half + e.walk + off) * way), turn = Math.atan2(-p.tx * way, -p.tz * way) - 0.35 * way, ends = [-0.5, -0.25, 0, 0.25, 0.5].map((k) => ({ x: p.x + Math.cos(turn) * w * k, z: p.z - Math.sin(turn) * w * k }));
      if (ends.some((q) => { const c = road(q.x, q.z, 2); return room(q.x, q.z) < 1.5 || (c && c.d < c.edge.walk + 1) || onPad(q.x, q.z, 2) || land(q.x, q.z) < 2.5; })) continue;
      const o = { x: p.x, z: p.z, y: land(p.x, p.z), turn, look: Math.floor(more() * 8), w, h: w * 0.5, r: w / 2 }; billboards.push(o); box({ ...o, hw: w / 2 - 1, hd: 0.35 }, o.y - 1, o.y + 5 + o.h); break;
    }
  }
  // Bushes are soft: you can drive through them
  function bush(x, z, size) { const c = road(x, z); if ((!c || c.d > size + c.edge.walk + 0.3) && land(x, z) > 3 && room(x, z) > size * 0.5 && !onPad(x, z, 1)) bushes.push({ x, z, y: land(x, z) - 0.1, turn: hash(Math.round(x * 8), Math.round(z * 8)) / 40.7, size }); }
  for (const b of buildings) if (b.kind === 'house' || b.kind === 'hotel') for (let k = 0; k < 2; k++) { const q = spot(b, (more() < 0.5 ? -1 : 1) * (b.hw + 0.7 + more()), (more() * 2 - 1) * b.hd); bush(q.x, q.z, 0.6 + more() * 0.5); }
  for (let i = 0; i < trees.length; i += 5) { const t = trees[i], a = more() * 6.28, d = 2 + more() * 4; if (t.kind !== 2 && clear(t.x, t.z) > 5) bush(t.x + Math.cos(a) * d, t.z + Math.sin(a) * d, 0.6 + more() * 0.8); }
  // Umbrellas on the sand, in loose rows. Soft, like bushes
  for (let i = 0; i < 9000 && umbrellas.length < 420; i++) {
    const x = -1950 + more() * 2560, z = more() * 1450, far = fromSea(x, z);
    if (far < 14 || far > 58 || area(x, z) !== 'beach' || noise(x / 120, z / 120 + 8) < -0.05 || room(x, z) < 2 || umbrellas.some((o) => Math.hypot(o.x - x, o.z - z) < 5)) continue;
    umbrellas.push({ x, z, y: land(x, z), turn: more() * 6.28, look: Math.floor(more() * 5) });
  }
  // Stacks of containers in the harbour, all in line with the closest road
  for (let i = 0; i < 1600 && containers.length < 110; i++) {
    const x = 780 + more() * 860, z = 900 + more() * 760; if (area(x, z) !== 'harbour' || fromSea(x, z) < 14) continue;
    const c = road(x, z, 3); if (!c || c.d < c.edge.walk + 9) continue;
    const p = along(c.edge, c.s), turn = Math.atan2(p.tx, p.tz) + Math.PI / 2, o = { x, z, y: land(x, z), turn, hw: 6.1, hd: 1.25, r: 6.3, high: 1 + Math.floor(more() * 3), look: Math.floor(more() * 6) };
    if ([-1, -0.5, 0, 0.5, 1].some((k) => { const q = spot(o, k * 6.1, 0), h = land(q.x, q.z), d = road(q.x, q.z); return room(q.x, q.z) < 1.9 || onPad(q.x, q.z, 3) || Math.abs(h - o.y) > 0.4 || (d && d.d < d.edge.walk + 3); })) continue;
    containers.push(o); box(o, o.y - 1, o.y + 2.6 * o.high);
  }
  // Out at sea, and boats at rest in the canal
  for (let i = 0; i < 26; i++) { const a = ((i + more() * 0.7) / 26) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); let r = 1200; while (fromSea(r * c, r * s) > -150 && r < 2380) r += 20; r = Math.min(2330, r + more() * 250); if (land(r * c, r * s) < -4) boats.push({ kind: i % 3 === 2 ? 'motor' : 'sail', x: r * c, z: r * s, y: SEA, turn: more() * 6.28, size: 0.9 + more() * 0.4 }); }
  for (let i = 3; i < stream.n - 2; i += 2) { const p = { x: stream.x[i] - stream.tz[i] * 9, z: stream.z[i] + stream.tx[i] * 9 }, c = road(p.x, p.z); if ((!c || c.d > 8) && land(p.x, p.z) < -2.2) boats.push({ kind: i % 4 === 1 ? 'motor' : 'sail', x: p.x, z: p.z, y: SEA, turn: Math.atan2(-stream.tx[i], -stream.tz[i]), size: 0.8 }); }
  for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); let r = 1200; while (land(r * c, r * s) > -5 && r < 2390) r += 6; if (r < 2390) buoys.push({ x: r * c, z: r * s, y: SEA, turn: more() * 6.28, size: 1, kind: i % 2 }); }

  return { occupy, nodes, edges, road, along, laneAt, signalOf, height, away, land, clear, ground, solids, area, home, stations, start: home.start, buildings, trees, rocks, rails, dividers, pillars, arches, lamps, lights, signs, parked, poles, views: seats, pier: jetty, billboards, cans: [], fences, benches, bins, bollards, stops, boards, boats, buoys, bushes, umbrellas, containers, slabs, borders, props, fuelSigns: fuel, quays: quays.lines, taken, problems };
}
