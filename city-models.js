// Models of the city, made in code: buildings, traffic lights, billboards, poles, dividers, arches and neon.
// Everything stands on y = 0 with its front to +z. stations.js and home.js use the same tools.
//
// Every function gives { geometry, signs, neon }:
//   geometry: draw it with cityMaterial(surface material). One material for everything.
//   signs:    flat letters with uv in the shared picture signAtlas(), or null. Draw them with signMaterial().
//   neon:     [{ geometry, colour }], tubes with the same attributes as geometry, so cityMaterial draws them too.
//             joined(model) puts the neon into the geometry, for one draw call less.
// Attributes of geometry and neon: position, normal, color, surface, glow as in scenery-models.js, and
//   grid: windows drawn by the shader. x counts bays along the walls, y counts floors, z and w describe the window (see paneOf).
//   lamp: only in trafficLight(): 1 red, 2 yellow, 3 green, 0 everything else. Elsewhere 4 marks lamps that are
//         on by day too, and 5 walls and floors that lie in the light of lamps: grid.x is how bright at night, grid.y by day (glow at night, where grid holds a pattern).
//         6 marks neon: grid.x is its place in the rhythm, grid.y 0 steady, 1 flickers in some houses, 2 swells slowly.
import * as THREE from './vendor/three.min.js';
import { SURFACE as S } from './textures.js';
import { addLight, light, CITY_LOW, CITY_TALL } from './light.js';
import { FOUNDATION } from './world.js';
import { FUEL_STEPS, fuelLabel } from './places.js';
export const FLOOR = 3.2; // height of one floor above the ground floor
const { PI, sin, cos, min, max, round, floor, hypot, abs, ceil } = Math, TAU = PI * 2;
export const seeded = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const known = new Map();
const lin = (c) => { if (typeof c !== 'string') return c; let v = known.get(c); if (!v) { const k = new THREE.Color(c); known.set(c, v = [k.r, k.g, k.b]); } return v; };
export const shade = (c, k) => { const a = lin(c); return [min(1, a[0] * k), min(1, a[1] * k), min(1, a[2] * k)]; };
export const blend = (c, e, t) => { const a = lin(c), b = lin(e); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };

/* ---------- One picture for all letters ---------- */
export const ATLAS = 2048;
const BOARD_TEXT = [ // title, second line, background, letters, drawing
  ['ICE COLD LEMONADE', 'at the pier, all day', '#f6c93f', '#7a2b16', 'sun'], ['SUNSET DRIVE IN', 'two films every night', '#3b2a6b', '#ffd9a0', 'palm'],
  ['LEARN TO SURF', 'first lesson is free', '#1c8fae', '#ffffff', 'wave'], ['NIGHT MARKET', 'every Friday by the harbour', '#231f3a', '#ff8fb8', 'lamps'],
  ['SLOW DOWN', 'and enjoy the view', '#e9e2cf', '#22566b', 'hill'], ['FRESH ORANGES', 'from the hills', '#ef7f2d', '#fff6e2', 'fruit'],
  ['CITY RADIO 98.4', 'music for the road home', '#d8335f', '#ffffff', 'rays'], ['SEASIDE MUSEUM', 'boats, maps and storms', '#f3efe4', '#1d3d5c', 'boat'],
];
const SHOP_NAMES = ['BAKERY', 'CORNER CAFE', 'BOOKS', 'FLOWERS', 'SURF SHOP', 'PHARMACY', 'RECORDS', 'TACOS', 'ICE CREAM', 'LAUNDRY', 'BARBER', 'PIZZA', 'GROCERY', 'SHOES', 'CAMERAS', 'NOODLES'];
const SHOP_TONES = ['#b5594a', '#4b7f75', '#48608a', '#cf83a2', '#4d9dae', '#5b9a77', '#6a5a8c', '#d99a58', '#e3a7b8', '#739dc6', '#3c4046', '#a85046', '#7d985c', '#80624f', '#4a4e56', '#c06052'];
const HOTEL_NAMES = ['CORALLO', 'SEAGLASS', 'PALM COURT', 'TIDEWAY', 'BLUE HERON', 'DRIFTWOOD'];
const TOWER_NAMES = ['HARBOUR POINT', 'MERIDIAN BANK', 'NORTHLIGHT', 'BAYLINE'];
const ROUTES = [['DOWNTOWN', '2 km', 'up'], ['HARBOUR', 'next exit', 'right'], ['BEACH', '1 km', 'up'], ['HILLS', '5 km', 'up'], ['OLD TOWN', 'next exit', 'right'], ['COAST ROAD', '3 km', 'up']];
export const FUELS = ['REGULAR', 'PREMIUM', 'DIESEL'];
export const BRANDS = [
  { name: 'NAMIKA', main: '#12a5b5', second: '#f4f7f6', accent: '#ff8a5c', dark: '#0d3c4c', prices: ['164', '175', '143'] },
  { name: 'HOSHIMA', main: '#7a3fa0', second: '#fbf8f2', accent: '#ffcb3d', dark: '#33204a', prices: ['162', '173', '141'] },
  { name: 'MIDORA', main: '#58a93a', second: '#f7f9f3', accent: '#1f6fd0', dark: '#1f3b24', prices: ['166', '177', '144'] },
];
export const SIGNS = {}; // name: { x, y, w, h } in pixels from the top left
const TASKS = [];
{
  const put = (name, w, h, draw) => TASKS.push([name, draw, w, h]);
  const text = (g, t, w, h, colour, size, cy = 0.52, weight = 800, face = 'Trebuchet MS, Verdana, sans-serif') => { g.fillStyle = colour; g.font = `${weight} ${size}px ${face}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, w / 2, h * cy, w * 0.9); };
  BOARD_TEXT.forEach(([title, line, back, ink, what], i) => put('board' + i, 768, 256, (g, w, h) => {
    g.fillStyle = back; g.fillRect(0, 0, w, h);
    g.save(); g.translate(598, 128); drawing(g, what); g.restore();
    const words = title.split(' '), cut = ceil(words.length / 2); g.fillStyle = ink; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = '900 76px Trebuchet MS, Verdana, sans-serif';
    g.fillText(words.slice(0, cut).join(' '), 34, 66, 390); g.fillText(words.slice(cut).join(' '), 34, 142, 390); g.font = '600 34px Trebuchet MS, Verdana, sans-serif'; g.fillText(line, 36, 212, 390);
  }));

  SHOP_NAMES.forEach((t, i) => put('shop' + i, 448, 72, (g, w, h) => { g.fillStyle = SHOP_TONES[i]; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16); text(g, t, w, h, '#fff6e4', 50, 0.54, 800, i % 3 === 1 ? 'Georgia, serif' : undefined); }));
  HOTEL_NAMES.forEach((t, i) => put('hotel' + i, 512, 96, (g, w, h) => text(g, t, w, h, '#ffffff', 78, 0.55, 700, i % 2 ? 'Georgia, serif' : undefined)));
  HOTEL_NAMES.forEach((t, i) => put('blade' + i, 64, 384, (g, w, h) => { const s = (h - 12) / t.length; [...t].forEach((c, k) => { g.fillStyle = '#ffffff'; g.font = `800 ${min(50, s * 1.05)}px Trebuchet MS, Verdana, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c, w / 2, 6 + (k + 0.55) * s, w - 6); }); }));
  TOWER_NAMES.forEach((t, i) => put('tower' + i, 448, 48, (g, w, h) => text(g, t, w, h, '#ffffff', 42, 0.55, 700, 'Arial, sans-serif')));
  BRANDS.forEach((b, i) => {
    const mark = (g, cx, cy, r) => { // wave, star, leaf
      g.fillStyle = b.accent; g.strokeStyle = b.accent; g.lineWidth = r * 0.3; g.lineCap = 'round';
      if (i === 0) for (const k of [-0.45, 0.1, 0.65]) { g.beginPath(); for (let a = -1; a <= 1.01; a += 0.1) g.lineTo(cx + a * r, cy + k * r + sin(a * 5) * r * 0.2); g.stroke(); }
      else if (i === 1) { g.beginPath(); for (let a = 0; a < 8; a++) { const q = a % 2 ? r * 0.34 : r; g.lineTo(cx + sin((a * PI) / 4) * q, cy - cos((a * PI) / 4) * q); } g.fill(); }
      else for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx, cy + r); g.quadraticCurveTo(cx + s * r * 1.5, cy + r * 0.1, cx + s * r * 0.75, cy - r); g.quadraticCurveTo(cx + s * r * 0.05, cy - r * 0.3, cx, cy + r); g.fill(); }
    };
    put('brand' + i, 512, 112, (g, w, h) => { mark(g, 60, 56, 34); g.fillStyle = '#ffffff'; g.font = '900 76px Trebuchet MS, Verdana, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(b.name, 118, 60, 376); });
    put('logo' + i, 192, 192, (g, w, h) => { g.scale(0.75, 0.75); w = h = 256; g.fillStyle = b.main; g.fillRect(0, 0, w, h); mark(g, 128, 106, 62); text(g, b.name, w, h, '#ffffff', 50, 0.83, 900); });
  });
  for (const c of '0123456789') put('digit' + c, 64, 96, (g, w, h) => { // seven bars, like a price sign made of lamps
    g.fillStyle = '#0a0d10'; g.fillRect(0, 0, w, h); const on = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }[c];
    const bar = { a: [16, 8, 32, 9], b: [47, 15, 9, 31], c: [47, 50, 9, 31], d: [16, 79, 32, 9], e: [8, 50, 9, 31], f: [8, 15, 9, 31], g: [16, 43, 32, 9] };
    for (const k in bar) { g.fillStyle = on.includes(k) ? '#ffffff' : '#15191d'; g.fillRect(...bar[k]); }
  });
  FUELS.forEach((t, i) => put('fuel' + i, 192, 48, (g, w, h) => text(g, t, w, h, '#ffffff', 36, 0.55)));
  for (const [k, t] of [['in', 'IN'], ['out', 'OUT'], ['open', 'OPEN'], ['wash', 'CAR WASH']]) put(k, 256, 80, (g, w, h) => text(g, t, w, h, '#ffffff', k === 'wash' ? 46 : 74, 0.55, 900));
  ROUTES.forEach(([t, l, way], i) => put('route' + i, 512, 176, (g, w, h) => {
    g.fillStyle = '#17664a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f4f5ef'; g.lineWidth = 7; g.strokeRect(9, 9, w - 18, h - 18);
    g.fillStyle = '#f4f5ef'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = '700 66px Arial, sans-serif'; g.fillText(t, 36, 64, 340); g.font = '600 42px Arial, sans-serif'; g.fillText(l, 38, 126, 330);
    g.save(); g.translate(436, 92); if (way === 'right') g.rotate(PI / 4); g.fillRect(-9, -18, 18, 64); g.beginPath(); g.moveTo(-36, -10); g.lineTo(0, -58); g.lineTo(36, -10); g.fill(); g.restore();
  }));
  // For the signs to the next petrol station: a pump, and the distances
  put('fuelmark', 128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(26, 14, 52, 96); g.fillRect(18, 106, 68, 10); g.fillStyle = '#1f55a4'; g.fillRect(35, 25, 34, 26);
    g.strokeStyle = '#ffffff'; g.lineWidth = 8; g.lineJoin = 'round'; g.beginPath(); g.moveTo(78, 62); g.lineTo(92, 62); g.lineTo(92, 92); g.quadraticCurveTo(100, 104, 107, 92); g.lineTo(107, 44); g.lineTo(90, 26); g.stroke();
  });
  for (const m of FUEL_STEPS) put('far ' + fuelLabel(m), 192, 64, (g, w, h) => text(g, fuelLabel(m), w, h, '#ffffff', 58, 0.55, 800, 'Arial, sans-serif'));
  put('poster0', 192, 192, (g, w, h) => { g.scale(0.75, 0.75); w = h = 256; g.fillStyle = '#f3e7cd'; g.fillRect(0, 0, w, h); g.fillStyle = '#e0563b'; g.beginPath(); g.arc(128, 116, 66, 0, TAU); g.fill(); g.fillStyle = '#1d4a5e'; for (let k = 0; k < 4; k++) g.fillRect(0, 130 + k * 18, w, 8); text(g, 'COAST ROAD', w, h, '#1d4a5e', 32, 0.89); });
  put('poster1', 192, 192, (g, w, h) => { g.scale(0.75, 0.75); w = h = 256; g.fillStyle = '#16202c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#49c5c9'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(24, 142); g.quadraticCurveTo(52, 112, 92, 108); g.quadraticCurveTo(122, 72, 168, 84); g.quadraticCurveTo(202, 104, 234, 116); g.lineTo(236, 142); g.lineTo(24, 142); g.stroke(); for (const x of [74, 190]) { g.beginPath(); g.arc(x, 144, 20, 0, TAU); g.stroke(); } text(g, 'DRIVE MORE', w, h, '#f6efe0', 32, 0.85); });
  // Every picture goes to the lowest free place, the widest first
  const top = new Array(ATLAS / 64).fill(0);
  for (const [name, , w, h] of [...TASKS].sort((a, b) => b[2] - a[2] || b[3] - a[3])) {
    const n = w / 64; let at = 0, best = ATLAS, cost = Infinity; for (let i = 0; i + n <= top.length; i++) { const y = max(...top.slice(i, i + n)), lost = top.slice(i, i + n).reduce((s, t) => s + y - t, 0), k = y + h + lost * 0.4; if (k < cost && y + h <= ATLAS) { cost = k; best = y; at = i; } }
    if (best + h > ATLAS) throw new Error('signAtlas is full'); SIGNS[name] = { x: at * 64, y: best, w, h }; top.fill(best + h, at, at + n);
  }
}
function drawing(g, what) { // in a box of 330 by 230 round the middle
  const ball = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  const palm = (x, y, k, c) => { g.strokeStyle = g.fillStyle = c; g.lineWidth = 9 * k; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 6 * k, y - 60 * k, x + 24 * k, y - 118 * k); g.stroke(); g.lineWidth = 7 * k; for (const [dx, dy] of [[-62, 6], [-46, -30], [-6, -46], [44, -30], [62, 8]]) { g.beginPath(); g.moveTo(x + 24 * k, y - 118 * k); g.quadraticCurveTo(x + (24 + dx * 0.6) * k, y - (118 - dy + 26) * k, x + (24 + dx) * k, y - (118 - dy - 18) * k); g.stroke(); } };
  if (what === 'sun') { ball(0, 0, 92, '#ffe9a3'); ball(0, 0, 72, '#ffd049'); g.strokeStyle = '#fff6da'; g.lineWidth = 7; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(cos(k * 1.047) * 72, sin(k * 1.047) * 72); g.stroke(); } }
  if (what === 'palm') { ball(20, 20, 84, '#ff7a59'); ball(20, 34, 66, '#ffb15c'); palm(-70, 118, 1.5, '#1a1238'); palm(80, 120, 1.1, '#1a1238'); }
  if (what === 'wave') { ball(70, -40, 44, '#ffe08a'); for (let k = 0; k < 4; k++) { g.fillStyle = ['#7fd6e0', '#3fb3c8', '#1a7f9c', '#0f5b78'][k]; g.beginPath(); g.moveTo(-190, 130); for (let x = -190; x <= 190; x += 8) g.lineTo(x, -10 + k * 30 + sin(x * 0.035 + k * 1.4) * 17); g.lineTo(190, 130); g.fill(); } }
  if (what === 'lamps') { g.strokeStyle = '#c9b8e8'; g.lineWidth = 4; for (const y of [-70, 0]) { g.beginPath(); g.moveTo(-170, y - 20); g.quadraticCurveTo(0, y + 60, 170, y - 20); g.stroke(); for (let k = -3; k <= 3; k++) ball(k * 48, y + 32 - k * k * 5, 19, ['#ff6b6b', '#ffd166', '#5fe0c0'][(k + 6) % 3]); } }
  if (what === 'hill') { ball(-40, -30, 50, '#f3a65a'); g.fillStyle = '#7fae8a'; g.beginPath(); g.moveTo(-190, 130); g.quadraticCurveTo(-60, -40, 60, 60); g.quadraticCurveTo(130, 0, 190, 40); g.lineTo(190, 130); g.fill(); g.fillStyle = '#2f7d95'; g.fillRect(-190, 92, 380, 40); g.strokeStyle = '#f7f2e4'; g.lineWidth = 12; g.beginPath(); g.moveTo(-60, 130); g.quadraticCurveTo(60, 90, 10, 50); g.stroke(); }
  if (what === 'fruit') for (const [x, y] of [[-70, 30], [20, 48], [-20, -36], [90, -10]]) { ball(x, y, 56, '#ffb347'); ball(x - 14, y - 16, 14, '#ffe0a6'); g.fillStyle = '#3e7f3a'; g.beginPath(); g.ellipse(x + 20, y - 54, 26, 11, -0.5, 0, TAU); g.fill(); }
  if (what === 'rays') { for (let k = 0; k < 4; k++) { g.strokeStyle = ['#ffd166', '#ffffff', '#ffd166', '#ffffff'][k]; g.lineWidth = 12; g.beginPath(); g.arc(-60, 70, 40 + k * 38, -1.45, 0.1); g.stroke(); } ball(-60, 70, 22, '#ffffff'); }
  if (what === 'boat') { g.fillStyle = '#c94f3d'; g.beginPath(); g.moveTo(-110, 40); g.lineTo(110, 40); g.lineTo(74, 88); g.lineTo(-84, 88); g.fill(); g.fillStyle = '#1d3d5c'; g.fillRect(-5, -100, 8, 140); g.fillStyle = '#e9c98a'; g.beginPath(); g.moveTo(10, -96); g.lineTo(98, 26); g.lineTo(10, 26); g.fill(); g.fillStyle = '#7fb4c9'; g.beginPath(); g.moveTo(-12, -70); g.lineTo(-84, 26); g.lineTo(-12, 26); g.fill(); g.fillStyle = '#2f7d95'; g.fillRect(-170, 96, 340, 14); }
}
let atlas = null;
// The picture with all letters, painted once. null where there is no page, as in Node.
export function signAtlas() {
  if (atlas || typeof document === 'undefined') return atlas;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = ATLAS; const g = canvas.getContext('2d');
  for (const [name, draw] of TASKS) { const r = SIGNS[name]; g.save(); g.translate(r.x, r.y); g.beginPath(); g.rect(1, 1, r.w - 2, r.h - 2); g.clip(); draw(g, r.w, r.h); g.restore(); }
  atlas = new THREE.CanvasTexture(canvas); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4;
  return atlas;
}

