// What a driver sees outside of the downtown: viewpoints, a pier, landmarks, sports grounds, parks and car dealers, life on the beach,
// fields and rocks along the country roads, noise walls and bushes along the highway, letter boxes and hydrants.
// Pure data like places.js, called by world.js with its own tools. Nothing is put down where a road, a driveway or something else is.
import { fits, strip, border, open } from './places.js';
const { min, max, abs, floor, ceil, round, hypot, sqrt, PI } = Math;
const mix = (a, b, t) => a + (b - a) * t;
const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - floor(v); };
const slow = (e) => e.kind !== 'highway' && e.kind !== 'ramp';
const half = (e) => e.half + e.walk;
const middle = (e) => [e.x[e.n >> 1], e.z[e.n >> 1]];
// Which side of a road looks at the sea: 1 is right of it, -1 left
const seaSide = (k, e, s) => { const p = k.along(e, s), a = k.fromSea(p.x - p.tz * 25, p.z + p.tx * 25), b = k.fromSea(p.x + p.tz * 25, p.z - p.tx * 25); return a < b ? 1 : -1; };
const INNER = (x) => x > -600; // from here on the coast belongs to the downtown, which is full enough

/* ---------- Planned before the land gets its shape ---------- */
// Flat places beside the coast road in the country, with room for a few cars
export function views(k) {
  const { edges, home, plot, pads, enter, fromSea, along } = k, out = [], far = (e) => hypot(middle(e)[0] - home.x, middle(e)[1] - home.z);
  for (const e of edges.filter((q) => q.kind === 'country' && q.len > 200).sort((a, b) => far(a) - far(b))) for (let s = 70; s < e.len - 70 && out.length < 9; s += 14) {
    const p = along(e, s); if (fromSea(p.x, p.z) > 230 || out.some((o) => hypot(o.x - p.x, o.z - p.z) < 480) || pads.some((o) => hypot(o.x - p.x, o.z - p.z) < 130)) continue;
    const hand = seaSide(k, e, s), at = plot(e, s, hand, 13, 7.5); if (!at || fromSea(at.x, at.z) > fromSea(p.x, p.z) - 6) continue;
    out.push(at); pads.push(at); enter(e, hand, s - 11, s + 11);
  }
  return out;
}
// The pier starts on the sand and goes out over the water. v is 0 at its foot and falls towards the sea
const FOOT = 15, RISE = 18, DECK = 4.4, HEAD = 20;
export function pierPlan(k) {
  const { edges, nodes, along, fromSea, enter } = k; let best = null, least = 420;
  for (const e of edges) if (e.kind === 'coast') for (let s = nodes[e.a].r + 45; s < e.len - nodes[e.b].r - 45; s += 10) {
    const p = along(e, s), d = hypot(p.x + 1620, p.z - 670); if (d < least && !e.gaps.some((g) => s > g.from - 60 && s < g.to + 60)) { least = d; best = { e, s, p }; }
  }
  if (!best) return null;
  const { e, s, p } = best, side = seaSide(k, e, s), nx = -p.tz * side, nz = p.tx * side, d = half(e) + FOOT, x = p.x + nx * d, z = p.z + nz * d; let long = 40; while (long < 260 && fromSea(x + nx * long, z + nz * long) > -70) long += 8;
  enter(e, side, s - 5, s + 5);
  return { x, z, turn: Math.atan2(-nx, -nz), hw: 4.5, long, edge: e.id, s, side, y0: null, deck: DECK };
}
export function pierFloor(j, x, z) { // its height at a place, or null
  if (j.y0 === null) return null; const dx = x - j.x, dz = z - j.z, t = -(dx * Math.sin(j.turn) + dz * Math.cos(j.turn)); if (t < 0 || t > j.long + HEAD) return null;
  if (abs(dx * Math.cos(j.turn) - dz * Math.sin(j.turn)) > (t > j.long ? 11 : j.hw)) return null;
  return t < RISE ? mix(j.y0, j.deck, t / RISE) : j.deck;
}

