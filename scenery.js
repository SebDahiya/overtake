// Turns the island from world.js into things to draw: ground, roads, sea, grass, buildings, trees.
import * as THREE from './vendor/three.min.js';
import { addLight, light } from './light.js';
import { HALF, CELL, N, BUILDINGS, bed, noise, smooth, random } from './world.js';
import { SURFACE as S } from './textures.js';
import { Kit, PUT, SOFT, roundTree, pineTree, palmTree, bush, rock, lamp, building, fence, boat, buoy } from './scenery-models.js';
import { SKY } from './sky.js';

const lin = (hex) => new THREE.Color(hex);
const GRASS = [lin('#5f8a2a'), lin('#7f9a35'), lin('#a39a4a')], SAND = lin('#dcc28c'), WET = lin('#a88f63'), ROCK = lin('#857a6c'), VERGE = lin('#9a8a68'), HIGH = lin('#7d8450');

// The shared material with small changes to its shader, so that changes in surface.js reach these too.
// vertex goes in where the place and the colour of the point are known, pixel after the base colour.
function variant(base, name, sky, { head = '', vertex = '', pixelHead = '', pixel = '', uniforms = {}, twoSided = false }) {
  const kept = base.userData; base.userData = {}; const m = base.clone(); base.userData = kept; // clone would copy the maps
  m.name = name; m.defines = { ...base.defines }; // clone forgets these
  if (twoSided) m.side = THREE.DoubleSide;
  m.onBeforeCompile = (s, renderer) => {
    base.onBeforeCompile(s, renderer); Object.assign(s.uniforms, sky.uniforms, uniforms); // the sky is there for surfaces that mirror it
    let vert = vertex, frag = pixel, vertHead = head, fragHead = pixelHead;
    if (name !== 'land' && name !== 'road' && !/attribute[^;]*\bglow\b/.test(s.vertexShader)) { // windows and lamps at night, unless surface.js does it
      vertHead += 'attribute float glow; varying float vGlow;\n'; vert += '\nvGlow = glow;';
      fragHead += 'varying float vGlow;\n'; frag += '\ntotalEmissiveRadiance += vGlow * night * ( vGlow > 0.99 ? 3.0 : 1.1 ) * vec3( 1.0, 0.7, 0.36 );';
    }
    s.vertexShader = vertHead + s.vertexShader.replace('#include <project_vertex>', () => vert + '\n#include <project_vertex>');
    s.fragmentShader = fragHead + s.fragmentShader.replace('#include <alphatest_fragment>', () => frag + '\n#include <alphatest_fragment>');
    // Leaves are lit as part of the whole crown, so their back is not turned round
    if (twoSided) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', () => THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  m.customProgramCacheKey = () => base.customProgramCacheKey() + '-' + name;
  return m;
}
const glsl = (c) => `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`;
const palette = (name, list) => `vec3 ${name}( float k ) { vec3 c[ ${list.length} ] = vec3[ ${list.length} ]( ${list.map((c) => glsl(lin(c))).join(', ')} ); return c[ int( min( fract( k ) * ${list.length}.0, ${list.length - 1}.0 ) ) ]; }\n`;
const CHANCE = 'float chance( vec2 p ) { p = fract( floor( p * 4.0 ) * vec2( 0.1031, 0.11369 ) ); p += dot( p, p.yx + 19.19 ); return fract( ( p.x + p.y ) * p.x ); }\n';
const MEDIUM = { grass: 16000, detail: 0.75 }, LOW = { grass: 6000, detail: 0.5 }, MOST = 40000;

export function createScenery(world, { scene, material, road, land, sky, weak = false }) {
  const rand = random(77);

  // The newer surface.js can lay its patterns on smooth shapes. The older one makes them swirl, so they stay plain there.
  if (road.defines && 'SURFACE_GROUND' in road.defines) Object.assign(SOFT, { leaf: S.foliage, rock: S.stone, bark: S.bark });

  /* ---------- Soft darkness on the ground under trees, along walls and around rocks, as one picture of the island from above ---------- */
  const DIM = 2048, dim = new Uint8Array(DIM * DIM).fill(255), PER = DIM / (2 * HALF);
  function darken(x, z, reach, amount) { // amount(dx, dz) in metres gives 0 to 1
    const i0 = Math.max(0, Math.floor((x - reach + HALF) * PER)), i1 = Math.min(DIM - 1, Math.ceil((x + reach + HALF) * PER)), j0 = Math.max(0, Math.floor((z - reach + HALF) * PER)), j1 = Math.min(DIM - 1, Math.ceil((z + reach + HALF) * PER));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = amount((i + 0.5) / PER - HALF - x, (j + 0.5) / PER - HALF - z); if (a > 0) dim[j * DIM + i] *= 1 - a; }
  }
  const spot = (o, r, k) => darken(o.x, o.z, r, (dx, dz) => { const t = 1 - (dx * dx + dz * dz) / (r * r); return t > 0 ? k * t * t : 0; });
  for (const t of world.trees) spot(t, [2.9, 2.3, 2.2][t.kind] * t.size, [0.5, 0.55, 0.3][t.kind]);
  for (const t of world.rocks) spot(t, 1.9 * t.size, 0.5);
  for (const t of world.bushes) spot(t, 1.6 * t.size, 0.5);
  for (const b of world.buildings) { const c = Math.cos(b.turn), q = Math.sin(b.turn); darken(b.x, b.z, b.r + 2.5, (dx, dz) => 0.55 * (1 - smooth(0, 2.4, Math.hypot(Math.max(0, Math.abs(dx * c - dz * q) - b.hw + 0.6), Math.max(0, Math.abs(dx * q + dz * c) - b.hd + 0.6))))); }
  const dimMap = new THREE.DataTexture(dim, DIM, DIM, THREE.RedFormat); dimMap.minFilter = THREE.LinearMipmapLinearFilter; dimMap.magFilter = THREE.LinearFilter; dimMap.generateMipmaps = true; dimMap.needsUpdate = true;
  const clock = sky.uniforms.clock;
  const soil = variant(land, 'land', sky, { uniforms: { dimMap: { value: dimMap } }, head: 'varying vec2 vDim;\n', vertex: `vDim = position.xz / ${(2 * HALF).toFixed(1)} + 0.5;`, pixelHead: 'uniform sampler2D dimMap; varying vec2 vDim;\n', pixel: 'diffuseColor.rgb *= texture2D( dimMap, vDim ).r;' });
  const leaves = variant(material, 'leaves', sky, { twoSided: true, uniforms: { clock }, head: 'uniform float clock;\n' + CHANCE, vertex: `
    #ifdef USE_INSTANCING
      vec3 root = instanceMatrix[ 3 ].xyz; float own = chance( root.xz ), out_ = smoothstep( 0.3, 1.4, length( position.xz ) );
      vColor.rgb *= mix( vec3( 0.8, 0.86, 0.78 ), vec3( 1.22, 1.1, 1.0 ), own );
      float gust = clock * 1.3 + root.x * 0.05 + root.z * 0.04;
      transformed.xz += position.y * position.y * 0.0022 * vec2( sin( gust ), cos( gust * 0.8 + 1.0 ) );
      transformed += out_ * 0.035 * vec3( sin( clock * 3.1 + position.y * 4.0 + own * 40.0 ), sin( clock * 3.7 + position.x * 5.0 + own * 20.0 ), sin( clock * 2.8 + position.z * 4.0 ) );
    #endif` });
  const house = variant(material, 'house', sky, { head: 'attribute float dye;\n' + CHANCE
    + palette('wallDye', ['#ecd9b4', '#f0e9db', '#dfb18c', '#d9a24c', '#c97f62', '#cfd2c4', '#a9bcc4', '#e6c4b4', '#e8dfc0', '#b9c4a4'])
    + palette('roofDye', ['#c4552e', '#b04a2b', '#c96f3f', '#8f4a38', '#6d6a6b'])
    + palette('trimDye', ['#3f6d78', '#6f3d28', '#4c6b46', '#2f4b6e', '#8a3b34', '#7d7a70', '#d8d2c0']), vertex: `
    #ifdef USE_INSTANCING
      if ( dye > 0.5 ) { float own = chance( instanceMatrix[ 3 ].xz ); vColor.rgb *= dye < 1.5 ? wallDye( own ) * ( 0.94 + 0.12 * fract( own * 57.0 ) ) : dye < 2.5 ? roofDye( own * 13.0 ) : trimDye( own * 29.0 ); }
    #endif` });
  const afloat = variant(material, 'afloat', sky, { uniforms: { clock }, head: 'uniform float clock;\n' + CHANCE, vertex: `
    #ifdef USE_INSTANCING
      float own = 40.0 * chance( instanceMatrix[ 3 ].xz ), lean = 0.045 * sin( clock * 0.9 + own );
      transformed += vec3( - lean * position.y, lean * position.x + 0.14 * sin( clock * 1.1 + own ), 0.03 * position.y * sin( clock * 0.7 + own ) );
    #endif` });
  const things = variant(material, 'things', sky, {}), street = variant(road, 'road', sky, {});
  const variants = [[land, soil], [road, street], [material, things], [material, leaves], [material, house], [material, afloat]];

  /* ---------- Ground: 20 by 20 pieces, each with three levels of detail ---------- */
  const { height, away } = world, T = 28, P = (N - 1) / T;
  const colour = new Float32Array(N * N * 3), bare = new Float32Array(N * N), normal = new Float32Array(N * N * 3), c = new THREE.Color();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = i * CELL - HALF, z = j * CELL - HALF, h = height[k];
    const dx = (height[k + (i < N - 1 ? 1 : 0)] - height[k - (i ? 1 : 0)]) / 10, dz = (height[k + (j < N - 1 ? N : 0)] - height[k - (j ? N : 0)]) / 10, l = 1 / Math.hypot(dx, 1, dz);
    normal[k * 3] = -dx * l; normal[k * 3 + 1] = l; normal[k * 3 + 2] = -dz * l;
    const steep = 1 - l, a = 0.5 + 0.5 * noise(x / 95, z / 95), b = 0.5 + 0.5 * noise(x / 31 + 8, z / 31);
    c.copy(GRASS[0]).lerp(GRASS[1], a).lerp(GRASS[2], smooth(0.5, 0.95, b) * 0.55).lerp(HIGH, smooth(38, 85, h) * 0.7);
    const sand = 1 - smooth(2.2, 4.4, h + b * 0.8), stone = smooth(0.13, 0.27, steep + b * 0.05), verge = (1 - smooth(1.2, 4.2, away[k] + b * 1.6)) * (Math.max(Math.abs(x), Math.abs(z)) < 214 ? 0.45 : 0.75);
    c.lerp(ROCK, stone).lerp(VERGE, verge).lerp(SAND, sand).lerp(WET, 1 - smooth(-0.6, 0.7, h));
    colour[k * 3] = c.r; colour[k * 3 + 1] = c.g; colour[k * 3 + 2] = c.b;
    bare[k] = Math.max(stone, sand, verge);
  }
  const E = T + 1, edges = [Array.from({ length: E }, (_, i) => i), Array.from({ length: E }, (_, i) => i * E + T), Array.from({ length: E }, (_, i) => T * E + T - i), Array.from({ length: E }, (_, i) => (T - i) * E)];
  const levels = [1, 2, 4].map((q) => {
    const ix = [];
    for (let j = 0; j < T; j += q) for (let i = 0; i < T; i += q) { const a = j * E + i, b = a + q, d = a + q * E; ix.push(a, d, b, b, d, d + q); }
    // A skirt hangs down round every piece and hides the cracks between levels
    edges.forEach((e, s) => { for (let i = 0; i < T; i += q) { const a = e[i], b = e[i + q], a2 = E * E + s * E + i, b2 = a2 + q; ix.push(a, b, a2, b, b2, a2); } });
    return new THREE.BufferAttribute(new Uint16Array(ix), 1);
  });
  const pieces = [];
  for (let q = 0; q < P; q++) for (let p = 0; p < P; p++) {
    const n = E * E + 4 * E, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), sur = new Float32Array(n);
    let top = -99, low = 99;
    const put = (v, i, j, drop) => {
      const k = (q * T + j) * N + p * T + i, y = height[k] - drop;
      pos.set([(p * T + i) * CELL - HALF, y, (q * T + j) * CELL - HALF], v * 3); top = Math.max(top, y); low = Math.min(low, y);
      for (let m = 0; m < 3; m++) { nor[v * 3 + m] = normal[k * 3 + m]; col[v * 3 + m] = colour[k * 3 + m]; }
      sur[v] = bare[k];
    };
    for (let j = 0; j < E; j++) for (let i = 0; i < E; i++) put(j * E + i, i, j, 0);
    edges.forEach((e, s) => e.forEach((v, i) => put(E * E + s * E + i, v % E, Math.floor(v / E), 5)));
    if (top < -12) continue;
    const attrs = { position: [pos, 3], normal: [nor, 3], color: [col, 3], surface: [sur, 1] }, shared = {};
    for (const [name, [a, m]] of Object.entries(attrs)) shared[name] = new THREE.BufferAttribute(a, m);
    const geos = levels.map((ix) => { const g = new THREE.BufferGeometry(); for (const name in shared) g.setAttribute(name, shared[name]); g.setIndex(ix); return g; });
    const x = (p + 0.5) * T * CELL - HALF, z = (q + 0.5) * T * CELL - HALF, ball = new THREE.Sphere(new THREE.Vector3(x, (top + low) / 2, z), Math.hypot(T * CELL * 0.71, (top - low) / 2));
    for (const g of geos) g.boundingSphere = ball;
    const mesh = new THREE.Mesh(geos[2], soil);
    mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = 2;
    scene.add(mesh); pieces.push({ mesh, geos, x, z });
  }

  /* ---------- Roads: strips across, so lines are part of the surface ---------- */
  const ROAD = lin('#5e5a57'), WHITE = lin('#e9e3d3'), YELLOW = lin('#e0aa35'), KERB = lin('#b9ac98'), PAVE = lin('#a89c8a');
  class Quads {
    pos = []; nor = []; col = []; sur = []; ix = [];
    add(pts, n, colour_, surface, shade) {
      const v = this.pos.length / 3;
      pts.forEach((p, i) => { const k = shade ? shade[i] : 1; this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(colour_.r * k, colour_.g * k, colour_.b * k); this.sur.push(surface); });
      this.ix.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    mesh(m, casts) {
      const g = new THREE.BufferGeometry();
      for (const [name, a, k] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['surface', this.sur, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, k));
      g.setIndex(this.ix); g.computeBoundingSphere();
      const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = !!casts; o.matrixAutoUpdate = false; scene.add(o); return o;
    }
  }
  const up = [0, 1, 0];
  for (const e of world.edges) {
    const h = e.half, w = 0.075, strips = [[-h - 0.9, -h, 0]];
    if (e.lanes === 2) strips.push([-h, -h + 0.4, 0], [-h + 0.4, -h + 0.56, 1], [-h + 0.56, -3.65 - w, 0], [-3.65 - w, -3.65 + w, 2], [-3.65 + w, -0.26, 0], [-0.26, -0.11, 3], [-0.11, 0.11, 0], [0.11, 0.26, 3], [0.26, 3.65 - w, 0], [3.65 - w, 3.65 + w, 2], [3.65 + w, h - 0.56, 0], [h - 0.56, h - 0.4, 1], [h - 0.4, h, 0]);
    else if (e.kind === 'country') strips.push([-h, -h + 0.3, 0], [-h + 0.3, -h + 0.42, 1], [-h + 0.42, -w, 0], [-w, w, 4], [w, h - 0.42, 0], [h - 0.42, h - 0.3, 1], [h - 0.3, h, 0]);
    else strips.push([-h, -w, 0], [-w, w, 2], [w, h, 0]);
    strips.push([h, h + 0.9, 0]);
    const at = (i, o, drop = 0) => { const x = e.x[i] - e.tz[i] * o, z = e.z[i] + e.tx[i] * o; return [x, bed(x, z) - drop, z]; };
    for (let from = 0; from < e.n - 1; from += 60) {
      const q = new Quads(), to = Math.min(e.n - 1, from + 60);
      for (let i = from; i < to; i++) {
        const s = i * e.step, inside = s > 11 && s + e.step < e.len - 11;
        for (const [a, b, kind] of strips) {
          const paint = kind && inside && (kind === 1 || kind === 3 || i % 2 === 0 || (kind === 4 && i % 6 < 3));
          q.add([at(i, a, a < -h ? 0.5 : 0), at(i, b, b > h ? 0.5 : 0), at(i + 1, b, b > h ? 0.5 : 0), at(i + 1, a, a < -h ? 0.5 : 0)], up, paint ? (kind === 3 || kind === 4 ? YELLOW : WHITE) : ROAD, S.asphalt);
        }
        // A crossing in front of each town junction
        if (e.kind === 'street' && (i === 1 || i === e.n - 3)) for (let k = -3; k <= 3; k++) {
          const lift = (v) => [v[0], v[1] + 0.022, v[2]]; q.add([lift(at(i, k * 1.15 - 0.3)), lift(at(i, k * 1.15 + 0.3)), lift(at(i + 1, k * 1.15 + 0.3)), lift(at(i + 1, k * 1.15 - 0.3))], up, WHITE, S.asphalt);
        }
      }
      if (e.kind === 'street') {
        const p = q, L = 4.4, a0 = Math.max(from * e.step, L), a1 = Math.min(to * e.step, e.len - L), y = (x, z, d) => bed(x, z) + d;
        for (const side of [-1, 1]) {
          const spot = (s, o, d) => { const c_ = world.along(e, s), x = c_.x - c_.tz * o * side, z = c_.z + c_.tx * o * side; return [x, y(x, z, d), z]; };
          for (let s = a0; s < a1 - 0.1; s += 5) {
            const t = Math.min(a1, s + 5), out = world.along(e, s), nx = out.tz * side, nz = -out.tx * side, flip = (v) => (side > 0 ? v : [v[1], v[0], v[3], v[2]]);
            p.add(flip([spot(s, h, -0.1), spot(s, h + 0.03, 0.13), spot(t, h + 0.03, 0.13), spot(t, h, -0.1)]), [nx, 0, nz], KERB, S.stone);
            p.add(flip([spot(s, h + 0.03, 0.13), spot(s, h + 0.28, 0.135), spot(t, h + 0.28, 0.135), spot(t, h + 0.03, 0.13)]), up, KERB, S.stone);
            for (const [o0, o1, k0, k1] of [[0.28, 2.6, 1, 1], [2.6, 3.7, 1, 0.66]]) p.add(flip([spot(s, h + o0, 0.135), spot(s, h + o1, 0.135), spot(t, h + o1, 0.135), spot(t, h + o0, 0.135)]), up, PAVE, S.stone, flip([k0, k1, k1, k0])); // darker along the houses
            p.add(flip([spot(s, h + 3.7, 0.135), spot(s, h + 3.75, -0.6), spot(t, h + 3.75, -0.6), spot(t, h + 3.7, 0.135)]), [-nx, 0, -nz], KERB, S.stone);
          }
        }
      }
      q.mesh(street);
    }
  }
  const STEEL = lin('#aeb3b8'), DULL = lin('#7d838a');
  for (const list of world.rails) for (let from = 0; from < list.length - 1; from += 40) {
    const q = new Quads();
    for (let i = from; i < Math.min(list.length - 1, from + 40); i++) {
      const [a, b] = [list[i], list[i + 1]], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = dz / l, nz = -dx / l, ya = bed(a[0], a[1]), yb = bed(b[0], b[1]);
      const pt = (p, y, o, v) => [p[0] + nx * o, y + v, p[1] + nz * o];
      for (const [v0, v1, o0, o1, k] of [[0.42, 0.52, 0.02, 0.07, DULL], [0.52, 0.6, 0.07, 0.02, STEEL], [0.6, 0.68, 0.02, 0.07, DULL], [0.68, 0.78, 0.07, 0.02, STEEL]]) for (const s of [1, -1]) {
        const f = [pt(a, ya, o0 * s, v0), pt(b, yb, o0 * s, v0), pt(b, yb, o1 * s, v1), pt(a, ya, o1 * s, v1)];
        q.add(s > 0 ? [f[1], f[0], f[3], f[2]] : f, [nx * s, 0.2, nz * s], k, S.metal);
      }
      const post = (o0, o1, n) => { const t = [dx / l, dz / l], m = (o, v) => [a[0] + nx * o[0] + t[0] * o[1], ya + v, a[1] + nz * o[0] + t[1] * o[1]]; const f = [m(o0, -0.5), m(o1, -0.5), m(o1, 0.74), m(o0, 0.74)]; q.add(f, n, DULL, S.metal); q.add([f[1], f[0], f[3], f[2]], n, DULL, S.metal); };
      post([-0.05, -0.05], [0.05, -0.05], [-dx / l, 0, -dz / l]); post([-0.05, -0.05], [-0.05, 0.05], [-nx, 0, -nz]);
    }
    q.mesh(things, true);
  }

  /* ---------- The sea ---------- */
  const heightMap = new THREE.DataTexture(new Uint16Array(N * N * 4), N, N, THREE.RGBAFormat, THREE.HalfFloatType), hf = THREE.DataUtils.toHalfFloat;
  for (let k = 0; k < N * N; k++) { heightMap.image.data[k * 4] = hf(height[k]); heightMap.image.data[k * 4 + 1] = hf(away[k]); heightMap.image.data[k * 4 + 2] = hf(bare[k]); heightMap.image.data[k * 4 + 3] = hf(1); }
  heightMap.minFilter = heightMap.magFilter = THREE.LinearFilter; heightMap.needsUpdate = true;
  const tint = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) for (let m = 0; m < 4; m++) tint[k * 4 + m] = m < 3 ? Math.round(Math.sqrt(colour[k * 3 + m]) * 255) : 255;
  const tintMap = new THREE.DataTexture(tint, N, N); tintMap.minFilter = tintMap.magFilter = THREE.LinearFilter; tintMap.needsUpdate = true;
  const sea = new THREE.Mesh(new THREE.CircleGeometry(7000, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { ...sky.uniforms, land: { value: heightMap }, tint: { value: tintMap }, night: light.night },
    vertexShader: 'varying vec3 vAt; void main() { vAt = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * vec4( vAt, 1.0 ); }',
    // Waves smaller than a pixel are left out and counted as roughness instead, so far water is calm, not striped
    fragmentShader: `varying vec3 vAt; uniform sampler2D land, tint; uniform vec3 sunColour; uniform float night; ${SKY}
      void main() { vec3 toEye = cameraPosition - vAt; float far = length( toEye ); vec3 v = toEye / far;
        vec2 uv = vAt.xz / ${(2 * HALF).toFixed(1)} * ${((N - 1) / N).toFixed(8)} + 0.5; float deep = 14.0; vec3 floor_ = vec3( 0.0 );
        if ( all( greaterThan( uv, vec2( 0.002 ) ) ) && all( lessThan( uv, vec2( 0.998 ) ) ) ) { deep = - texture2D( land, uv ).r; floor_ = texture2D( tint, uv ).rgb; floor_ *= floor_; }
        float foot = far * 0.0011 / max( v.y, 0.012 ), wind = skyNoise( vAt.xz * 0.0045 + clock * 0.01 ), calm = 0.55 + 0.75 * wind, lost = 0.0;
        vec2 g = vec2( 0.0 ), d = vec2( 0.8, 0.6 ), p = vAt.xz + 5.0 * vec2( skyNoise( vAt.xz * 0.021 ), skyNoise( vAt.zx * 0.021 + 7.0 ) ); float a = 0.02, f = 0.13;
        for ( int i = 0; i < 9; i ++ ) { float seen = 1.0 - smoothstep( 0.4, 1.8, foot * f );
          if ( seen > 0.0 ) { float w = dot( p, d ) * f + clock * sqrt( f ) * 2.2 + float( i ) * 1.7; g += d * a * seen * ( cos( w ) + 0.35 * cos( 2.0 * w + 0.6 ) ); }
          lost += a * a * ( 1.0 - seen ); d = mat2( 0.31, 0.951, - 0.951, 0.31 ) * d; f *= 1.7; a *= 1.12; }
        g *= calm; lost = sqrt( lost ) * calm; vec3 n = normalize( vec3( - g.x, 1.0, - g.y ) );
        float f0 = 0.02 + 0.98 * pow( 1.0 - clamp( dot( n, v ) + lost * 0.75, 0.0, 1.0 ), 5.0 ); vec3 r = reflect( - v, n ); r.y = abs( r.y ) + lost * 0.8; r = normalize( r );
        float dark = night * night; vec3 day = 0.3 * ( 1.0 - 0.93 * dark ) + 0.6 * skyLow + 0.45 * sunColour * max( sunDir.y, 0.08 ) * ( 1.0 - 0.85 * dark );
        float murk = 1.0 - exp( - max( deep, 0.0 ) * 0.55 );
        vec3 body = mix( vec3( 0.03, 0.3, 0.3 ), vec3( 0.006, 0.065, 0.115 ), smoothstep( 0.6, 10.0, deep ) ) * day;
        body = mix( floor_ * day * vec3( 0.78, 0.98, 0.94 ), body, murk );
        vec3 c = mix( body, f0 > 0.045 ? skyFull( r ) : skyBase( r ), f0 * 0.92 );
        float glint = max( dot( r, sunDir ), 0.0 ), wide = 1.0 / ( 1.0 + lost * 26.0 );
        c += sunColour * ( 5.0 * wide * pow( glint, mix( 40.0, 420.0, wide ) ) + 0.22 * pow( glint, 18.0 ) );
        if ( deep < 2.6 ) { // waves running up the beach, and lace left behind them
          float lace = skyNoise( vAt.xz * 1.3 + g * 3.0 + clock * 0.12 ) * 0.6 + skyNoise( vAt.xz * 3.4 - clock * 0.2 ) * 0.4, shift = 1.6 * skyNoise( vAt.xz * 0.06 );
          float run = fract( deep * 0.62 + clock * 0.085 + shift ), crest = smoothstep( 0.0, 0.06, run ) * pow( 1.0 - run, 2.6 ), near = smoothstep( 2.6, 0.7, deep );
          float foam = near * smoothstep( 0.52 - crest * 0.5, 0.72 - crest * 0.42, lace ) * crest * 1.25 + smoothstep( 0.2, 0.0, deep + 0.09 * sin( clock * 0.8 + shift * 6.0 ) - lace * 0.12 );
          c = mix( c, vec3( 0.86, 0.9, 0.9 ) * ( 0.25 + 0.5 * skyLow + 0.5 * sunColour * max( sunDir.y, 0.15 ) ) * 1.15 * ( 1.0 - 0.85 * dark ), clamp( foam, 0.0, 1.0 ) * 0.85 ); }
        gl_FragColor = vec4( c, 1.0 ); }`,
  }));
  sea.renderOrder = 4; sea.frustumCulled = false; scene.add(sea);

  /* ---------- Grass around the camera, placed by the graphics card: two thirds close by, the rest up to 50 m ---------- */
  const NEAR = 40, WIDE = 104, tuft = new THREE.InstancedBufferGeometry(), bp = [], bt = [], bi = [];
  for (let k = 0; k < 4; k++) { // blades that lean outwards
    const a = k * 2.4 + 0.4, x = Math.cos(a), z = Math.sin(a), l = 0.2 + 0.12 * (k % 3), w = 0.05, o = 0.07 * (k % 2 ? 1 : -0.6), v = bp.length / 3;
    bp.push(-z * w + x * o, 0, x * w + z * o, z * w + x * o, 0, -x * w + z * o, x * l, 1 - 0.13 * (k % 3), z * l); bt.push(0, 0, 1); bi.push(v, v + 1, v + 2);
  }
  bp.push(-0.075, 1, 0.02, 0, 0.9, 0.07, 0.075, 1.02, -0.02, 0, 1.12, -0.05); bt.push(2, 2, 2, 2); bi.push(12, 13, 14, 12, 14, 15); // the head of a flower, only used by some
  tuft.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); tuft.setAttribute('normal', new THREE.Float32BufferAttribute(bp.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); tuft.setAttribute('tip', new THREE.Float32BufferAttribute(bt, 1)); tuft.setIndex(bi);
  const seedA = new Float32Array(MOST * 4); for (let i = 0; i < seedA.length; i++) seedA[i] = rand();
  tuft.setAttribute('seed', new THREE.InstancedBufferAttribute(seedA, 4));
  const lawn = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), lawnU = { land: { value: heightMap }, tint: { value: tintMap }, dimMap: { value: dimMap }, middle: { value: new THREE.Vector2() }, facing: { value: new THREE.Vector2() }, clock };
  lawn.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, lawnU);
    s.vertexShader = `attribute vec4 seed; attribute float tip; uniform sampler2D land, tint, dimMap; uniform vec2 middle, facing; uniform float clock; varying vec3 vBlade;\n` + s.vertexShader.replace('#include <begin_vertex>', `
      float span = gl_InstanceID % 3 < 2 ? ${NEAR}.0 : ${WIDE}.0; vec2 heart = middle + facing * span * 0.38;
      vec2 q = mod( seed.xy * span - heart, span ) - span * 0.5 + heart, uvL = ( q / ${CELL}.0 + ${(HALF / CELL).toFixed(1)} + 0.5 ) / ${N}.0;
      vec4 here = texture2D( land, uvL ); vec3 transformed = vec3( 0.0, - 50.0, 0.0 ); vBlade = vec3( 0.0 );
      float size = ( 0.13 + 0.2 * seed.z ) * smoothstep( 1.2, 2.6, here.g + seed.w ) * smoothstep( 3.4, 4.6, here.r ) * ( 1.0 - smoothstep( 0.35, 0.6, here.b ) ) * ( 1.0 - smoothstep( span * 0.34, span * 0.5, length( q - heart ) ) );
      if ( size > 0.02 ) {
        vec3 g = texture2D( tint, uvL ).rgb; g *= g * texture2D( dimMap, q / ${(2 * HALF).toFixed(1)} + 0.5 ).r;
        float patch_ = sin( q.x * 0.11 + 2.0 * sin( q.y * 0.07 ) ) * sin( q.y * 0.13 + 1.3 ), pick = fract( seed.z * 91.7 + seed.w * 13.1 );
        bool flower = pick < 0.02 + 0.12 * smoothstep( 0.35, 0.8, patch_ ), dry = ! flower && pick > 0.955 - 0.1 * smoothstep( 0.2, 0.9, - patch_ );
        float a = seed.w * 6.2832, broad = 1.7; vec3 p = position;
        flower = flower && size > 0.09 && here.g > 4.3; dry = dry && here.g > 4.3; // the tall ones would come through the pavement
        if ( flower ) { size = 0.3 + 0.18 * seed.z; broad = 0.75; }
        if ( dry ) { size *= 1.9; broad = 0.8; }
        if ( tip > 1.5 && ! flower ) p = vec3( 0.0 );
        p.xz = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) ) * p.xz * ( 0.7 + seed.z );
        p.xz += min( tip, 1.0 ) * ( 0.12 * sin( clock * 1.9 + q.x * 0.35 + q.y * 0.2 ) + 0.05 * sin( clock * 5.0 + seed.x * 40.0 ) );
        transformed = vec3( q.x + p.x * size * broad, here.r - 0.04 + p.y * size, q.y + p.z * size * broad );
        vBlade = g * mix( 0.6, 1.28 + 0.3 * seed.z, min( tip, 1.0 ) );
        if ( dry ) vBlade = mix( vBlade, vec3( 0.42, 0.33, 0.14 ), 0.35 + 0.45 * tip );
        if ( tip > 1.5 ) { float hue = fract( seed.x * 37.0 + floor( patch_ * 3.0 ) * 0.37 ); vBlade = hue < 0.4 ? vec3( 0.8, 0.8, 0.72 ) : hue < 0.7 ? vec3( 0.85, 0.6, 0.06 ) : hue < 0.87 ? vec3( 0.72, 0.07, 0.03 ) : vec3( 0.36, 0.2, 0.62 ); }
      }`);
    s.fragmentShader = 'varying vec3 vBlade;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = vBlade;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ), nonPerturbedNormal = normal;');
    addLight(s);
  };
  const grass = new THREE.Mesh(tuft, lawn); grass.frustumCulled = false; grass.receiveShadow = true; grass.renderOrder = 3; scene.add(grass);

  /* ---------- Birds: a few flocks that circle near the camera, moved by the graphics card ---------- */
  const FLOCKS = 7, EACH = 9, bird = new THREE.InstancedBufferGeometry(), wing = [];
  for (const s of [-1, 1]) wing.push(0, 0, -0.16, s * 0.5, 0, -0.2, s * 0.45, 0, 0.12, 0, 0, -0.16, s * 0.45, 0, 0.12, 0, 0, 0.16, s * 0.5, 0, -0.2, s * 1.05, 0, 0.08, s * 0.45, 0, 0.12);
  wing.push(0, 0.05, -0.42, 0.08, 0, 0, -0.08, 0, 0, 0.08, 0, 0, 0, 0.02, 0.4, -0.08, 0, 0, 0, 0.02, 0.2, 0.12, 0, 0.5, -0.12, 0, 0.5);
  const flying = new Float32Array(FLOCKS * EACH * 4); for (let i = 0; i < FLOCKS * EACH; i++) flying.set([Math.floor(i / EACH), rand(), rand(), rand()], i * 4);
  bird.setAttribute('position', new THREE.Float32BufferAttribute(wing, 3)); bird.setAttribute('who', new THREE.InstancedBufferAttribute(flying, 4)); bird.instanceCount = FLOCKS * EACH;
  const birds = new THREE.Mesh(bird, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...sky.uniforms, land: { value: heightMap }, night: light.night },
    vertexShader: `attribute vec4 who; uniform float clock, night; uniform sampler2D land; uniform vec3 skyLow, skyTop, sunColour; varying vec3 vInk;
      void main() { float span = 620.0, k = who.x, way = mod( k, 2.0 ) * 2.0 - 1.0;
        vec2 home = vec2( fract( k * 0.618 + 0.13 ), fract( k * 0.755 + 0.41 ) ) * span + clock * vec2( 1.7, 1.1 ) * way; home = mod( home - cameraPosition.xz, span ) - span * 0.5 + cameraPosition.xz;
        float ground = max( 0.0, texture2D( land, home / ${(2 * HALF).toFixed(1)} + 0.5 ).r ), ring = 16.0 + 5.0 * k + 12.0 * who.y, a = way * clock * 8.5 / ring + k * 2.0 + ( who.z - 0.5 ) * 1.5;
        vec3 at = vec3( home.x + cos( a ) * ring, ground + 17.0 + 5.0 * k + 6.0 * who.w + 2.0 * sin( clock * 0.5 + who.y * 9.0 ), home.y + sin( a ) * ring ), ahead = vec3( - sin( a ), 0.0, cos( a ) ) * way, side = vec3( - ahead.z, 0.0, ahead.x );
        float rest = smoothstep( - 0.2, 0.3, sin( clock * 0.37 + who.y * 6.0 ) ), beat = sin( clock * ( 8.0 + 2.0 * who.z ) + who.w * 6.3 ) * rest + 0.18, out_ = abs( position.x );
        vec3 p = position; p.y += beat * out_ * 0.55 + ( out_ > 0.6 ? 0.25 * cos( clock * 9.0 + who.w * 6.3 ) * rest : 0.0 ); p *= 1.15 * step( night, 0.75 );
        vInk = mix( vec3( 0.75 ), vec3( 0.2 ), smoothstep( 0.6, 1.0, out_ ) ) * ( 0.35 * skyLow + 0.3 * skyTop + 0.35 * sunColour );
        gl_Position = projectionMatrix * viewMatrix * vec4( at + side * ( p.x * 0.96 ) - ahead * p.z + vec3( 0.0, p.y + 0.3 * p.x * way, 0.0 ), 1.0 ); }`,
    fragmentShader: 'varying vec3 vInk; void main() { gl_FragColor = vec4( vInk, 1.0 ); }',
  }));
  birds.frustumCulled = false; scene.add(birds);

  /* ---------- Small things that stand still, joined into one mesh per 140 m square ---------- */
  const TILE = 140, tiles = new Map();
  const small = (o, put) => { const key = Math.floor(o.x / TILE) * 1000 + Math.floor(o.z / TILE); if (!tiles.has(key)) tiles.set(key, new Kit()); put(tiles.get(key).at(o.x, o.y, o.z, o.turn), o); };
  for (const name in PUT) for (const o of world[name] ?? []) small(o, PUT[name]);
  const still = [...tiles.values()].map((kit) => {
    const m = new THREE.Mesh(kit.build(), things); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); return m;
  });

  /* ---------- Everything that is repeated: only what the camera can see is sent to be drawn, near things first ---------- */
  const groups = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), BINS = 48;
  // cuts: up to which distance each level is used. shadow: a simpler shape that only throws shadows
  function group(items, geometries, cuts, { skin = things, shadow = null } = {}) {
    if (!items.length) return;
    const n = items.length, data = new Float32Array(n * 16), at = new Float32Array(n * 3);
    items.forEach((o, i) => {
      const s = o.size ?? 1;
      if (o.matrix) data.set(o.matrix, i * 16);
      else M.compose(new THREE.Vector3(o.x, o.y, o.z), Q.setFromAxisAngle(UP, o.turn), new THREE.Vector3(s, s * (o.tall ?? 1), s)).toArray(data, i * 16);
      at.set([data[i * 16 + 12], data[i * 16 + 13], data[i * 16 + 14]], i * 3);
    });
    const make = (g) => { const m = new THREE.InstancedMesh(g, skin, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; scene.add(m); return m; };
    const meshes = geometries.map((g, l) => { const m = make(g); m.receiveShadow = l < 2; return m; });
    let dark = null;
    if (shadow) { // drawn with no copies in the picture itself, and with all of them into the shadow map
      dark = make(shadow); dark.castShadow = true; dark.count = 0; dark.copies = 0;
      dark.close = 0; // the copies for the sharp range come first in the list
      dark.onBeforeShadow = (r, o, c, from) => { dark.count = light.farOn?.value && from.right < 100 ? dark.close : dark.copies; }; dark.onAfterShadow = () => { dark.count = 0; };
    }
    const size = Math.max(...items.map((o) => (o.size ?? 1) * Math.max(1, o.tall ?? 1)));
    groups.push({ n, data, at, meshes, dark, cuts, big: geometries[0].boundingSphere.radius * size + 4, list: new Int32Array(n), bin: new Uint8Array(n), start: new Int32Array(BINS + 1), used: new Int32Array(meshes.length) });
  }
  const split = (list, n) => Array.from({ length: n }, (_, k) => list.filter((_, i) => i % n === k)), four = [0, 1, 2, 3];
  const kinds = [0, 1, 2].map((k) => world.trees.filter((t) => t.kind === k));
  kinds.flat().forEach((t) => { t.tall = 0.88 + rand() * 0.3; });
  const forest = (list, make) => { const g = four.map(make); group(list, g, [27, 72, 190, 1100], { skin: leaves, shadow: g[2] }); };
  split(kinds[0], 3).forEach((list, i) => forest(list, (l) => roundTree(i, l)));
  split(kinds[1], 2).forEach((list, i) => forest(list, (l) => pineTree(i, l)));
  forest(kinds[2], palmTree);
  { const g = [bush(0), bush(1), bush(2)]; group(world.bushes, g, [22, 60, 220], { skin: leaves, shadow: g[2] }); }
  split(world.rocks, 2).forEach((list, i) => { const g = [rock(i, 0), rock(i, 1)]; group(list, g, [50, 420], { shadow: g[1] }); });
  BUILDINGS.forEach((spec, i) => { for (let look = 0; look < spec.looks; look++) { const far = building(spec, i, look, true); group(world.buildings.filter((b) => b.type === i && b.look === look), [building(spec, i, look, false), far], [58, 1500], { skin: house, shadow: building(spec, i, look, true, true) }); } });
  { const g = lamp(); group(world.lamps, [g], [300], { shadow: g }); }
  for (const kind of ['wood', 'stone']) {
    const list = [];
    for (const f of world.fences) if (f.kind === kind) for (let i = 0; i < f.points.length - 1; i++) {
      const [a, b] = [f.points[i], f.points[i + 1]], dx = (b[0] - a[0]) / 3, dy = (b[1] - a[1]) / 3, dz = (b[2] - a[2]) / 3, l = Math.hypot(dx, dz); // leans along the slope, posts stay upright
      list.push({ matrix: [dx, dy, dz, 0, 0, 1, 0, 0, -dz / l, 0, dx / l, 0, a[0], a[1], a[2], 1] });
    }
    const g = [fence(kind, 0), fence(kind, 1)]; group(list, g, [40, 280], { shadow: g[1] });
  }
  for (const kind of ['sail', 'motor']) group(world.boats.filter((b) => b.kind === kind), [boat(kind)], [2600], { skin: afloat });
  group(world.buoys, [buoy()], [600], { skin: afloat });

  /* ---------- Sorting. One round takes five frames, with about the same work in each. ---------- */
  const face = new THREE.Vector3(), ROUND = 5, shares = Array.from({ length: ROUND }, () => ({ n: 0, groups: [] }));
  for (const g of [...groups].sort((a, b) => b.n - a.n)) { const s = shares.reduce((a, b) => (b.n < a.n ? b : a)); s.groups.push(g); s.n += g.n + 60; }
  let turn = 0, fresh = true, reach = 1;
  const eye = { x: 0, z: 0, fx: 0, fz: -1, side: 0.5 }, sun = { r: new THREE.Vector3(), u: new THREE.Vector3(), d: new THREE.Vector3() };
  const sharp = { x: 0, y: 0, z: 0, half: 78, up: 200 }, wide = { x: 0, y: 0, z: 0, half: 170, up: 410 };
  function look(camera) {
    camera.getWorldDirection(face); const l = Math.hypot(face.x, face.z) || 1;
    eye.fx = face.x / l; eye.fz = face.z / l; eye.x = camera.position.x; eye.z = camera.position.z;
    eye.side = Math.cos(Math.min(1.5, Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.3));
    // The boxes that get shadows, seen from the sun. With a second range (sky.js) both follow the camera.
    const two = !!light.farOn?.value, t = sky.sun.target.position, half = sky.sun.shadow.camera.right, { x, y, z } = camera.position;
    sharp.half = half + 8; sharp.x = two ? x + eye.fx * half * 0.72 : t.x; sharp.y = two ? y : t.y; sharp.z = two ? z + eye.fz * half * 0.72 : t.z;
    wide.x = x + eye.fx * 118; wide.y = y; wide.z = z + eye.fz * 118; wide.half = two ? 178 : 0;
    sun.d.copy(sky.uniforms.sunDir.value); sun.r.set(0, 1, 0).cross(sun.d).normalize(); sun.u.copy(sun.d).cross(sun.r);
  }
  function throws(x, y, z, box, big) {
    const a = x - box.x, b = y - box.y, c = z - box.z, w = box.half + big;
    return Math.abs(a * sun.r.x + b * sun.r.y + c * sun.r.z) < w && Math.abs(a * sun.u.x + b * sun.u.y + c * sun.u.z) < w && Math.abs(a * sun.d.x + b * sun.d.y + c * sun.d.z) < box.up + big;
  }
  function sort(g) {
    const { n, at, data, list, bin, start, used, cuts, meshes, dark, big } = g, last = cuts[cuts.length - 1] * reach, last2 = last * last, limit = eye.side * eye.side, scale = (BINS - 1) / last;
    start.fill(0); used.fill(0);
    if (dark) {
      const to = dark.instanceMatrix.array; let copies = 0;
      for (let round = 0; round < (wide.half ? 2 : 1); round++) {
        for (let i = 0; i < n; i++) {
          const x = at[i * 3], y = at[i * 3 + 1], z = at[i * 3 + 2], close = throws(x, y, z, sharp, big);
          if (round ? !close && throws(x, y, z, wide, big) : close) for (let m = 0, p = copies++ * 16, q = i * 16; m < 16; m++) to[p + m] = data[q + m];
        }
        if (!round) dark.close = copies;
      }
      send(dark, dark.copies = copies);
    }
    for (let i = 0; i < n; i++) {
      const x = at[i * 3], z = at[i * 3 + 2], dx = x - eye.x, dz = z - eye.z, d = dx * dx + dz * dz;
      bin[i] = 255;
      if (d > last2) continue;
      if (d > 3600) { const a = dx * eye.fx + dz * eye.fz + big; if (a < 0 || a * a < limit * d) continue; }
      bin[i] = Math.sqrt(d) * scale; start[bin[i] + 1]++;
    }
    for (let k = 0; k < BINS; k++) start[k + 1] += start[k];
    const all = start[BINS];
    for (let i = 0; i < n; i++) if (bin[i] !== 255) list[start[bin[i]]++] = i;
    for (let j = 0; j < all; j++) {
      const i = list[j], dx = at[i * 3] - eye.x, dz = at[i * 3 + 2] - eye.z, d = Math.sqrt(dx * dx + dz * dz) / reach;
      let k = 0; while (k < cuts.length - 1 && d > cuts[k]) k++;
      const to = meshes[k].instanceMatrix.array; for (let m = 0, p = used[k]++ * 16, q = i * 16; m < 16; m++) to[p + m] = data[q + m];
    }
    for (let k = 0; k < meshes.length; k++) send(meshes[k], meshes[k].count = used[k]);
  }
  function send(m, n) { m.visible = n > 0; if (!n) return; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; }
  function detail() {
    for (const p of pieces) { const d = Math.max(Math.abs(p.x - eye.x), Math.abs(p.z - eye.z)); p.mesh.geometry = p.geos[d < 240 ? 0 : d < 520 ? 1 : 2]; }
    for (const m of still) { const s = m.geometry.boundingSphere; m.visible = Math.hypot(s.center.x - eye.x, s.center.z - eye.z) < s.radius + 110 * reach; }
  }
  const scenery = {
    update(camera, now = false) {
      look(camera);
      lawnU.middle.value.set(eye.x, eye.z); lawnU.facing.value.set(eye.fx, eye.fz);
      sea.position.set(eye.x, 0, eye.z);
      for (const [from, to] of variants) if (to.envMap !== from.envMap || to.envMapIntensity !== from.envMapIntensity) { to.envMap = from.envMap; to.envMapIntensity = from.envMapIntensity; to.needsUpdate = true; }
      if (now || fresh) { for (const g of groups) sort(g); detail(); fresh = false; return; }
      const share = shares[turn = (turn + 1) % ROUND]; for (const g of share.groups) sort(g);
      if (!turn) detail();
    },
    setQuality(q) {
      tuft.instanceCount = Math.min(MOST, q.grass ?? MEDIUM.grass); reach = 0.4 + 0.8 * (q.detail ?? MEDIUM.detail); fresh = true;
    },
    grass,
  };
  scenery.setQuality(weak ? LOW : MEDIUM);
  return scenery;
}