/* ---------- Materials ---------- */
const GLASS = [ // colour of the panes, below and above, by kind
  ['#2e3a41', '#76888f'], ['#26343d', '#5f7a88'], ['#38617a', '#7aa3b8'], ['#416b6a', '#86aea8'], ['#54473a', '#94836a'], ['#2c3438', '#56666c'], ['#36454c', '#83959d'], ['#30383b', '#5a686c'],
];
export const KIND = { home: 0, office: 1, blue: 2, green: 3, bronze: 4, shop: 5, hotel: 6, lobby: 7, slats: 10, sheet: 11, boards: 12 };
// The two numbers that describe a window: width (part of a bay), bottom and top (parts of a floor), kind. whole: the glass is geometry and lies behind real walls
const paneOf = (wide, low, high, kind, whole = false) => [(whole ? -1 : 1) * (round(wide * 100) + min(0.99, low)), round((high - low) * 100) + kind / 20 + 0.025];
const glsl = (c) => `vec3( ${lin(c).map((v) => v.toFixed(4)).join(', ')} )`;
const PANE_HEAD = `
varying vec2 vGrid; flat varying vec4 vPane; // z: the house, w: lamp
float cityHash( vec2 p, float s ) { vec3 q = fract( vec3( p, s ) * vec3( 0.1031, 0.1137, 0.0973 ) + 0.013 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
`;
const PANE = `
vec3 cityShine = vec3( 0.0 ); float cityPane = 0.0; vec2 cityPx = fwidth( vGrid );
if ( vPane.x != 0.0 ) {
  const vec3 GLOW[ 8 ] = vec3[ 8 ]( ${GLASS.map((g) => glsl(g[0])).join(', ')} ); const vec3 GHIGH[ 8 ] = vec3[ 8 ]( ${GLASS.map((g) => glsl(g[1])).join(', ')} );
  float kindOf = floor( fract( vPane.y ) * 20.0 );
  if ( kindOf > 9.5 ) { // sheets and boards: x and y are metres here
    bool up = kindOf < 11.5 && kindOf > 10.5; float p = up ? vGrid.x * 3.2 : vGrid.y * ( kindOf > 11.5 ? 5.0 : 7.0 ), w = up ? cityPx.x * 3.2 : cityPx.y * 7.0, f = fract( p );
    float line = up ? 0.86 + 0.2 * sin( p * 6.2832 ) : 1.0 - 0.42 * smoothstep( 0.16, 0.02, f ) + 0.06 * f;
    diffuseColor.rgb *= mix( line, 0.93, smoothstep( 0.25, 0.7, w ) );
  } else {
    vec2 cell = floor( vGrid ), q = fract( vGrid ), size = vec2( floor( abs( vPane.x ) ), floor( vPane.y ) ) * 0.01, low = vec2( 0.5 - 0.5 * size.x, fract( abs( vPane.x ) ) );
    vec2 at = ( q - low ) / size, a = max( cityPx / size, 1e-4 ), cover = clamp( min( at, 1.0 - at ) / a + 0.5, 0.0, 1.0 );
    float tiny = smoothstep( 0.3, 0.9, max( cityPx.x, cityPx.y ) ), near_ = 1.0 - smoothstep( 0.02, 0.09, max( cityPx.x, cityPx.y ) );
    cityPane = vPane.x < 0.0 ? 1.0 : mix( cover.x * cover.y, size.x * size.y, tiny );
    if ( cityPane > 0.0 ) { // the wall between the windows is done here
    int k = int( kindOf ); bool living = k == 0 || k == 6, shop = k == 5 || k == 7, wall = k > 1 && k < 5;
    float own = vPane.z * 97.0, r1 = cityHash( cell, own ), r2 = cityHash( cell, own + 31.0 ), r3 = cityHash( cell, own + 57.0 ), storey = cityHash( vec2( cell.y, floor( cell.x * 0.01 ) ), own + 83.0 ), suite = cityHash( vec2( floor( cell.x * 0.5 ), 7.0 ), own );
    vec3 seen = normalize( ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz ), wn = normalize( ( vec4( vNormal, 0.0 ) * viewMatrix ).xyz ), side = normalize( vec3( wn.z, 0.0001, - wn.x ) );
    vec3 pane = mix( GLOW[ k ], GHIGH[ k ], mix( wall ? 0.35 + 0.4 * at.y : smoothstep( 0.1, 1.0, at.y ), 0.55, tiny ) ) * ( wall ? 0.9 + 0.2 * r1 : 0.82 + 0.36 * r1 );
    // A room behind the glass: the view goes on until it meets the back wall, a side wall, the floor or the ceiling
    vec3 room = vec3( 0.66, 0.58, 0.48 ); if ( near_ > 0.0 ) { // far away it is one soft colour
    vec3 ray = vec3( dot( seen, side ) / 3.1, seen.y / 3.2, max( - dot( seen, wn ), 0.04 ) / ( shop ? 5.0 : 3.6 ) ); ray.xy += vec2( equal( ray.xy, vec2( 0.0 ) ) ) * 1e-4;
    vec3 far_ = ( step( vec3( 0.0 ), ray ) - vec3( q, 0.0 ) ) / ray; if ( shop ) far_.x = 1e4; float way = min( min( far_.x, far_.y ), far_.z ); vec3 p = vec3( q, 0.0 ) + ray * way;
    vec3 paint = mix( vec3( 0.86, 0.76, 0.62 ), vec3( 0.62, 0.72, 0.76 ), r3 ); room = paint * ( 0.55 + 0.45 * p.z );
    if ( far_.y <= way ) room = ray.y > 0.0 ? vec3( 0.9 ) + 1.6 * step( abs( p.x - 0.5 ), k == 1 ? 0.36 : 0.12 ) * step( abs( p.z - 0.5 ), 0.14 ) : vec3( 0.34, 0.24, 0.16 );
    else if ( far_.z <= way ) {
      if ( k == 5 ) { // shelves with goods, now and then a poster between them
          vec2 g = vec2( cell.x + p.x, p.y ) * vec2( 9.0, 6.5 ), c = floor( g ), f = fract( g ); float h = cityHash( c, own ), shelf = floor( c.x / 6.0 ); vec3 goods = 0.5 + 0.4 * sin( cityHash( vec2( shelf, c.y ), own ) * 9.0 + h * 1.6 + vec3( 0.0, 0.7, 1.7 ) );
          room = p.y > 0.72 || fract( g.x / 6.0 ) < 0.06 ? vec3( 0.8, 0.74, 0.64 ) : f.y < 0.12 ? vec3( 0.7, 0.62, 0.5 ) : f.y < 0.42 + 0.45 * h && f.x > 0.08 ? goods : vec3( 0.36, 0.32, 0.27 );
        } else if ( k == 7 ) { // the back wall of a lobby: wood, stone or paint, washed by lamps from above, a picture or a lit panel
          float x = fract( ( cell.x + p.x ) * 0.5 ); room = suite < 0.35 ? vec3( 0.42, 0.29, 0.18 ) * ( 0.8 + 0.2 * step( 0.12, fract( x * 14.0 ) ) ) : suite < 0.65 ? vec3( 0.34, 0.4, 0.42 ) : vec3( 0.58, 0.52, 0.44 );
          float cone = abs( fract( x * 4.0 ) - 0.5 ) * 2.0; room *= 0.3 + 1.1 * p.y * p.y * ( 1.15 - 0.6 * cone );
          if ( abs( x - 0.5 ) < 0.13 && abs( p.y - 0.56 ) < 0.13 ) room = suite > 0.5 ? vec3( 1.15, 1.0, 0.78 ) : 0.3 + 0.22 * sin( suite * 40.0 + p.x * 5.0 + vec3( 0.0, 1.3, 2.4 ) );
        }
      else if ( p.y < 0.3 && abs( p.x - 0.35 - 0.3 * r2 ) < 0.28 ) room *= 0.35; // a sofa or a desk
      else if ( abs( p.x - 0.3 - 0.4 * r3 ) < 0.1 && abs( p.y - 0.55 ) < 0.12 ) room = 0.35 + 0.18 * sin( r1 * 30.0 + vec3( 0.0, 1.0, 2.2 ) );
    }
    if ( k == 7 ) { // what stands between the glass and the back wall is dark against the light: a desk or sofas, plants, now and then a person
      vec2 f = q + ray.xy * 0.42; float x = fract( ( cell.x + f.x ) * 0.5 ), seat = suite < 0.5 ? step( abs( x - 0.55 ), 0.2 ) * step( f.y, 0.27 ) : step( abs( abs( x - 0.5 ) - 0.2 ), 0.13 ) * step( f.y, abs( abs( x - 0.5 ) - 0.2 ) > 0.1 ? 0.19 : 0.13 );
      vec2 leaf = ( f - vec2( 0.0, 0.33 ) ) * vec2( 1.0, 0.75 ) ; leaf.x = ( x - 0.08 ) * 2.0; float a_ = atan( leaf.x, leaf.y ), plant = step( length( leaf ), 0.1 + 0.07 * abs( sin( a_ * 3.5 + suite * 9.0 ) ) ) + step( abs( leaf.x ), 0.05 ) * step( f.y, 0.24 );
      vec2 who = vec2( ( x - 0.78 ) * 2.0, f.y ); float person = step( 0.72, r3 ) * max( step( length( ( who - vec2( 0.0, 0.485 ) ) * vec2( 1.3, 1.0 ) ), 0.035 ), step( abs( who.x ), 0.055 - 0.03 * smoothstep( 0.2, 0.0, who.y ) ) * step( who.y, 0.44 ) );
      room *= 1.0 - 0.86 * min( 1.0, seat + plant + person );
    }
    room = mix( room, vec3( 0.66, 0.58, 0.48 ) * ( k == 7 ? 0.6 : 1.0 ), 1.0 - near_ ); }
    float cloth = 0.0; vec3 fabric = mix( vec3( 0.86, 0.8, 0.68 ), vec3( 0.62, 0.68, 0.7 ), step( 0.6, r3 ) );
    if ( living ) { float e = min( at.x, 1.0 - at.x ), w = r2 < 0.25 ? 0.0 : r2 < 0.88 ? 0.1 + 0.2 * r1 : 0.5; cloth = clamp( ( w - e ) / a.x + 0.5, 0.0, 1.0 ) * step( 0.01, w ); fabric *= 1.0 - 0.22 * near_ * ( 0.5 + 0.5 * sin( e * 95.0 ) ); }
    else if ( ! shop ) { float w = r2 < 0.45 ? 0.0 : 0.15 + 0.75 * fract( r2 * 7.0 ); cloth = clamp( ( at.y - 1.0 + w ) / a.y + 0.5, 0.0, 1.0 ) * step( 0.01, w ) * ( wall ? 0.35 : 0.8 ); fabric = vec3( 0.7, 0.72, 0.7 ) * ( 1.0 - 0.25 * near_ * step( 0.6, fract( at.y * 26.0 ) ) ); }
    else if ( k == 7 && r2 > 0.72 ) { cloth = clamp( ( at.y - 1.0 + 0.2 + 0.5 * r3 ) / a.y + 0.5, 0.0, 1.0 ) * 0.85; fabric = vec3( 0.5, 0.49, 0.45 ) * ( 1.0 - 0.5 * near_ * step( 0.55, fract( at.y * 30.0 ) ) ); } // blinds, let down more or less
    pane = mix( pane + room * 0.1 * near_, fabric * 0.42, cloth * 0.75 );
    // Frames, in metres
    vec2 m = at * size * vec2( 3.1, 3.2 ), whole_ = size * vec2( 3.1, 3.2 ), pm = cityPx * 3.2; vec2 e = min( m, whole_ - m ); float thick = living ? 0.075 : 0.05;
    vec2 bar = clamp( ( thick - e ) / max( pm, 0.002 ) + 0.5, 0.0, 1.0 ); float frame = max( bar.x, bar.y );
    if ( living ) { frame = max( frame, clamp( ( 0.035 - abs( m.x - whole_.x * 0.5 ) ) / max( pm.x, 0.002 ) + 0.5, 0.0, 1.0 ) ); if ( k == 0 ) frame = max( frame, clamp( ( 0.025 - abs( m.y - whole_.y * 0.68 ) ) / max( pm.y, 0.002 ) + 0.5, 0.0, 1.0 ) ); }
    if ( wall ) { frame = max( frame, clamp( ( 0.03 - abs( m.x - whole_.x * 0.5 ) ) / max( pm.x, 0.002 ) + 0.5, 0.0, 1.0 ) ); float sheet = clamp( ( 0.24 - at.y ) / a.y + 0.5, 0.0, 1.0 ); pane = mix( pane, mix( GLOW[ k ], GHIGH[ k ], 0.3 ) * 0.92, sheet ); frame = max( frame, clamp( ( 0.03 - abs( at.y - 0.24 ) * 3.2 ) / max( pm.y, 0.002 ) + 0.5, 0.0, 1.0 ) ); cloth *= 1.0 - sheet; room *= 1.0 - 0.95 * sheet; }
    frame *= 1.0 - 0.8 * smoothstep( 0.08, 0.4, max( cityPx.x, cityPx.y ) );
    pane = mix( pane, living ? vec3( 0.78, 0.76, 0.7 ) : vec3( 0.11, 0.12, 0.13 ), frame );
    // Who is at home? Offices are lit floor by floor, shops nearly always
    float chance = k == 7 ? 0.74 : shop ? 0.92 : k == 1 || wall ? ( storey < 0.36 ? 0.86 : storey < 0.7 ? 0.3 : 0.06 ) : 0.46, lit = night > 0.02 ? smoothstep( k == 7 ? suite : r1, ( k == 7 ? suite : r1 ) + 0.05, chance * min( 1.0, night * 1.25 ) + 0.02 ) : 0.0;
    lit = mix( lit, chance * night, tiny * 0.8 );
    vec3 lamp_ = k == 7 ? mix( vec3( 0.7, 0.86, 1.0 ), vec3( 1.0, 0.74, 0.46 ), step( 0.5, fract( vPane.z * 13.0 + 0.3 * suite ) ) ) : shop ? vec3( 1.0, 0.8, 0.56 ) : r3 > 0.86 || ( ! living && r3 > 0.4 ) ? vec3( 0.72, 0.84, 1.0 ) : vec3( 1.0, 0.63, 0.3 );
    cityShine = lamp_ * mix( room, fabric * 0.8, cloth ) * ( k == 7 ? 0.45 + 1.7 * fract( suite * 7.3 ) * fract( suite * 7.3 ) : shop ? 0.95 : 0.2 + 0.85 * r2 * r3 + 0.2 * r3 ) * lit * ( 1.0 - 0.9 * frame );
    if ( shop ) cityShine += room * 0.1 * ( 1.0 - night ) * near_;
    if ( vPane.x > 0.0 ) { vec3 back = reflect( seen, wn ); float f = 1.0 - max( - dot( seen, wn ), 0.0 ); back = normalize( vec3( back.x, max( back.y, 0.02 ), back.z ) ); cityShine += ( night > 0.9 ? skyBase( back ) : skyFull( back ) ) * /* dark clouds in dark glass cannot be seen */ ( 0.1 + 0.9 * f * f * f * f * f ) * ( 1.0 - 0.7 * frame ); }
    diffuseColor.rgb = mix( diffuseColor.rgb, pane, cityPane ); cityShine *= cityPane;
    }
  }
}
`;
// The shared surface material with windows drawn by the shader and lamps of traffic lights. base: what surfaceMaterial() returns, kept as it is.
// An instanced attribute "state" (float: 1 red, 2 yellow, 3 green) says which lamp of a trafficLight() is on.
// With the define CITY_FADE a model comes and goes softly, dot by dot, by its distance from the camera. The attribute range
// holds [from, to] in metres; both levels of a model draw during the change and share the dots between them.
export const FADE = 0.14, fadeReach = { value: 1 };
const FADE_VERTEX = `
#ifdef CITY_FADE
  attribute vec2 range; uniform float fadeReach; flat varying vec2 vFade;
  vec2 cityFade( vec3 at ) { float d = distance( at.xz, cameraPosition.xz ) / fadeReach; return vec2( range.x > 0.0 ? ( d / range.x - 1.0 ) / ${FADE} : 2.0, ( d / range.y - 1.0 ) / ${FADE} ); }
#endif
`, FADE_FRAGMENT = `
#ifdef CITY_FADE
  flat varying vec2 vFade;
#endif
`, FADE_CUT = `
#ifdef CITY_FADE
  if ( vFade.x < 1.0 || vFade.y > 0.0 ) { float dots = fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ) * 0.98 + 0.01; if ( dots > vFade.x || dots <= vFade.y ) discard; }
#endif
`;
// Neon is worked out for each corner, so its rhythm costs nothing. Never more than three changes a second.
const NEON_VERTEX = `
attribute vec4 grid; attribute float lamp, state; varying vec2 vGrid; flat varying vec4 vPane; uniform float clock;
float neonPulse( float house ) {
  float t = mod( clock, 3000.0 ) + house * 37.0 + grid.x * 1.7;
  if ( grid.y > 1.5 ) return 0.62 + 0.38 * sin( t * 0.7 );
  if ( grid.y > 0.5 && house > 0.55 && fract( t * 0.09 ) > 0.82 ) return 0.3 + 0.7 * step( 0.45, fract( sin( floor( t * 3.0 ) * 12.9898 ) * 43758.5453 ) );
  return 1.0;
}
`;
export function cityMaterial(base, options = {}) {
  const kept = base.userData; base.userData = {}; const m = base.clone(); base.userData = kept; m.userData = { surface: kept.surface };
  m.name = 'city'; m.defines = { ...base.defines }; Object.assign(m, options);
  m.onBeforeCompile = (s, renderer) => {
    base.onBeforeCompile(s, renderer);
    const swap = (text, part, by) => { if (!text.includes(part)) throw new Error('city-models.js: shader part not found: ' + part); return text.replace(part, () => by); };
    // Many models in one mesh (BatchedMesh): the surfaces take their place in the world from there too
    s.vertexShader = swap(s.vertexShader, 'surfaceWorld = modelMatrix * instanceMatrix;\n  #endif', 'surfaceWorld = modelMatrix * instanceMatrix;\n  #endif\n  #ifdef USE_BATCHING\n    surfaceWorld = modelMatrix * getBatchingMatrix( getIndirectIndex( gl_DrawID ) );\n  #endif');
    s.vertexShader = FADE_VERTEX + NEON_VERTEX + swap(s.vertexShader, '#include <project_vertex>', `
      vGrid = grid.xy; vec3 cityAt = modelMatrix[ 3 ].xyz;
      #ifdef USE_INSTANCING
        cityAt = ( modelMatrix * instanceMatrix[ 3 ] ).xyz;
      #endif
      #ifdef USE_BATCHING
        cityAt = ( modelMatrix * batchingMatrix[ 3 ] ).xyz;
      #endif
      #ifdef CITY_FADE
        vFade = cityFade( cityAt );
      #endif
      cityAt = floor( cityAt * 2.0 ); float cityHouse = fract( dot( fract( cityAt * vec3( 0.1031, 0.1137, 0.0973 ) ), vec3( 7.13, 3.71, 11.9 ) ) ); vPane = vec4( grid.zw, cityHouse, lamp > 0.5 && lamp < 3.5 ? ( abs( lamp - state ) < 0.5 ? 1.0 : - 1.0 ) : lamp > 5.5 ? 8.0 + neonPulse( cityHouse ) : lamp > 4.5 ? ( grid.z != 0.0 ? 5.0 + glow : 4.0 ) : lamp > 3.5 ? 2.0 + glow : 0.0 );
      ${/varying vec4 vSurfaceTurn/.test(s.vertexShader) ? 'if ( grid.z != 0.0 || lamp > 5.5 ) vSurfaceTurn.w = 0.0;' : ''}
      #include <project_vertex>`);
    let f = swap(s.fragmentShader, 'void main() {', FADE_FRAGMENT + PANE_HEAD + 'void main() {\n' + FADE_CUT);
    f = swap(f, '#include <color_fragment>', '#include <color_fragment>\n' + PANE);
    f = swap(f, '#include <metalnessmap_fragment>', 'roughnessFactor = mix( roughnessFactor, 0.12, cityPane );\n#include <metalnessmap_fragment>');
    f = swap(f, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += cityShine;
      if ( vPane.w > 7.5 ) totalEmissiveRadiance += ( diffuseColor.rgb * 3.6 + 0.02 ) * ( vPane.w - 8.0 ) * min( 1.0, night * 1.6 );
      else if ( vPane.w > 4.5 ) totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.93, 0.82 ) * ( vPane.w - 5.0 ) * night;
      else if ( vPane.w > 3.5 ) totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.93, 0.82 ) * mix( vGrid.y, vGrid.x, night );
      else if ( vPane.w > 1.5 ) totalEmissiveRadiance += diffuseColor.rgb * 3.5 * ( vPane.w - 2.0 ) * ( 1.0 - night ); // lamps indoors are on by day too
      else if ( vPane.w > 0.5 ) totalEmissiveRadiance += diffuseColor.rgb * 5.0; else if ( vPane.w < - 0.5 ) diffuseColor.rgb *= 0.16;`);
    s.fragmentShader = f; s.uniforms.fadeReach = fadeReach;
  };
  m.customProgramCacheKey = () => 'city';
  return m;
}
// For the letters. They light up at night by the attribute glow.
export function signMaterial(options = {}) {
  const m = new THREE.MeshStandardMaterial({ map: signAtlas(), vertexColors: true, roughness: 0.5, metalness: 0, alphaTest: 0.4, ...options });
  m.name = 'signs';
  m.onBeforeCompile = (s) => {
    s.uniforms.fadeReach = fadeReach;
    s.vertexShader = FADE_VERTEX + 'attribute float glow; varying float vShine;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvShine = glow;\n#if defined( CITY_FADE ) && defined( USE_BATCHING )\nvFade = cityFade( batchingMatrix[ 3 ].xyz );\n#endif');
    s.fragmentShader = FADE_FRAGMENT + 'varying float vShine;\n' + s.fragmentShader.replace('void main() {', () => 'void main() {\n' + FADE_CUT).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vShine * ( 0.12 + ( 1.2 + 1.7 * vShine * vShine ) * night );');
    addLight(s);
  };
  m.customProgramCacheKey = () => 'signs';
  return m;
}

/* ---------- Drawing tools ---------- */
const NONE = [0, 0, 0, 0];
export class Shape {
  p = []; n = []; c = []; s = []; g = []; w = []; l = []; ix = [];   // corners that are used by two triangles are stored once
  sp = []; sn = []; sc = []; sg = []; suv = []; six = []; tubes = new Map();
  bright = null; // (x, y, z) => [night, day]: light that lamps throw on everything that is drawn after this, in local places
  now = S.plain; glow = 0; grid = NONE; lamp = 0; mx = 0; my = 0; mz = 0; co = 1; si = 0;
  constructor(level = 0, seed = 1) { this.level = level; this.near = level === 0; this.far = level >= 2; this.r = seeded(seed); }
  on(surface, glow = 0, lamp = 0) { this.now = surface; this.glow = glow; this.lamp = lamp; return this; }
  at(x = 0, y = 0, z = 0, turn = 0) { this.mx = x; this.my = y; this.mz = z; this.co = cos(turn); this.si = sin(turn); return this; }
  v(x, y, z, nx, ny, nz, C, gx, gy) {
    const { co, si } = this;
    this.p.push(x * co + z * si + this.mx, y + this.my, z * co - x * si + this.mz); this.n.push(nx * co + nz * si, ny, nz * co - nx * si); this.c.push(C[0], C[1], C[2]);
    const sheet = this.grid[2] && this.grid[3] % 1 > 0.5, own = this.bright && !this.glow && !this.lamp && (!this.grid[2] || sheet) ? this.bright(this.p.at(-3), this.p.at(-2), this.p.at(-1)) : null;
    if (own && sheet) { this.s.push(this.now); this.g.push(own[0]); this.w.push(gx, gy, this.grid[2], this.grid[3]); this.l.push(5); return this.s.length - 1; }
    this.s.push(this.now); this.g.push(this.glow); if (own) { this.w.push(own[0], own[1], 0, 0); this.l.push(5); return this.s.length - 1; }
    this.w.push(gx ?? this.grid[0], gy ?? this.grid[1], this.grid[2], this.grid[3]); this.l.push(this.lamp);
    return this.s.length - 1;
  }
  // Four corners against the clock. colour, top: a second colour for the last two corners
  quad(a, b, c, d, colour, top = colour) {
    const A = lin(colour), B = lin(top), ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    const i = this.v(a[0], a[1], a[2], nx, ny, nz, A); this.v(b[0], b[1], b[2], nx, ny, nz, A); this.v(c[0], c[1], c[2], nx, ny, nz, B); this.v(d[0], d[1], d[2], nx, ny, nz, B);
    this.ix.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  tri(a, b, c, colour) { this.fan([a, b, c], colour); }
  fan(points, colour) { // flat and convex, against the clock
    const C = lin(colour), [a, b] = points, c = points[2]; let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const l = hypot(nx, ny, nz); if (l < 1e-9) return; const i = this.s.length; for (const q of points) this.v(q[0], q[1], q[2], nx / l, ny / l, nz / l, C);
    for (let k = 1; k < points.length - 1; k++) this.ix.push(i, i + k, i + k + 1);
  }
  // On a wall: u runs to the right when you look at it, o is the distance in front of it
  on3(W, u, y, o) { return [W.x + W.ux * u + W.nx * o, y, W.z + W.uz * u + W.nz * o]; }
  flat(W, u0, u1, y0, y1, o, colour, top) { this.quad(this.on3(W, u0, y0, o), this.on3(W, u1, y0, o), this.on3(W, u1, y1, o), this.on3(W, u0, y1, o), colour, top); }
  // A block on a wall. faces: t top, b bottom, l left, r right. The front is always drawn.
  slab(W, u0, u1, y0, y1, o0, o1, colour, faces = 'tblr', under = colour) {
    const q = (u, y, o) => this.on3(W, u, y, o); this.flat(W, u0, u1, y0, y1, o1, colour);
    for (const f of faces) {
      if (f === 't') this.quad(q(u0, y1, o1), q(u1, y1, o1), q(u1, y1, o0), q(u0, y1, o0), colour);
      else if (f === 'b') this.quad(q(u0, y0, o0), q(u1, y0, o0), q(u1, y0, o1), q(u0, y0, o1), under);
      else if (f === 'l') this.quad(q(u0, y0, o0), q(u0, y0, o1), q(u0, y1, o1), q(u0, y1, o0), colour);
      else if (f === 'r') this.quad(q(u1, y0, o1), q(u1, y0, o0), q(u1, y1, o0), q(u1, y1, o1), colour);
    }
  }
  // x, z: middle. faces: f front, k back, l left, r right, t top, b bottom
  box(x, y0, z, w, h, d, colour, faces = 'fklrt', top = colour) {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, y1 = y0 + h;
    for (const f of faces) {
      if (f === 'f') this.quad([a, y0, e], [b, y0, e], [b, y1, e], [a, y1, e], colour);
      else if (f === 'k') this.quad([b, y0, c], [a, y0, c], [a, y1, c], [b, y1, c], colour);
      else if (f === 'l') this.quad([a, y0, c], [a, y0, e], [a, y1, e], [a, y1, c], colour);
      else if (f === 'r') this.quad([b, y0, e], [b, y0, c], [b, y1, c], [b, y1, e], colour);
      else if (f === 't') this.quad([a, y1, e], [b, y1, e], [b, y1, c], [a, y1, c], top);
      else this.quad([a, y0, c], [b, y0, c], [b, y0, e], [a, y0, e], colour);
    }
  }
  tube(x, y0, z, r0, h, n, colour, { r1 = r0, cap = true, caps = colour } = {}) { // standing, smooth all round
    const C = lin(colour), k = (r0 - r1) / (h || 1), i = this.s.length;
    for (let j = 0; j <= n; j++) { const a = (j / n) * TAU, X = sin(a), Z = cos(a), l = hypot(1, k); this.v(x + X * r0, y0, z + Z * r0, X / l, k / l, Z / l, C); this.v(x + X * r1, y0 + h, z + Z * r1, X / l, k / l, Z / l, C); }
    for (let j = 0; j < n; j++) { const q = i + j * 2; this.ix.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    if (cap && r1 > 0.01) this.fan(Array.from({ length: n }, (_, j) => [x + sin((j / n) * TAU) * r1, y0 + h, z + cos((j / n) * TAU) * r1]), caps);
  }
  // A square bar from a to b
  bar(a, b, t, colour, ends = false, t2 = t) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...d) || 1; d[0] /= l; d[1] /= l; d[2] /= l;
    let s = abs(d[1]) > 0.95 ? [1, 0, 0] : [d[2], 0, -d[0]]; const q = hypot(...s); s = s.map((v) => (v / q) * t * 0.5);
    const w = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]].map((v) => (v * t2) / t), P = (o, i, j) => [o[0] + s[0] * i + w[0] * j, o[1] + s[1] * i + w[1] * j, o[2] + s[2] * i + w[2] * j];
    for (const [i, j, k, m] of [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]]) this.quad(P(a, i, j), P(a, k, m), P(b, k, m), P(b, i, j), colour);
    if (ends) { this.quad(P(a, 1, -1), P(a, -1, -1), P(a, -1, 1), P(a, 1, 1), colour); this.quad(P(b, 1, 1), P(b, -1, 1), P(b, -1, -1), P(b, 1, -1), colour); }
  }
  // Letters from the shared picture. y is the bottom. back: also readable from behind (own quad)
  sign(W, name, u0, u1, y0, y1, o, { glow = 0.6, colour = '#ffffff' } = {}) {
    const r = SIGNS[name], C = lin(colour), i = this.sg.length, { co, si } = this;
    for (const [u, y, a, b] of [[u0, y0, 0, 1], [u1, y0, 1, 1], [u1, y1, 1, 0], [u0, y1, 0, 0]]) {
      const [x, h, z] = this.on3(W, u, y, o); this.sp.push(x * co + z * si + this.mx, h + this.my, z * co - x * si + this.mz); this.sn.push(W.nx * co + W.nz * si, 0, W.nz * co - W.nx * si); this.sc.push(...C); this.sg.push(glow);
      this.suv.push((r.x + 1.5 + a * (r.w - 3)) / ATLAS, 1 - (r.y + 1.5 + b * (r.h - 3)) / ATLAS);
    }
    this.six.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  // Letters centred on u, as high as h, as wide as they need
  letters(W, name, u, y, h, o, options = {}) { const r = SIGNS[name], w = min(options.most ?? 99, (h * r.w) / r.h) / 2, k = (w * r.h) / r.w; this.sign(W, name, u - w, u + w, y + h / 2 - k, y + h / 2 + k, o, options); }
  disc(W, u, y, r, o, colour, n = 12, x = r) { this.fan(Array.from({ length: n }, (_, k) => this.on3(W, u + cos((k / n) * TAU) * x, y + sin((k / n) * TAU) * r, o)), colour); }
  // Flat on the ground, seen from above. Letters stand upright when you look along -z turned by turn
  paint(x0, x1, z0, z1, y, colour) { this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], colour); }
  groundSign(name, x, z, w, h, y, turn = 0, colour = '#ffffff') { const c = cos(turn), s = sin(turn), n = this.sg.length; this.sign({ x: 0, z: 0, ux: 1, uz: 0, nx: 0, nz: 1 }, name, -w / 2, w / 2, -h / 2, h / 2, 0, { glow: 0.22, colour }); for (let k = n; k < n + 4; k++) { const a = this.sp[k * 3] - this.mx, v = this.sp[k * 3 + 1] - this.my, X = x + a * c - v * s, Z = z - v * c - a * s; this.sp[k * 3] = X * this.co + Z * this.si + this.mx; this.sp[k * 3 + 1] = y + this.my; this.sp[k * 3 + 2] = Z * this.co - X * this.si + this.mz; this.sn[k * 3] = 0; this.sn[k * 3 + 1] = 1; this.sn[k * 3 + 2] = 0; } }
  neon(colour, points, t = 0.07, mode = 1) { // mode: 0 steady, 1 flickers now and then, 2 swells slowly
    if (this.far) return; let b = this.tubes.get(colour); if (!b) { this.tubes.set(colour, b = new Shape(this.level)); b.on(S.plain, 1, 6); } b.grid = [this.tubes.size, mode, 0, 0]; Object.assign(b, { mx: this.mx, my: this.my, mz: this.mz, co: this.co, si: this.si });
    for (let i = 0; i < points.length - 1; i++) b.bar(points[i], points[i + 1], t, colour);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), put = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k));
    put('position', this.p, 3); put('normal', this.n, 3); put('color', this.c, 3); put('surface', this.s, 1); put('glow', this.g, 1); put('grid', this.w, 4); put('lamp', this.l, 1);
    g.setIndex(new THREE.BufferAttribute(this.s.length < 65536 ? new Uint16Array(this.ix) : new Uint32Array(this.ix), 1)); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  done() {
    let signs = null;
    if (this.six.length) {
      signs = new THREE.BufferGeometry(); for (const [n, a, k] of [['position', this.sp, 3], ['normal', this.sn, 3], ['color', this.sc, 3], ['glow', this.sg, 1], ['uv', this.suv, 2]]) signs.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k));
      signs.setIndex(new THREE.BufferAttribute(new Uint16Array(this.six), 1)); signs.computeBoundingSphere();
    }
    return { geometry: this.geometry(), signs, neon: [...this.tubes].map(([colour, b]) => ({ geometry: b.geometry(), colour })) };
  }
}
// The model with its neon in one geometry
export function joined(model) {
  const all = [model.geometry, ...model.neon.map((n) => n.geometry)]; if (all.length === 1) return model.geometry;
  const g = new THREE.BufferGeometry(), count = all.reduce((s, q) => s + q.attributes.position.count, 0), index = [];
  for (const name in model.geometry.attributes) { const k = model.geometry.attributes[name].itemSize, a = new Float32Array(count * k); let o = 0; for (const q of all) { a.set(q.attributes[name].array, o); o += q.attributes[name].array.length; } g.setAttribute(name, new THREE.BufferAttribute(a, k)); }
  let base = 0; for (const q of all) { for (const i of q.index.array) index.push(i + base); base += q.attributes.position.count; }
  g.setIndex(index); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}

// The four walls of a box, front, right, back, left. r: radius of the corners [front right, back right, back left, front left]
export function plan(w, d, { x = 0, z = 0, r = 0, parts = 5 } = {}) {
  const R = Array.isArray(r) ? r : [r, r, r, r], groups = [], turn = (f) => ({ nx: round(sin(f) * 1e6) / 1e6, nz: round(cos(f) * 1e6) / 1e6 });
  const corner = [[w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2], [-w / 2, d / 2]], sign = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
  for (let i = 0; i < 4; i++) {
    const f = (i * PI) / 2, n = turn(f), len = (i % 2 ? d : w), a = R[(i + 3) % 4], b = R[i], out = i % 2 ? w / 2 : d / 2, wide = len - a - b, mid = (a - b) / 2, ux = n.nz, uz = -n.nx;
    const W = { x: x + n.nx * out + ux * mid, z: z + n.nz * out + uz * mid, ux, uz, ...n, len: wide, id: i }, before = turn(f - PI / 2), after = turn(f + PI / 2);
    const end = (s, round_, m) => ({ x: W.x + ux * s, z: W.z + uz * s, ...n, mx: n.nx + (round_ ? 0 : m.nx), mz: n.nz + (round_ ? 0 : m.nz) });
    groups.push({ id: i, W, len: wide, pts: [end(-wide / 2, a > 0, before), end(wide / 2, b > 0, after)], roundLeft: a > 0, roundRight: b > 0 });
    if (b > 0) { const cx = x + corner[i][0] + sign[i][0] * b, cz = z + corner[i][1] + sign[i][1] * b, pts = []; for (let k = 0; k <= parts; k++) { const m = turn(f + (k / parts) * (PI / 2)); pts.push({ x: cx + m.nx * b, z: cz + m.nz * b, ...m, mx: m.nx, mz: m.nz }); } groups.push({ id: i + 4, W: null, arc: true, len: (b * PI) / 2, pts }); }
  }
  return { groups, w, d, x, z, walls: groups.filter((g) => g.W).map((g) => g.W) };
}
const spot = (q, o, y) => [q.x + q.mx * o, y, q.z + q.mz * o];
// The outside of a plan between two heights
function ring(b, P, y0, y1, o, colour, top = colour, only) {
  const A = lin(colour), B = lin(top);
  for (const G of P.groups) {
    if (only && !only(G)) continue; const i = b.s.length; for (const q of G.pts) { const a = spot(q, o, y0); b.v(a[0], y0, a[2], q.nx, 0, q.nz, A); b.v(a[0], y1, a[2], q.nx, 0, q.nz, B); }
    for (let k = 0; k < G.pts.length - 1; k++) { const j = i + k * 2; b.ix.push(j, j + 2, j + 3, j, j + 3, j + 1); }
  }
}
function rim(b, P, y, o0, o1, up, colour, only) { // a flat strip round the plan, from o0 inside to o1 outside
  for (const G of P.groups) { if (only && !only(G)) continue; for (let k = 0; k < G.pts.length - 1; k++) { const p = G.pts[k], q = G.pts[k + 1], f = [spot(p, o1, y), spot(q, o1, y), spot(q, o0, y), spot(p, o0, y)]; up ? b.quad(...f, colour) : b.quad(f[3], f[2], f[1], f[0], colour); } }
}
export function band(b, P, y0, y1, o0, o1, colour, only, under = colour) { ring(b, P, y0, y1, o1, colour, colour, only); if (b.far) return; rim(b, P, y1, o0, o1, true, colour, only); rim(b, P, y0, o0, o1, false, under, only); }
export function lid(b, P, y, o, colour, down = false) { const pts = P.groups.flatMap((G) => (G.arc ? G.pts.slice(1, -1) : G.pts)).map((q) => spot(q, o, y)), seen = pts.filter((q, i) => { const p = pts[(i + pts.length - 1) % pts.length]; return hypot(q[0] - p[0], q[2] - p[2]) > 1e-4; }); if (down) seen.reverse(); b.fan(seen, colour); }
export function parapet(b, P, y, h, colour, { cap = colour, floor: under = '#a8a093', t = 0.25, out = 0.08 } = {}) {
  if (b.level) { ring(b, P, y, y + h, 0, colour); return b.on(S.stone) && lid(b, P, y + (b.far ? h : h * 0.4), 0, under); }
  ring(b, P, y, y + h, 0, colour); b.on(S.stone); band(b, P, y + h, y + h + 0.12, -t, out, cap); lid(b, P, y + 0.02, -t, under);
  for (const G of P.groups) for (let k = 0; k < G.pts.length - 1; k++) { const p = G.pts[k], q = G.pts[k + 1]; b.quad(spot(q, -t, y), spot(p, -t, y), spot(p, -t, y + h), spot(q, -t, y + h), shade(colour, 0.85)); }
}
// A lit band round the plan. It costs two triangles for each side
const glowBand = (b, P, y0, y1, o, colour, mode = 0, only) => { b.on(S.plain, 1, 6).grid = [y0 * 0.4, mode, 0, 0]; ring(b, P, y0, y1, o, colour, colour, only); b.grid = NONE; b.on(S.plain); };
const glowLine = (b, W, u0, u1, y0, y1, o, colour, mode = 0) => { b.on(S.plain, 1, 6).grid = [u0, mode, 0, 0]; b.flat(W, u0, u1, y0, y1, o, colour); b.grid = NONE; b.on(S.plain); };
export const NEONS = ['#ff2f86', '#19e3c8', '#3f9dff', '#ff9a2a', '#a64dff', '#ff4a3a'];
const foot = (b, P, colour = '#8f877b') => { b.on(S.stone); ring(b, P, -FOUNDATION, 0.02, 0, shade(colour, 0.7), colour); };

// Walls with windows. Near by: real walls in front of glass that lies deeper. Further away: one flat wall, and the shader draws the same windows.
export function facade(b, P, { y = 0, floors = 1, from = 1, h = FLOOR, wall = '#e8e0d0', band: strip = wall, pier = wall, pierOut = 0, bandOut = 0, surface = S.plaster, kind = KIND.home, win = 0.55, sill = 0.95, head = 2.55, recess = 0.26, bay = 3.2, bays, only }) {
  const top = y + floors * h, style = (whole) => paneOf(win, sill / h, head / h, kind, whole);
  for (const G of P.groups) {
    if (only && !only(G)) continue;
    const n = bays?.(G) ?? max(1, round(G.len / bay)), one = (g) => g === G;
    if (!n || G.len < 0.3) { b.on(surface).grid = NONE; ring(b, P, y, top, 0, wall, wall, one); continue; }
    const glass = (whole, o, colour) => { // bays and floors are counted along the wall for the shader
      const i = b.s.length, C = lin(colour); b.grid = [0, 0, ...style(whole)]; let l = 0; const L = G.pts.map((q, k) => (k ? (l += hypot(q.x - G.pts[k - 1].x, q.z - G.pts[k - 1].z)) : 0));
      G.pts.forEach((q, k) => { const a = spot(q, o, 0), u = 100 * (G.id + 1) + (L[k] / l) * n; b.v(a[0], y, a[2], q.nx, 0, q.nz, C, u, from); b.v(a[0], top, a[2], q.nx, 0, q.nz, C, u, from + floors); });
      for (let k = 0; k < G.pts.length - 1; k++) { const j = i + k * 2; b.ix.push(j, j + 2, j + 3, j, j + 3, j + 1); } b.grid = NONE;
    };
    if (!b.near) { b.on(surface); glass(false, 0, wall); continue; }
    b.on(S.glass, 0.6); glass(true, -recess, '#3b4d58'); b.on(surface);
    for (let f = 0; f <= floors; f++) {
      const y0 = y + f * h + (f ? head - h : 0), y1 = y + f * h + (f < floors ? sill : 0); if (y1 - y0 < 0.02) continue;
      ring(b, P, y0, y1, bandOut, strip, strip, one); if (f < floors && y1 < 16) rim(b, P, y1, -recess, bandOut, true, strip, one); if (f && y0 < 56) rim(b, P, y0, -recess, bandOut, false, shade(strip, 0.75), one);
    }
    if (G.W && win < 0.995) { const s = G.len / n, half = (s * (1 - win)) / 2; for (let k = 0; k <= n; k++) { const u = -G.len / 2 + k * s, u0 = max(-G.len / 2, u - half), u1 = min(G.len / 2, u + half); b.slab(G.W, u0, u1, y, top, -recess, pierOut, pier, (k || G.roundLeft || pierOut > 0 ? 'l' : '') + (k < n || G.roundRight || pierOut > 0 ? 'r' : '')); } }
  }
}
// One window on a plain wall: a frame that stands out, glass, a sill
let paneCount = 0;
export function win(b, W, u, y, w, h, { kind = KIND.home, frame = '#f2eee4', shutters, o = 0, simple = false } = {}) {
  const n = max(1, round(w / 1.5)), id = 40 + (paneCount++ % 57) * 3, t = 0.09;
  b.on(S.glass, 0.6); b.grid = [0, 0, ...paneOf(1, 0, 1, kind, true)];
  const C = lin('#3b4d58'), i = b.s.length; for (const [a, c, gx, gy] of [[u - w / 2, y, 0, 0], [u + w / 2, y, n, 0], [u + w / 2, y + h, n, 0.999], [u - w / 2, y + h, 0, 0.999]]) { const q = b.on3(W, a, c, o + 0.02); b.v(q[0], q[1], q[2], W.nx, 0, W.nz, C, id + gx * 0.9999, 50 + id + gy); }
  b.ix.push(i, i + 1, i + 2, i, i + 2, i + 3); b.grid = NONE; b.on(S.plain);
  if (simple) b.flat(W, u - w / 2 - 0.09, u + w / 2 + 0.09, y - 0.09, y + h + 0.09, o + 0.012, frame);
  if (!b.near || simple) return;
  const a0 = u - w / 2, a1 = u + w / 2, d = o + 0.13;
  b.slab(W, a0 - t, a1 + t, y + h, y + h + t, o, d, frame, 'tblr'); b.slab(W, a0 - t, a0, y, y + h, o, d, frame, 'lr'); b.slab(W, a1, a1 + t, y, y + h, o, d, frame, 'lr'); b.slab(W, a0 - t - 0.05, a1 + t + 0.05, y - 0.1, y, o, d + 0.08, shade(frame, 0.92), 'tblr');
  if (shutters) for (const s of [-1, 1]) b.slab(W, min(u + s * (w / 2 + t), u + s * (w / 2 + t + 0.42)), max(u + s * (w / 2 + t), u + s * (w / 2 + t + 0.42)), y - 0.05, y + h + 0.06, o, o + 0.06, shutters, 'tlr');
}
export function door(b, W, u, y, w, h, colour, { glass = false, frame = '#f2eee4', o = 0 } = {}) {
  b.on(S.plain); if (b.near) { const t = 0.12, d = o + 0.12; b.slab(W, u - w / 2 - t, u + w / 2 + t, y + h, y + h + t, o, d, frame, 'tblr'); for (const s of [-1, 1]) b.slab(W, u + (s * w) / 2 - (s < 0 ? t : 0), u + (s * w) / 2 + (s > 0 ? t : 0), y, y + h, o, d, frame, 'lr'); }
  b.on(S.paint).flat(W, u - w / 2, u + w / 2, y, y + h, o + 0.03, colour); if (!b.near) return;
  const dark = shade(colour, 0.72); if (glass) b.on(S.glass, 0.7).flat(W, u - w / 2 + 0.14, u + w / 2 - 0.14, y + 0.3, y + h - 0.18, o + 0.05, '#4c616b', '#7b95a0'); else for (const [p, q] of [[0.15, 0.95], [1.1, h - 0.2]]) b.flat(W, u - w / 2 + 0.14, u + w / 2 - 0.14, y + p, y + q, o + 0.045, dark);
  b.on(S.metal).slab(W, u + w * 0.34, u + w * 0.4, y + 1, y + 1.3, o + 0.03, o + 0.1, '#d9c27a', 'lr');
}
export function garageDoor(b, W, u, y, w, h, colour, o = 0) {
  b.on(S.paint); b.grid = [0, 0, ...paneOf(1, 0, 1, KIND.slats)]; const q = [[u - w / 2, y], [u + w / 2, y], [u + w / 2, y + h], [u - w / 2, y + h]], C = lin(colour), i = b.s.length;
  for (const [a, c] of q) { const p = b.on3(W, a, c, o + 0.02); b.v(p[0], p[1], p[2], W.nx, 0, W.nz, C, a, c * 0.35); } b.ix.push(i, i + 1, i + 2, i, i + 2, i + 3); b.grid = NONE;
  if (b.near) { b.on(S.plain); for (const s of [-1, 1]) b.slab(W, u + s * (w / 2 + 0.08) - 0.08, u + s * (w / 2 + 0.08) + 0.08, y, y + h, o, o + 0.14, '#efeae0', 'lr'); b.slab(W, u - w / 2 - 0.16, u + w / 2 + 0.16, y + h, y + h + 0.16, o, o + 0.14, '#efeae0', 'tblr'); }
}
// One sheet of glass on a wall with a lit room behind it. id: another number gives another room
export function glassWall(b, W, u0, u1, y0, y1, o, kind, id = 0, bay = 2.4) {
  const n = max(1, round((u1 - u0) / bay)), C = lin('#46565e'), i = b.s.length; b.on(S.glass, 0.85); b.grid = [0, 0, ...paneOf(1, 0, 1, kind, true)];
  for (const [u, y, gx, gy] of [[u0, y0, 0, 0], [u1, y0, n, 0], [u1, y1, n, 0.999], [u0, y1, 0, 0.999]]) { const p = b.on3(W, u, y, o); b.v(p[0], p[1], p[2], W.nx, 0, W.nz, C, id + gx * 0.9999, gy); } b.ix.push(i, i + 1, i + 2, i, i + 2, i + 3); b.grid = NONE;
}
// A wall with a pattern of sheets or boards, in metres
export function clad(b, W, u0, u1, y0, y1, o, colour, kind = KIND.boards, surface = S.plain) {
  b.on(surface); const C = lin(colour), i = b.s.length; b.grid = [0, 0, ...paneOf(1, 0, 1, kind)];
  for (const [u, y] of [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]) { const p = b.on3(W, u, y, o); b.v(p[0], p[1], p[2], W.nx, 0, W.nz, C, u, y); } b.ix.push(i, i + 1, i + 2, i, i + 2, i + 3); b.grid = NONE;
}
function balcony(b, W, u, w, y, depth, { rail = 'bars', colour = '#f0ece2', metal = '#4a5056' } = {}) {
  b.on(S.stone).slab(W, u - w / 2, u + w / 2, y - 0.16, y, 0, depth, colour, b.near ? 'tblr' : 'tb', shade(colour, 0.7)); if (b.level > 1) return;
  if (rail === 'solid') return b.on(S.plaster).slab(W, u - w / 2, u + w / 2, y, y + 0.95, depth - 0.12, depth, colour, 'tlr');
  if (rail === 'glass') { b.on(S.glass).slab(W, u - w / 2 + 0.04, u + w / 2 - 0.04, y + 0.06, y + 0.95, depth - 0.06, depth - 0.02, '#8fb4bb', b.near ? 'lr' : ''); if (b.near) { b.on(S.metal).slab(W, u - w / 2, u + w / 2, y + 0.95, y + 1.01, depth - 0.07, depth, '#dfe3e4', 'tlr'); for (const s of [-1, 1]) b.on(S.glass).slab(s > 0 ? turned(W, u + w / 2, 1) : turned(W, u - w / 2, -1), s > 0 ? -depth : 0, s > 0 ? 0 : depth, y + 0.06, y + 0.95, -0.04, 0, '#8fb4bb', ''); } return; }
  b.on(S.metal); const bars = b.near ? (rail === 'lines' ? [0.3, 0.62, 0.95] : [0.95]) : [0.95];
  for (const k of bars) { b.flat(W, u - w / 2, u + w / 2, y + k, y + k + 0.07, depth, metal); if (b.near) for (const s of [-1, 1]) b.flat(s > 0 ? turned(W, u + w / 2, 1) : turned(W, u - w / 2, -1), s > 0 ? -depth : 0, s > 0 ? 0 : depth, y + k, y + k + 0.07, 0, metal); }
  if (b.near) { const n = rail === 'lines' ? 3 : max(3, round(w / 0.42)); for (let k = 0; k <= n; k++) { const a = u - w / 2 + 0.03 + ((w - 0.06) * k) / n; b.flat(W, a - 0.022, a + 0.022, y, y + 0.95, depth, metal); } }
}
// The wall at right angles to W that starts at u: side 1 looks to the right, -1 to the left
export const turned = (W, u, side) => ({ x: W.x + W.ux * u, z: W.z + W.uz * u, ux: -W.nx * side, uz: -W.nz * side, nx: W.ux * side, nz: W.uz * side, len: 0 });

const AWNING = '#f7f0e0';
function awning(b, W, u0, u1, y, colour, { depth = 1.15, stripes = true, drop = 0.62 } = {}) {
  const n = b.near && stripes ? max(3, round((u1 - u0) / 0.6)) : 1, q = (u, h, o) => b.on3(W, u, h, o); b.on(S.plain);
  for (let k = 0; k < n; k++) {
    const a = u0 + ((u1 - u0) * k) / n, c = u0 + ((u1 - u0) * (k + 1)) / n, tone = k % 2 ? AWNING : b.near || !stripes ? colour : blend(colour, AWNING, 0.4);
    b.quad(q(a, y - drop, depth), q(c, y - drop, depth), q(c, y, 0.04), q(a, y, 0.04), tone); b.flat(W, a, c, y - drop - 0.22, y - drop, depth, shade(tone, 0.92));
  }
  if (!b.near) return; b.quad(q(u0, y - drop - 0.02, 0.04), q(u1, y - drop - 0.02, 0.04), q(u1, y - drop - 0.02, depth), q(u0, y - drop - 0.02, depth), shade(colour, 0.35));
  b.tri(q(u0, y - drop, 0.04), q(u0, y - drop, depth), q(u0, y, 0.04), shade(colour, 0.8)); b.tri(q(u1, y - drop, depth), q(u1, y - drop, 0.04), q(u1, y, 0.04), shade(colour, 0.8));
}
// Shops side by side on the ground floor of a wall, between u0 and u1, up to height H
function shops(b, W, u0, u1, H, { first = 0, units, wall = '#e8e0d0', awnings = 'striped', signs = true, base = '#4a4d50' } = {}) {
  const n = units ?? max(1, round((u1 - u0) / 5.5)), wide = (u1 - u0) / n;
  for (let k = 0; k < n; k++) {
    const id = (first + k * 5) % 16, tone = SHOP_TONES[id], a = u0 + k * wide + 0.28, c = u0 + (k + 1) * wide - 0.28, top = H - 0.95, way = (first + k) % 2, dw = min(1.15, (c - a) * 0.35), d0 = way ? c - dw : a, d1 = d0 + dw, g0 = way ? a : d1, g1 = way ? d0 : c;
    const glass = (p, q, y0) => glassWall(b, W, p, q, y0, top, -0.18, KIND.shop, 900 + first * 40 + k * 8 + W.id * 200 + (y0 < 0.2 ? 5 : 0), 2.2);
    glass(g0, g1, 0.42); glass(d0, d1, 0.05);
    if (b.near) {
      b.on(S.plain).slab(W, g0, g1, 0, 0.42, -0.18, 0.02, tone, 't'); const dark = '#2e3236'; b.on(S.metal);
      for (const u of [a, way ? d0 : d1, c]) b.slab(W, u - 0.05, u + 0.05, 0, top, -0.2, -0.05, dark, 'lr'); b.slab(W, d0, d1, 2.2, 2.28, -0.18, -0.08, dark, 'b'); b.slab(W, way ? d0 + 0.14 : d1 - 0.18, way ? d0 + 0.18 : d1 - 0.14, 0.9, 1.4, -0.16, -0.08, '#d7dadb', 'lr');
      b.quad(b.on3(W, a, 0.05, 0), b.on3(W, c, 0.05, 0), b.on3(W, c, 0.05, -0.18), b.on3(W, a, 0.05, -0.18), base);
      b.on(S.plaster).quad(b.on3(W, a, top, -0.18), b.on3(W, c, top, -0.18), b.on3(W, c, top, 0), b.on3(W, a, top, 0), shade(wall, 0.6));
      b.flat(turned(W, a, 1), 0, 0.18, 0, top, 0, shade(wall, 0.8)); b.flat(turned(W, c, -1), -0.18, 0, 0, top, 0, shade(wall, 0.8));
    }
    if (signs) { b.on(S.plain); if (b.near) b.slab(W, a, c, H - 0.86, H - 0.1, 0, 0.14, tone, 'tblr'); else b.flat(W, a, c, H - 0.86, H - 0.1, 0.05, tone); const L = min(4.6, c - a - 0.2) / 2; b.sign(W, 'shop' + id, (a + c) / 2 - L, (a + c) / 2 + L, H - 0.48 - L * 0.16, H - 0.48 + L * 0.16, b.near ? 0.155 : 0.07, { glow: 0.7 }); }
    if (signs) { const c2 = NEONS[id % 6]; glowLine(b, W, a, c, H - 0.1, H - 0.02, b.near ? 0.16 : 0.08, c2, k % 3 === 1 ? 1 : 0); glowLine(b, W, a, c, H - 0.94, H - 0.86, b.near ? 0.16 : 0.08, c2, k % 3 === 1 ? 1 : 0); }
    if (awnings !== 'none' && (k + first) % 3 !== 2) awning(b, W, a, c, top + 0.08, tone, { stripes: awnings === 'striped' });
    // the wall between the shops
    b.on(S.plaster); for (const [p, q] of [[u0 + k * wide, a], [c, u0 + (k + 1) * wide]]) b.flat(W, p, q, 0, H, 0, wall); b.flat(W, a, c, top, H, 0, wall);
  }
}
const machine = (b, x, y, z, w = 1.6, h = 1.1, d = 1.2) => { b.on(S.metal).box(x, y, z, w, h, d, '#b4b8b8', 'fklrt', '#8f9596'); if (b.near) { b.on(S.plain); b.quad([x - w * 0.32, y + h + 0.02, z + d * 0.32], [x + w * 0.32, y + h + 0.02, z + d * 0.32], [x + w * 0.32, y + h + 0.02, z - d * 0.32], [x - w * 0.32, y + h + 0.02, z - d * 0.32], '#33383a'); b.quad([x - w * 0.4, y + h * 0.2, z + d / 2 + 0.02], [x + w * 0.4, y + h * 0.2, z + d / 2 + 0.02], [x + w * 0.4, y + h * 0.75, z + d / 2 + 0.02], [x - w * 0.4, y + h * 0.75, z + d / 2 + 0.02], '#5d6466'); } };
function roofTop(b, P, y, { house = true, wall = '#d8d0c2', tank = false } = {}) {
  if (b.far) return; const { w, d, x, z } = P, r = b.r;
  if (house && w > 9 && d > 8) { b.on(S.plaster).box(x - w * 0.18, y, z - d * 0.18, 3.6, 2.6, 4.2, wall); b.on(S.stone).box(x - w * 0.18, y + 2.6, z - d * 0.18, 3.9, 0.16, 4.5, '#8f887c'); if (b.near) b.on(S.paint).box(x - w * 0.18 + 0.6, y, z - d * 0.18 + 2.13, 0.95, 2.05, 0.04, '#6d7478', 'f'); }
  const n = b.near ? (w > 14 ? 3 : 2) : 1; for (let k = 0; k < n; k++) machine(b, x + w * (0.1 + 0.13 * k), y, z + d * (r() * 0.3 - 0.2), 1.3 + r() * 0.8);
  if (tank) { b.on(S.metal).tube(x + w * 0.28, y + 1.1, z - d * 0.25, 1.05, 2, b.near ? 12 : 6, '#a58a66'); b.tube(x + w * 0.28, y + 3.1, z - d * 0.25, 1.15, 0.6, b.near ? 12 : 6, '#7d6b54', { r1: 0.1 }); if (b.near) for (const [p, q] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) b.box(x + w * 0.28 + p, y, z - d * 0.25 + q, 0.12, 1.1, 0.12, '#55524c', 'fklr'); }
}
// Pitched roofs. shape: 'hip' or 'gable', along: 'x' or 'z' is the direction of the ridge
export function pitched(b, x, z, w, d, y, h, colour, { shape = 'gable', along = w > d ? 'x' : 'z', over = 0.45, wall = '#ffffff', trim = '#f2eee4', sheet = false, wallKind } = {}) {
  const X = along === 'x', L = (X ? w : d) / 2 + over, D = (X ? d : w) / 2 + over, R = shape === 'hip' ? max(0.05, L - D) : L, q = (l, s, v) => (X ? [x + l, v, z + s] : [x + s, v, z - l]), low = y - (h * over) / (D - over), top = y + h, t = 0.16;
  b.on(sheet ? S.metal : S.roof); b.quad(q(-L, D, low), q(L, D, low), q(R, 0, top), q(-R, 0, top), colour); b.quad(q(L, -D, low), q(-L, -D, low), q(-R, 0, top), q(R, 0, top), colour);
  if (shape === 'hip') { b.tri(q(L, D, low), q(L, -D, low), q(R, 0, top), colour); b.tri(q(-L, -D, low), q(-L, D, low), q(-R, 0, top), colour); }
  else for (const s of [1, -1]) { // the wall below the slopes
    const e = D - over, l = s * (L - over), f3 = [q(l, s * e, y), q(l, -s * e, y), q(l, 0, top - 0.04)];
    if (wallKind === undefined || b.far) b.on(S.plaster).fan(f3, wall); else { b.on(S.plain).grid = [0, 0, ...paneOf(1, 0, 1, wallKind)]; const i = b.s.length, C = lin(wall); f3.forEach((v, j) => b.v(v[0], v[1], v[2], X ? s : 0, 0, X ? 0 : -s, C, [-e, e, 0][j], v[1])); b.ix.push(i, i + 1, i + 2); b.grid = NONE; }
    if (!b.far) { b.on(S.plain); for (const c of [1, -1]) { const f = [q(s * L, c * D, low - t), q(s * L, c * D, low), q(s * L, 0, top), q(s * L, 0, top - t)]; s * c > 0 ? b.quad(f[0], f[3], f[2], f[1], trim) : b.quad(...f, trim); } }
    if (b.near) for (const c of [1, -1]) { const f = [q(s * L, c * D, low - t), q(s * L, 0, top - t), q(s * (L - over), 0, top - t), q(s * (L - over), c * D, low - t)]; s * c > 0 ? b.quad(f[3], f[2], f[1], f[0], shade(trim, 0.6)) : b.quad(...f, shade(trim, 0.6)); }
  }
  if (b.far) return; b.on(S.plain); const c = shade(trim, 0.6);
  for (const s of [1, -1]) { b.quad(q(-L * s, D * s, low - t), q(L * s, D * s, low - t), q(L * s, D * s, low), q(-L * s, D * s, low), trim); if (shape === 'hip') b.quad(q(L * s, D * s, low - t), q(L * s, -D * s, low - t), q(L * s, -D * s, low), q(L * s, D * s, low), trim); b.quad(q(L * s, (D - over) * s, low - t), q(-L * s, (D - over) * s, low - t), ...(s > 0 ? [q(-L * s, D * s, low - t), q(L * s, D * s, low - t)] : [q(-L * s, D * s, low - t), q(L * s, D * s, low - t)]), c); }
  if (shape === 'hip') for (const s of [1, -1]) b.quad(q((L - over) * s, -D * s, low - t), q((L - over) * s, D * s, low - t), q(L * s, D * s, low - t), q(L * s, -D * s, low - t), c);
  if (b.near) { b.on(sheet ? S.metal : S.roof); b.bar(q(-R, 0, top + 0.02), q(R, 0, top + 0.02), 0.22, shade(colour, 0.85), true, 0.14); }
}
export function steps(b, W, u, w, y, n = 3, colour = '#b9b1a4', o = 0) { b.on(S.stone); if (b.far) return; for (let k = 0; k < n; k++) b.slab(W, u - w / 2, u + w / 2, -0.4, y * (1 - k / n), o, o + 0.34 * (k + 1), shade(colour, 1 - k * 0.04), 'tlr'); }
export function plant(b, x, y, z, r, colour = '#66804f') { // a round bush in a pot
  const n = b.near ? 6 : 4, C = lin(colour); b.on(S.foliage); const i = b.s.length, rows = 2;
  for (let j = 0; j <= rows; j++) for (let k = 0; k <= n; k++) { const a = (k / n) * TAU, e = (j / rows) * 1.88 - 0.35, s = cos(e) * (1 + 0.12 * sin(a * 3 + j)), t = 0.6 + 0.4 * (j / rows); b.v(x + sin(a) * r * s, y + (sin(e) + 0.4) * r, z + cos(a) * r * s, sin(a) * cos(e), sin(e), cos(a) * cos(e), [C[0] * t, C[1] * t, C[2] * t]); }
  for (let j = 0; j < rows; j++) for (let k = 0; k < n; k++) { const q = i + j * (n + 1) + k; b.ix.push(q, q + 1, q + n + 2, q, q + n + 2, q + n + 1); }
}

/* ---------- Hotels: seaside art deco ---------- */
const HOTELS = [
  { wall: '#f6d0c8', trim: '#fff9f0', accent: '#7cc4be', neon: '#ff3f8e', second: '#36e0d0', r: [3.4, 0, 0, 3.4], brows: 'ring', tower: 'centre', kind: KIND.hotel },
  { wall: '#f8ecc6', trim: '#ffffff', accent: '#79bda9', neon: '#28e6c0', second: '#ffb23a', r: 0, brows: 'ring', tower: 'centre', zig: true, pilasters: true },
  { wall: '#fbfaf5', trim: '#bfe2e2', accent: '#6db6c0', neon: '#3fb4ff', second: '#3fb4ff', r: 0, balconies: true, rail: 'glass' },
  { wall: '#ddd5ee', trim: '#fffaf0', accent: '#a08fce', neon: '#b05cff', second: '#ff5aa5', r: [5.2, 0, 0, 1.2], brows: 'ring', tower: 'corner' },
  { wall: '#f8dabd', trim: '#fff7ea', accent: '#e08e72', neon: '#ff6a3a', second: '#ffd23f', r: [2.4, 0, 0, 2.4], brows: 'ring', step: true, tower: 'side' },
  { wall: '#d3ebe0', trim: '#ffffff', accent: '#efa39d', neon: '#ff5d73', second: '#8dff9a', r: 0, balconies: true, rail: 'lines', tower: 'side' },
];
function hotel(b, w, d, floors, look) {
  const o = HOTELS[look % HOTELS.length], { near, far } = b, G = 4.2, name = 'hotel' + (look % 6), porch = 1.6, W0 = w - 1.2, D0 = d - 0.6 - porch, z0 = -(porch - 0.6) / 2, R = min(1, (min(W0, D0) * 0.4) / 5.2), r = far ? 0 : Array.isArray(o.r) ? o.r.map((v) => v * R) : 0;
  const P = plan(W0, D0, { z: z0, r, parts: near ? 5 : 3 }), front = P.walls[0], up = o.step && floors > 3 ? floors - 1 : floors, H = G + (up - 1) * FLOOR, not = (q) => q.id !== 2; foot(b, P);
  // Ground floor behind a terrace with columns
  const base = blend(o.wall, o.trim, 0.55); facade(b, P, { y: 0, floors: 1, from: 0, h: G, wall: base, surface: S.plain, kind: KIND.lobby, win: 0.74, sill: 0.5, head: 3.2, bay: 4, bays: (q) => (q.id === 2 ? 0 : max(1, round(q.len / 4))) });
  const body = { y: G, floors: up - 1, wall: o.wall, surface: S.plain, kind: KIND.hotel, win: o.balconies ? 0.72 : 0.58, sill: o.balconies ? 0.12 : 0.9, head: 2.5, bay: 3.3 };
  if (up > 1) facade(b, P, body); b.on(S.plain);
  const eyebrow = (y, only = not, out = 0.55) => { b.on(S.plain); band(b, P, y, y + 0.16, -0.02, near ? out : out * 0.7, o.trim, only, shade(o.trim, 0.7)); };
  if (!far) { eyebrow(G - 0.45, not, 0.6); if (o.brows) for (let f = 1; f < up; f++) eyebrow(G + (f - 1) * FLOOR + 2.58); }
  else glowLine(b, front, -front.len / 2, front.len / 2, G - 0.6, G - 0.1, 0.3, o.neon);
  if (!far) { glowBand(b, P, G - 0.38, G - 0.16, near ? 0.62 : 0.44, o.neon, 0, not); if (o.brows && !o.step && up > 2) glowBand(b, P, G + (up - 2) * FLOOR + 2.62, G + (up - 2) * FLOOR + 2.8, near ? 0.57 : 0.4, o.second, 0, not); }
  // Three thin stripes, the sign of a fast ship
  if (near && !o.balconies) { b.on(S.plain); for (let k = 0; k < 3; k++) ring(b, P, H + 0.22 + k * 0.24, H + 0.34 + k * 0.24, 0.03, o.accent, o.accent, not); }
  if (o.balconies && !far) { const n = max(1, round(front.len / 3.3)), s = front.len / n; for (let f = 1; f < up; f++) for (let k = 0; k < n; k++) balcony(b, front, -front.len / 2 + (k + 0.5) * s, s * 0.86, G + (f - 1) * FLOOR + 0.1, 1.15, { rail: up * n > 70 ? 'solid' : up * n > 36 ? 'glass' : o.rail, colour: o.trim, metal: '#eef2f2' }); if (near) for (let k = 0; k <= n; k++) b.on(S.plain).slab(front, max(-front.len / 2, -front.len / 2 + k * s - 0.09), min(front.len / 2, -front.len / 2 + k * s + 0.09), G - 0.1, H + 0.2, 0, 1.0, o.wall, 'lr'); }
  // Terrace
  const zf = z0 + D0 / 2, tw = W0 - 0.4; b.on(S.stone).box(0, -FOUNDATION, zf + porch / 2, tw, FOUNDATION + 0.18, porch, '#d9cbb4', far ? 'ft' : 'flrt');
  const roofW = tw * (o.balconies ? 1 : 0.62); b.on(S.plain).box(0, G - 0.62, zf + porch / 2, roofW, 0.34, porch, o.trim, far ? 'f' : 'flrtb');
  if (!far) { const n = max(2, round(roofW / 4)); for (let k = 0; k <= n; k++) b.on(S.plain).tube(-roofW / 2 + 0.35 + ((roofW - 0.7) * k) / n, 0.18, zf + porch - 0.35, 0.17, G - 0.8, near ? 10 : 5, k % 2 ? o.trim : blend(o.trim, o.accent, 0.25), { cap: false }); }
  if (near) { // lamps under the roof, tables with sunshades, plants
    for (let k = 0; k < 5; k++) b.on(S.plain, 1).box(-roofW * 0.4 + k * roofW * 0.2, G - 0.65, zf + 0.7, 0.5, 0.04, 0.5, '#ffe9bf', 'b');
    door(b, front, 0, 0.18, 2.2, 2.7, o.accent, { glass: true, frame: o.trim }); steps(b, { ...front, z: front.z + porch }, 0, 3.4, 0.18, 1);
    for (const s of [-1, 1]) { const X = s * tw * 0.42; b.on(S.plain).box(X, 0.18, zf + porch - 0.45, 0.7, 0.5, 0.6, o.accent, 'fklrt'); plant(b, X, 0.75, zf + porch - 0.45, 0.42); }
    b.neon(o.neon, [[-roofW / 2, G - 0.45, zf + porch + 0.03], [roofW / 2, G - 0.45, zf + porch + 0.03]]);
  }
  // The upper floor stands back
  let top = H, T = P;
  if (up < floors) { b.on(S.plain); far ? lid(b, P, H, 0, '#a8a093') : parapet(b, P, H, 0.95, o.wall, { cap: o.trim }); T = plan(W0 - 4.4, D0 - 4, { z: z0 - 0.6, r: far ? 0 : o.r.map((v) => v * R * 0.8), parts: near ? 4 : 2 }); facade(b, T, { ...body, y: H, floors: 1, from: up + 1, win: 0.8, sill: 0.2 }); top = H + FLOOR; if (near) { b.on(S.plain); band(b, T, top - 0.5, top - 0.34, 0, 0.6, o.trim, not, shade(o.trim, 0.7)); } }
  if (!far) for (const s of [-1, 1]) b.neon(o.second, [[s * (W0 / 2 + 0.06), G + 0.2, z0 + D0 / 2 - (o.r ? o.r[s > 0 ? 0 : 3] * R : 0) - 0.1], [s * (W0 / 2 + 0.06), H + 0.3, z0 + D0 / 2 - (o.r ? o.r[s > 0 ? 0 : 3] * R : 0) - 0.1]], 0.16, 0);
  if (!far) glowBand(b, T, top + 0.86, top + 1.18, 0.1, o.neon, look % 3 === 1 ? 2 : 0, not);
  b.on(S.plain); parapet(b, T, top, 1.05, o.wall, { cap: o.trim }); roofTop(b, T, top, { wall: o.wall });
  // The tower with the name
  const tf = zf + 0.02, high = top + (o.zig ? 2.6 : 3.4);
  if (o.tower === 'centre' || o.tower === 'side') {
    const X = o.tower === 'side' ? W0 * 0.34 : 0, tw2 = o.zig ? 4.2 : 2.6, dep = 0.55; b.on(S.plain).box(X, G + 0.1, tf + dep / 2 - 0.6, tw2, high - G, dep + 1.2, o.trim, far ? 'flrk' : 'flrtk');
    if (o.zig) for (const k of far ? [] : [1, 2]) b.box(X, G + 0.1, tf + dep / 2 - 0.65, tw2 + k * 2.2, high - G - k * 0.8, dep + 1.1 - k * 0.12, blend(o.wall, o.trim, 1 - k * 0.35), 'flrtk');
    const F = { ...front, x: X, z: tf + dep };
    if (!far) { // letters one below the other are hard to read from a car, so the name lies across and glows
      if (near) { b.on(S.plain); for (const s of o.zig ? [-1.3, 0, 1.3] : [-0.55, 0, 0.55]) b.slab(F, s - 0.09, s + 0.09, G + 0.5, high - 0.6, 0, 0.12, o.accent, 'tlr'); b.on(S.plain).box(X, high + 0.05, tf - 0.05, tw2 + 0.5, 0.18, dep + 1.5, o.accent, 'fklrtb'); }
      b.neon(o.second, [[X - tw2 / 2, G + 0.4, tf + dep + 0.05], [X - tw2 / 2, high, tf + dep + 0.05], [X + tw2 / 2, high, tf + dep + 0.05], [X + tw2 / 2, G + 0.4, tf + dep + 0.05]]);
      // The name one letter below the other, on a blade that stands out, so it reads from the road
      const y0 = G + 0.9, y1 = min(high - 0.7, y0 + 11), bw = min(1.0, (y1 - y0) / 6); b.on(S.paint).slab(F, -0.13, 0.13, y0, y1, 0.02, 0.1 + bw, shade(o.accent, 0.75), 'tblr'); for (const s of [1, -1]) b.sign(turned(F, s * 0.14, s), 'blade' + (look % 6), s > 0 ? -0.06 - bw : 0.06, s > 0 ? -0.06 : 0.06 + bw, y0 + 0.1, y1 - 0.1, 0, { glow: 1, colour: o.neon });
      if (near) { b.on(S.metal).box(X, high + 0.2, tf, 0.1, 2.6, 0.1, '#e8e6de', 'fklr'); for (const k of [0.9, 1.5, 2.1]) b.neon(o.neon, [[X - 1.15 + k * 0.4, high + k, tf], [X + 1.15 - k * 0.4, high + k, tf]]); }
    }
  }
  if (o.tower === 'corner' && !far) { const c = P.groups.find((g) => g.id === 4), rr = r[0], cx = W0 / 2 - rr, cz = zf - rr; b.on(S.plain).tube(cx, top, cz, rr * 0.92, 3.6, near ? 18 : 8, o.trim); if (c) for (const k of [0.8, 1.7, 2.6]) { const pts = Array.from({ length: near ? 15 : 8 }, (_, i, A) => { const a = -0.9 + (i / ((near ? 15 : 8) - 1)) * 3.4; return [cx + sin(a) * rr * 0.95, top + k, cz + cos(a) * rr * 0.95]; }); b.neon(k === 1.7 ? o.second : o.neon, pts); } b.on(S.metal).tube(cx, top + 3.6, cz, 0.09, 3.2, 5, '#e8e6de'); }
  const L = { ...front, z: tf + (o.tower === 'centre' ? 0.62 : 0.05) }; if (!far) { b.on(S.metal); b.letters({ ...front, z: zf + porch }, name, 0, G - 0.2, 1.05, 0.02, { glow: 1, colour: o.neon, most: roofW * 0.8 }); if (o.tower !== 'centre') b.letters(front, name, o.tower === 'side' ? -W0 * 0.12 : 0, top + 1.25, near ? 1.7 : 1.7, o.tower === 'centre' ? 0.75 : 0.02, { glow: 1, colour: o.neon, most: W0 * 0.55 }); if (near && o.tower !== 'centre') for (const s of [-1, 1]) b.box((o.tower === 'side' ? -W0 * 0.12 : 0) + s * 2, top + 1.1, zf - 0.08, 0.08, 1.7, 0.08, '#5a6064', 'fklr'); }
}

/* ---------- Shops and blocks of flats ---------- */
const SHOPS = [
  { wall: '#f4e9d2', trim: '#fffaf0', roof: 'step', shutters: '#6f9ea1' }, { wall: '#c98a74', trim: '#f3e6d2', roof: 'flat', brick: true }, { wall: '#c3e0dd', trim: '#ffffff', roof: 'wave' },
  { wall: '#f6d6cc', trim: '#fff6ea', roof: 'hip', shutters: '#7a4a5e' }, { wall: '#f4f1e8', trim: '#4f7d8d', roof: 'flat', wood: true }, { wall: '#f0d794', trim: '#fff8e4', roof: 'step', shutters: '#8c9a66' },
];
function shop(b, w, d, floors, look) {
  const o = SHOPS[look % SHOPS.length], { near, far } = b, G = 3.9, P = plan(w - 0.3, d - 0.3), W = P.walls[0], H = G + (floors - 1) * FLOOR, half = W.len / 2; foot(b, P);
  if (far) { glowLine(b, { ...W }, -half, half, G - 0.75, G - 0.35, 0.06, NEONS[look % 6]); facade(b, P, { floors: 1, from: 0, h: G, wall: shade(SHOP_TONES[(look * 3) % 16], 0.9), kind: KIND.shop, win: 0.86, sill: 0.4, head: 2.9, bay: 4, only: (g) => g.id === 0 }); b.on(S.plaster); ring(b, P, 0, G, 0, o.wall, o.wall, (g) => g.id !== 0); }
  else { shops(b, W, -half, half, G, { first: look * 3, wall: o.wall, awnings: look % 3 === 2 ? 'plain' : 'striped' }); facade(b, P, { floors: 1, from: 0, h: G, wall: o.wall, only: (g) => g.id !== 0, bays: (g) => (g.id === 2 ? 2 : g.len > 8 ? 1 : 0), win: 0.3 }); }
  if (floors > 1) facade(b, P, { y: G, floors: floors - 1, wall: o.wall, surface: o.brick ? S.stone : S.plaster, bays: (g) => max(1, round(g.len / (g.id % 2 ? 4.2 : 2.9))), win: 0.46, head: 2.45 });
  if (!far) { // ledges, and frames round the windows above the shops
    b.on(S.stone); band(b, P, G - 0.06, G + 0.12, 0, 0.12, o.trim);
    if (near && floors > 1) { const n = max(1, round(W.len / 2.9)), s = W.len / n; for (let f = 1; f < floors; f++) for (let k = 0; k < n; k++) { const u = -half + (k + 0.5) * s, y = G + (f - 1) * FLOOR, ww = s * 0.46; b.on(S.stone).slab(W, u - ww / 2 - 0.12, u + ww / 2 + 0.12, y + 0.83, y + 0.95, 0, 0.14, o.trim, 'tblr'); b.slab(W, u - ww / 2 - 0.12, u + ww / 2 + 0.12, y + 2.45, y + 2.62, 0, 0.1, o.trim, 'tblr'); if (o.shutters) for (const q of [-1, 1]) b.on(S.plain).slab(W, u + q * (ww / 2 + 0.24) - 0.2, u + q * (ww / 2 + 0.24) + 0.2, y + 0.9, y + 2.5, 0, 0.06, o.shutters, 'lr'); if (o.wood && k % 2) clad(b, W, u - s / 2 - 0.35, u - s / 2 + 0.35, G + 0.2, H, 0.03, '#a9794c'); } }
  }
  if (o.roof === 'hip') return pitched(b, 0, 0, w - 0.8, d - 0.8, H, min(2.6, d * 0.2), '#b3563a', { shape: 'hip', over: 0.4, wall: o.wall });
  b.on(S.plaster); parapet(b, P, H, 0.7, o.wall, { cap: o.trim }); roofTop(b, P, H, { house: floors > 2, wall: o.wall });
  if (o.roof === 'step') for (const [k, f] of far ? [[0.5, 1.5]] : [[0.72, 1.2], [0.42, 1.9]]) { b.on(S.plaster).slab(W, -half * k, half * k, H + 0.5, H + f, -0.3, 0.02 + f * 0.01, o.wall, far ? '' : 'tlr'); if (near) { b.on(S.stone).slab(W, -half * k - 0.06, half * k + 0.06, H + f, H + f + 0.12, -0.36, 0.1, o.trim, 'tblr'); b.flat(WB(W, 0.3), -half * k, half * k, H + 0.5, H + f, 0, shade(o.wall, 0.8)); } }
  if (o.roof === 'wave' && !far) { const n = near ? 12 : 5; b.on(S.plaster); for (let k = 0; k < n; k++) { const f = (v) => H + 0.7 + 1.1 * max(0, cos(v * 1.5)), u0 = -half * 0.75 + (k / n) * half * 1.5, u1 = u0 + (half * 1.5) / n, t = (u) => f(u / (half * 0.75)); b.quad(b.on3(W, u0, H + 0.5, 0.03), b.on3(W, u1, H + 0.5, 0.03), b.on3(W, u1, t(u1), 0.03), b.on3(W, u0, t(u0), 0.03), o.trim); b.quad(b.on3(W, u0, t(u0), 0.03), b.on3(W, u1, t(u1), 0.03), b.on3(W, u1, t(u1), -0.3), b.on3(W, u0, t(u0), -0.3), o.trim); b.quad(b.on3(W, u1, H + 0.5, -0.3), b.on3(W, u0, H + 0.5, -0.3), b.on3(W, u0, t(u0), -0.3), b.on3(W, u1, t(u1), -0.3), shade(o.trim, 0.8)); } }
  if (look % 2 === 1 && !far) { // a sign that stands out over the pavement
    const y = G + 0.5, X = half - 0.5, E = turned(W, X, 1); b.on(S.metal).slab(W, X - 0.05, X + 0.05, y + 1.1, y + 1.16, 0, 1.1, '#3a3f44', 'tblr'); b.on(S.plain).slab(W, X - 0.07, X + 0.07, y, y + 1.05, 0.15, 1.1, SHOP_TONES[(look * 3) % 16], 'tblr'); b.neon('#ff5a4a', [b.on3(E, -1.12, y - 0.03, 0.09), b.on3(E, -0.13, y - 0.03, 0.09), b.on3(E, -0.13, y + 1.08, 0.09), b.on3(E, -1.12, y + 1.08, 0.09), b.on3(E, -1.12, y - 0.03, 0.09)], 0.04);
  }
}
const WB = (W, o) => ({ x: W.x - W.nx * o, z: W.z - W.nz * o, ux: -W.ux, uz: -W.uz, nx: -W.nx, nz: -W.nz, len: W.len }); // the back of a wall
const BLOCKS = [
  { wall: '#f3e6cc', trim: '#fffaf0', balcony: 'some', rail: 'bars', shops: true, roof: 'hip' }, { wall: '#f7f3ea', trim: '#e3a07c', balcony: 'full', rail: 'solid' },
  { wall: '#d3a089', trim: '#f6e7d2', balcony: 'pairs', rail: 'bars', shops: true, brick: true }, { wall: '#c3dbe2', trim: '#ffffff', balcony: 'full', rail: 'glass', shops: true },
  { wall: '#f1d6cf', trim: '#fff4ea', balcony: 'pairs', rail: 'lines', r: 2.4 }, { wall: '#d6dcc3', trim: '#fdfbf2', balcony: 'some', rail: 'solid', shops: true, wood: true },
];
function block(b, w, d, floors, look) {
  const o = BLOCKS[look % BLOCKS.length], { near, far } = b, G = 3.8, out = 1.1, D = d - out, z0 = -out / 2, P = plan(w - 0.3, D, { z: z0, r: far || !o.r ? 0 : [o.r, 0, 0, o.r], parts: near ? 4 : 2 }), W = P.walls[0], half = W.len / 2, H = G + (floors - 1) * FLOOR, n = max(2, round(W.len / 3.5)), s = W.len / n; foot(b, P);
  if (o.shops && !far) { shops(b, W, -half, half, G, { first: look * 2 + 1, wall: shade(o.wall, 0.95), awnings: look % 2 ? 'plain' : 'striped' }); facade(b, P, { floors: 1, from: 0, h: G, wall: o.wall, only: (g) => g.id !== 0, win: 0.4 }); }
  else facade(b, P, { floors: 1, from: 0, h: G, wall: shade(o.wall, 0.92), kind: o.shops ? KIND.shop : KIND.home, win: o.shops ? 0.8 : 0.5, sill: o.shops ? 0.4 : 0.9, head: 2.7, bays: (g) => max(1, round(g.len / 3.5)) });
  if (floors > 1) facade(b, P, { y: G, floors: floors - 1, wall: o.wall, surface: o.brick ? S.stone : S.plaster, win: 0.52, sill: o.balcony === 'full' ? 0.15 : 0.85, head: 2.5, bays: (g) => (g.id === 0 ? n : max(1, round(g.len / 3.6))) });
  if (!far) {
    b.on(S.stone); band(b, P, G - 0.1, G + 0.12, 0, 0.16, o.trim); band(b, P, H - 0.05, H + 0.15, 0, 0.2, o.trim);
    for (let f = 1; f < floors; f++) {
      const y = G + (f - 1) * FLOOR + 0.1;
      if (o.balcony === 'full') { for (let k = 0; k < n; k += 2) { const m = min(2, n - k); balcony(b, W, -half + (k + m / 2) * s, m * s - 0.25, y, out, { rail: o.rail, colour: o.trim }); } }
      else for (let k = 0; k < n; k++) if (o.balcony === 'pairs' ? k % 3 !== 1 : (k + f) % 3 === 1) balcony(b, W, -half + (k + 0.5) * s, s * 0.78, y + 0.02, 1, { rail: floors * n > 36 && o.rail === 'lines' ? 'glass' : o.rail, colour: o.trim }); else if (near && floors < 9) b.on(S.stone).slab(W, -half + (k + 0.5) * s - s * 0.31, -half + (k + 0.5) * s + s * 0.31, y + 0.62, y + 0.76, 0, 0.13, o.trim, 'tblr');
      if (near && floors < 8) for (const E of [P.walls[1], P.walls[3]]) { const q = max(1, round(E.len / 3.6)); for (let k = 0; k < q; k++) if (b.r() < 0.35) b.on(S.metal).slab(E, -E.len / 2 + ((k + 0.5) * E.len) / q - 0.42, -E.len / 2 + ((k + 0.5) * E.len) / q + 0.42, y + 0.1, y + 0.6, 0, 0.32, '#d5d7d4', 'tblr'); }
    }
    if (o.wood) for (let k = 1; k < n; k += 3) clad(b, W, -half + k * s - 0.45, -half + k * s + 0.45, G + 0.12, H, 0.02, '#a87a4e');
    if (near && !o.shops) { door(b, W, 0, 0.1, 1.5, 2.4, '#3f5d63', { glass: true, frame: o.trim }); b.on(S.stone).slab(W, -1.5, 1.5, 2.85, 3.02, 0, 1.05, o.trim, 'tblr'); steps(b, W, 0, 2.2, 0.12, 1); for (const q of [-1, 1]) { b.on(S.stone).box(q * 3, 0, P.z + D / 2 + 0.45, 2.2, 0.45, 0.7, '#cfc6b6', 'flrt'); plant(b, q * 3.4, 0.45, P.z + D / 2 + 0.45, 0.4); plant(b, q * 2.6, 0.45, P.z + D / 2 + 0.45, 0.35, '#8b9c62'); } }
  }
  if (o.roof === 'hip') return pitched(b, 0, z0, w - 0.9, D - 0.6, H + 0.1, min(3, D * 0.2), '#b8593a', { shape: 'hip', over: 0.6, wall: o.wall, trim: o.trim });
  b.on(S.plaster); parapet(b, P, H, 0.9, o.wall, { cap: o.trim }); roofTop(b, P, H, { wall: shade(o.wall, 0.92), tank: look % 2 === 0 });
}

/* ---------- Offices and towers ---------- */
const OFFICES = [
  { wall: '#e4e1d8', kind: KIND.office, win: 0.995, sill: 0.95, head: 2.75, bandOut: 0.12, trim: '#b9b4a8' }, { wall: '#c9beab', kind: KIND.bronze, win: 0.72, sill: 0.12, head: 2.85, bay: 2.6, recess: 0.6, trim: '#8d8272' },
  { wall: '#f2f1ec', kind: KIND.blue, win: 0.995, sill: 0, head: FLOOR, bay: 2.2, slabs: true, trim: '#ffffff' }, { wall: '#9c5b45', kind: KIND.office, win: 0.66, sill: 0.8, head: 2.7, bay: 3, brick: true, trim: '#e2d3bd' },
  { wall: '#dfe3e2', kind: KIND.green, win: 0.995, sill: 0.5, head: 2.9, bay: 2.4, fins: true, trim: '#6f8f8a' },
];
const lobby = (b, P, G, wall, kind = KIND.lobby) => facade(b, P, { floors: 1, from: 0, h: G, wall, surface: S.stone, kind, win: 0.86, sill: 0.15, head: G - 0.9, bay: 4.2, recess: 0.5 });
const inkFor = (wall) => { const [r, g, c] = lin(wall); return r * 0.3 + g * 0.6 + c * 0.1 > 0.35 ? '#2a6e95' : '#fff4dc'; }; // letters that can be read on this wall
function entrance(b, P, G, colour, name, wall = '#ffffff') {
  const W = P.walls[0]; if (b.far) return; b.on(S.metal).slab(W, -3, 3, G - 1.05, G - 0.8, 0, 0.62, colour, 'tblr', '#fff3d8'); if (b.near) { for (const u of [-1.8, 0, 1.8]) b.on(S.plain, 1).flat({ ...W }, u - 0.5, u + 0.5, G - 0.98, G - 0.9, 0.63, '#fff0cc'); door(b, W, 0, 0.03, 2.4, G - 1.25, '#3a4146', { glass: true, frame: '#caccca', o: -0.2 }); }
  if (name) b.letters(W, name, 0, G - 0.62, 0.55, 0.12, { glow: 0.9, colour: inkFor(wall), most: W.len * 0.6 });
}
function office(b, w, d, floors, look) {
  const o = OFFICES[look % OFFICES.length], { near, far } = b, G = 4.4, P = plan(w - 0.9, d - 0.9, { r: far || look % 5 !== 2 ? 0 : [2.6, 0, 0, 2.6], parts: near ? 4 : 2 }), H = G + (floors - 1) * FLOOR; foot(b, P);
  lobby(b, P, G, shade(o.wall, 0.9)); entrance(b, P, G, o.trim, 'tower' + (look % 4), o.wall);
  if (floors > 1) facade(b, P, { y: G, floors: floors - 1, surface: o.brick ? S.stone : S.plaster, ...o });
  if (!far) {
    if (near) { b.on(S.stone); band(b, P, G - 0.12, G + 0.1, 0, 0.3, o.trim); }
    if (o.slabs) for (let f = 0; f < floors; f += near ? 1 : 2) { b.on(S.plaster); band(b, P, G + f * FLOOR - 0.12, G + f * FLOOR + 0.14, -0.1, 0.42, o.trim, undefined, shade(o.trim, 0.7)); }
    if (o.fins) for (const W of P.walls) { const n = max(2, round(W.len / (near ? 1.2 : 3.6))); for (let k = 0; k <= n; k++) { const u = -W.len / 2 + (k * W.len) / n; b.on(S.metal).slab(W, u - 0.04, u + 0.04, G + 0.15, H, 0, 0.4, k % 4 ? '#eef0ee' : o.trim, 'lr'); } }
    if (o.brick && near) { b.on(S.stone); for (let f = 1; f < floors; f++) band(b, P, G + (f - 1) * FLOOR + 0.66, G + (f - 1) * FLOOR + 0.8, 0, 0.12, o.trim); }
  }
  b.on(o.brick ? S.stone : S.plaster); parapet(b, P, H, 1.1, o.wall, { cap: o.trim }); roofTop(b, P, H, { wall: '#cfcbc1', tank: o.brick });
  if (!far && floors > 3) b.letters(P.walls[0], 'tower' + ((look + 1) % 4), P.walls[0].len * 0.2, H + 0.16, 0.85, 0.1, { glow: 1, colour: inkFor(o.wall), most: P.walls[0].len * 0.4 });
}
const TOWERS = [ // glass and concrete; steps: [part of the floors, part of the width, part of the depth]
  { wall: '#dfe5e8', kind: KIND.blue, glass: true, steps: [[0.55, 1, 1], [0.3, 0.82, 0.82], [0.15, 0.6, 0.62]], crown: 'frame', light: '#bfe6ff', trim: '#f4f7f8' },
  { wall: '#d9cbb2', kind: KIND.bronze, win: 0.52, steps: [[0.62, 1, 1], [0.25, 0.78, 0.78], [0.13, 0.52, 0.52]], crown: 'spire', light: '#ffcf86', piers: true, trim: '#f2e7d2' },
  { wall: '#fbfbf8', kind: KIND.green, glass: true, steps: [[1, 1, 1]], r: 0.24, waves: true, crown: 'ring', light: '#8ff0e2', trim: '#ffffff' },
  { wall: '#8fa3ae', kind: KIND.blue, glass: true, steps: [[1, 1, 1]], split: true, crown: 'slope', light: '#d8ecff', trim: '#e6ebed' },
  { wall: '#efe9dc', kind: KIND.office, win: 0.7, steps: [[0.8, 1, 1], [0.2, 0.74, 0.8]], crown: 'box', light: '#ffb56a', r: 0.1, trim: '#c78f68' },
  { wall: '#ccd8d4', kind: KIND.green, glass: true, steps: [[0.72, 1, 1], [0.28, 0.6, 0.92]], crown: 'frame', light: '#a8ffd2', trim: '#f0f5f2', fins: true },
];
function tower(b, w, d, floors, look) {
  const o = TOWERS[look % TOWERS.length], { near, far } = b, G = 6.4, w0 = w - 1, d0 = d - 1, podium = floors > 12 && w > 18 && !o.split && o.kind !== KIND.office ? 2 : 0;
  const base = plan(w0, d0, { r: far || !o.r ? 0 : min(w0, d0) * o.r, parts: near ? (o.glass ? 3 : 2) : 2 }); foot(b, base); lobby(b, base, G, blend(o.wall, '#8d8a84', 0.25)); entrance(b, base, G, o.trim, 'tower' + (look % 4), o.wall);
  let y = G, from = 1, P = base, left = floors - 1; const total = left, big = total > 24;
  const lights = (Q, h0, h1, out) => { glowBand(b, Q, h0, h1, out, o.light, look % 2 ? 2 : 0); b.on(S.plain, 1); };
  if (podium && !far) { facade(b, base, { y, floors: podium, from, surface: S.stone, wall: o.wall, kind: o.kind, win: 0.8, sill: 0.4, head: 2.8, bay: 4.2, recess: 0.4 }); y += podium * FLOOR; from += podium; left -= podium; b.on(S.stone); parapet(b, base, y, 0.9, o.wall, { cap: o.trim }); if (near) for (let k = 0; k < 6; k++) plant(b, -w0 * 0.42 + k * w0 * 0.168, y + 0.3, d0 / 2 - 0.9, 0.6, k % 2 ? '#738a58' : '#64804e'); }
  const shrink = podium ? 0.9 : 1;
  o.steps.forEach(([part, kw, kd], i) => {
    const n = i === o.steps.length - 1 ? left : min(left, max(1, round(total * part) - (i ? 0 : podium))); if (n <= 0) return; left -= n;
    const W = w0 * kw * shrink, D = d0 * kd * shrink; P = plan(W, D, { r: far || !o.r ? 0 : min(W, D) * o.r, parts: near ? (o.glass ? 3 : 2) : 2 });
    const style = o.glass ? { win: 0.995, sill: 0, head: FLOOR, recess: 0.02, bay: 3 } : { win: o.win, sill: 0.7, head: 2.75, recess: 0.42, bay: 3.1, pier: o.piers ? shade(o.wall, 1.08) : o.wall, pierOut: o.piers && near ? 0.22 : 0 };
    if (o.split && !far) { // two slabs of glass that stand side by side with a dark gap and different heights
      for (const s of [-1, 1]) { const extra = s > 0 ? 0 : -3, Q = plan(W * 0.47, D * (s > 0 ? 1 : 0.86), { x: s * W * 0.265 }); facade(b, Q, { y, floors: max(1, n + extra), from, wall: o.wall, kind: o.kind, surface: S.metal, ...style }); details(Q, y, max(1, n + extra)); b.on(S.plain); parapet(b, Q, y + max(1, n + extra) * FLOOR, 1.2, o.trim, { cap: o.trim }); if (s > 0) P = Q; }
      b.on(S.stone).box(0, y, 0, W * 0.08, (n - 1) * FLOOR, D * 0.7, '#4d565c', 'fkt');
    } else { facade(b, P, { y, floors: n, from, wall: o.wall, kind: o.kind, surface: o.glass ? S.metal : S.plain, ...style }); details(P, y, n); }
    if (!i && !far && !o.r && !o.split) for (const s of [-1, 1]) b.neon(look % 2 ? '#ff5aa5' : '#3f8cff', [[s * (W / 2 + 0.12), y + 0.4, D / 2 + 0.12], [s * (W / 2 + 0.12), y + n * FLOOR, D / 2 + 0.12]], 0.16, 0);
    y += n * FLOOR; from += n;
    if (i < o.steps.length - 1) { b.on(S.plain); far ? lid(b, P, y, 0, '#a8a093') : parapet(b, P, y, 1, o.trim, { cap: o.trim }); if (!far) lights(P, y + 0.25, y + 0.55, 0.03); }
  });
  function details(Q, y0, n) {
    if (far) return; const each = near ? (o.waves ? (big ? 3 : 2) : big ? 6 : 4) : o.waves ? 4 : 8;
    if (o.glass) for (let f = each; f < n; f += each) { b.on(S.plain); band(b, Q, y0 + f * FLOOR - 0.14, y0 + f * FLOOR + 0.14, -0.03, o.waves ? 0.48 : 0.18, o.trim, undefined, shade(o.trim, 0.7)); }
    if (near && (o.glass && !o.waves)) for (const W of Q.walls) { const m = max(2, round(W.len / (o.fins ? 1.5 : 3))); b.on(S.metal); for (let k = 0; k <= m; k++) { const u = -W.len / 2 + (k * W.len) / m; b.slab(W, u - 0.05, u + 0.05, y0, y0 + n * FLOOR, -0.02, k % (o.fins ? 2 : 3) ? 0.14 : 0.32, o.trim, 'lr'); } }
  }
  const { w: W, d: D, x: X } = P; b.on(S.plain);
  if (o.crown === 'frame') { far ? lid(b, P, y, 0, '#a8a093') : parapet(b, P, y, 1, o.trim, { cap: o.trim }); const Q = plan(W - 0.8, D - 0.8), h = near ? 4.6 : 4.6; b.on(S.plain, 1); ring(b, plan(W * 0.7, D * 0.7), y, y + 3.4, 0, shade(o.light, 0.55), o.light); b.on(S.metal); lid(b, plan(W * 0.7, D * 0.7), y + 3.4, 0, '#8e979c'); if (!far) { band(b, Q, y + h - 0.35, y + h, -0.35, 0, o.trim); for (const G2 of Q.walls) { const n = max(2, round(G2.len / (near ? 3 : 7))); for (let k = 0; k <= n; k++) { const u = -G2.len / 2 + 0.17 + ((G2.len - 0.34) * k) / n; b.slab(G2, u - 0.13, u + 0.13, y, y + h - 0.35, -0.26, 0, o.trim, near ? 'lr' : ''); } } } }
  if (o.crown === 'spire') { let q = y; for (const [k, h] of far ? [[0.6, 9.6]] : [[0.8, 3.4], [0.55, 3.2], [0.3, 3]]) { const Q = plan(W * k, D * k); b.on(S.plain); ring(b, Q, q, q + h, 0, o.trim); b.on(S.stone); lid(b, Q, q + h, 0, '#a59a86'); b.on(S.plain, 1); if (!far) { ring(b, Q, q + h - 0.5, q + h - 0.15, 0.04, o.light); for (const G2 of Q.walls) for (const u of near ? [-0.3, 0, 0.3] : [0]) b.flat(G2, u * G2.len - 0.3, u * G2.len + 0.3, q + 0.3, q + h - 0.8, 0.03, shade(o.light, 0.5), o.light); } q += h; } b.on(S.metal).tube(X, q, 0, 0.35, 9, far ? 3 : 6, '#e9e0cb', { r1: 0.05, cap: false }); if (!far) b.on(S.plain, 1).box(X, q + 9, 0, 0.3, 0.3, 0.3, '#ff4a3a'); }
  if (o.crown === 'ring') { b.on(S.plain); parapet(b, P, y, 1.6, o.trim, { cap: o.trim }); lights(P, y + 0.4, y + 0.9, 0.04); if (!far) { const Q = plan(W * 0.6, D * 0.6, { r: min(W, D) * 0.14, parts: near ? 5 : 2 }); b.on(S.plain); ring(b, Q, y, y + 3.6, 0, o.wall); b.on(S.stone); lid(b, Q, y + 3.6, 0, '#a9aaa6'); lights(Q, y + 3, y + 3.3, 0.05); } }
  if (o.crown === 'slope') { const W2 = W / 2, D2 = D / 2, h = far ? 5 : W * 0.55; b.on(S.glass); b.quad([X - W2, y + 1, D2], [X + W2, y + 1, D2], [X + W2, y + 1 + h, -D2], [X - W2, y + 1 + h, -D2], '#5f8ba6', '#9cc6dc'); b.on(S.metal); b.tri([X + W2, y + 1, D2], [X + W2, y + 1, -D2], [X + W2, y + 1 + h, -D2], o.trim); b.tri([X - W2, y + 1, -D2], [X - W2, y + 1, D2], [X - W2, y + 1 + h, -D2], o.trim); b.quad([X + W2, y + 1, -D2], [X - W2, y + 1, -D2], [X - W2, y + 1 + h, -D2], [X + W2, y + 1 + h, -D2], o.trim); if (!far) { b.on(S.plain, 1); b.bar([X - W2, y + 1.05, D2 + 0.05], [X - W2, y + 1.05 + h, -D2 + 0.05], 0.22, o.light); b.bar([X + W2, y + 1.05, D2 + 0.05], [X + W2, y + 1.05 + h, -D2 + 0.05], 0.22, o.light); } }
  if (o.crown === 'box') { b.on(S.plain); parapet(b, P, y, 1, o.wall, { cap: o.trim }); if (!far) { const Q = plan(W * 0.62, D * 0.62); b.on(S.metal); ring(b, Q, y, y + 3.2, 0, o.trim); lid(b, Q, y + 3.2, 0, '#8d8a83'); b.on(S.plain, 1); ring(b, Q, y + 3.2, y + 3.5, -0.05, o.light); } }
  if (near) { for (let k = 0; k < 3; k++) machine(b, X - W * 0.12 + k * 2.2, y + 0.05, -D * 0.38, 1.7, 1.2, 1.3); if (o.crown !== 'spire' && o.crown !== 'slope') { b.on(S.metal).tube(X + W * 0.2, y + 3.4, -D * 0.1, 0.12, 7, 5, '#d9dcdc', { r1: 0.04 }); b.on(S.plain, 1).box(X + W * 0.2, y + 10.4, -D * 0.1, 0.22, 0.22, 0.22, '#ff4a3a'); } }
}

/* ---------- Harbour and country ---------- */
function warehouse(b, w, d, floors, look) {
  const k = look % 4, { near, far } = b, H = max(6, floors * 4.4 + 1.6), D0 = d - 1.3, Z0 = -0.5, P = plan(w - 0.3, D0, { z: Z0 }), tones = [['#5f93a8', '#e9edec'], ['#b5533c', '#efe3cf'], ['#d9d6cc', '#d98a2b'], ['#4f7f6c', '#f0ede2']][k]; foot(b, P);
  for (const W of P.walls) { const half = W.len / 2; if (k === 1) { b.on(S.stone).flat(W, -half, half, 0, H, 0, tones[0]); } else { b.on(S.stone).flat(W, -half, half, 0, 1.1, 0.02, '#a7a196'); clad(b, W, -half, half, 1.1, H, 0, tones[0], KIND.sheet, S.metal); } if (!far) { b.on(S.plain).slab(W, -half, half, H - 0.75, H - 0.35, 0, 0.05, tones[1], 'b'); if (near) for (let u = -half + 0.12; u <= half; u += (W.len - 0.24) / (W.id ? max(2, round(W.len / 6)) : max(1, floor(W.len / 7.5)))) b.on(S.metal).slab(W, u - 0.12, u + 0.12, 0, H, 0, 0.12, shade(tones[0], 0.75), 'lr'); } }
  if (k === 2 && !far) { // teeth with glass that look to the north
    const n = max(2, round(w / 7)), s = (w - 0.3) / n, D = D0 / 2; b.at(0, 0, Z0); for (let i = 0; i < n; i++) { const x0 = -w / 2 + 0.15 + i * s, x1 = x0 + s; b.on(S.metal).quad([x0, H, D], [x1, H + 2.3, D], [x1, H + 2.3, -D], [x0, H, -D], '#b9beb9'); b.on(S.glass, 0.5).quad([x1, H, D], [x1, H, -D], [x1, H + 2.3, -D], [x1, H + 2.3, D], '#53707c', '#8fb0bd'); b.on(S.metal).tri([x0, H, D], [x1, H, D], [x1, H + 2.3, D], tones[0]); b.tri([x1, H, -D], [x0, H, -D], [x1, H + 2.3, -D], tones[0]); } b.at();
  } else pitched(b, 0, Z0, w - 0.3, D0, H, min(w, d) * 0.14, k === 1 ? '#8a8f8f' : '#aab1b0', { sheet: true, over: 0.3, wall: tones[0], trim: tones[1] });
  const W = P.walls[0], n = max(1, floor(W.len / 7.5)), s = W.len / n; if (far) { b.on(S.paint).flat(W, -W.len * 0.4, W.len * 0.4, 0, 3.9, 0.04, shade(tones[1], 0.7)); return; }
  for (let i = 0; i < n; i++) { const u = -W.len / 2 + (i + 0.5) * s; garageDoor(b, W, u, 0.05, 3.8, 4, i % 3 === 1 ? '#c9862f' : '#cdd3d2', 0.02); if (near) { b.on(S.metal).slab(W, u - 2.2, u + 2.2, 4.4, 4.5, 0, 0.9, shade(tones[0], 0.7), 'tblr'); b.on(S.plain, 1).slab(W, u - 0.3, u + 0.3, 4.75, 4.9, 0, 0.3, '#ffe9bd', 'tblr'); for (const q of [-1, 1]) b.on(S.plain).box(u + q * 2.35, 0, P.z + P.d / 2 + 0.45, 0.2, 0.95, 0.2, '#f0b429'); } }
  if (near) { door(b, W, -W.len / 2 + 1.1, 0.05, 1, 2.2, '#4a5b66'); for (const E of [P.walls[1], P.walls[3]]) for (let u = -E.len / 2 + 2.5; u < E.len / 2 - 2; u += 4.5) win(b, E, u, H * 0.55, 2.2, 1, { kind: KIND.office, frame: '#6a7072' }); }
  for (let i = 0; i < (near ? 3 : 1); i++) { b.on(S.metal).tube(-w * 0.25 + i * w * 0.25, H + min(w, d) * 0.06, w > d ? -d * 0.2 : -d * 0.3 + i * 2, 0.45, min(w, d) * 0.09 + 0.7, near ? 9 : 5, '#c4c9c8'); }
}
function tank(b, w, d, floors, look) {
  const { near, far } = b, r = min(w, d) / 2 - 0.35, n = near ? 28 : far ? 6 : 14, k = look % 3;
  if (k === 1) { // a ball on legs
    const R = r, cy = R + 2.4, rows = near ? 10 : far ? 2 : 6, C = lin('#eef0ec'), S2 = lin('#3f8fa5'), m = far ? 7 : n, i = b.s.length; b.on(S.paint);
    for (let j = 0; j <= rows; j++) for (let q = 0; q <= m; q++) { const e = (j / rows - 0.5) * PI, a = (q / m) * TAU, x = cos(e) * sin(a), y = sin(e), z = cos(e) * cos(a); b.v(x * R, cy + y * R, z * R, x, y, z, abs(y) < 0.12 ? S2 : C); }
    for (let j = 0; j < rows; j++) for (let q = 0; q < m; q++) { const v = i + j * (m + 1) + q; if (j) b.ix.push(v, v + 1, v + m + 2); if (j < rows - 1) b.ix.push(v, v + m + 2, v + m + 1); }
    if (far) return; const legs = near ? 10 : 5; for (let q = 0; q < legs; q++) { const a = (q / legs) * TAU, x = sin(a) * R * 0.95, z = cos(a) * R * 0.95; b.on(S.metal).tube(x, -1, z, 0.2, cy + 1, near ? 7 : 4, '#dfe3e0', { cap: false }); if (near) { const a2 = ((q + 1) / legs) * TAU; b.bar([x, 0.6, z], [sin(a2) * R * 0.95, cy - 1.6, cos(a2) * R * 0.95], 0.09, '#b9c0be'); } } b.box(0, 0, 0, 0.6, 2.6, 0.6, '#9fa7a6', 'fklr'); return;
  }
  const H = max(5, floors * FLOOR + 1.6), tone = k ? '#d9d2bf' : '#f0f0ea'; b.on(S.stone).tube(0, -FOUNDATION, 0, r + 0.25, FOUNDATION + 0.25, n, '#8f897e'); b.on(S.paint).tube(0, 0.25, 0, r, H, n, tone, { cap: false }); b.tube(0, H + 0.25, 0, r, r * 0.16, n, shade(tone, 0.9), { r1: 0.4 });
  b.tube(0, H * 0.72, 0, r + 0.02, H * 0.13, n, k ? '#c0503a' : '#2f8fa3', { cap: false }); if (far) return;
  if (near) { b.on(S.metal); for (let y = 2.2; y < H; y += 2.4) b.tube(0, y, 0, r + 0.05, 0.09, n, shade(tone, 0.8), { cap: false }); // steps that wind round the tank
    const st = min(36, round(H / 0.3)); for (let q = 0; q < st; q++) { const a = 0.4 + (q / st) * 1.9, y = 0.3 + (q / st) * H, X = sin(a), Z = cos(a); b.at(X * (r + 0.02), y, Z * (r + 0.02), a); b.box(0, 0, 0.35, 0.42, 0.06, 0.7, '#8b9395', 'ftlr'); if (q % 4 === 0) b.box(0, 0, 0.68, 0.05, 1.05, 0.05, '#d9a92e', 'fklr'); b.at(); }
    const pts = []; for (let q = 0; q <= 14; q++) { const a = 0.4 + (q / 14) * 1.9; pts.push([sin(a) * (r + 0.72), 1.35 + (q / 14) * H, cos(a) * (r + 0.72)]); } for (let q = 0; q < 14; q++) b.bar(pts[q], pts[q + 1], 0.06, '#d9a92e');
    for (let q = 0; q < 16; q++) { const a = (q / 16) * TAU, a2 = ((q + 1) / 16) * TAU; b.bar([sin(a) * (r - 0.1), H + 1.2, cos(a) * (r - 0.1)], [sin(a2) * (r - 0.1), H + 1.2, cos(a2) * (r - 0.1)], 0.05, '#d9a92e'); b.box(sin(a) * (r - 0.1), H + 0.2, cos(a) * (r - 0.1), 0.05, 1, 0.05, '#d9a92e', 'fklr'); } b.bar([0, 0.7, r], [0, 0.7, r + 0.33], 0.4, '#7f8789', true); }
}
function crane(b, w, d, floors, look) { // a harbour crane: a gate on rails with a long arm over the water at +z
  const { near, far } = b, H = max(18, floors * FLOOR), X = w / 2 - 0.6, Z = d / 2 - 1.2, C = ['#2f7fa8', '#d8642c', '#d9a42a'][look % 3], W = '#eef0ec', t = far ? 1.3 : 0.9; b.on(S.paint);
  if (far) { for (const x of [-X, X]) { b.box(x, 0, 0, t, H, 1.6, C, 'flrk'); } b.box(0, H, 0, w * 0.5, 1.6, d + 18, C, 'flrkb'); b.box(0, H + 1.6, -Z * 0.4, 3.4, 3, 5, W, 'flrkt'); b.bar([0, H + 1, -Z], [0, H + 11, 0], 0.9, C); return; }
  for (const x of [-X, X]) { for (const z of [-Z, Z]) { b.bar([x, 0.9, z], [x * 0.8, H, z * 0.72], t, C); b.on(S.metal).box(x, -0.3, z, 1, 1.2, 2.2, '#4a5054'); b.on(S.paint); } b.bar([x * 0.95, H * 0.42, -Z * 0.9], [x * 0.95, H * 0.42, Z * 0.9], 0.7, C); if (near) { b.bar([x * 0.95, H * 0.42, -Z * 0.9], [x * 0.82, H * 0.95, Z * 0.74], 0.35, C); b.bar([x * 0.95, H * 0.42, Z * 0.9], [x * 0.82, H * 0.95, -Z * 0.74], 0.35, C); } }
  for (const z of [-Z * 0.72, Z * 0.72]) b.bar([-X * 0.8, H, z], [X * 0.8, H, z], 0.8, C, true);
  const a0 = -d * 0.5 - 8, a1 = d * 0.5 + 24, h0 = H + 0.6, h1 = H + 2.6; for (const x of [-1.5, 1.5]) { b.bar([x, h0, a0], [x, h0, a1], 0.45, C, true); b.bar([x, h1, a0], [x, h1, a1], 0.35, C, true); const n = near ? round((a1 - a0) / 3) : 5; for (let k = 0; k < n; k++) { const p = a0 + ((a1 - a0) * k) / n, q = a0 + ((a1 - a0) * (k + 1)) / n; b.bar([x, k % 2 ? h1 : h0, p], [x, k % 2 ? h0 : h1, q], near ? 0.18 : 0.3, C); if (near) b.bar([x * -1, k % 2 ? h1 : h0, p], [x, k % 2 ? h1 : h0, p], 0.16, C); } }
  for (const x of [-1.5, 1.5]) { b.bar([x, h1, -Z * 0.7], [x * 0.3, H + 13, 0], 0.5, C); b.bar([x, h1, Z * 0.7], [x * 0.3, H + 13, 0], 0.5, C); } b.on(S.metal); for (const z of [a0 + 1, a1 - 1, (a1 + Z) / 2]) for (const x of near ? [-1.5, 1.5] : [0]) b.bar([x * 0.3, H + 13, 0], [x, h1, z], 0.1, '#6a7276');
  b.on(S.paint).box(0, h1 + 0.2, -Z - 2, 3.6, 3, 6, W); b.box(1.2, H - 2.6, Z + 4, 2, 2.3, 2.3, W, 'fklrtb'); b.on(S.glass, 0.8).box(1.2, H - 1.9, Z + 5.17, 1.8, 1.3, 0.02, '#4b6876', 'f'); if (near) { b.box(2.21, H - 1.9, Z + 4.3, 0.02, 1.2, 1.4, '#4b6876', 'r'); b.on(S.metal); for (const x of [-0.6, 0.6]) b.bar([x, h0, Z + 9], [x, H * 0.45, Z + 9], 0.05, '#4a5054'); b.on(S.paint).box(0, H * 0.45 - 0.4, Z + 9, 2.4, 0.4, 0.7, '#e2b02e', 'fklrtb'); for (let k = 0; k < 10; k++) b.on(S.metal).bar([-X + 0.4, 1 + (k * H * 0.9) / 10, -Z + (k % 2 ? 0 : 1.6)], [-X + 0.6, 1 + ((k + 1) * H * 0.9) / 10, -Z + (k % 2 ? 1.6 : 0)], 0.3, '#8d9598'); }
  b.on(S.plain, 1); for (const z of [a0, 0, a1]) b.box(0, z ? h1 + 0.2 : H + 13, z, 0.4, 0.4, 0.4, '#ff4a3a', 'fklrt'); b.box(0, h0 - 0.4, Z + 1, 1.6, 0.12, 0.6, '#fff1cf', 'b');
}
function barn(b, w, d, floors, look) {
  const { near, far } = b, k = look % 3, red = ['#a8382b', '#8b6b4a', '#e9e4d6'][k], trim = ['#f4efe2', '#e6dcc6', '#4d6b57'][k], silo = k === 0 && w > 11, W0 = silo ? w - 4.2 : w - 1, D = d - 1, x = silo ? 1.9 : 0, H = 3.4 + (floors > 1 ? 1.2 : 0), P = plan(W0, D, { x }); foot(b, P); for (const W of P.walls) clad(b, W, -W.len / 2, W.len / 2, 0, H, 0, red, KIND.sheet);
  const L = D / 2 + 0.4, a = W0 / 2, prof = [[-a - 0.35, H - 0.3], [-a * 0.62, H + a * 0.62], [0, H + a * 0.95], [a * 0.62, H + a * 0.62], [a + 0.35, H - 0.3]]; b.on(S.metal); for (let i = 0; i < 4; i++) { const [p, q] = [prof[i], prof[i + 1]]; b.quad([x + p[0], p[1], L], [x + q[0], q[1], L], [x + q[0], q[1], -L], [x + p[0], p[1], -L], k === 2 ? '#b8644a' : '#8d9596'); if (near) b.quad([x + p[0], p[1] - 0.12, -L], [x + q[0], q[1] - 0.12, -L], [x + q[0], q[1] - 0.12, L], [x + p[0], p[1] - 0.12, L], '#6d5a46'); }
  for (const s of [1, -1]) { b.on(S.plain); const f = [[-a, H], [a, H], [a * 0.62, H + a * 0.6], [0, H + a * 0.92], [-a * 0.62, H + a * 0.6]].map(([u, y]) => [x + u * s, y, (s * D) / 2]); b.fan(f, red); if (!far) for (let i = 0; i < 4; i++) { const [p, q] = [prof[i], prof[i + 1]]; b.bar([x + p[0], p[1] - 0.12, s * L], [x + q[0], q[1] - 0.12, s * L], 0.14, trim, false, 0.24); } }
  const W = P.walls[0]; if (!far) { const cross = (u, y, s, h) => { b.on(S.plain).flat(W, u - s / 2, u + s / 2, y, y + h, 0.03, shade(red, 0.85)); const q = (i, j) => b.on3(W, u + i * s * 0.5, y + (j * h), 0.06); for (const [m, n] of [[[-1, 0], [1, 0]], [[1, 0], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, 0]], ...(near ? [[[-1, 0], [1, 1]], [[1, 0], [-1, 1]]] : [])]) b.bar(q(...m), q(...n), 0.14, trim, false, 0.1); }; for (const u of [-1.05, 1.05]) cross(u, 0.1, 2.05, 2.9); cross(0, H + 0.5, 1.5, 1.5); b.on(S.plain, 1).slab(W, -0.15, 0.15, 3.25, 3.45, 0, 0.3, '#ffe6b0', 'tblr'); if (near) for (const E of [P.walls[1], P.walls[3]]) for (let u = -E.len / 2 + 2; u < E.len / 2 - 1; u += 3.6) win(b, E, u, 1.2, 1, 1, { frame: trim }); }
  if (silo) { const r = 1.75, X = -w / 2 + r + 0.1, h = H + a * 0.8 + 1.4; b.on(S.metal).tube(X, -1, -D * 0.2, r, h + 1, near ? 16 : far ? 6 : 10, '#c6cbca', { cap: false }); b.tube(X, h, -D * 0.2, r + 0.08, 1.3, near ? 16 : far ? 6 : 10, '#9aa2a3', { r1: 0.15 }); if (near) for (let y = 1; y < h; y += 1.5) b.tube(X, y, -D * 0.2, r + 0.03, 0.08, 16, '#9aa2a3', { cap: false }); }
}

/* ---------- Landmarks: seen from far away, so their simple level keeps the outline ---------- */
function lighthouse(b, w, d, floors, look) {
  const { near, far } = b, H = floors * 2.6, r = w / 2 - 1.1, n = near ? 18 : far ? 6 : 10, red = look % 2 ? '#2f6f9e' : '#c8402f', at = (y) => r + (r * 0.62 - r) * (y / H), bands = far ? 2 : 5;
  b.on(S.stone).box(0, -FOUNDATION, 0, w - 0.4, FOUNDATION + 0.5, d - 0.4, '#a79d8c', far ? 'fklr' : 'fklrt'); b.on(S.plaster); for (let i = 0; i < bands; i++) { const y = 0.4 + (H * i) / bands; b.tube(0, y, 0, at(y), H / bands, n, i % 2 ? red : '#f4f1e8', { r1: at(y + H / bands), cap: i === bands - 1, caps: '#e6e0d2' }); }
  const T = H + 0.4; b.on(S.plain, 1).tube(0, T + 0.2, 0, 1, 1.9, far ? 4 : 8, '#fff2cc', { cap: false }); b.on(S.metal).tube(0, T + 2.1, 0, 1.6, 1.2, far ? 4 : 10, red, { r1: 0.1, cap: false }); if (far) return;
  b.tube(0, T - 0.1, 0, 2.6, 0.25, n, '#39434a'); for (let i = 0; i < (near ? 14 : 7); i++) { const m = near ? 14 : 7, a = (i / m) * TAU, c = ((i + 1) / m) * TAU, P = (t, y) => [sin(t) * 2.5, y, cos(t) * 2.5]; b.bar(P(a, T), P(a, T + 1.1), 0.06, '#39434a'); b.bar(P(a, T + 1.1), P(c, T + 1.1), 0.06, '#39434a'); }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; b.bar([sin(a) * 1.05, T, cos(a) * 1.05], [sin(a) * 1.05, T + 2.2, cos(a) * 1.05], 0.1, '#39434a'); } if (!near) return;
  for (let i = 0; i < 4; i++) { const y = 3 + (i * H) / 5; b.on(S.glass, 0.5).box(0, y, at(y + 0.5) - 0.1, 0.6, 1, 0.24, '#4b6876', 'flrt'); } b.on(S.bark).box(0, 0.5, at(1.5) - 0.05, 1.1, 2.1, 0.3, red, 'flrt');
}
function watertower(b, w, d, floors, look) {
  const { near, far } = b, H = floors * 2.5, R = 3.7, n = near ? 20 : far ? 6 : 12, tone = ['#eef0ea', '#a9d6d0'][look % 2], stripe = ['#3d93a6', '#e27d63'][look % 2], L = w / 2 - 0.35;
  b.on(S.metal); for (const x of [-L, L]) for (const z of [-L, L]) { if (!far || x === z) b.bar([x, -1, z], [x * 0.72, H, z * 0.72], far ? 0.5 : 0.36, '#c4cac8'); if (!far) { b.on(S.stone).box(x, -1, z, 0.7, 1.2, 0.7, '#9c968a'); b.on(S.metal); } }
  if (!far) { for (const f of [0.34, 0.67]) { const k = L * (1 - 0.28 * f), y = H * f, q = [[-k, -k], [k, -k], [k, k], [-k, k]]; q.forEach((a, i) => { const c = q[(i + 1) % 4]; b.bar([a[0], y, a[1]], [c[0], y, c[1]], 0.18, '#b4bab8'); if (near) b.bar([a[0], y, a[1]], [c[0] * 0.94, y + H * 0.31, c[1] * 0.94], 0.08, '#b4bab8'); }); } b.tube(0, -0.5, 0, 0.4, H, near ? 10 : 6, '#c4cac8', { cap: false }); }
  b.on(S.paint).tube(0, H - 1.2, 0, 1, 1.4, n, shade(tone, 0.82), { r1: R, cap: false }); if (far) b.tube(0, H + 0.2, 0, R, 4.1, n, tone, { cap: false }); else { b.tube(0, H + 0.2, 0, R, 1.6, n, tone, { cap: false }); b.tube(0, H + 1.8, 0, R + 0.02, 1.3, n, stripe, { cap: false }); b.tube(0, H + 3.1, 0, R, 1.2, n, tone, { cap: false }); } b.tube(0, H + 4.3, 0, R + 0.15, 1.5, n, shade(tone, 0.92), { r1: 0.2, cap: false });
  if (far) return; b.on(S.metal).tube(0, H, 0, R + 0.7, 0.12, n, '#8f9896'); if (near) { for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU, c = ((i + 1) / 20) * TAU, P = (t, y) => [sin(t) * (R + 0.65), H + y, cos(t) * (R + 0.65)]; b.bar(P(a, 0.1), P(a, 1.1), 0.05, '#8f9896'); b.bar(P(a, 1.1), P(c, 1.1), 0.05, '#8f9896'); } for (const x of [-0.25, 0.25]) b.bar([x, 0, L], [x, H, L * 0.72 + 0.3], 0.06, '#8f9896'); } b.on(S.plain, 1).box(0, H + 5.8, 0, 0.3, 0.3, 0.3, '#ff4a3a', 'fklrt');
}
function mast(b, w, d, floors) {
  const { near, far } = b, H = floors * FLOOR, L = w / 2 - 0.6, n = far ? 2 : near ? 12 : 6, k = (y) => L * (1 - 0.88 * (y / H)), Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; b.on(S.stone).box(0, -FOUNDATION, 0, w - 0.2, FOUNDATION + 0.3, d - 0.2, '#a39b8d', far ? 'fr' : 'fklrt');
  for (let i = 0; i < n; i++) { const y0 = (H * i) / n, y1 = (H * (i + 1)) / n, c = i % 2 ? '#f2f0ea' : '#d2452f'; b.on(S.metal); for (const [x, z] of far ? [[-1, -1], [1, 1]] : Q) b.bar([x * k(y0), y0, z * k(y0)], [x * k(y1), y1, z * k(y1)], far ? 0.55 : 0.3, c); if (far) continue; Q.forEach((a, j) => { const e = Q[(j + 1) % 4]; b.bar([a[0] * k(y0), y0, a[1] * k(y0)], [e[0] * k(y1), y1, e[1] * k(y1)], 0.14, c); if (near) b.bar([a[0] * k(y1), y1, a[1] * k(y1)], [e[0] * k(y1), y1, e[1] * k(y1)], 0.12, c); }); }
  b.bar([0, H, 0], [0, H + 5, 0], far ? 0.4 : 0.16, '#f2f0ea'); if (!far) for (const [y, a] of [[0.8, 0.5], [0.86, 2.6], [0.72, 4.4]]) { b.on(S.paint).at(sin(a) * 1.1, H * y, cos(a) * 1.1, a); b.tube(0, 0, 0, 0.1, 0.1, 5, '#e8e6de'); b.disc(front(), 0, 0, 0.95, 0.35, '#eceae2', near ? 12 : 7); b.disc(front(0, 0, true), 0, 0, 0.95, -0.3, '#c9c7bf', near ? 12 : 7); b.at(); }
  b.on(S.plain, 1); for (const y of far ? [H + 5] : [H * 0.5, H, H + 5]) b.box(0, y, 0, 0.55, 0.55, 0.55, '#ff4a3a', 'fklrt');
}
function wheel(b, w, d, floors, look) { // a big wheel with coloured lights
  const { near, far } = b, R = w / 2 - 0.9, C = R + 2.6, n = far ? 8 : 16, P = (r, i, z) => [cos((i / n) * TAU) * r, C + sin((i / n) * TAU) * r, z], TONES = ['#e8564a', '#f2b63d', '#3fa7a0', '#6f7fd0', '#ef8fa8', '#f6efe0'];
  if (far) { b.on(S.paint, 0.5); for (let i = 0; i < n; i++) for (const s of [0, 1]) b.quad(P(R - 0.35, i + s, 0), P(R + 0.35, i + s, 0), P(R + 0.35, i + 1 - s, 0), P(R - 0.35, i + 1 - s, 0), '#f6dcc0'); }
  b.on(S.paint); if (!far) for (const z of [-1, 1]) for (let i = 0; i < n; i++) { b.on(S.paint).bar(P(R, i, z), P(R, i + 1, z), 0.2, '#f6efe0'); b.on(S.metal).bar([0, C, z], P(R, i, z), 0.1, '#f6efe0'); if (near) b.bar(P(R * 0.6, i, z), P(R * 0.6, i + 1, z), 0.08, '#8fd0c8'); b.on(S.plain, 1).box(...P(R, i, z * 1.12), 0.24, 0.24, 0.24, TONES[i % 6], z > 0 ? 'flrt' : 'klrt'); }
  if (!far) for (let i = 0; i < n; i++) { const [x, y] = P(R, i, 0), c = TONES[i % 5]; b.on(S.metal).bar([x, y, -1], [x, y, 1], 0.12, '#f6efe0'); b.on(S.paint).box(x, y - 1.9, 0, 1.5, 0.95, 1.5, c, 'fklrtb', '#6f5f50'); b.box(x, y - 0.4, 0, 1.7, 0.14, 1.7, '#f6efe0', 'fklrtb'); if (near) for (const s of [-1, 1]) for (const z of [-0.68, 0.68]) b.box(x + s * 0.68, y - 0.95, z, 0.08, 0.6, 0.08, '#f6efe0', 'fklr'); }
  b.on(S.paint); for (const z of far ? [2] : [-2.6, 2.6]) for (const s of [-1, 1]) b.bar([s * (w / 2 - 3), -1, z * 1.2], [0, C, z * 0.6], far ? 0.7 : 0.45, '#4fa9ad'); if (far) return; b.on(S.metal).bar([0, C, -1.8], [0, C, 1.8], 0.7, '#e8564a', true);
  b.on(S.stone).box(0, -FOUNDATION, 0, w - 0.6, FOUNDATION + 0.25, d - 0.5, '#b9a98e'); b.on(S.paint).box(w / 2 - 2.4, 0.25, d / 2 - 1.6, 2.2, 2.3, 1.8, '#ef8fa8', 'fklr'); b.box(w / 2 - 2.4, 2.55, d / 2 - 1.6, 2.6, 0.25, 2.3, '#f6efe0'); b.on(S.plain, 0.8).box(w / 2 - 2.4, 1.2, d / 2 - 0.69, 1.5, 0.9, 0.02, '#ffe3b0', 'f');
}

/* ---------- Houses ---------- */
const HOUSES = [
  { wall: '#f6ecd0', trim: '#ffffff', roof: '#8d8380', door: '#b8604f', boards: true, shutters: '#86a9ab' }, { wall: '#f3efe4', trim: '#ffffff', roof: '#b5745a', door: '#5a8a8f', shutters: '#7ba0a4' },
  { wall: '#f8f7f2', trim: '#3c4145', roof: '#c9c6bd', door: '#b0793f', modern: true }, { wall: '#c4dde2', trim: '#ffffff', roof: '#6e757a', door: '#e3b23c', boards: true },
  { wall: '#f3d6c6', trim: '#fff8ee', roof: '#ae6c52', door: '#4a6b46', shutters: '#7f5140' }, { wall: '#d8e2ca', trim: '#fffdf4', roof: '#8b5a45', door: '#7a3b52', boards: true, shutters: '#f7f3e6' },
];
function house(b, w, d, floors, look) {
  const o = HOUSES[look % HOUSES.length], { near, far } = b, k = look % HOUSES.length, H = 0.35 + floors * 2.9, W0 = w - 0.9, D0 = d - 0.9, wing = W0 > 9.2, gw = wing ? max(3.4, W0 * 0.34) : 0, side = k % 2 ? -1 : 1; if (far) return farHouse();
  const mw = W0 - gw, mx = -side * (gw / 2), porch = o.modern ? 0 : 1.7, md = D0 - porch, mz = -porch / 2, P = plan(mw, md, { x: mx, z: mz }), W = P.walls[0], body = (Q, h, low = 0) => { foot(b, Q); for (const E of Q.walls) o.boards ? clad(b, E, -E.len / 2, E.len / 2, low, h, 0, o.wall) : b.on(o.modern ? S.plain : S.plaster).flat(E, -E.len / 2, E.len / 2, low, h, 0, o.wall); if (near && o.boards) for (const E of Q.walls) for (const s of [-1, 1]) b.on(S.plain).flat(E, s < 0 ? -E.len / 2 : E.len / 2 - 0.14, s < 0 ? -E.len / 2 + 0.14 : E.len / 2, low, h, 0.02, o.trim); };
  const row = (E, us, y, ww, hh, x = {}) => us.forEach((u) => win(b, E, u, y, ww, hh, { frame: o.trim, shutters: ww < 1.5 ? o.shutters : undefined, ...x }));
  body(P, H); const G = wing ? plan(gw, D0 * 0.72, { x: side * (mw / 2), z: D0 * (o.modern ? 0.14 : 0.02) }) : null, gh = 3; if (G) { body(G, gh); garageDoor(b, G.walls[0], 0, 0.05, min(3, gw - 0.8), 2.35, k === 2 ? '#a97a4b' : shade(o.trim, 0.93), 0.02); }
  const u0 = -side * mw * 0.0, dx = k === 4 ? -mw * 0.28 : 0;
  if (o.modern) { // boxes with deep edges, wood and wide glass
    b.on(S.plain); parapet(b, P, H, 0.5, o.wall, { cap: o.trim }); if (G) { b.on(S.plain); parapet(b, G, gh, 0.45, o.wall, { cap: o.trim }); }
    clad(b, W, mw * 0.18, mw / 2, 0, H, 0.03, '#a97a4b'); door(b, W, mw * 0.32, 0.3, 1.1, 2.3, '#3b4044', { frame: '#3b4044', o: 0.03 }); win(b, W, -mw * 0.18, 0.45, mw * 0.52, 2.1, { frame: '#3b4044', kind: KIND.office }); steps(b, W, mw * 0.32, 1.8, 0.3, 2);
    b.on(S.plaster).slab(W, mw * 0.16, mw / 2, 2.8, 2.98, 0, 0.42, o.trim, 'tblr'); if (floors > 1) { win(b, W, -mw * 0.1, 3.75, mw * 0.6, 1.9, { frame: '#3b4044', kind: KIND.office }); balcony(b, W, -mw * 0.1, mw * 0.72, 3.3, 0.42, { rail: 'glass', colour: '#ffffff' }); }
    if (near) { machine(b, mx, H + 0.02, mz - md * 0.2); b.on(S.glass); for (let q = 0; q < 3; q++) b.quad([mx - mw * 0.35 + q * 1.25, H + 0.15, mz + 1.4], [mx - mw * 0.35 + q * 1.25 + 1.1, H + 0.15, mz + 1.4], [mx - mw * 0.35 + q * 1.25 + 1.1, H + 0.75, mz - 0.1], [mx - mw * 0.35 + q * 1.25, H + 0.75, mz - 0.1], '#1f3350'); }
  } else {
    const along = k === 0 || k === 5 ? 'z' : 'x', rh = (along === 'x' ? md : mw) * (k === 1 || k === 4 ? 0.24 : 0.4); pitched(b, mx, mz, mw, md, H, rh, o.roof, { shape: k === 1 || k === 4 ? 'hip' : 'gable', along, over: 0.42, wall: o.wall, trim: o.trim, wallKind: o.boards ? KIND.boards : undefined }); if (G) pitched(b, G.x + side * -0.02, G.z, G.w, G.d, gh, G.w * 0.26, o.roof, { along: 'z', over: 0.35, wall: o.wall, trim: o.trim, wallKind: o.boards ? KIND.boards : undefined });
    door(b, W, dx, 0.32, 1.05, 2.15, o.door, { frame: o.trim }); if (along === 'z') win(b, W, 0, H + 0.35, 1.05, 1.15, { frame: o.trim });
    // Porch: floor, posts, its own roof
    const pw = k === 4 ? mw * 0.42 : mw - 0.1, pu = k === 4 ? dx : 0, py = 2.72; b.on(S.stone).slab(W, pu - pw / 2, pu + pw / 2, -FOUNDATION, 0.3, 0, porch, '#c4b8a5', 'tlr'); b.on(S.roof); const q = (u, y, z) => b.on3(W, u, y, z), e = pw / 2 + 0.18; b.quad(q(pu - e, py, porch + 0.2), q(pu + e, py, porch + 0.2), q(pu + e, py + 0.5, 0.02), q(pu - e, py + 0.5, 0.02), o.roof); b.on(S.plain).flat(W, pu - e, pu + e, py - 0.2, py, porch + 0.2, o.trim); if (near) { b.quad(q(pu - e, py - 0.06, 0), q(pu + e, py - 0.06, 0), q(pu + e, py - 0.06, porch + 0.2), q(pu - e, py - 0.06, porch + 0.2), shade(o.trim, 0.7)); for (const s of [-1, 1]) { const f = [q(pu + s * e, py - 0.2, 0), q(pu + s * e, py - 0.2, porch + 0.2), q(pu + s * e, py, porch + 0.2), q(pu + s * e, py + 0.5, 0)]; s < 0 ? b.quad(...f, o.trim) : b.quad(f[3], f[2], f[1], f[0], o.trim); } }
    const n = k === 4 ? 1 : 3; for (let i = 0; i <= n; i++) b.slab(W, pu - pw / 2 + 0.1 + ((pw - 0.35) * i) / n, pu - pw / 2 + 0.25 + ((pw - 0.35) * i) / n, 0.3, py - 0.1, porch - 0.25, porch - 0.1, o.trim, near ? 'lr' : ''); if (near && k !== 4) for (const [i, j] of [[0, 1], [2, 3]]) { const a = pu - pw / 2 + 0.2 + ((pw - 0.35) * i) / n, c = pu - pw / 2 + 0.2 + ((pw - 0.35) * j) / n; b.slab(W, a, c, 1.1, 1.18, porch - 0.2, porch - 0.12, o.trim, 'tb'); for (let u = a + 0.25; u < c - 0.1; u += 0.4) b.flat(W, u, u + 0.05, 0.3, 1.1, porch - 0.15, o.trim); }
    steps(b, W, dx, 1.6, 0.3, 2, '#c4b8a5', porch); if (near) b.on(S.plain, 1).slab(W, dx + 0.85, dx + 1, 1.95, 2.2, 0, 0.14, '#ffe7b0', 'tblr');
    row(W, k === 4 ? [mw * 0.2] : [-mw * 0.31, mw * 0.31], 0.98, k === 4 ? mw * 0.36 : min(1.5, mw * 0.2), 1.35); if (floors > 1) row(W, mw > 6.5 ? [-mw * 0.31, 0, mw * 0.31] : [-mw * 0.25, mw * 0.25], 3.9, 1.1, 1.3);
    if (k !== 5) { const cx = mx - mw * 0.24, cz = mz - md * 0.18; b.on(S.stone).box(cx, H, cz, 0.7, rh + 0.7, 0.7, '#a86e57', near ? 'fklrt' : 'fklr'); if (near) b.box(cx, H + rh + 0.7, cz, 0.86, 0.14, 0.86, '#cbbda8', 'fklrt'); }
  }
  for (const E of [P.walls[1], P.walls[2], P.walls[3]]) { const hidden = G && E.id === (side > 0 ? 1 : 3), us = E.len > 6 ? [-E.len * 0.25, E.len * 0.25] : [0]; for (let f = hidden ? 1 : 0; f < floors; f++) row(E, us, 1 + f * 2.9, 1.1, 1.25, { simple: E.id === 2, shutters: E.id === 2 ? undefined : near && floors < 2 ? o.shutters : undefined }); }
  if (near) { const z = D0 / 2 + (o.modern ? 0.2 : 0.25); for (const s of [-1, 1]) plant(b, mx + s * (mw / 2 - 0.5), 0.1, z, 0.42, s > 0 ? '#6c8455' : '#7f9160'); }
  function farHouse() { const P = plan(W0, D0 - (o.modern ? 0 : 1)), h = H; facade(b, P, { floors, h: 2.95, wall: o.wall, win: 0.36, sill: 1, head: 2.35, bay: 3.3 }); if (o.modern) { b.on(S.stone); lid(b, P, h, 0, '#b9b4a9'); } else pitched(b, 0, 0, W0, D0 - 1, h, min(W0, D0) * 0.28, o.roof, { shape: k === 1 || k === 4 ? 'hip' : 'gable', over: 0.4, wall: o.wall }); b.on(S.paint).flat(P.walls[0], side * W0 * 0.3 - 1.4, side * W0 * 0.3 + 1.4, 0, 2.4, 0.04, wing ? shade(o.trim, 0.9) : o.door); }
}

const WASH = { hotel: [0.3, 9], shop: [0.16, 6], block: [0.14, 7], office: [0.18, 9], tower: [0.24, 16], warehouse: [0.12, 6] };
const MAKE = { house, shop, block, hotel, office, tower, warehouse, tank, crane, barn, lighthouse, watertower, mast, wheel };
// How many different looks each kind has. look is taken modulo this number.
export const LOOKS = { house: HOUSES.length, shop: SHOPS.length, block: BLOCKS.length, hotel: HOTELS.length, office: OFFICES.length, tower: TOWERS.length, warehouse: 4, tank: 3, crane: 3, barn: 3, lighthouse: 2, watertower: 2, mast: 1, wheel: 1 };
// spec: an entry of world.buildings, or { kind, w, d, floors, look }. level: 0 near, 1 middle, 2 far.
// The walls stay inside w by d. Awnings, eyebrows and roofs may stand out up to 1.3 m, above head height; only the arm of the crane goes further.
// Two specs with the same buildingKey() get the same model, so build it once and draw it many times.
export const buildingKey = ({ kind, w, d, floors, look = 0 }) => `${kind} ${round(w * 2) / 2} ${round(d * 2) / 2} ${floors} ${look % LOOKS[kind]}`;
export function cityBuilding(spec, level = 0) {
  const make = MAKE[spec.kind]; if (!make) throw new Error('cityBuilding: unknown kind ' + spec.kind);
  const look = ((spec.look ?? 0) % LOOKS[spec.kind] + LOOKS[spec.kind]) % LOOKS[spec.kind], b = new Shape(min(2, level), 77 + look * 13); paneCount = look * 5;
  if (WASH[spec.kind]) { const [n, h] = WASH[spec.kind]; b.bright = (x, y) => [n * Math.exp(-max(0, y) / h), 0]; } // street light and shop light on the lower walls at night
  make(b, spec.w, spec.d, max(1, round(spec.floors ?? 1)), look); return b.done();
}

/* ---------- Beside and over the roads ---------- */
export const front = (x = 0, z = 0, back = false) => (back ? { x, z, ux: -1, uz: 0, nx: 0, nz: -1, len: 0 } : { x, z, ux: 1, uz: 0, nx: 0, nz: 1, len: 0 });
// Stands at the right edge of the road and shows its lamps to +z. The arm reaches over the lanes to -x.
// The lamps have the attribute lamp: 1 red, 2 yellow, 3 green. With cityMaterial the instanced attribute state picks the one that is on.
export function trafficLight(arm = 6, level = 0) {
  const b = new Shape(level), D = '#2f373b', n = b.near ? 10 : 5; b.on(S.metal).tube(0, -0.5, 0, 0.16, 1.3, n, D); b.tube(0, 0.8, 0, 0.1, 6, n, D, { r1: 0.08 }); b.bar([0, 6.2, 0], [-arm, 6.55, 0], 0.13, D, true); if (b.near) { b.bar([0, 5.4, 0], [-1.1, 6.24, 0], 0.07, D); b.box(0, 1.1, 0.12, 0.16, 0.3, 0.1, '#d9b23a', 'flrtb'); }
  // Lamps to +z, or with back to -z, for those who wait on the other side of the crossing: their road has the same phase
  const head = (x, y, z, back = false) => {
    const W = front(x, z, back), way = back ? -1 : 1; b.lamp = 0; b.on(S.paint).box(x, y - 0.04, z - 0.14 * way, 0.52, 1.36, 0.24, '#23292c', b.near ? 'fklrtb' : 'fkt'); b.on(S.plain).flat(W, -0.38, 0.38, y - 0.14, y + 1.42, -0.16, '#1a1f21'); if (b.near) for (const [p, q, r, s] of [[-0.41, 0.41, -0.17, -0.14], [-0.41, 0.41, 1.42, 1.45], [-0.41, -0.38, -0.14, 1.42], [0.38, 0.41, -0.14, 1.42]]) b.flat(W, p, q, y + r, y + s, -0.155, '#e9e4d2');
    [['#33d06a', 3], ['#ffb92e', 2], ['#ff3524', 1]].forEach(([c, lamp], k) => {
      const cy = y + 0.21 + k * 0.43; b.on(S.plain, 0, lamp).disc(W, 0, cy, 0.19, 0.01, c, b.near ? 14 : 8); b.on(S.metal);
      if (b.near) for (let j = 0; j < 7; j++) { const a = -0.25 + (j / 7) * (PI + 0.5), a2 = -0.25 + ((j + 1) / 7) * (PI + 0.5), P = (t, o, r) => b.on3(W, cos(t) * r, cy + sin(t) * r, o); b.quad(P(a, 0, 0.215), P(a, 0.24, 0.215), P(a2, 0.24, 0.215), P(a2, 0, 0.215), '#1c2123'); b.quad(P(a2, 0, 0.21), P(a2, 0.24, 0.21), P(a, 0.24, 0.21), P(a, 0, 0.21), '#101315'); }
    });
  };
  head(-arm + 0.35, 5.35, 0.12); if (b.level < 2) { if (arm > 4) head(-arm * 0.45, 5.18, 0.12); head(0.02, 2.7, 0.24); head(-arm + 0.35, 5.35, -0.36, true); head(0.02, 2.7, -0.24, true); }
  return b.done();
}
// The way to the next petrol station: a blue board with a pump, an arrow (up, left or right) and the distance. Front to +z, at the right edge of the road
export function fuelSign(label, way = 'up', big = false, level = 0) {
  const b = new Shape(level), k = big ? 1.55 : 1, w = 2.1 * k, h = 1.75 * k, x = w / 2 - 0.65, y = big ? 2.4 : 2.15, W = front(x, 0.1), G = '#8d979b'; b.on(S.metal);
  for (const s of [-0.3, 0.3]) b.bar([x + s * w, -0.6, -0.03], [x + s * w, y + h * 0.9, -0.03], 0.09 * k, G);
  b.on(S.paint).box(x, y, 0.04, w, h, 0.08, '#f1eee6', 'fklrtb'); b.on(S.plain, 0.18).flat(W, -w / 2 + 0.05 * k, w / 2 - 0.05 * k, y + 0.05 * k, y + h - 0.05 * k, -0.012, '#1f55a4');
  b.sign(W, 'fuelmark', -0.98 * k, -0.02 * k, y + 0.72 * k, y + 1.68 * k, 0.004, { glow: 0.5 }); b.sign(W, 'far ' + label, -0.9 * k, 0.9 * k, y + 0.1 * k, y + 0.7 * k, 0.004, { glow: 0.5 });
  const a = { up: 0, left: PI / 2, right: -PI / 2 }[way], c = cos(a), s = sin(a), put = (u, v) => b.on3(W, (0.5 + u * c - v * s) * k, y + (1.2 + u * s + v * c) * k, 0.006); b.on(S.plain, 0.4);
  b.fan([put(-0.08, -0.38), put(0.08, -0.38), put(0.08, 0.08), put(-0.08, 0.08)], '#f6f4ec'); b.fan([put(-0.28, 0.04), put(0.28, 0.04), put(0, 0.4)], '#f6f4ec');
  return b.done();
}
// A large board on two legs, front to +z. w and h are the size of the board. look: one of BILLBOARDS texts
export const BILLBOARDS = BOARD_TEXT.length;
export function billboard(look = 0, w = 12, h = 4, level = 0) {
  const b = new Shape(level), y = 4.2, G = '#5b6468', W = front(0, 0.14); b.on(S.metal);
  for (const s of [-1, 1]) { b.bar([s * w * 0.3, -1, -0.25], [s * w * 0.3, y + h * 0.9, -0.25], 0.34, G); if (b.near) { b.bar([s * w * 0.3, 0, -1.9], [s * w * 0.3, y + h * 0.55, -0.4], 0.16, G); b.on(S.stone).box(s * w * 0.3, -0.6, -0.25, 1, 0.75, 1, '#9c968a'); b.on(S.metal); } }
  if (b.near) { for (const k of [0.15, 0.5, 0.85]) b.bar([-w / 2, y + h * k, -0.12], [w / 2, y + h * k, -0.12], 0.14, G); b.box(0, y - 0.25, 0.65, w, 0.07, 0.8, '#7b8488', 'fklrtb'); b.bar([-w / 2, y + 0.7, 1.05], [w / 2, y + 0.7, 1.05], 0.05, G); for (let k = 0; k <= 6; k++) b.bar([-w / 2 + (k * w) / 6, y - 0.2, 1.05], [-w / 2 + (k * w) / 6, y + 0.7, 1.05], 0.05, G); }
  b.on(S.paint).box(0, y, 0, w + 0.24, h + 0.12, 0.2, '#e8e4d8', 'fklrtb'); b.sign(W, 'board' + (((look % BILLBOARDS) + BILLBOARDS) % BILLBOARDS), -w / 2, w / 2, y + 0.06, y + h + 0.06, -0.02, { glow: 0.45 });
  if (b.level < 2) for (const u of [-0.36, -0.12, 0.12, 0.36]) { b.on(S.metal).bar([u * w, y - 0.1, 0.1], [u * w, y - 0.35, 1.3], 0.05, G); b.on(S.metal).box(u * w, y - 0.42, 1.35, 0.6, 0.14, 0.24, '#3b4245', 'fklrb'); b.on(S.plain, 1).box(u * w, y - 0.3, 1.33, 0.5, 0.03, 0.18, '#fff0cc', 't'); }
  return b.done();
}
// A wooden pole for wires. The cross arm lies along x, so turn it across the line. The wires hang at WIRES.
export const WIRES = [[-1, 9.35], [0, 9.95], [1, 9.35]];
export function pole(level = 0) {
  const b = new Shape(level), n = b.near ? 9 : 4; b.on(S.bark).tube(0, -1, 0, 0.17, 10.8, n, '#7d6a55', { r1: 0.11 }); b.box(0, 9.05, 0.12, 2.3, 0.14, 0.1, '#6d5c49', 'fklrtb');
  if (b.near) { b.on(S.metal); for (const s of [-1, 1]) b.bar([0, 8.5, 0.1], [s * 0.7, 9.06, 0.12], 0.05, '#747b7e'); b.tube(0.36, 7.3, 0, 0.24, 0.85, 10, '#a3abac'); b.on(S.paint); for (const [x, y] of WIRES) b.tube(x, y - 0.2, x ? 0.12 : 0, 0.05, 0.2, 6, '#c9d6d2'); }
  return b.done();
}
// The wires between the poles, in world coordinates. points: [x, y, z] or { x, y, z } on the ground, as in world.poles
export function wires(points) {
  const b = new Shape(), P = points.map((p) => (Array.isArray(p) ? p : [p.x, p.y, p.z])); b.on(S.plain);
  for (let i = 0; i < P.length - 1; i++) {
    const [p, q] = [P[i], P[i + 1]], arm = (j) => { const a = P[max(0, j - 1)], c = P[min(P.length - 1, j + 1)], l = hypot(c[0] - a[0], c[2] - a[2]) || 1; return [-(c[2] - a[2]) / l, (c[0] - a[0]) / l]; }, a = arm(i), c = arm(i + 1), span = hypot(q[0] - p[0], q[2] - p[2]), sag = min(2.2, span * 0.025), N = 8;
    for (const [x, h] of WIRES) { const at = (t) => [p[0] + a[0] * x + (q[0] + c[0] * x - p[0] - a[0] * x) * t, p[1] + h + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + a[1] * x + (q[2] + c[1] * x - p[2] - a[1] * x) * t]; for (let k = 0; k < N; k++) { const u = at(k / N), v = at((k + 1) / N), w = (o, d) => [o[0], o[1] + d, o[2]]; b.quad(w(u, -0.022), w(v, -0.022), w(v, 0.022), w(u, 0.022), '#23272a'); b.quad(w(v, -0.022), w(u, -0.022), w(u, 0.022), w(v, 0.022), '#23272a'); } }
  }
  return b.done();
}
export const poleTurn = (points, i) => { const g = (p) => (Array.isArray(p) ? p : [p.x, p.y, p.z]), a = g(points[max(0, i - 1)]), c = g(points[min(points.length - 1, i + 1)]); return Math.atan2(c[0] - a[0], c[2] - a[2]); };
// The concrete wall in the middle of a highway, in world coordinates, along points [x, y, z]
const WALL = [[0.32, -0.6], [0.32, 0.1], [0.17, 0.36], [0.1, 0.92], [-0.1, 0.92], [-0.17, 0.36], [-0.32, 0.1], [-0.32, -0.6]];
export function divider(points, level = 0) {
  const b = new Shape(level), P = points.map((p) => (Array.isArray(p) ? p : [p.x, p.y, p.z])), n = P.length; b.on(S.stone);
  const side = P.map((_, i) => { const a = P[max(0, i - 1)], c = P[min(n - 1, i + 1)], l = hypot(c[0] - a[0], c[2] - a[2]) || 1; return [-(c[2] - a[2]) / l, (c[0] - a[0]) / l]; }), prof = level > 1 ? [WALL[0], WALL[3], WALL[4], WALL[7]] : WALL, at = (i, k) => [P[i][0] + side[i][0] * prof[k][0], P[i][1] + prof[k][1], P[i][2] + side[i][1] * prof[k][0]];
  for (let k = 0; k < prof.length - 1; k++) { // smooth along the road, sharp across it
    const dx = prof[k + 1][0] - prof[k][0], dy = prof[k + 1][1] - prof[k][1], l = hypot(dx, dy), C = lin(k === (prof.length - 2) / 2 ? '#d6d2c8' : '#c3beb2'), i0 = b.s.length;
    for (let i = 0; i < n; i++) for (const j of [k, k + 1]) { const q = at(i, j); b.v(q[0], q[1], q[2], (side[i][0] * dy) / l, -dx / l, (side[i][1] * dy) / l, C); }
    for (let i = 0; i < n - 1; i++) { const a = i0 + i * 2; b.ix.push(a, a + 3, a + 1, a, a + 2, a + 3); }
  }
  for (let k = 0, e = prof.length - 1; k < e - k - 1; k++) { b.quad(at(0, k), at(0, k + 1), at(0, e - k - 1), at(0, e - k), '#b7b2a6'); b.quad(at(n - 1, e - k), at(n - 1, e - k - 1), at(n - 1, k + 1), at(n - 1, k), '#b7b2a6'); }
  if (b.near) { let run = 0; b.on(S.plain, 0.12); for (let i = 1; i < n; i++) { run += hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]); if (run < 11) continue; run = 0; b.at(P[i][0], P[i][1], P[i][2], Math.atan2(side[i][0], side[i][1])); b.box(0, 0.92, 0, 0.04, 0.12, 0.1, '#ffb53a', 'fklrt'); b.at(); } }
  return b.done();
}
// Signs over the highway. The front, +z, is read by drivers who go to -z. Their lanes are at +x. width: from leg to leg
export function arch(width = 27, look = 0, level = 0) {
  const b = new Shape(level), X = width / 2, y0 = 6.6, y1 = 7.8, G = '#8d979b', t = b.far ? 0.3 : 0.16; b.on(S.metal);
  for (const s of [-1, 1]) { for (const z of b.far ? [0] : [-0.55, 0.55]) b.bar([s * X, -1, z], [s * X, y1, z], b.far ? 0.6 : 0.26, G); if (b.level < 2) for (let k = 0; k < (b.near ? 6 : 2); k++) b.bar([s * X, (k * y1) / 6, k % 2 ? 0.5 : -0.5], [s * X, ((k + 1) * y1) / 6, k % 2 ? -0.5 : 0.5], 0.1, G); b.on(S.stone).box(s * X, -1, 0, 0.9, 1.7, 1.9, '#b0aa9e'); b.on(S.metal); }
  const n = b.near ? round(width / 1.7) : 6; for (const y of [y0, y1]) for (const z of b.far ? [0] : [-0.55, 0.55]) b.bar([-X, y, z], [X, y, z], t, G);
  if (b.level < 2) for (let k = 0; k < n; k++) for (const z of [-0.55, 0.55]) { const p = -X + (k * width) / n, q = p + width / n; b.bar([p, k % 2 ? y0 : y1, z], [q, k % 2 ? y1 : y0, z], 0.08, G); if (b.near) b.bar([p, k % 2 ? y0 : y1, -0.55], [p, k % 2 ? y0 : y1, 0.55], 0.07, G); }
  for (const back of [false, true]) for (const [i, u] of [[0, 0.27], [1, 0.72]]) { const W = front(0, back ? -0.66 : 0.66, back), w = min(4.8, X * 0.42), h = w * 0.344, c = X * u, r = 'route' + ((look * 2 + i + (back ? 3 : 0)) % ROUTES.length); b.on(S.metal).slab(W, c - w / 2 - 0.05, c + w / 2 + 0.05, 7.2 - h / 2 - 0.05, 7.2 + h / 2 + 0.05, -0.06, 0, '#a8b0b2', b.far ? '' : 'tblr'); b.sign(W, r, c - w / 2, c + w / 2, 7.2 - h / 2, 7.2 + h / 2, 0.015, { glow: 0.35 }); if (b.near) { const H = 7.2 - h / 2 - 0.3; b.bar(b.on3(W, c, H + 0.1, -0.1), b.on3(W, c, H, 0.8), 0.06, G); b.box(W.x + W.ux * c, H, W.z + W.nz * 0.85, 1.2, 0.1, 0.16, '#4a5256', 'fklrb'); } }
  return b.done();
}

/* ---------- Light on the streets at night ---------- */
const STREET = { homes: ['#ffb060'], beach: ['#ff86b8', '#6fe3dc'], downtown: ['#d6e4ff', '#a9c6ff'], harbour: ['#ff9238'], country: ['#ffc58a'], hills: ['#ffc58a'], sea: ['#ffc58a'] };
// Paints the light of all lamps, shop windows and neon into one small picture, seen from above. light.js lays it on everything
// for one look into a texture, so a street full of neon costs no more than a dark one. Call it once, after createCity.
// pools: city.parts.glowing, the old bright spots under the lamps. The picture holds them already, so they are no longer drawn.
export function lightCity(world, pools = null, size = 1024, wide = 4800) {
  const sum = new Float32Array(size * size * 5), k = size / wide, colour = new THREE.Color();
  const put = (x, z, y, r, c, power) => { // a soft round spot
    const u = (x + wide / 2) * k - 0.5, v = (z + wide / 2) * k - 0.5, q = r * k; colour.set(c); const { r: R, g: G, b: B } = colour;
    for (let j = max(0, ceil(v - q)); j <= min(size - 1, floor(v + q)); j++) for (let i = max(0, ceil(u - q)); i <= min(size - 1, floor(u + q)); i++) {
      const d = ((i - u) ** 2 + (j - v) ** 2) / (q * q); if (d >= 1) continue; const w = (1 - d) * (1 - d) * power, o = (j * size + i) * 5;
      sum[o] += R * w; sum[o + 1] += G * w; sum[o + 2] += B * w; sum[o + 3] += w * y; sum[o + 4] += w;
    }
  };
  for (const [i, l] of (world.lamps ?? []).entries()) {
    const e = world.edges[l.edge], tones = STREET[e?.area ?? world.area(l.x, l.z)] ?? STREET.homes, tone = tones[(i >> 1) % tones.length], s = sin(l.turn), c = cos(l.turn);
    for (const side of l.twin ? [1, -1] : [1]) { const far = side * (l.twin ? 5 : 3); put(l.x + s * far, l.z + c * far, l.y, l.twin ? 18 : 16, tone, 0.95); }
    put(l.x, l.z, l.y, 46, tone, 0.1);
  }
  for (const b of world.buildings) {
    const s = sin(b.turn), c = cos(b.turn), look = b.look ?? 0, at = (u, o, r, tone, power) => put(b.x + c * u + s * (b.d / 2 + o), b.z - s * u + c * (b.d / 2 + o), b.y, r, tone, power), half = b.w / 2;
    if (b.kind === 'hotel') { const o = HOTELS[look % HOTELS.length]; at(-half * 0.6, 5, 17, o.neon, 1.5); at(half * 0.6, 5, 17, o.second, 1.2); at(0, 14, 32, o.neon, 0.25); }
    else if (b.kind === 'shop' || (b.kind === 'block' && BLOCKS[look % BLOCKS.length].shops)) { at(-half * 0.45, 3, 10 + half * 0.3, '#ffd09a', 0.5); at(half * 0.45, 4, 11 + half * 0.3, b.area === 'harbour' ? '#ff8a2a' : NEONS[look % 6], b.area === 'homes' ? 0.45 : 0.9); }
    else if (b.kind === 'office' || b.kind === 'tower') at(0, 5, 14 + half * 0.5, look % 2 ? '#8fb6ff' : '#dfeaff', 0.45);
    else if (b.kind === 'warehouse') at(0, 5, 16, '#ff9c44', 0.45); else if (b.kind === 'house') at(0, 3, 11, '#ffab5c', 0.2);
  }
  for (const b of world.billboards ?? []) put(b.x + sin(b.turn) * 6, b.z + cos(b.turn) * 6, b.y, 15, BOARD_TEXT[b.look % BOARD_TEXT.length][2], 0.6);
  for (const s of world.stations ?? []) put(s.canopy.x, s.canopy.z, s.y, max(s.canopy.hw, s.canopy.hd) + 14, '#eaf3ff', 0.35);
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const o = i * 5, w = sum[o + 4]; if (!w) continue; // sum stays under 2, however many lamps stand together
    for (let q = 0; q < 3; q++) out[i * 4 + q] = 255 * Math.sqrt(1 - Math.exp(-sum[o + q] / 2)); out[i * 4 + 3] = min(255, max(0, round(((sum[o + 3] / w - CITY_LOW) / CITY_TALL) * 255)));
  }
  const map = new THREE.DataTexture(out, size, size); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  light.cityLamps.value.dispose(); light.cityLamps.value = map; light.citySpan.value = 1 / wide; if (pools) pools.geometry.instanceCount = 0;
  return map;
}