/* ---------- Before the houses: landmarks, and plots that stay free ---------- */
export function landmarks(k) {
  const { build, jetty, land, fromSea, clear, claim, spot } = k;
  // Tries places round a wish, the closest first
  const near = (x, z, reach, step, good, put) => { for (let r = 0; r <= reach; r += step) for (let i = 0, n = max(1, round((r * 6.28) / step)); i < n; i++) { const a = (i / n) * 6.283, u = x + r * Math.cos(a), v = z + r * Math.sin(a); if (good(u, v)) { const o = put(u, v); if (o) return o; } } return null; };
  if (jetty) {
    jetty.y0 = land(jetty.x, jetty.z) + 0.04; jetty.deck = max(DECK, jetty.y0 + 0.5);
    claim({ ...spot(jetty, 0, FOOT / 2), turn: jetty.turn, hw: 5, hd: FOOT / 2 }); claim({ ...spot(jetty, 0, -jetty.long / 2), turn: jetty.turn, hw: jetty.hw + 1, hd: jetty.long / 2 });
    for (const [u, v] of [[34, -14], [-34, -14], [44, -4], [-44, -4]]) { const p = spot(jetty, u, v); if (build('wheel', p.x, p.z, jetty.turn + 0.7, 24, 8, 7, 'beach', 0)) break; }
  }
  for (const [x, z, look] of [[-1890, -520, 0], [1830, -640, 1], [-1080, -1560, 1]]) near(x, z, 260, 20, (u, v) => { const f = fromSea(u, v); return f > 32 && f < 90 && clear(u, v) > 9; }, (u, v) => build('lighthouse', u, v, 0.4, 8, 8, 8, 'country', look));
  for (const [x, z, look] of [[-1560, -260, 0], [-1010, 560, 1], [840, -520, 1], [1500, 660, 0]]) near(x, z, 200, 18, (u, v) => clear(u, v) > 10 && fromSea(u, v) > 60, (u, v) => build('watertower', u, v, 0.3, 8, 8, 8, 'homes', look));
  for (const [x, z] of [[-1050, -1280], [600, -1420], [1530, -420]]) { // masts on the highest places
    const tops = []; for (let u = x - 300; u <= x + 300; u += 30) for (let v = z - 240; v <= z + 240; v += 30) if (clear(u, v) > 25) tops.push([land(u, v), u, v]);
    for (const [, u, v] of tops.sort((a, b) => b[0] - a[0])) if (build('mast', u, v, 0, 6, 6, 19, 'hills', 0)) break;
  }
}
// The ways that are driven most: from home to the coast, over the highway and into town
const WAYS = [[-1790, -330], [-1640, -130], [-1480, 200], [-1580, 380], [-1390, -480], [-1210, -160], [-1400, 640], [-1130, 430], [-950, -130], [-1010, 740], [-900, 640], [-680, -60], [-760, -380], [-350, -125], [20, -100], [-560, 180], [300, -145], [560, -60], [760, -330], [1050, 50], [1330, 604], [1000, -200], [-300, -590]];
const LOT = { pitch: [25, 16], court: [15, 9.5], play: [11, 9], dealer: [18, 11.5], park: [17, 10.5], works: [15, 11.5] }, ORDER = ['dealer', 'pitch', 'park', 'works', 'court', 'play'];
export function lots(k) {
  const { edges, nodes, home, beside, toRoad, area, claim } = k, out = [], worth = (e) => { const [x, z] = middle(e); return min(...WAYS.map(([u, v]) => hypot(u - x, v - z))); };
  const list = edges.filter((e) => slow(e) && e.len > 90 && (e.area === 'homes' || e.area === 'country' || (e.area === 'beach' && e.kind !== 'coast'))).map((e) => [worth(e), e]).sort((a, b) => a[0] - b[0] || a[1].id - b[1].id);
  let turn = 0;
  for (const [, e] of list) for (const hand of [-1, 1]) for (let s = nodes[e.a].r + 24; s < e.len - nodes[e.b].r - 22 && out.length < 46; s += 13) {
    const c = beside(e, s, (half(e) + 14) * hand); if (hypot(c.x - home.x, c.z - home.z) < 175 || out.some((o) => hypot(o.x - c.x, o.z - c.z) < 92)) continue;
    for (let i = 0; i < ORDER.length; i++) {
      const kind = ORDER[(turn + i) % ORDER.length]; if (out.some((o) => o.kind === kind && hypot(o.x - c.x, o.z - c.z) < 330)) continue;
      const [hw, hd] = LOT[kind], p = beside(e, s, (half(e) + (e.walk ? 1.6 : 4.5) + hd) * hand), o = { x: p.x, z: p.z, turn: toRoad(p, hand), hw, hd, kind }, zone = area(o.x, o.z);
      if ((zone !== 'homes' && zone !== 'country') || !fits(k, o, { side: 1.6, flat: 0.5 })) continue;
      claim(o); out.push(o); turn++; break;
    }
  }
  return out;
}

/* ---------- Tools ---------- */
// Puts a prop down if there is room. high: how high it is for cars, 0 for soft things
function put(k, kind, p, turn, hw, hd, high, { free = 0.5, more = {}, claimed = false } = {}) {
  const o = { kind, x: p.x, z: p.z, turn, hw, hd }, nu = max(1, ceil(hw / 2)), nv = max(1, ceil(hd / 2));
  for (let i = -nu; i <= nu; i++) for (let j = -nv; j <= nv; j++) {
    const q = k.spot(o, (i / nu) * hw, (j / nv) * hd); if (k.room(q.x, q.z) < free || (!claimed && k.onPad(q.x, q.z, 0.4))) return null;
    if (k.clear(q.x, q.z) < 14) { const r = k.road(q.x, q.z, 1); if (r && r.d < r.edge.walk + 0.4) return null; }
  }
  o.y = k.land(p.x, p.z); o.look = floor(hash(p.x, p.z) * 12); Object.assign(o, more); k.props.push(o); if (high) k.box(o, o.y - 1, o.y + high); return o;
}
const lay = (k, o, look, lines = []) => k.slabs.push({ x: o.x, z: o.z, turn: o.turn, hw: o.hw, hd: o.hd, y: k.land(o.x, o.z), look, lines });
const frame = (a, b, c, d, w = 0.1) => [[a, b, c, b, w], [c, b, c, d, w], [c, d, a, d, w], [a, d, a, b, w]]; // four lines round a field

