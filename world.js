// The city: heights, roads, buildings and trees. Pure data, no drawing, so it runs in Node too.
// Metres everywhere. y is up, x goes east and z goes south. The beach is in the south, the hills are in the north.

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
const along_ = (u0, u1, v) => [grid(u0, v), grid((u0 + u1) / 2, v), grid(u1, v)], inland = (u, v0, v1) => [grid(u, v0), grid(u, (v0 + v1) / 2), grid(u, v1)];
const HIGHWAY = [[-900, 240], [-500, 338], [-60, 398], [372, 458], [800, 455], [1200, 330], [1440, -80], [1420, -560], [1060, -870], [560, -930], [100, -830], [-380, -860], [-880, -910], [-1270, -640], [-1300, -130]];
const VIADUCT = [[-900, 240], [800, 455]]; // from here to there the highway runs over the streets of the downtown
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
  { pts: inland(-215, -15, 740) }, { pts: inland(-110, 85, 740) }, { pts: inland(0, -15, 540) }, { pts: inland(215, -15, 740) }, { pts: inland(330, 190, 740) }, { pts: inland(440, -15, 655) },
  { pts: [...along_(-345, 560, 205), [430, 1090], [560, 1080]] }, { pts: along_(-345, 575, 430) }, { pts: [...along_(-345, 560, 640), [450, 655], [560, 670]] }, { pts: along_(-230, 345, 735) },
  { pts: [[545, 1350], [530, 1200], [555, 1000], [590, 800], [540, 640], [455, 560], [345, 560]] },
  // Between the beach and the first hills in the west
  { pts: [[-1440, 600], [-1400, 760], [-1120, 915], [-820, 1025], grid(-330, 100), grid(-200, 100), grid(100, 100), grid(455, 100)] }, { pts: [[-1265, 650], [-1260, 800], [-1225, 1000]] }, { pts: [[-1010, 730], [-990, 900], [-955, 1100]] }, { pts: [[-800, 780], [-790, 950], [-800, 1150]] },
  { pts: [grid(345, 525), grid(100, 525), grid(-200, 525), grid(-330, 525), [-760, 600], [-930, 490], [-1130, 430], [-1400, 385], [-1790, 330]] }, { pts: [[-880, 790], [-900, 640], [-870, 500]] }, { pts: [[-1200, 700], [-1170, 560], [-1190, 400]] }, { pts: [[-1560, 605], [-1600, 480], [-1560, 340]] },
  { pts: [[-1400, 400], [-1490, 120], [-1470, -160], [-1530, -450], [-1430, -750], [-1540, -990]] }, { pts: [[-1840, 80], [-1650, 130], [-1455, 100]] }, { pts: [[-1750, -520], [-1640, -430], [-1520, -430], [-1390, -480], [-1360, -330], [-1370, -140]] }, { pts: [[-1650, -740], [-1540, -700], [-1420, -760]] },
  // Homes inside the highway
  { pts: [[-770, -330], [-450, -385], [-150, -345], [110, -345], [440, -410], [790, -350]] }, { pts: [[-800, -600], [-500, -625], [-200, -560], [150, -600], [500, -660], [960, -570]] },
  { pts: [[-380, 95], [-400, -110], [-460, -380], [-480, -640]] }, { pts: [[-180, -100], [-155, -350], [-215, -580]] }, { pts: [[-620, 130], [-380, 78], [-200, 125], [-40, 150]] },
  { pts: [[-960, -115], [-1020, -350], [-930, -560], [-770, -520]] }, { pts: [[-920, -140], [-930, 40], [-790, 120], [-590, 110]] },
  { pts: [[-60, 50], [220, 75], [460, 90], [760, 60], [1070, 80]] }, { pts: [[240, 95], [290, -140], [340, -400], [310, -640]] }, { pts: [[760, 80], [790, -160], [870, -360], [830, -440]] },
  // Harbour
  { area: 'harbour', pts: [[1290, 1620], [1290, 1400], [1270, 1100], [1250, 850]] }, { area: 'harbour', pts: [[860, 1110], [1060, 1095], [1300, 1080], [1460, 1040]] },
  { area: 'harbour', pts: [[885, 900], [870, 1100], [862, 1345], [862, 1500], [950, 1580], [1200, 1590], [1420, 1560], [1560, 1420], [1600, 1240], [1590, 1050]] },
  // Country and hills
  { kind: () => 'country', pts: [[-1520, -1060], [-1200, -1080], [-830, -1130], [-450, -1250], [-100, -1190], [150, -1150], [600, -1240], [1080, -1100], [1390, -900], [1720, -730]] },
  { kind: () => 'country', pts: [[-460, -1235], [-530, -1420], [-380, -1570], [-320, -1790]] },
  { kind: (x, z) => (z > 850 ? 'street' : 'country'), pts: [[1345, -930], [1410, -760], [1550, -540], [1620, -200], [1630, 180], [1560, 520], [1455, 840], [1440, 1000], [1470, 1190]] }, { kind: (x) => (x < 1095 ? 'street' : 'country'), pts: [[890, 960], [860, 780], [930, 650], [1095, 604], [1300, 610], [1560, 520], [1860, 470]] },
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
function beside(pts) {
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

export function createWorld(seed = 5) {
  const rand = random(seed);

  /* ---------- The lie of the land, before roads and hills ---------- */
  // Metres from the shore, positive on land: worked out on a coarse grid, read smoothly
  const DC = 24, DN = (2 * HALF) / DC + 1, shore = new Float32Array(DN * DN), rim = measured(through(COAST, true), true, 14);
  for (let j = 0; j < DN; j++) {
    const z = j * DC - HALF, cuts = [];
    for (let i = 0; i < rim.n - 1; i++) if (rim.z[i] <= z !== rim.z[i + 1] <= z) cuts.push(rim.x[i] + ((z - rim.z[i]) / (rim.z[i + 1] - rim.z[i])) * (rim.x[i + 1] - rim.x[i]));
    for (let k = 0; k < DN; k++) {
      const x = k * DC - HALF; let inside = false, best = Infinity;
      for (const c of cuts) if (c > x) inside = !inside;
      for (let i = 0; i < rim.n - 1; i++) { const dx = x - rim.x[i], dz = z - rim.z[i], d = dx * dx + dz * dz; if (d < best) best = d; }
      const rough = Math.max(smooth(-500, -900, z), smooth(1500, 1700, x) * smooth(1000, 700, z)); // bays and points in the north and east
      shore[j * DN + k] = Math.sqrt(best) * (inside ? 1 : -1) + rough * (60 * noise(x / 330, z / 330 + 5) - 5);
    }
  }
  function inland_(x, z) {
    const fx = clamp((x + HALF) / DC, 0, DN - 1.001), fz = clamp((z + HALF) / DC, 0, DN - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * DN + i;
    return (shore[k] * (1 - u) + shore[k + 1] * u) * (1 - v) + (shore[k + DN] * (1 - u) + shore[k + DN + 1] * u) * v;
  }
  const quay = (x, z) => smooth(690, 760, x) * smooth(1250, 1330, z);
  const wild = (x, z) => clamp(smooth(-780, -1250, z + 60 * Math.sin(x / 300)) + 0.55 * smooth(1180, 1500, x) * smooth(900, 500, z) + 0.35 * smooth(-1300, -1650, x) * smooth(-300, -700, z), 0, 1); // where hills may stand
  function lie(x, z, far) { // far: metres from the shore
    const m = wild(x, z), n = noise(x / 660 + 3.1, z / 660), k = smooth(60, 420, far);
    return mix(5, 3.4, quay(x, z)) + 4 * smooth(120, 800, far) + k * (2.5 * n * (1 - m) + m * (18 + 26 * n + 3 * noise(x / 230, z / 230 + 7)));
  }

  /* ---------- Roads ---------- */
  const nodes = [], edges = [], curves = [], problems = [];
  const node = (x, z) => {
    for (const n of nodes) if (Math.hypot(n.x - x, n.z - z) < 14) return n.id;
    nodes.push({ id: nodes.length, x, z, y: 0, edges: [], signal: null, r: 0 }); return nodes.length - 1;
  };
  function curve(spec, pts, closed, soft) {
    const c = Object.assign(measured(pts, closed), spec, { cuts: [] }), low = new Float64Array(c.n);
    for (let i = 0; i < c.n; i++) low[i] = lie(c.x[i], c.z[i], inland_(c.x[i], c.z[i]));
    c.y = blur(low, soft, closed); curves.push(c);
    return c;
  }
  const highway = curve({ kind: () => 'highway' }, beside(HIGHWAY), true, 28);
  for (const r of ROADS) curve({ kind: () => 'street', ...r }, through(r.pts, r.closed), !!r.closed, r.kind?.(0, -2000) === 'country' ? 24 : 14);
  // Every place where two roads meet or pass over each other
  const HX = 40, HM = (2 * HALF) / HX, places = new Map(), over = [];
  curves.forEach((c, ci) => {
    for (let i = 0; i < c.n - 1; i++) {
      const cells = new Set([0, 1, 2, 3].map((k) => Math.floor((c.x[i + (k & 1)] + HALF) / HX) + HM * Math.floor((c.z[i + (k >> 1)] + HALF) / HX)));
      for (const cell of cells) {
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
    const e = { id: edges.length, a, b, n: c.n, x: f(c.x), y: f(c.y), z: f(c.z), tx: f(c.tx), tz: f(c.tz), len: c.len, step: c.step, lanes: k.lanes, half: k.median + k.gap + k.wide * k.lanes + k.side, kind, oneway: false, median: k.median, walk: k.walk, limit: k.limit, bridge: [], gaps: [], area: '', ...more };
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

  /* ---------- Heights ---------- */
  const away = new Float32Array(N * N).fill(200); // metres to the nearest road edge, bridges too
  const near = new Float32Array(N * N).fill(99), roadY = new Float32Array(N * N), least = new Float32Array(N * N).fill(999); // nearest road that lies on the ground, its height, and the lowest one close by
  function stamp(e, i, k, r, lies) {
    const x0 = e.x[i], z0 = e.z[i], y0 = e.y[i], dx = e.x[k] - x0, dz = e.z[k] - z0, dy = e.y[k] - y0, l2 = dx * dx + dz * dz || 1, half = e.half, all = r + half;
    const i0 = Math.max(0, Math.ceil((Math.min(x0, x0 + dx) - all + HALF) / CELL)), i1 = Math.min(N - 1, Math.floor((Math.max(x0, x0 + dx) + all + HALF) / CELL));
    const j0 = Math.max(0, Math.ceil((Math.min(z0, z0 + dz) - all + HALF) / CELL)), j1 = Math.min(N - 1, Math.floor((Math.max(z0, z0 + dz) + all + HALF) / CELL));
    for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) {
      const x = q * CELL - HALF - x0, z = j * CELL - HALF - z0, t = clamp((x * dx + z * dz) / l2, 0, 1), px = x - dx * t, pz = z - dz * t, d = Math.sqrt(px * px + pz * pz) - half, c = j * N + q;
      if (d < away[c]) away[c] = d;
      if (!lies) { if (d < 9 && y0 + dy * t - 0.4 < least[c]) least[c] = y0 + dy * t - 0.4; continue; }
      if (d < near[c]) { near[c] = d; roadY[c] = y0 + dy * t; }
      if (d < 9 && y0 + dy * t < least[c]) least[c] = y0 + dy * t;
    }
  }
  const stream = measured(through(CANAL), false, 12), water = (x, z) => { let best = 1e9; for (let i = 0; i < stream.n; i++) best = Math.min(best, (x - stream.x[i]) ** 2 + (z - stream.z[i]) ** 2); return Math.sqrt(best) - CANAL_HALF; };
  for (const e of edges) {
    const lies = new Uint8Array(e.n);
    for (let i = 0; i < e.n; i++) lies[i] = (e.kind !== 'highway' && e.kind !== 'ramp') || e.y[i] - lie(e.x[i], e.z[i], inland_(e.x[i], e.z[i])) < 3 ? 1 : 0;
    for (let i = 0; i < e.n - 1; i++) stamp(e, i, i + 1, 45, lies[i] && lies[i + 1]);
    if (e.kind === 'country' || e.kind === 'highway' || e.kind === 'ramp') for (let i = 0; i < e.n - 1; i += 8) stamp(e, i, Math.min(e.n - 1, i + 8), 160, false);
  }
  const height = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * CELL - HALF, z = j * CELL - HALF, k = j * N + i, far = inland_(x, z), e = away[k];
    let h = -15;
    if (far > -140) {
      h = lie(x, z, far);
      const m = wild(x, z);
      if (m > 0.02 && e > 6) {
        const ridge = 1 - Math.abs(noise(x / 340, z / 340 + 40)), big = ridge * ridge * (0.35 + 0.65 * smooth(-0.35, 0.4, noise(x / 760 + 9, z / 760)));
        h += smooth(8, 160, e) * m * smooth(70, 230, far) * (120 * big + 9 * noise(x / 75, z / 75));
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
  // Height map between its points, split into the same triangles as the drawn ground
  function land(x, z) {
    const fx = clamp((x + HALF) / CELL, 0, N - 1.001), fz = clamp((z + HALF) / CELL, 0, N - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i;
    const b = height[k + 1], c = height[k + N];
    return u + v <= 1 ? height[k] + (b - height[k]) * u + (c - height[k]) * v : height[k + N + 1] + (c - height[k + N + 1]) * (1 - u) + (b - height[k + N + 1]) * (1 - v);
  }
  const clear = (x, z) => away[clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1)];
  // What the wheels touch: the highest road, pavement or land not above y + 1.5
  const VERGE = 0.9;
  function ground(x, z, y = Infinity) {
    const base = land(x, z);
    if (clear(x, z) > 12) return base;
    let best = -Infinity, walk = -Infinity, slope = -Infinity;
    const cell = cellOf(z) * HN + cellOf(x);
    for (let k = touch.from[cell], end = touch.from[cell + 1]; k < end;) {
      const id = touch.id[k], e = edges[id], wide = e.half + e.walk + VERGE;
      let l2 = wide * wide, a = -1, t = 0, side_ = 1, past = false; // the closest point of this road
      for (; k < end && touch.id[k] === id; k++) {
        const i = touch.at[k], ax = e.x[i], az = e.z[i], dx = e.x[i + 1] - ax, dz = e.z[i + 1] - az, raw = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
        if (e.walk === 0 && ((i === 0 && raw < -0.06) || (i === e.n - 2 && raw > 1.06))) { past = true; continue; } // before or behind it: the next road knows better
        const u = clamp(raw, 0, 1), qx = x - ax - dx * u, qz = z - az - dz * u, q2 = qx * qx + qz * qz;
        if (q2 < l2) { l2 = q2; a = i; t = u; side_ = dx * qz - dz * qx > 0 ? 1 : -1; }
      }
      if (a < 0 || (past && (t === 0 || t === 1))) continue;
      const h = e.y[a] + (e.y[a + 1] - e.y[a]) * t, d = Math.sqrt(l2) - e.half;
      if (h > y + 1.5) continue;
      if (d <= 0.05) { if (h > best) best = h; continue; }
      const kerb = e.walk && !(e.gaps.length && lowered(e, (a + t) * e.step, side_)) ? h + 0.13 * Math.min(1, d / 0.3) : h;
      if (d <= e.walk) { if (kerb > walk) walk = kerb; }
      else { const v = h - base > 1.2 ? kerb : mix(kerb, base, (d - e.walk) / VERGE); if (v > slope) slope = v; }
    }
    if (slope > walk + 1) walk = -Infinity; // the edge of a bridge over a pavement
    return best > -Infinity ? best : walk > -Infinity ? walk : slope > -Infinity ? Math.max(slope, Math.min(base, y + 1.5)) : base;
  }
  // Places where the kerb is low: entrances of stations and driveways. side 1 is to the right of the edge
  function lowered(e, s, side_) { for (const g of e.gaps) if (g.side === side_ && s > g.from && s < g.to) return true; return false; }
  newest = (x, z) => { const r = clear(x, z) < 8 ? road(x, z) : null; return r && r.d < 0.9 ? r.y : land(x, z); };
  // Stretches where a road hangs in the air
  for (const e of edges) {
    let from = -1;
    for (let i = 0; i <= e.n; i++) {
      const air = i < e.n && [-0.8, 0, 0.8].some((o) => land(e.x[i] - e.tz[i] * e.half * o, e.z[i] + e.tx[i] * e.half * o) < e.y[i] - 1.3);
      if (air && from < 0) from = i; if (!air && from >= 0) { e.bridge.push([Math.max(0, from - 1) * e.step, Math.min(e.n - 1, i) * e.step]); from = -1; }
    }
  }
  function area(x, z) {
    const far = inland_(x, z); if (far < 0) return 'sea';
    const u = (x + 290) * 0.9917 + (z - 1205) * 0.1288, v = (x + 290) * 0.1288 - (z - 1205) * 0.9917;
    if (far < 112 && x < 640 && z > -100 && (x < 0 || z > 900)) return 'beach';
    if (x > 760 && z > 640 && (z > 870 || x < 1080) && x < 1660) return 'harbour';
    if (u > -350 && u < 660 && v > -30 && v < 800) return 'downtown';
    if (wild(x, z) > 0.5) return 'hills';
    if (x > 1350 || z < -880) return 'country';
    return 'homes';
  }
  for (const e of edges) if (!e.area) e.area = area(e.x[e.n >> 1], e.z[e.n >> 1]);

  /* TAIL */
  const none = () => [], e0 = edges.find((e) => e.kind === 'coast' && e.len > 150), p0 = along(e0, 60);
  return { nodes, edges, road, along, height, away, land, clear, ground, area, laneAt, signalOf, problems, solids: none, buildings: [], trees: [], rocks: [], rails: [], lamps: [], signs: [], cans: [], fences: [], benches: [], bins: [], bollards: [], stops: [], boards: [], boats: [], buoys: [], bushes: [], dividers: [], parked: [], lights: [], poles: [], billboards: [], arches: [], stations: [], home: null, start: { x: p0.x - p0.tz * 1.85, z: p0.z + p0.tx * 1.85, h: Math.atan2(-p0.tx, -p0.tz) } };
}
