// Turns the island from world.js into things to draw: ground, roads, sea, grass, buildings, trees.
import * as THREE from './vendor/three.min.js';
import { addLight } from './light.js';
import { HALF, CELL, N, BUILDINGS, bed, noise, smooth, random } from './world.js';
import { SURFACE as S } from './textures.js';
import { Builder, roundTree, pineTree, palmTree, rock, lamp, sign, building } from './models.js';
import { SKY } from './sky.js';

const lin = (hex) => new THREE.Color(hex);
const GRASS = [lin('#5f8a2a'), lin('#7f9a35'), lin('#a39a4a')], SAND = lin('#dcc28c'), WET = lin('#a88f63'), ROCK = lin('#857a6c'), VERGE = lin('#9a8a68'), HIGH = lin('#7d8450');

export function createScenery(world, { scene, material, road, land, sky, weak = false }) {
  const rand = random(77);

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
    const mesh = new THREE.Mesh(geos[2], land);
    mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = 2;
    scene.add(mesh); pieces.push({ mesh, geos, x, z });
  }

  /* ---------- Roads: strips across, so lines are part of the surface ---------- */
  const ROAD = lin('#5e5a57'), WHITE = lin('#e9e3d3'), YELLOW = lin('#e0aa35'), KERB = lin('#b9ac98'), PAVE = lin('#a89c8a');
  class Quads {
    pos = []; nor = []; col = []; sur = []; ix = [];
    add(pts, n, colour_, surface) {
      const v = this.pos.length / 3;
      for (const p of pts) { this.pos.push(...p); this.nor.push(...n); this.col.push(colour_.r, colour_.g, colour_.b); this.sur.push(surface); }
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
    for (let from = 0; from < e.n - 1; from += 30) {
      const q = new Quads(), to = Math.min(e.n - 1, from + 30);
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
      q.mesh(road);
      if (e.kind === 'street') {
        const p = new Quads(), L = 4.4, a0 = Math.max(from * e.step, L), a1 = Math.min(to * e.step, e.len - L), y = (x, z, d) => bed(x, z) + d;
        for (const side of [-1, 1]) {
          const spot = (s, o, d) => { const c_ = world.along(e, s), x = c_.x - c_.tz * o * side, z = c_.z + c_.tx * o * side; return [x, y(x, z, d), z]; };
          for (let s = a0; s < a1 - 0.1; s += 5) {
            const t = Math.min(a1, s + 5), out = world.along(e, s), nx = out.tz * side, nz = -out.tx * side, flip = (v) => (side > 0 ? v : [v[1], v[0], v[3], v[2]]);
            p.add(flip([spot(s, h, -0.1), spot(s, h + 0.03, 0.13), spot(t, h + 0.03, 0.13), spot(t, h, -0.1)]), [nx, 0, nz], KERB, S.stone);
            p.add(flip([spot(s, h + 0.03, 0.13), spot(s, h + 0.28, 0.135), spot(t, h + 0.28, 0.135), spot(t, h + 0.03, 0.13)]), up, KERB, S.stone);
            p.add(flip([spot(s, h + 0.28, 0.135), spot(s, h + 3.7, 0.135), spot(t, h + 3.7, 0.135), spot(t, h + 0.28, 0.135)]), up, PAVE, S.stone);
            p.add(flip([spot(s, h + 3.7, 0.135), spot(s, h + 3.75, -0.6), spot(t, h + 3.75, -0.6), spot(t, h + 3.7, 0.135)]), [-nx, 0, -nz], KERB, S.stone);
          }
        }
        if (p.ix.length) p.mesh(road);
      }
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
    q.mesh(material, true);
  }

  /* ---------- The sea ---------- */
  const heightMap = new THREE.DataTexture(new Uint16Array(N * N * 4), N, N, THREE.RGBAFormat, THREE.HalfFloatType), hf = THREE.DataUtils.toHalfFloat;
  for (let k = 0; k < N * N; k++) { heightMap.image.data[k * 4] = hf(height[k]); heightMap.image.data[k * 4 + 1] = hf(away[k]); heightMap.image.data[k * 4 + 2] = hf(bare[k]); heightMap.image.data[k * 4 + 3] = hf(1); }
  heightMap.minFilter = heightMap.magFilter = THREE.LinearFilter; heightMap.needsUpdate = true;
  const tint = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) for (let m = 0; m < 4; m++) tint[k * 4 + m] = m < 3 ? Math.round(Math.sqrt(colour[k * 3 + m]) * 255) : 255;
  const tintMap = new THREE.DataTexture(tint, N, N); tintMap.minFilter = tintMap.magFilter = THREE.LinearFilter; tintMap.needsUpdate = true;
  const sea = new THREE.Mesh(new THREE.CircleGeometry(7000, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { ...sky.uniforms, land: { value: heightMap } },
    vertexShader: 'varying vec3 vAt; void main() { vAt = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * vec4( vAt, 1.0 ); }',
    fragmentShader: `varying vec3 vAt; uniform sampler2D land; uniform vec3 sunColour; ${SKY}
      vec2 swell( vec2 p, float t ) { vec2 g = vec2( 0.0 ); float a = 1.0, f = 0.11; vec2 d = vec2( 0.8, 0.6 );
        for ( int i = 0; i < 7; i ++ ) { g += d * a * cos( dot( p, d ) * f + t * sqrt( f ) * 2.4 + float( i ) * 1.7 + 1.5 * sin( dot( p, d.yx ) * f * 0.31 ) ); d = mat2( 0.42, 0.907, - 0.907, 0.42 ) * d; f *= 1.72; a *= 0.86; } return g; }
      void main() { vec3 toEye = cameraPosition - vAt; float far = length( toEye ); vec3 v = toEye / far;
        vec2 uv = vAt.xz / ${(2 * HALF).toFixed(1)} * ${((N - 1) / N).toFixed(8)} + 0.5; float deep = 14.0; if ( all( greaterThan( uv, vec2( 0.002 ) ) ) && all( lessThan( uv, vec2( 0.998 ) ) ) ) deep = - texture2D( land, uv ).r;
        vec2 g = swell( vAt.xz, clock ) * 0.045 / ( 1.0 + far * 0.004 ); vec3 n = normalize( vec3( - g.x, 1.0, - g.y ) );
        float f = 0.02 + 0.98 * pow( 1.0 - max( dot( n, v ), 0.0 ), 5.0 ); vec3 r = reflect( - v, n ); r.y = abs( r.y );
        vec3 body = mix( vec3( 0.04, 0.34, 0.33 ), vec3( 0.008, 0.075, 0.13 ), smoothstep( 0.0, 9.0, deep ) ) * ( 0.35 + 0.65 * skyLow + 0.4 * sunColour * max( sunDir.y, 0.1 ) );
        vec3 c = mix( body, skyBase( r ), f * 0.9 );
        c += sunColour * ( 5.0 * pow( max( dot( r, sunDir ), 0.0 ), 260.0 ) + 0.35 * pow( max( dot( r, sunDir ), 0.0 ), 24.0 ) );
        float line = sin( deep * 5.5 - clock * 1.1 + 2.5 * skyNoise( vAt.xz * 0.12 ) ), foam = smoothstep( 1.5, 0.0, deep ) * smoothstep( 0.35, 0.95, line * 0.6 + skyNoise( vAt.xz * 0.9 + clock * 0.2 ) * 0.7 ) + smoothstep( 0.28, 0.02, deep );
        c = mix( c, vec3( 0.8 ) * ( 0.4 + 0.6 * sunColour ) + 0.1, clamp( foam, 0.0, 1.0 ) * 0.75 ); gl_FragColor = vec4( c, 1.0 ); }`,
  }));
  sea.renderOrder = 4; sea.frustumCulled = false; scene.add(sea);

  /* ---------- Grass blades around the camera, placed by the graphics card ---------- */
  const SPAN = 84, blades = weak ? 6000 : 14000, tuft = new THREE.InstancedBufferGeometry(), bp = [], bt = [];
  for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.4, x = Math.cos(a), z = Math.sin(a), l = 0.3, w = 0.055; bp.push(-z * w + x * 0.05, 0, x * w + z * 0.05, z * w + x * 0.05, 0, -x * w + z * 0.05, x * l, 1, z * l); bt.push(0, 0, 1); }
  tuft.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); tuft.setAttribute('normal', new THREE.Float32BufferAttribute(bp.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); tuft.setAttribute('tip', new THREE.Float32BufferAttribute(bt, 1));
  const seedA = new Float32Array(blades * 4); for (let i = 0; i < seedA.length; i++) seedA[i] = rand();
  tuft.setAttribute('seed', new THREE.InstancedBufferAttribute(seedA, 4)); tuft.instanceCount = blades;
  const lawn = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), lawnU = { land: { value: heightMap }, tint: { value: tintMap }, middle: { value: new THREE.Vector2() }, clock: sky.uniforms.clock };
  lawn.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, lawnU);
    s.vertexShader = `attribute vec4 seed; attribute float tip; uniform sampler2D land, tint; uniform vec2 middle; uniform float clock; varying vec3 vBlade;\n` + s.vertexShader.replace('#include <begin_vertex>', `
      vec2 q = mod( seed.xy * ${SPAN}.0 - middle, ${SPAN}.0 ) - ${SPAN / 2}.0 + middle, uvL = ( q / ${CELL}.0 + ${(HALF / CELL).toFixed(1)} + 0.5 ) / ${N}.0;
      vec4 here = texture2D( land, uvL ); vec3 g = texture2D( tint, uvL ).rgb; g *= g;
      float size = ( 0.12 + 0.2 * seed.z ) * smoothstep( 1.4, 2.6, here.g + seed.w ) * smoothstep( 3.4, 4.6, here.r ) * ( 1.0 - smoothstep( 0.35, 0.6, here.b ) ) * ( 1.0 - smoothstep( ${SPAN * 0.36}, ${SPAN / 2}.0, length( q - middle ) ) );
      float a = seed.w * 6.2832; vec3 p = position; p.xz = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) ) * p.xz * ( 0.7 + seed.z );
      p.xz += tip * ( 0.1 * sin( clock * 2.2 + q.x * 0.35 + q.y * 0.2 ) + 0.05 * sin( clock * 5.0 + seed.x * 40.0 ) );
      vec3 transformed = size < 0.02 ? vec3( 0.0, - 50.0, 0.0 ) : vec3( q.x + p.x * size * 1.6, here.r - 0.04 + p.y * size, q.y + p.z * size * 1.6 );
      vBlade = g * mix( 0.62, 1.5 + 0.35 * seed.z, tip );`);
    s.fragmentShader = 'varying vec3 vBlade;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = vBlade;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ), nonPerturbedNormal = normal;');
    addLight(s);
  };
  const grass = new THREE.Mesh(tuft, lawn); grass.frustumCulled = false; grass.receiveShadow = true; grass.renderOrder = 3; scene.add(grass);

  /* ---------- Everything that is repeated: only what the camera can see is sent to be drawn ---------- */
  const groups = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  function group(items, geometries, cuts, casts = true) { // cuts: up to which distance each level is used
    if (!items.length) return;
    const data = new Float32Array(items.length * 16);
    items.forEach((o, i) => { const s = o.size ?? 1; M.compose(new THREE.Vector3(o.x, o.y, o.z), Q.setFromAxisAngle(UP, o.turn), new THREE.Vector3(s, s * (o.tall ?? 1), s)); M.toArray(data, i * 16); });
    const meshes = geometries.map((g, l) => {
      const m = new THREE.InstancedMesh(g, material, items.length);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = casts && l === 0; m.receiveShadow = l === 0; m.matrixAutoUpdate = false; scene.add(m); return m;
    });
    groups.push({ items, data, meshes, cuts: cuts.map((v) => v * v), big: geometries[0].boundingSphere.radius + 4 });
  }
  const split = (list, n) => Array.from({ length: n }, (_, k) => list.filter((_, i) => i % n === k)), scale = weak ? 0.7 : 1;
  const kinds = [0, 1, 2].map((k) => world.trees.filter((t) => t.kind === k));
  kinds.flat().forEach((t) => { t.tall = 0.88 + rand() * 0.3; });
  split(kinds[0], 3).forEach((list, i) => group(list, [0, 1, 2].map((l) => roundTree(random(i * 7 + l), l, [0.245, 0.225, 0.2][i])), [100, 250, 1000].map((v) => v * scale)));
  split(kinds[1], 2).forEach((list, i) => group(list, [0, 1, 2].map((l) => pineTree(random(40 + i * 7 + l), l)), [100, 250, 1000].map((v) => v * scale)));
  group(kinds[2], [0, 1, 2].map((l) => palmTree(random(80 + l), l)), [110, 270, 1000].map((v) => v * scale));
  split(world.rocks, 2).forEach((list, i) => group(list, [rock(random(90 + i), i ? '#8d8172' : '#7b746c')], [300]));
  BUILDINGS.forEach((spec, i) => { const g = building(spec, i); group(world.buildings.filter((b) => b.type === i), [g, g], [170, 1300]); }); // far ones cast no shadow
  group(world.lamps, [lamp()], [260]); group(world.signs, [sign()], [420]);

  const face = new THREE.Vector3();
  let turn = 0;
  function sort(camera) {
    camera.getWorldDirection(face); const l = Math.hypot(face.x, face.z) || 1, fx = face.x / l, fz = face.z / l, { x, z } = camera.position;
    const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect), side = Math.cos(Math.min(1.5, half + 0.3));
    for (const g of groups) {
      const n = g.meshes.map(() => 0), last = g.cuts[g.cuts.length - 1];
      for (let i = 0; i < g.items.length; i++) {
        const o = g.items[i], dx = o.x - x, dz = o.z - z, d = dx * dx + dz * dz;
        if (d > last) continue;
        if (d > 3600) { const a = dx * fx + dz * fz + g.big; if (a < 0 || a * a < side * side * d) continue; }
        let k = 0; while (d > g.cuts[k]) k++;
        const to = g.meshes[k].instanceMatrix.array, at = n[k]++ * 16, from = i * 16;
        for (let m = 0; m < 16; m++) to[at + m] = g.data[from + m];
      }
      g.meshes.forEach((m, k) => { m.count = n[k]; m.visible = n[k] > 0; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n[k] * 16); m.instanceMatrix.needsUpdate = true; });
    }
    for (const p of pieces) { const d = Math.max(Math.abs(p.x - x), Math.abs(p.z - z)); p.mesh.geometry = p.geos[d < 240 ? 0 : d < 520 ? 1 : 2]; }
  }
  return {
    update(camera, now = false) {
      lawnU.middle.value.set(camera.position.x + face.x * SPAN * 0.36, camera.position.z + face.z * SPAN * 0.36);
      sea.position.set(camera.position.x, 0, camera.position.z);
      if (now || turn++ % 5 === 0) sort(camera);
    },
    grass,
  };
}