/* ---------- The pier ---------- */
export function pier(k) {
  const { jetty: j, spot, slabs, props, land, wall } = k; if (!j) return;
  slabs.push({ ...spot(j, 0, FOOT / 2), turn: j.turn, hw: 4.4, hd: FOOT / 2, y: land(j.x, j.z), look: 'deck', lines: [] });
  const at = (t) => pierFloor(j, spot(j, 0, -t).x, spot(j, 0, -t).z) ?? j.deck, n = round(j.long / 9), step = j.long / n;
  for (let i = 0; i < n; i++) { const p = spot(j, 0, -(i + 0.5) * step), y = at(i * step + 0.01), end = at((i + 1) * step - 0.01); props.push({ kind: 'pier', x: p.x, z: p.z, y, turn: j.turn, hw: j.hw, hd: step / 2, up: end - y, look: i, foot: min(-1, land(p.x, p.z)) - 1 - y }); }
  const head = spot(j, 0, -j.long - HEAD / 2); props.push({ kind: 'pierhead', x: head.x, z: head.z, y: j.deck, turn: j.turn, hw: 11, hd: HEAD / 2, look: 0, foot: land(head.x, head.z) - 1 - j.deck });
  k.box({ ...spot(j, 0, -j.long - 13), turn: j.turn, hw: 4, hd: 4 }, j.deck - 0.4, j.deck + 5);
  const rail = (u0, t0, u1, t1) => { const m = max(1, ceil(hypot(u1 - u0, t1 - t0) / 18)); for (let i = 0; i < m; i++) { const a = spot(j, mix(u0, u1, i / m), -mix(t0, t1, i / m)), b = spot(j, mix(u0, u1, (i + 1) / m), -mix(t0, t1, (i + 1) / m)), y = at(mix(t0, t1, i / m)); wall([a.x, a.z], [b.x, b.z], 0.12, y - 0.3, y + 1.2); } }, L = j.long, w = j.hw - 0.15;
  for (const s of [-1, 1]) { rail(s * w, 4, s * w, L); rail(s * w, L, s * 10.8, L); rail(s * 10.8, L, s * 10.8, L + HEAD - 0.2); } rail(-10.8, L + HEAD - 0.2, 10.8, L + HEAD - 0.2);
}

/* ---------- The beach and its promenade ---------- */
const WATERSIDE = ['beds', 'volley', 'beds', 'tower', 'beds', 'cats', 'beds', 'volley'], PROMENADE = ['palms', 'kiosk', 'palms', 'rack', 'flag', 'palms', 'tiki', 'shower', 'palms', 'flag', 'kiosk', 'palms', 'rack'];
export function beachLife(k) {
  const { edges, nodes, beside, toRoad, spot, land, fromSea, slabs, claim, borders, umbrellas, area } = k; let turn = 0, count = 0;
  const shore = (e, s, hand, far, from) => { for (let d = from; d < 170; d += 3) { const p = beside(e, s, d * hand); if (fromSea(p.x, p.z) <= far) return p; } return null; };
  const list = edges.filter((e) => e.kind === 'coast').sort((a, b) => a.x[0] - b.x[0]);
  for (const e of list) {
    const hand = seaSide(k, e, e.len / 2), a = nodes[e.a].r + 5, b = e.len - nodes[e.b].r - 5, n = floor((b - a) / 11), inner = INNER(middle(e)[0]), walk = [];
    // Wooden boards along the sand, with a low wall that opens to the beach again and again
    for (let i = 0; i < n; i++) {
      const s = a + ((b - a) * (i + 0.5)) / n, p = beside(e, s, (half(e) + 1 + 2.3) * hand), o = { x: p.x, z: p.z, turn: toRoad(p, hand), hw: (b - a) / n / 2 + 0.04, hd: 2.3 };
      if ([-1, 0, 1].some((u) => [-1, 1].some((v) => { const q = spot(o, u * o.hw, v * o.hd), r = k.road(q.x, q.z, 1); return (r && r.d < r.edge.walk + 0.4) || k.onPad(q.x, q.z, 0.3) || k.room(q.x, q.z) < 0.3 || land(q.x, q.z) < 1.8; }))) continue;
      slabs.push({ ...o, y: land(o.x, o.z), look: 'deck', lines: [], rise: 0.012 * (i % 2) }); walk.push(o);
      if (i % 4 === 3 || inner) continue; const c = spot(o, -o.hw, -o.hd - 0.5), d = spot(o, o.hw, -o.hd - 0.5); if (k.room(c.x, c.z) < 0.4 || k.room(d.x, d.z) < 0.4 || k.onPad(c.x, c.z, 0.3) || k.onPad(d.x, d.z, 0.3)) continue;
      o.wall = [[c.x, land(c.x, c.z), c.z], [d.x, land(d.x, d.z), d.z]];
    }
    for (const o of walk) { claim(o); if (o.wall) { borders.push({ kind: 'lowwall', points: o.wall, tint: 0.9 }); const [p, q] = o.wall; k.wall([p[0], p[2]], [q[0], q[2]], 0.2, min(p[1], q[1]) - 1, max(p[1], q[1]) + 0.7).border = true; } }
    // One thing after the other on the sand
    for (const [row, step] of [[PROMENADE, 18], [WATERSIDE, 26]]) for (let s = a + 12; s < b - 8; s += inner ? 46 : step) {
      const kind = row[turn++ % row.length], close = (d) => beside(e, s, (half(e) + 6.6 + d) * hand), face = toRoad(beside(e, s, 1), hand), sea = face + PI; let p, o = null;
      if (kind === 'palms') { if (!inner) for (const [u, d] of [[-3, 2], [2.5, 6], [6, 1.5]]) { const q = beside(e, s + u, (half(e) + 7 + d) * hand); if (land(q.x, q.z) > 1.5 && k.room(q.x, q.z) > 1.6 && !k.onPad(q.x, q.z, 0.8)) k.plant(2, q.x, q.z, 0.85 + 0.4 * hash(q.x, q.z)); } continue; }
      if (kind === 'beds') { p = shore(e, s, hand, 30 + 16 * hash(s, e.id), 26); if (p && area(p.x, p.z) === 'beach' && land(p.x, p.z) > 0.7) for (const line of [0, 6]) { o = put(k, 'beds', spot({ ...p, turn: sea }, 0, -line), sea, 6.6, 1.3, 0, { free: 0.6 }); if (o) { claim(o); for (const u of [-4.4, 0, 4.4]) { const q = spot(o, u, 0); umbrellas.push({ x: q.x, z: q.z, y: land(q.x, q.z), turn: sea, look: turn % 5 }); } } } }
      else if (kind === 'volley') { p = shore(e, s, hand, 66, 30); if (p && (o = put(k, 'volley', p, face + PI / 2, 4.6, 8, 0, { free: 0.8 }))) for (const u of [-4.7, 4.7]) { const q = spot(o, u, 0); k.block({ x: q.x, z: q.z, r: 0.1, y0: o.y - 1, y1: o.y + 2.6 }, 2); } }
      else if (kind === 'tower') { p = shore(e, s, hand, 38, 26); if (p) o = put(k, 'tower', p, sea, 1.7, 1.7, 5, { free: 1.4 }); }
      else if (kind === 'cats') { p = shore(e, s, hand, 17, 26); if (p && land(p.x, p.z) > 0.35) o = put(k, 'cats', p, sea, 4.6, 2, 0.9, { free: 1 }); }
      else if (kind === 'kiosk') { if (!inner) o = put(k, 'kiosk', close(2.4), face, 1.7, 1.3, 2.8, { free: 0.9 }); }
      else if (kind === 'tiki') { if (!inner) o = put(k, 'tiki', close(6), face, 2.6, 2.6, 3, { free: 1.2 }); }
      else if (kind === 'rack') o = put(k, 'rack', close(1.6), face, 2, 0.4, 2.2, { free: 0.6 });
      else if (kind === 'shower') o = put(k, 'shower', close(1.4), face, 0.7, 0.7, 2.4, { free: 0.6 });
      else o = put(k, 'flag', close(2), face, 0.25, 0.25, 8, { free: 0.6 });
      if (o) { count++; if (kind !== 'beds') claim(o); }
    }
  }
  // Tables under parasols in front of hotels and shops
  for (const b of k.buildings) if (b.edge >= 0 && edges[b.edge].kind === 'coast' && !INNER(b.x) && b.w > 13) for (const s of b.kind === 'hotel' ? [-1, 1] : [1]) put(k, 'terrace', spot(b, s * b.w * 0.27, b.hd + 1.75), b.turn, 3, 1, 1, { free: 0.25 });
  return count;
}

/* ---------- Sports grounds, parks, car dealers and workshops ---------- */
const MAKE = {
  pitch(k, o) {
    const w = o.hw - 2.2, d = o.hd - 2, ring = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * 2 * PI, b = ((i + 1) / 12) * 2 * PI; return [4.5 * Math.cos(a), 4.5 * Math.sin(a), 4.5 * Math.cos(b), 4.5 * Math.sin(b), 0.12]; });
    lay(k, o, 'pitch', [...frame(-w, -d, w, d, 0.12), [0, -d, 0, d, 0.12], ...ring, ...[-1, 1].flatMap((s) => [[s * w, -6, s * (w - 7), -6, 0.12], [s * (w - 7), -6, s * (w - 7), 6, 0.12], [s * (w - 7), 6, s * w, 6, 0.12]])]);
    for (const s of [-1, 1]) put(k, 'goal', k.spot(o, s * (w + 0.8), 0), o.turn - (s * PI) / 2, 2.6, 0.7, 2, { free: 0.3 });
    put(k, 'stand', k.spot(o, 0, -o.hd + 1), o.turn, 6, 0.9, 1.4, { free: 0.2 }); for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.stand(k.lamps, k.spot(o, u * o.hw * 0.62, v * (o.hd - 0.4)), o.turn + (v > 0 ? PI : 0), 0.12, 8, { edge: -1 });
    for (const [a, b] of [[[-o.hw, o.hd], [o.hw, o.hd]], [[-o.hw, -o.hd], [-o.hw, o.hd]], [[o.hw, -o.hd], [o.hw, o.hd]]]) border(k, o, 'mesh', a, b, { high: 2.6, holes: [[0, o.hd, 3]] });
  },
  court(k, o) {
    const w = o.hw - 1.6, d = o.hd - 1.5; lay(k, o, 'court', [...frame(-w, -d, w, d), [0, -d, 0, d, 0.1], ...[-1, 1].flatMap((s) => [[s * w, -2.4, s * (w - 5.6), -2.4, 0.1], [s * (w - 5.6), -2.4, s * (w - 5.6), 2.4, 0.1], [s * (w - 5.6), 2.4, s * w, 2.4, 0.1]])]);
    for (const s of [-1, 1]) put(k, 'hoop', k.spot(o, s * (w + 0.5), 0), o.turn - (s * PI) / 2, 0.9, 0.3, 3, { free: 0.3 });
    border(k, o, 'mesh', [-o.hw, -o.hd], [o.hw, -o.hd], { high: 3 }); for (const s of [-1, 1]) border(k, o, 'mesh', [s * o.hw, -o.hd], [s * o.hw, o.hd], { high: 3 }); border(k, o, 'mesh', [-o.hw, o.hd], [o.hw, o.hd], { high: 3, holes: [[0, o.hd, 3]] });
    for (const s of [-1, 1]) k.stand(k.lamps, k.spot(o, 0, s * (o.hd - 0.5)), o.turn + (s > 0 ? PI : 0), 0.12, 8, { edge: -1 });
  },
  play(k, o) {
    lay(k, o, 'lawn'); k.slabs.push({ ...o, hw: o.hw - 2.5, hd: o.hd - 2.5, y: k.land(o.x, o.z), look: 'sand', lines: [], rise: 0.03 });
    put(k, 'swing', k.spot(o, -4.4, -1.5), o.turn, 2.2, 0.8, 2, { free: 0.3 }); put(k, 'slide', k.spot(o, 4, -1), o.turn, 1, 2.4, 2, { free: 0.3 }); put(k, 'carousel', k.spot(o, 0, 3.4), o.turn, 1.3, 1.3, 0.9, { free: 0.3 });
    for (const s of [-1, 1]) { k.stand(k.benches, k.spot(o, s * 7, o.hd - 1.6), o.turn + PI, 0.55, 1); border(k, o, 'hedge', [s * o.hw, -o.hd], [s * o.hw, o.hd], { thick: 0.35 }); } border(k, o, 'hedge', [-o.hw, -o.hd], [o.hw, -o.hd], { thick: 0.35 });
    border(k, o, 'boards', [-o.hw, o.hd], [o.hw, o.hd], { thick: 0.1, holes: [[0, o.hd, 1.9]] }); trees(k, o, 5);
  },
  park(k, o) {
    lay(k, o, 'lawn'); const path = (hw, hd) => k.slabs.push({ ...o, hw, hd, y: k.land(o.x, o.z), look: 'path', lines: [], rise: 0.03 }); path(o.hw, 1.2); path(1.2, o.hd); put(k, 'fountain', k.spot(o, 0, 0), o.turn, 2.2, 2.2, 1, { free: 0.3 });
    for (const s of [-1, 1]) { k.stand(k.benches, k.spot(o, s * 6, s * 2), o.turn + (s > 0 ? PI : 0), 0.55, 1); k.stand(k.lamps, k.spot(o, s * 3.4, s * 1.9), o.turn + PI / 2, 0.12, 8, { edge: -1 }); for (const v of [-1, 1]) put(k, 'planter', k.spot(o, s * 4.6, v * 4.2), o.turn, 1.5, 0.5, 0.9, { free: 0.4 }); }
    k.stand(k.bins, k.spot(o, 1.9, -3.2), o.turn, 0.27, 1.1); for (const s of [-1, 1]) border(k, o, 'hedge', [s * o.hw, -o.hd], [s * o.hw, o.hd], { thick: 0.35, holes: [[s * o.hw, 0, 1.9]] }); border(k, o, 'lowwall', [-o.hw, o.hd], [o.hw, o.hd], { thick: 0.2, high: 0.7, holes: [[0, o.hd, 1.9]] }); trees(k, o, 9);
  },
  dealer(k, o) { // new cars in rows, flags, and a hall of glass
    const n = floor((2 * o.hw - 3) / 3.1), u0 = -n * 1.55, lines = []; for (let i = 0; i <= n; i++) { const u = u0 + i * 3.1; if (abs(u) > 3.6) lines.push([u, o.hd - 1, u, o.hd - 6.2, 0.1]); }
    lay(k, o, 'tar', lines); gate(k, o, 'tar'); put(k, 'salon', k.spot(o, 0, -o.hd + 3.6), o.turn, 7, 2.8, 4.5, { free: 0.2 });
    for (let i = 0; i < n; i++) { const u = u0 + (i + 0.5) * 3.1; if (abs(u) < 5) continue; const p = k.spot(o, u, o.hd - 3.6); k.park(p.x, p.z, k.land(p.x, p.z) + 0.05, o.turn + PI + 0.25); }
    for (const s of [-1, 1]) { const p = k.spot(o, s * (o.hw - 4), -o.hd + 3.6); k.park(p.x, p.z, k.land(p.x, p.z) + 0.05, o.turn + PI); put(k, 'bunting', k.spot(o, s * (o.hw / 2 + 2.4), o.hd - 0.35), o.turn, o.hw / 2 - 2.6, 0.12, 0, { free: 0.15 }); for (const u of [5, o.hw - 0.4]) { const q = k.spot(o, s * u, o.hd - 0.35); k.block({ x: q.x, z: q.z, r: 0.08, y0: -9, y1: k.land(q.x, q.z) + 5 }, 2); } }
    for (const s of [-1, 1]) border(k, o, 'lowwall', [s * o.hw, -o.hd], [s * o.hw, o.hd], { thick: 0.2, high: 0.7 }); border(k, o, 'hedge', [-o.hw, -o.hd], [o.hw, -o.hd], { thick: 0.35 });
  },
  works(k, o) { // a workshop with a yard
    lay(k, o, 'yard', [[-o.hw + 0.5, o.hd - 0.5, -5, o.hd - 0.5, 0.14], [5, o.hd - 0.5, o.hw - 0.5, o.hd - 0.5, 0.14]]); gate(k, o, 'yard'); put(k, 'works', k.spot(o, -3, -o.hd + 5), o.turn, 9, 4.4, 5.5, { free: 0.2 });
    put(k, 'tyres', k.spot(o, o.hw - 3.2, -o.hd + 2.4), o.turn, 1.8, 1, 1.4, { free: 0.2 }); put(k, 'pallets', k.spot(o, o.hw - 3, -o.hd + 6.4), o.turn, 1.3, 1.1, 1.5, { free: 0.2 });
    for (const u of [-o.hw + 3, -o.hw + 7, o.hw - 3]) { const p = k.spot(o, u, o.hd - 4.2); if (hash(p.x, p.z) < 0.8) k.park(p.x, p.z, k.land(p.x, p.z) + 0.05, o.turn + PI, ['van', 'pickup', 'hatch', 'sedan']); }
    border(k, o, 'mesh', [-o.hw, -o.hd], [o.hw, -o.hd], { high: 2 }); for (const s of [-1, 1]) border(k, o, 'mesh', [s * o.hw, -o.hd], [s * o.hw, o.hd], { high: 2 });
  },
};
const gate = (k, o, look) => { const way = strip(k, o, 0, o.hd, 2.8, look, 26); if (way) open(k, way, 0.8); };
function trees(k, o, n) { for (let i = 0; i < n; i++) { const u = (hash(o.x + i, o.z) * 2 - 1) * (o.hw - 2), v = (hash(o.z, o.x + i) * 2 - 1) * (o.hd - 2), p = k.spot(o, u, v); if (abs(u) > 2.6 && abs(v) > 2.6 && k.room(p.x, p.z) > 1.4) k.plant(i % 4 === 3 ? 2 : 0, p.x, p.z, 0.7 + 0.35 * hash(i, o.x)); } }

/* ---------- Fields, farms, rocks and viewpoints ---------- */
export function countryside(k) {
  const { edges, spot, land, fromSea, beside, toRoad, claim, plant, stand } = k;
  // The plots were claimed before the houses came. While one is filled it does not stand in its own way
  for (const o of k.grounds) { const c = { x: o.x, z: o.z, turn: o.turn, hw: o.hw, hd: o.hd }; o.hw = o.hd = -1e3; MAKE[o.kind](k, c); o.hw = c.hw; o.hd = c.hd; }
  for (const o of k.seats) {
    k.slabs.push({ x: o.x, z: o.z, turn: o.turn, hw: o.hw, hd: o.hd, y: o.y, look: 'tar', lines: [-9, -6, -3, 0, 3, 6, 9].map((u) => [u, -o.hd + 1.4, u, -o.hd + 6.4, 0.1]) });
    const post = (kind, u, v, hw, hd, high, turn = 0) => { const p = { ...spot(o, u, v), y: o.y, turn: o.turn + turn, hw, hd, kind, look: 0 }; k.props.push(p); k.box(p, o.y - 1, o.y + high); };
    for (const u of [-10.6, 10.6]) post('scope', u, -o.hd + 0.6, 0.25, 0.25, 1.4, PI); post('panel', -11.6, 0, 0.9, 0.12, 2, PI / 2); post('flag', 12.3, -o.hd + 0.7, 0.2, 0.2, 8);
    for (const u of [-7.5, 1.5]) if (hash(o.x, u) < 0.75) { const p = spot(o, u, -o.hd + 4); k.park(p.x, p.z, o.y + 0.05, o.turn); }
    const e = 1.4; for (const [a, b] of [[[-o.hw - e, -o.hd - e], [o.hw + e, -o.hd - e]], [[-o.hw - e, -o.hd - e], [-o.hw - e, o.hd - 4]], [[o.hw + e, -o.hd - e], [o.hw + e, o.hd - 4]]]) border(k, o, 'lowwall', a, b, { thick: 0.2, high: 0.9 });
  }
  // Fields beside the country roads and the highway
  let fields = 0, groves = 0, barns = 0; const SIZES = [[32, 21], [23, 15], [15, 11]], CROPS = ['vines', 'wheat', 'grove', 'lavender', 'vines', 'bales', 'wheat', 'grove'];
  for (const e of edges) if (e.kind === 'country' || e.kind === 'highway' || (e.kind === 'street' && e.area === 'homes')) for (const hand of [-1, 1]) for (let s = 45; s < e.len - 40 && fields < 120; s += 26) {
    if (e.kind !== 'highway' && e.bridge.some(([a, b]) => s > a - 10 && s < b + 10)) continue; // from the high parts of the highway one looks down on them
    for (const [hw, hd] of SIZES) {
      const back = e.kind === 'highway' ? 11 : e.kind === 'street' ? 34 : 8, p = beside(e, s, (half(e) + back + 9 * hash(s, e.id) + hd) * hand), o = { x: p.x, z: p.z, turn: toRoad(p, hand), hw, hd }; if (k.area(o.x, o.z) === 'downtown' || k.area(o.x, o.z) === 'harbour' || fromSea(o.x, o.z) < 60 || land(o.x, o.z) > 70 || !fits(k, o, { gap: 1.2, side: 3, flat: e.kind === 'country' ? 2.4 : 1.5, steep: e.kind === 'country' ? 0.32 : 0.21 }) || (o.x > 480 && o.x < 900 && o.z > 560)) continue;
      let crop = CROPS[floor(hash(e.id * 7 + hand, round(s)) * 8)]; if (crop === 'grove' && ++groves > 11) crop = 'vines'; fields++; claim(o);
      if (crop === 'grove') { for (let u = -hw + 3; u <= hw - 2; u += 5.6) for (let v = -hd + 3; v <= hd - 2; v += 5.6) { const q = spot(o, u, v); plant(0, q.x, q.z, 0.5 + 0.08 * hash(q.x, q.z)); } }
      else if (crop === 'bales') { for (let i = 0; i < 7; i++) { const q = spot(o, (hash(i, o.x) * 2 - 1) * (hw - 3), (hash(o.z, i) * 2 - 1) * (hd - 3)); put(k, 'bale', q, 6.3 * hash(i, o.z), 0.8, 0.75, 1.5, { free: 1.5, claimed: true }); } }
      else { // heights of the land under a grid over the field
        const nu = ceil((2 * hw) / 9), nv = crop === 'wheat' ? ceil((2 * hd) / 9) : floor((2 * hd) / (crop === 'vines' ? 3.9 : 3.3)), tops = [], mid = land(o.x, o.z);
        for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = spot(o, (i / nu - 0.5) * 2 * hw, (j / nv - 0.5) * 2 * hd); tops.push(land(q.x, q.z) - mid); }
        k.props.push({ kind: crop, ...o, y: mid, look: fields, nu, nv, tops });
        if (crop === 'vines') for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i += 2) { const m = min(nu, i + 2), a = spot(o, (i / nu - 0.5) * 2 * hw, (j / nv - 0.5) * 2 * hd), b = spot(o, (m / nu - 0.5) * 2 * hw, (j / nv - 0.5) * 2 * hd), h = [i, m].map((c) => mid + tops[j * (nu + 1) + c]); k.wall([a.x, a.z], [b.x, b.z], 0.2, min(...h) - 1, max(...h) + 1.4); }
      }
      // Now and then a barn and a wind pump at the edge of the field
      if (hw > 16 && barns < 12 && hash(o.x, o.z) < 0.45) for (const u of [-1, 1]) { const q = spot(o, u * (hw + 13), -hd * 0.2), b = k.build('barn', q.x, q.z, o.turn, 17, 12, 1, k.area(q.x, q.z), floor(hash(o.z, u) * 6)); if (!b) continue; b.edge = -1; barns++; put(k, 'pump', spot(o, u * (hw + 5), hd * 0.6), o.turn, 1, 1, 9, { free: 1 }); break; }
      s += hw * 2 - 14; break;
    }
  }
  // Rocks in groups beside the roads through the hills
  const rock = (x, z, size) => { const h = land(x, z), r = k.road(x, z, 2); if (h < 1.5 || (r && r.d < size + 1.8) || k.room(x, z) < size * 0.6 || k.onPad(x, z, 2)) return; const o = { x, z, y: h - 0.28 * size, turn: 6.28 * hash(x, z), size, r: 0.95 * size, kind: k.rocks.length % 2 }; k.rocks.push(o); k.block(o, 5); };
  for (const e of edges) if (e.kind === 'country' && (e.area === 'hills' || e.area === 'country')) for (let s = 30; s < e.len - 30; s += 34) for (const hand of [-1, 1]) {
    const luck = hash(e.id + hand * 0.3, s); if (luck > 0.55) continue; const d = half(e) + 6.5 + 20 * luck; for (let i = 0, n = 2 + floor(luck * 9); i < n; i++) { const p = beside(e, s + 7 * (hash(i, s) - 0.5), (d + 6 * hash(s, i)) * hand); rock(p.x, p.z, i ? 0.7 + 1.3 * hash(s + i, e.id) : 2.2 + 1.8 * hash(s, e.id)); }
  }
  // Small woods on the slopes beside the roads
  for (const e of edges) if (e.kind === 'country' && (e.area === 'hills' || e.area === 'country')) for (let s = 40; s < e.len - 40; s += 48) for (const hand of [-1, 1]) {
    const luck = hash(s * 0.7, e.id * 1.3 + hand); if (luck > 0.5) continue; const d = half(e) + 16 + 40 * luck, tall = hash(e.id, s) < 0.6 ? 1 : 0;
    for (let i = 0; i < 9; i++) { const p = beside(e, s + 26 * (hash(i, s + hand) - 0.5), (d + 20 * hash(s + hand, i * 3)) * hand); if (land(p.x, p.z) > 3 && k.clear(p.x, p.z) > 8 && k.room(p.x, p.z) > 2.2 && !k.onPad(p.x, p.z, 2)) plant(tall, p.x, p.z, 0.9 + 0.8 * hash(i, e.id + s)); }
  }
  // Bus stops on the country roads near home
  for (const e of edges) if (e.kind === 'country' && e.area === 'homes' && e.len > 160) for (const hand of [-1, 1]) for (let s = 45 + 30 * hash(e.id, hand); s < e.len - 40; s += 9) { const p = beside(e, s, (e.half + 1.9) * hand); if (!k.entrance(e, s, hand, 9) && stand(k.stops, p, toRoad(p, hand), 1.75, 2.6, { edge: e.id }, { box: true, hw: 1.6, hd: 0.6 })) break; }
}

/* ---------- Along the highway ---------- */
export function freeway(k) {
  const { edges, nodes, beside, land, area, borders, props, spot, billboards } = k, roads = edges.filter((e) => e.kind === 'highway');
  // Foot bridges, between two lamps. Each side has its own tower, one of them carries the way across
  let bridges = 0;
  for (const e of roads) if (e.area !== 'downtown') for (let s = 92.5; s < e.len - 60 && bridges < 5; s += 45) {
    if (k.aloft(e, s - 12) || k.aloft(e, s) || k.aloft(e, s + 12) || k.arches.some((a) => a.edge === e.id && abs(a.s - s) < 45)) continue;
    const mid = k.along(e, s), ends = [-1, 1].map((hand) => { const p = beside(e, s, (e.half + 4.6) * hand); return { x: p.x, z: p.z, turn: Math.atan2(p.tz * hand, -p.tx * hand), hw: 3.2, hd: 1.5 }; });
    if (ends.some((o) => abs(land(o.x, o.z) - mid.y) > 1.8 || [-1, 1].some((u) => [-1, 1].some((v) => { const q = spot(o, u * o.hw, v * o.hd), r = k.road(q.x, q.z, 2); return k.room(q.x, q.z) < 0.6 || (r && r.d < 1.2) || k.onPad(q.x, q.z, 1); })))) continue;
    ends.forEach((o, i) => { o.y = land(o.x, o.z); props.push({ ...o, kind: 'crossing', look: bridges, deck: mid.y + 6.4 - o.y, span: i ? 0 : 2 * (e.half + 4.6) }); k.box(o, o.y - 1, o.y + 8); }); bridges++; s += 500;
  }
  // Noise walls where people live beside the road, and bushes on the slopes
  for (const e of edges) if (!slow(e)) for (const hand of [-1, 1]) {
    let list = []; const close = () => { if (list.length > 4) { borders.push({ kind: 'noise', points: list, tint: hash(e.id, list.length) }); for (let i = 0; i < list.length - 1; i++) { const [a, b] = [list[i], list[i + 1]]; k.wall([a[0], a[2]], [b[0], b[2]], 0.15, min(a[1], b[1]) - 1, max(a[1], b[1]) + 3.2); } } list = []; };
    if (e.kind === 'highway') for (let s = 10; s < e.len - 8; s += 7) {
      const p = beside(e, s, (e.half + 2.3) * hand), y = land(p.x, p.z), r = k.road(p.x, p.z, 1), far = beside(e, s, (e.half + 40) * hand);
      if (k.aloft(e, s) || abs(y - p.y) > 1.6 || !r || r.d < 2 || k.room(p.x, p.z) < 0.6 || k.onPad(p.x, p.z, 1) || area(far.x, far.z) !== 'homes' || hash(floor(s / 95), e.id * hand) < 0.3) { close(); continue; }
      list.push([p.x, y - 0.05, p.z]);
    }
    close();
    for (let s = 8; s < e.len - 8; s += 8) { const luck = hash(s, e.id * hand + 0.5); if (luck > 0.36 || (e.kind === 'ramp' && e.area === 'downtown')) continue; for (let i = 0; i < 2; i++) { const p = beside(e, s + 3 * i, (e.half + 3.8 + 14 * hash(s, luck + i)) * hand); if (land(p.x, p.z) > p.y - 9) k.bush(p.x, p.z, 0.7 + 1.1 * hash(luck, s + i)); } }
  }
  // Tall signs of motels and diners, high enough to be seen from the bridges
  let last = null; for (const e of roads) for (let s = 40, i = e.id; s < e.len - 30; s += 20) {
    const hand = i % 2 ? 1 : -1, p = beside(e, s, (e.half + 11) * hand), y = land(p.x, p.z); if ((last && hypot(last.x - p.x, last.z - p.z) < 175) || y < 3 || y > p.y + 2 || area(p.x, p.z) === 'downtown') continue;
    const o = put(k, 'pylon', p, Math.atan2(-p.tx, -p.tz), 1.5, 0.4, 30, { free: 1.4, more: { look: i * 5 + hand + 1, tall: max(9, p.y - y + 6.5) } }); if (o) { last = p; i++; }
  }
  // More big pictures, turned to those who come along
  for (const e of [...roads, ...edges.filter((q) => q.kind === 'country' && q.area === 'homes')]) { let last = -200; for (let s = 40; s < e.len - 40; s += 15) {
    if (s - last < (e.kind === 'highway' ? 170 : 260) || billboards.length >= 30) continue;
    const way = hash(e.id, s) < 0.6 ? 1 : -1, w = 10 + 2 * floor(3 * hash(s, e.id));
    for (const off of [8, 13, 19, 26]) {
      const p = beside(e, s, (half(e) + off) * way), turn = Math.atan2(-p.tx * way, -p.tz * way) - 0.3 * way, y = land(p.x, p.z), ends = [-0.5, -0.25, 0, 0.25, 0.5].map((t) => ({ x: p.x + Math.cos(turn) * w * t, z: p.z - Math.sin(turn) * w * t }));
      if (y < p.y - 5 || y < 2.5 || ends.some((q) => { const r = k.road(q.x, q.z, 2); return k.room(q.x, q.z) < 1.5 || (r && r.d < r.edge.walk + 1) || k.onPad(q.x, q.z, 2); }) || billboards.some((b) => hypot(b.x - p.x, b.z - p.z) < 120)) continue;
      const o = { x: p.x, z: p.z, y, turn, look: floor(hash(p.x, p.z) * 8), w, h: w * 0.5, r: w / 2 }; billboards.push(o); k.box({ ...o, hw: w / 2 - 1, hd: 0.35 }, y - 1, y + 5 + o.h); last = s; break;
    }
  } }
}

/* ---------- Letter boxes and hydrants ---------- */
export function kerbside(k) {
  const { edges, nodes, beside, toRoad, stand, props, slabs } = k;
  for (const q of slabs) if (q.look === 'drive' && q.edge !== undefined && k.edges[q.edge].area !== 'downtown' && k.area(q.x, q.z) !== 'downtown') { const e = edges[q.edge], p = beside(e, q.s + (q.hw + 0.95) * (hash(q.s, q.edge) < 0.5 ? 1 : -1), (half(e) + (e.walk ? 0.3 : 1.2)) * q.side); if (!k.entrance(e, k.road(p.x, p.z, 1)?.s ?? 0, q.side, 0.1)) k.area(p.x, p.z) !== 'downtown' && stand(props, p, toRoad(p, q.side), 0.16, 1.2, { kind: 'letterbox', look: floor(hash(p.z, p.x) * 6), hw: 0.14, hd: 0.14 }); }
  for (const e of edges) if (e.walk && (e.area === 'homes' || (e.kind === 'coast' && !INNER(middle(e)[0])))) for (let s = nodes[e.a].r + 18, i = e.id; s < e.len - nodes[e.b].r - 10; s += 95, i++) { const hand = i % 2 ? 1 : -1; if (k.entrance(e, s, hand, 2)) continue; const p = beside(e, s, (e.half + 0.45) * hand); stand(props, p, toRoad(p, hand), 0.18, 0.9, { kind: 'hydrant', look: 0, hw: 0.16, hd: 0.16 }); }
}
