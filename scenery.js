// Turns the land from world.js into things to draw: ground, roads, bridges, sea, grass, trees and loose things. Buildings, lamps and signs are in city.js.
import * as THREE from './vendor/three.min.js';
import { addLight, light } from './light.js';
import { HALF, CELL, N, noise, smooth, random } from './world.js';
import { SURFACE as S } from './textures.js';
import { SOFT, roundTree, pineTree, palmTree, farTree, bush, rock, fence, boat, buoy, umbrella, container, pillar, pillarHead } from './scenery-models.js';
import { SKY_QUICK } from './surface.js';
import { skyline } from './hidden.js';
import { slab, border, PROPS, quay, parapet } from './place-models.js';

const lin = (hex) => new THREE.Color(hex);
const GRASS = [lin('#5a7a32'), lin('#788a3e'), lin('#a0964f')], SAND = lin('#dcc28c'), WET = lin('#a88f63'), ROCK = lin('#857a6c'), VERGE = lin('#9a8a68'), HIGH = lin('#7d8450'), LAWN = lin('#557b33'), STONE = lin('#aca291'), SLAB = lin('#989083'), WHITE = lin('#ffffff');
const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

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

/* ---------- What is painted on roads: lines, worn tracks, patches, drains, crossings and paving stones ---------- */
// Every road surface point carries way (metres across, metres along, metres to the crossing behind and ahead) and kind:
// 1 highway, 2 avenue and coast, 3 street, 4 country, 5 ramp, 6 the middle of a crossing, 7 pavement,
// plus 8 times the marks at its start and 32 times those at its end (0 none, 1 stop line, 2 zebra and stop line, 3 zebra only)
const MARKS = /* glsl */`
float skyHash( vec2 p );
float bar( float x, float c, float w, float p ) { return clamp( ( w * 0.5 - abs( x - c ) ) / p + 0.5, 0.0, 1.0 ) * min( 1.0, w / p ); }
float dash( float s, float on, float every, float p ) { return mix( bar( mod( s, every ), every * 0.5, on, p ), on / every, smoothstep( every * 0.25, every * 0.6, p ) ); }
float slabs( vec2 g, vec2 p, out float tone ) { // joints between stones, and a tone for each stone
  g.x += 0.5 * mod( floor( g.y ), 2.0 ); vec2 f = fract( g ), q = min( f, 1.0 - f ); tone = skyHash( floor( g ) );
  vec2 l = clamp( 1.0 - ( q - 0.012 ) / max( p, vec2( 0.01 ) ), 0.0, 1.0 ); return max( l.x, l.y ) * ( 1.0 - smoothstep( 0.15, 0.5, max( p.x, p.y ) ) );
}
`;
const PAINT = /* glsl */`
  // What compares neighbouring pixels stays outside of the branches. Inside, it would force the card to work out every branch
  int id = int( mod( vKind + 0.5, 8.0 ) ); float u = vWay.x, s = vWay.y;
  vec2 p = max( vec2( length( vec2( dFdx( u ), dFdy( u ) ) ), length( vec2( dFdx( s ), dFdy( s ) ) ) ), 0.006 );
  // Wide soft patches. They are read at one level of the picture, because the many samples for slanted views cost a lot and change nothing here
  float level = 0.5 * log2( p.x * p.y ) + log2( float( textureSize( surfaceMap, 0 ).x ) );
  float big = textureLod( surfaceMap, vec3( surfaceSpot * 0.023, ${S.asphalt}.0 ), level - 5.44 ).a, mid = textureLod( surfaceMap, vec3( surfaceSpot.yx * 0.071, ${S.stone}.0 ), level - 3.82 ).a;
  if ( id > 0 ) {
    float a = abs( u ), close = 1.0 - smoothstep( 0.02, 0.12, max( p.x, p.y ) );
    if ( id == 7 ) {
      float tone, joint = slabs( vec2( s / 1.2, ( a - 0.28 ) / 0.6 ), vec2( p.y / 1.2, p.x / 0.6 ), tone ), edge = step( a, 0.28 );
      float kerbs = bar( mod( s, 1.0 ), 0.5, 0.03, p.y ) * close;
      diffuseColor.rgb *= mix( ( 0.9 + 0.2 * tone ) * ( 1.0 - 0.42 * joint ), 1.22 - 0.5 * kerbs, edge ) * ( 0.82 + 0.36 * mid );
    } else {
      vec4 R = id == 1 ? vec4( 1.3, 3.6, 3.0, 13.7 ) : id == 2 ? vec4( 1.1, 3.4, 2.0, 8.5 ) : id == 5 ? vec4( - 1.8, 3.6, 1.0, 2.6 ) : vec4( 0.3, 3.4, 1.0, 4.4 ); // start of the lanes, width, how many, half the road
      float worn = smoothstep( 0.36, 0.66, big * 0.6 + mid * 0.4 ), white = 0.0, yellow = 0.0;
      diffuseColor.rgb *= 0.8 + 0.4 * big + 0.1 * ( mid - 0.5 );
      float x = id == 5 ? u : a, l = ( x - R.x ) / R.y, lane = floor( l ), v = l - lane, inside = step( 0.0, l ) * step( l, R.z );
      if ( id == 6 ) inside = 0.0;
      // Darker where the wheels go, and a line of oil between them
      vec2 t = ( vec2( abs( v - 0.5 ) - 0.25, v - 0.5 ) ) / vec2( 0.08, 0.07 );
      diffuseColor.rgb *= 1.0 - inside * ( 0.13 * exp( - t.x * t.x ) + 0.09 * exp( - t.y * t.y ) ) * ( 0.6 + 0.8 * mid );
      // Patches where the road was opened
      vec2 cell = vec2( floor( s / 11.0 ) + 37.0 * floor( ( vKind + 0.5 ) / 128.0 ), lane + 5.0 * step( 0.0, u ) + 20.0 * float( id ) ); /* every road has its own */ float luck = skyHash( cell + 3.7 ), other = skyHash( cell.yx + 9.1 );
      if ( id == 6 ) { cell = floor( surfaceSpot / 7.0 ); luck = skyHash( cell ); other = 0.4; v = fract( surfaceSpot.x / 7.0 ); inside = 1.0; }
      if ( luck > 0.9 && inside > 0.5 ) {
        float w = 0.16 + 0.3 * other, f = id == 6 ? fract( surfaceSpot.y / 7.0 ) : fract( s / 11.0 ); vec2 d = vec2( ( abs( v - 0.5 ) - 0.2 - 0.25 * fract( other * 7.0 ) ) * R.y, ( abs( f - 0.5 ) - w ) * 11.0 );
        float o = max( d.x, d.y ), fill = clamp( 0.5 - o / max( p.x, p.y ), 0.0, 1.0 ), seam = bar( o, 0.0, 0.06, max( p.x, p.y ) );
        diffuseColor.rgb *= mix( 1.0, luck > 0.955 ? 1.16 : 0.74, fill ) * ( 1.0 - 0.45 * seam );
      } else if ( luck < 0.05 && close > 0.0 && id != 6 ) { // a short crack filled with tar, each with its own place, length and bends
        float f = fract( s / 11.0 ), from = 0.05 + 0.4 * other, to = from + 0.2 + 0.35 * fract( other * 13.0 ), row = other * 5.3 + luck * 71.0;
        float bends = texture( surfaceMap, vec3( s * 0.037 + row, row, ${S.stone}.0 ) ).a + 0.3 * texture( surfaceMap, vec3( s * 0.19, row, ${S.stone}.0 ) ).a, c = 0.25 + 0.5 * fract( other * 29.0 ) + 0.5 * ( f - 0.5 ) * ( fract( other * 41.0 ) - 0.5 ) + 0.3 * ( bends - 0.65 );
        diffuseColor.rgb *= 1.0 - 0.4 * close * smoothstep( from, from + 0.1, f ) * smoothstep( to, to - 0.1, f ) * bar( v * R.y, c * R.y, 0.03, p.x );
      }
      if ( id == 2 || id == 3 ) { // drains along the kerb, lids in the lanes, and the gutter
        diffuseColor.rgb *= 1.0 + 0.3 * bar( a, R.w - 0.17, 0.34, p.x );
        float f = mod( s + 7.0, 26.0 ) - 13.0;
        if ( abs( f ) < 0.4 && a > R.w - 0.48 && a < R.w - 0.06 ) diffuseColor.rgb = vec3( mix( 0.045, mix( 0.16, 0.01, step( 0.5, fract( f * 9.0 ) ) ), close ) );
        vec2 q = vec2( ( v - 0.5 ) * R.y, mod( s + 19.0 * lane + 31.0 * step( 0.0, u ), 57.0 ) - 28.0 ); float r = length( q );
        if ( r < 0.42 && inside > 0.5 ) diffuseColor.rgb = mix( diffuseColor.rgb * 0.7, vec3( 0.12 ) * ( 0.7 + 0.6 * step( 0.5, fract( q.x * 6.0 ) ) * step( 0.5, fract( q.y * 6.0 ) ) * close ), step( r, 0.34 ) );
      } else if ( id != 6 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.3, 0.25, 0.18 ), 0.55 * smoothstep( R.w - 0.55, R.w, a + 0.5 * ( mid - 0.5 ) ) );
      // Lines
      float at0 = mod( floor( ( vKind + 0.5 ) / 8.0 ), 4.0 ), at1 = mod( floor( ( vKind + 0.5 ) / 32.0 ), 4.0 ), clear_ = ( at0 > 0.0 ? step( at0 > 1.0 ? 5.4 : 1.4, vWay.z ) : 1.0 ) * ( at1 > 0.0 ? step( at1 > 1.0 ? 5.4 : 1.4, vWay.w ) : 1.0 );
      bool ahead = u > 0.0 ? at1 > 0.0 && vWay.w < 24.0 : at0 > 0.0 && vWay.z < 24.0; // no changing of lanes close to a crossing
      if ( id == 1 ) {
        yellow = bar( a, 1.12, 0.14, p.x ); white = max( bar( a, 4.9, 0.14, p.x ), bar( a, 8.5, 0.14, p.x ) ) * dash( s, 4.0, 12.0, p.y );
        white = max( white, bar( a, 12.25, 0.18, p.x ) * ( ( u > 0.0 ? vWay.z : vWay.w ) > 0.5 ? dash( s, 1.5, 3.0, p.y ) : 1.0 ) );
      } else if ( id == 2 ) { yellow = bar( a, 1.02, 0.12, p.x ); white = max( bar( a, 4.5, 0.12, p.x ) * ( ahead ? 1.0 : dash( s, 3.0, 9.0, p.y ) ), bar( a, 7.98, 0.12, p.x ) ); }
      else if ( id == 3 ) white = ahead ? bar( a, 0.0, 0.13, p.x ) : bar( a, 0.0, 0.13, p.x ) * dash( s, 3.0, 7.5, p.y );
      else if ( id == 4 ) { yellow = bar( a, 0.13, 0.1, p.x ) * ( ahead ? 1.0 : u > 0.0 ? 1.0 : dash( s, 3.0, 9.0, p.y ) ); white = bar( a, 3.9, 0.12, p.x ); }
      else if ( id == 5 ) { yellow = bar( u, - 2.1, 0.14, p.x ); white = bar( u, 2.1, 0.14, p.x ); }
      white *= clear_; yellow *= clear_;
      if ( at0 + at1 > 0.5 && min( vWay.z, vWay.w ) < 14.0 ) for ( int k = 0; k < 2; k ++ ) { // only close to a crossing
        float m = k == 0 ? at0 : at1, d = k == 0 ? vWay.z : vWay.w; if ( m < 0.5 || d > 14.0 || d < 0.0 || id == 6 ) continue;
        bool mine = k == 0 ? u < 0.0 : u > 0.0; float from = m > 1.5 ? 4.9 : 0.7;
        if ( m < 2.5 && mine && a > R.x - 0.1 && a < R.w - 0.4 ) white = max( white, bar( d, from, 0.42, p.y ) );
        if ( m > 1.5 && a < R.w - 0.3 ) white = max( white, bar( d, 2.2, 2.9, p.y ) * dash( u, 0.52, 1.04, p.x ) );
        if ( m == 2.0 && mine && inside > 0.5 && d > 8.0 && d < 12.5 ) { // an arrow
          float y = d - 8.0, w = ( v - 0.5 ) * R.y; white = max( white, max( bar( w, 0.0, 0.16, p.x ) * step( 1.2, y ), step( y, 1.35 ) * step( abs( w ), 0.42 * y / 1.35 ) ) );
        }
      }
      float keep = ( 0.93 - 0.6 * worn * ( 0.45 + 0.75 * surfaceTexel.a ) - 0.2 * inside * exp( - t.x * t.x ) ) * ( 1.0 - 0.25 * film );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.74, 0.73, 0.68 ), white * keep ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.74, 0.43, 0.06 ), yellow * keep );
    }
  }
  diffuseColor.rgb *= texture2D( dimMap, vDim ).r;`;
const PAVED = /* glsl */`
  float paved = smoothstep( 1.25, 1.6, vSurfaceAt.w );
  vec2 g = vec2( vDim.x * 0.9917 + vDim.y * 0.1288, vDim.y * 0.9917 - vDim.x * 0.1288 ) * ${(2 * HALF).toFixed(1)} / vec2( 1.8, 1.2 ), p = fwidth( g );
  if ( paved > 0.0 ) {
    float tone, joint = slabs( g, p, tone );
    diffuseColor.rgb *= mix( 1.0, ( 0.88 + 0.24 * tone ) * ( 1.0 - 0.4 * joint ), paved );
  }
  diffuseColor.rgb *= texture2D( dimMap, vDim ).r;`;
// The simple ground far away hides under the detailed pieces. Its meshes hang a hair lower, which tells them apart here
const SINK = 'if ( modelMatrix[ 3 ].y < - 0.001 && position.x > nearBox.x + 0.5 && position.z > nearBox.y + 0.5 && position.x < nearBox.z - 0.5 && position.z < nearBox.w - 0.5 ) transformed.y -= 90.0;\n';

export function createScenery(world, { scene, material, road, land, sky, weak = false }) {
  const rand = random(77);

  // The newer surface.js can lay its patterns on smooth shapes. The older one makes them swirl, so they stay plain there.
  if (road.defines && 'SURFACE_GROUND' in road.defines) Object.assign(SOFT, { leaf: S.foliage, rock: S.stone, bark: S.bark });

  /* ---------- Soft darkness on the ground under trees, along walls and around rocks, as one picture of the land from above ---------- */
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
  const nearBox = { value: new THREE.Vector4() }, ground_ = { dimMap: { value: dimMap }, nearBox }, dims = `vDim = position.xz / ${(2 * HALF).toFixed(1)} + 0.5;\n` + SINK, looks = 'uniform sampler2D dimMap; varying vec2 vDim;\n' + MARKS;
  const soil = variant(land, 'land', sky, { uniforms: ground_, head: 'uniform vec4 nearBox; varying vec2 vDim;\n', vertex: dims, pixelHead: looks, pixel: PAVED });
  const street = variant(road, 'road', sky, { uniforms: ground_, head: 'uniform vec4 nearBox; varying vec2 vDim; attribute vec4 way; attribute float kind; varying vec4 vWay; varying float vKind;\n', vertex: dims + 'vWay = way; vKind = kind;', pixelHead: looks + 'varying vec4 vWay; varying float vKind;\n', pixel: PAINT });
  const leaves = variant(material, 'leaves', sky, { twoSided: true, uniforms: { clock }, head: 'uniform float clock;\n' + CHANCE, vertex: `
    #ifdef USE_INSTANCING
      vec3 root = instanceMatrix[ 3 ].xyz; float own = chance( root.xz ), out_ = smoothstep( 0.3, 1.4, length( position.xz ) );
      vColor.rgb *= mix( vec3( 0.8, 0.86, 0.78 ), vec3( 1.22, 1.1, 1.0 ), own );
      float gust = clock * 1.3 + root.x * 0.05 + root.z * 0.04;
      transformed.xz += position.y * position.y * 0.0022 * vec2( sin( gust ), cos( gust * 0.8 + 1.0 ) );
      transformed += out_ * 0.035 * vec3( sin( clock * 3.1 + position.y * 4.0 + own * 40.0 ), sin( clock * 3.7 + position.x * 5.0 + own * 20.0 ), sin( clock * 2.8 + position.z * 4.0 ) );
    #endif` });
  const dyed = variant(material, 'dyed', sky, { head: 'attribute float dye;\n' + CHANCE
    + palette('clothDye', ['#d8483a', '#2f7fa8', '#e9b13c', '#3f9a86', '#e27a4a', '#ece5d3'])
    + palette('boxDye', ['#a8432f', '#2f5f86', '#c98a2e', '#3f7455', '#8d9298', '#6b3a34', '#d2cdc0', '#27506b']), vertex: `
    #ifdef USE_INSTANCING
      if ( dye > 0.5 ) { float own = chance( instanceMatrix[ 3 ].xz + instanceMatrix[ 3 ].y * 1.7 ); vColor.rgb *= dye < 1.5 ? clothDye( own ) : boxDye( own * 17.0 ); }
    #endif` });
  const afloat = variant(material, 'afloat', sky, { uniforms: { clock }, head: 'uniform float clock;\n' + CHANCE, vertex: `
    #ifdef USE_INSTANCING
      float own = 40.0 * chance( instanceMatrix[ 3 ].xz ), lean = 0.045 * sin( clock * 0.9 + own );
      transformed += vec3( - lean * position.y, lean * position.x + 0.14 * sin( clock * 1.1 + own ), 0.03 * position.y * sin( clock * 0.7 + own ) );
    #endif` });
  const things = variant(material, 'things', sky, {});
  const variants = [[land, soil], [road, street], [material, things], [material, leaves], [material, dyed], [material, afloat]];

  /* ---------- Colours of the ground ---------- */
  const { height, away, edges, nodes } = world, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const AN = (N - 1) / 4 + 1, zone = [0, 1, 2].map(() => new Float32Array(AN * AN)); // paving, gardens and beach, known every 24 m and mixed between
  for (let j = 0; j < AN; j++) for (let i = 0; i < AN; i++) {
    const x = i * CELL * 4 - HALF, z = j * CELL * 4 - HALF, a = world.area(x, z), k = j * AN + i;
    if (a === 'harbour') zone[0][k] = 1; else if (a === 'downtown') zone[0][k] = 1 - 0.9 * smooth(0.18, 0.34, noise(x / 60, z / 60)); else if (a === 'homes') zone[1][k] = 1; else if (a === 'beach') zone[2][k] = 1;
  }
  const colour = new Float32Array(N * N * 3), bare = new Float32Array(N * N), normal = new Float32Array(N * N * 3), c = new THREE.Color();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = i * CELL - HALF, z = j * CELL - HALF, h = height[k];
    const dx = (height[k + (i < N - 1 ? 1 : 0)] - height[k - (i ? 1 : 0)]) / (2 * CELL), dz = (height[k + (j < N - 1 ? N : 0)] - height[k - (j ? N : 0)]) / (2 * CELL), l = 1 / Math.sqrt(1 + dx * dx + dz * dz);
    normal[k * 3] = -dx * l; normal[k * 3 + 1] = l; normal[k * 3 + 2] = -dz * l;
    if (h < -9) { c.copy(WET); bare[k] = 1; } else {
      const i0 = Math.min(AN - 2, i >> 2), j0 = Math.min(AN - 2, j >> 2), u = i / 4 - i0, v = j / 4 - j0, q = j0 * AN + i0, zoned = (f) => (f[q] * (1 - u) + f[q + 1] * u) * (1 - v) + (f[q + AN] * (1 - u) + f[q + AN + 1] * u) * v;
      const steep = 1 - l, a = 0.5 + 0.5 * noise(x / 95, z / 95), b = 0.5 + 0.5 * noise(x / 31 + 8, z / 31), pave = smooth(0.35, 0.65, zoned(zone[0])) * (1 - smooth(0.05, 0.12, steep)), garden = zoned(zone[1]), beach = zoned(zone[2]);
      c.copy(GRASS[0]).lerp(GRASS[1], a).lerp(GRASS[2], smooth(0.5, 0.95, b) * 0.6 * (1 - garden)).lerp(LAWN, garden * 0.6).lerp(HIGH, smooth(45, 110, h) * 0.6);
      const sand = Math.max(1 - smooth(1.6, 3.4, h + b * 0.8), smooth(0.4, 0.7, beach) * (1 - smooth(5, 8, h))) * (1 - pave) * (1 - smooth(0.05, 0.16, steep)), stone = smooth(0.13, 0.27, steep + b * 0.05), verge = 1 - smooth(1.2, garden > 0.5 ? 5.4 : 4.2, away[k] + b * 1.4);
      c.lerp(ROCK, stone).lerp(VERGE, verge * 0.75).lerp(SAND, sand).lerp(WET, 1 - smooth(-0.6, 0.7, h)); if (pave) c.lerp(b > 0.55 ? STONE : SLAB, pave);
      bare[k] = Math.max(stone, sand, verge, garden > 0.5 && away[k] < 4.5 ? 1 : 0) * (1 - pave) + 2 * pave;
    }
    colour[k * 3] = c.r; colour[k * 3 + 1] = c.g; colour[k * 3 + 2] = c.b;
  }

  /* ---------- Two lists that grow: corners for the road surface, and corners for things ---------- */
  class Pen {
    constructor(road) { this.road = road; this.n = 0; this.room = 0; this.ix = []; this.lists = { position: 3, normal: 3, color: 3, surface: 1, ...(road ? { way: 4, kind: 1 } : { glow: 1 }) }; for (const k in this.lists) this[k] = new Float32Array(0); this.at(); }
    at(col = WHITE, surface = S.asphalt, kind = 0) { this.r = col.r; this.g = col.g; this.b = col.b; this.s = surface; this.k = kind; return this; }
    v(x, y, z, nx, ny, nz, dark = 1, u = 0, s = 0, d0 = 0, d1 = 0) {
      if (this.n === this.room) { this.room = Math.max(4096, this.room * 2); for (const k in this.lists) { const a = new Float32Array(this.room * this.lists[k]); a.set(this[k]); this[k] = a; } }
      const i = this.n * 3, p = this.position, n = this.normal, q = this.color;
      p[i] = x; p[i + 1] = y; p[i + 2] = z; n[i] = nx; n[i + 1] = ny; n[i + 2] = nz; q[i] = this.r * dark; q[i + 1] = this.g * dark; q[i + 2] = this.b * dark; this.surface[this.n] = this.s;
      if (this.road) { const w = this.way, j = this.n * 4; w[j] = u; w[j + 1] = s; w[j + 2] = d0; w[j + 3] = d1; this.kind[this.n] = this.k; } else this.glow[this.n] = 0; // the lists are used again, and lamps leave their light in them
      return this.n++;
    }
    quad(a, b, c_, d) { this.ix.push(a, b, c_, a, c_, d); }
    // Four corners seen from the front, against the clock, with their own flat normal
    face(a, b, c_, d, dark = 1, low = dark) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2]; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      this.quad(this.v(a[0], a[1], a[2], nx, ny, nz, low), this.v(b[0], b[1], b[2], nx, ny, nz, low), this.v(c_[0], c_[1], c_[2], nx, ny, nz, dark), this.v(d[0], d[1], d[2], nx, ny, nz, dark));
    }
    // A mesh of what was written, then empty again
    done(skin, far = false) {
      if (!this.ix.length) { this.n = 0; return null; }
      const g = new THREE.BufferGeometry(); for (const k in this.lists) g.setAttribute(k, new THREE.BufferAttribute(this[k].slice(0, this.n * this.lists[k]), this.lists[k]));
      g.setIndex(new THREE.BufferAttribute(this.n < 65536 ? new Uint16Array(this.ix) : new Uint32Array(this.ix), 1)); g.computeBoundingSphere(); this.n = 0; this.ix = [];
      const m = new THREE.Mesh(g, skin); m.receiveShadow = !far; if (far) m.position.y = -0.01; m.updateMatrix(); m.matrixAutoUpdate = false; m.visible = far; scene.add(m); return m;
    }
  }
  const pave = new Pen(true), stuff = new Pen(false);
  { const g = new THREE.BufferGeometry(); for (const k in stuff.lists) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(stuff.lists[k]), stuff.lists[k])); const m = new THREE.Mesh(g, things); m.visible = false; m.receiveShadow = true; scene.add(m); } // so that this shader is built with the others, before the first piece

  /* ---------- Roads ---------- */
  const TAR = lin('#64605c'), KIND = { highway: 1, avenue: 2, coast: 2, street: 3, country: 4, ramp: 5 }, WALK = { downtown: lin('#b0a797'), harbour: lin('#a19c93'), beach: lin('#cdb894'), homes: lin('#b5a68e') };
  const open = (n) => nodes[n].edges.some((id) => edges[id].kind === 'highway'); // the road goes on here without a crossing
  const cut = edges.map((e) => { const a = open(e.a) ? 0 : Math.min(nodes[e.a].r, e.len * 0.45), b = open(e.b) ? 0 : Math.min(nodes[e.b].r, e.len * 0.45); return [a, e.len - b]; });
  const marks = (e, n) => { const o = nodes[n]; return open(n) || o.edges.length < 3 || e.kind === 'ramp' ? (e.kind === 'ramp' && !open(n) && n === e.b ? 1 : 0) : e.walk ? (o.signal || o.edges.some((i) => edges[i].lanes > e.lanes) ? 2 : 3) : 1; };
  const look_ = edges.map((e) => ({ kind: KIND[e.kind] + 8 * marks(e, e.a) + 32 * marks(e, e.b) + 128 * (e.id % 61), tar: TAR.clone().multiplyScalar((e.kind === 'highway' ? 1.02 : e.kind === 'street' ? 0.86 : 0.94) + 0.16 * (((e.id * 0.618) % 1) - 0.5)), walk: (WALK[e.area] ?? WALK.homes) }));
  const kerbAt = (e, hand, s) => { let k = 1; for (const g of e.gaps) if (g.side === hand) k = Math.min(k, clamp(Math.max(g.from - s, s - g.to) / 0.6, 0, 1)); return 0.13 * k; };
  const hung = (e, s) => { for (const b of e.bridge) if (s >= b[0] - 0.1 && s <= b[1] + 0.1) return true; return false; };
  // Where another road joins at the same height
  const joins = (e, x, z, y) => { const r = world.road(x, z, 1, y); return r && r.d < 0 && r.edge !== e && Math.abs(r.y - y) < 1.4 ? r.edge : null; };
  const here = { x: 0, y: 0, z: 0, tx: 0, tz: 0 }, CONCRETE = lin('#b3aca0'), WALLS = lin('#9c9285');
  function row(e, s) { // everything about one line across the road
    world.along(e, s, here); const { x, y, z } = here, l = Math.hypot(here.tx, here.tz) || 1, tx = here.tx / l, tz = here.tz / l, o = { s, x, y, z, tx, tz, drop: 0, right: 0, left: 0, sides: null };
    if (e.kind === 'ramp') { for (const u of [0, 2.6, -2.6]) if (joins(e, x - tz * u, z + tx * u, y)?.kind === 'highway') o.drop = 0.03; }
    else if (e.kind === 'highway') { o.right = joins(e, x - tz * 14.4, z + tx * 14.4, y)?.kind === 'ramp' ? 1 : 0; o.left = joins(e, x + tz * 14.4, z - tx * 14.4, y)?.kind === 'ramp' ? 1 : 0; }
    return o;
  }
  // The slope from the edge of the road down to the land, or a wall where the land is far below
  function side(e, a, b, hand, deck) {
    const H = e.half + e.walk, at = (r, o, y) => [r.x - r.tz * o * hand, y, r.z + r.tx * o * hand], ends = hand > 0 ? [a, b] : [b, a];
    const [p, q] = ends.map((r) => { const o = at(r, H + 0.9, 0), y = r.y - r.drop + (e.walk ? kerbAt(e, hand, r.s) : 0); return { r, y, low: world.land(o[0], o[2]), join: joins(e, o[0], o[2], r.y) }; });
    if (deck) { stuff.at(CONCRETE, S.stone); const W = H + (p.join || q.join ? 0 : 0.62), y = (o) => o.r.y - 1.15; stuff.face(at(p.r, 0, y(p)), at(q.r, 0, y(q)), at(q.r, W, y(q)), at(p.r, W, y(p)), 0.55); }
    if (p.join && q.join) return;
    if (Math.max(p.y - p.low, q.y - q.low) > 1.2) {
      const top = e.kind === 'highway' || e.kind === 'ramp' || deck ? 0.28 : 0.1, W = H + 0.62, foot = (o) => (deck ? o.r.y - 1.15 : Math.min(o.r.y - 0.3, world.land(o.r.x - o.r.tz * W * hand, o.r.z + o.r.tx * W * hand) - 0.5));
      stuff.at(CONCRETE, S.stone);
      stuff.face(at(q.r, H, q.y - 0.05), at(p.r, H, p.y - 0.05), at(p.r, H + 0.05, p.y + top), at(q.r, H + 0.05, q.y + top), 0.95);
      stuff.face(at(q.r, H + 0.05, q.y + top), at(p.r, H + 0.05, p.y + top), at(p.r, W, p.y + top), at(q.r, W, q.y + top));
      if (!deck) stuff.at(WALLS, S.stone);
      stuff.face(at(p.r, W, foot(p)), at(q.r, W, foot(q)), at(q.r, W, q.y + top), at(p.r, W, p.y + top), 0.95, 0.72);
      return;
    }
    const paint = (o, r) => { const x = r.x - r.tz * o * hand, z = r.z + r.tx * o * hand, k = (clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1)) * 3; pave.r = colour[k]; pave.g = colour[k + 1]; pave.b = colour[k + 2]; };
    pave.at(VERGE, S.plaster, 0); const v = [];
    for (const o of [p, q]) {
      const m = at(o.r, H + 0.9, Math.min(o.low, o.y + 0.5) + 0.015), n = at(o.r, H + 1.7, 0); n[1] = Math.min(world.land(n[0], n[2]) - 0.3, m[1]); paint(H + 1.2, o.r);
      v.push(pave.v(...at(o.r, H, o.y), 0, 1, 0, 0.85), pave.v(...m, 0, 1, 0, 0.95), pave.v(...n, 0, 1, 0, 0.95));
    }
    pave.quad(v[0], v[3], v[4], v[1]); pave.quad(v[1], v[4], v[5], v[2]);
  }
  // Part of a road from line i to line j of its points
  function ribbon(e, i, j) {
    const [from, to] = cut[e.id], s0 = clamp(i * e.step, from, to), s1 = clamp(j * e.step, from, to); if (s1 - s0 < 0.02) return;
    const list = [s0, s1]; for (let k = i + 1; k < j; k++) { const s = k * e.step; if (s > s0 + 0.05 && s < s1 - 0.05) list.push(s); }
    for (const g of e.gaps) for (const s of [g.from - 0.6, g.from, g.to, g.to + 0.6]) if (s > s0 + 0.05 && s < s1 - 0.05) list.push(s);
    list.sort((a, b) => a - b); const rows = list.map((s) => row(e, s)), { kind, tar, walk } = look_[e.id], fast = e.kind === 'highway', last = [];
    pave.at(tar, S.asphalt, kind);
    rows.forEach((r, n) => { [-1, 0, 1].forEach((k, m) => { const u = k * e.half, v = pave.v(r.x - r.tz * u, r.y - r.drop, r.z + r.tx * u, 0, 1, 0, 1, u, r.s, fast ? r.right : r.s - from, fast ? r.left : to - r.s); if (n && m) pave.quad(last[m - 1], last[m], v, v - 1); if (m) last[m - 1] = m === 1 ? v - 1 : last[m - 1]; if (m === 2) { last[0] = v - 2; last[1] = v - 1; last[2] = v; } }); });
    for (const hand of [-1, 1]) {
      if (e.walk) {
        pave.at(walk, S.stone, 7); let old = null;
        for (const r of rows) {
          const k = kerbAt(e, hand, r.s), h = e.half, p = (o, y, nx, ny, nz, u, dark) => pave.v(r.x - r.tz * o * hand, r.y + y, r.z + r.tx * o * hand, nx, ny, nz, dark, u, r.s), nx = r.tz * hand, nz = -r.tx * hand;
          const v = [p(h, -0.02, nx, 0.2, nz, 0.1, 0.6), p(h + 0.04, k, nx, 0.2, nz, 0.1, 0.95), p(h + 0.04, k, 0, 1, 0, 0.04, 1), p(h + e.walk, k, 0, 1, 0, e.walk, 1)];
          if (old) for (const [a, b] of [[0, 1], [2, 3]]) hand > 0 ? pave.quad(old[a], old[b], v[b], v[a]) : pave.quad(v[a], v[b], old[b], old[a]);
          old = v;
        }
      }
      for (let n = 1; n < rows.length; n++) side(e, rows[n - 1], rows[n], hand, hung(e, rows[n - 1].s) && hung(e, rows[n].s));
    }
  }
  // The middle of a crossing with its rounded corners
  function crossing(n, simple) {
    const arms = n.edges.map((id) => { const e = edges[id], start = e.a === n.id, s = start ? cut[id][0] : cut[id][1], r = row(e, s), w = start ? 1 : -1; return { e, x: r.x, y: r.y, z: r.z, dx: r.tx * w, dz: r.tz * w }; }).sort((a, b) => Math.atan2(a.dz, a.dx) - Math.atan2(b.dz, b.dx));
    if (!arms.length) return;
    const tar = look_[arms.reduce((a, b) => (b.e.half > a.e.half ? b : a)).e.id].tar, ring = [], corner = (a, o) => [a.x - a.dz * o, a.z + a.dx * o], paved = arms.find((a) => a.e.walk);
    arms.forEach((a, k) => {
      const b = arms[(k + 1) % arms.length], turn = (Math.atan2(b.dz, b.dx) - Math.atan2(a.dz, a.dx) + 4 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
      const curve = (oa, ob) => { // from the right side of a to the left side of b, round the point where their edges meet
        const p = corner(a, oa), q = corner(b, -ob), det = a.dx * b.dz - a.dz * b.dx; let m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], out = 0;
        if (turn > 5) m = [n.x - a.dx * 2 * oa, n.z - a.dz * 2 * oa];
        else if (Math.abs(det) > 0.12) { const t = ((q[0] - p[0]) * b.dz - (q[1] - p[1]) * b.dx) / det; if (Math.abs(t) < 2 * n.r + 12) { m = [p[0] + a.dx * t, p[1] + a.dz * t]; out = turn < Math.PI ? t : 0; } }
        const parts = simple ? 2 : turn < 2.6 ? 6 : 4;
        return Array.from({ length: parts + 1 }, (_, i) => { const t = i / parts, w = 1 - t, y = a.y * w + b.y * t; return out > 0.1 ? [m[0], y, m[1]] : [p[0] * w * w + 2 * m[0] * w * t + q[0] * t * t, y, p[1] * w * w + 2 * m[1] * w * t + q[1] * t * t]; });
      };
      const inner = curve(a.e.half, b.e.half); inner.a = a; inner.b = b; ring.push(...inner);
      if (simple) return;
      const wa = a.e.walk, wb = b.e.walk, outer = wa || wb ? curve(a.e.half + wa, b.e.half + wb) : inner, high = (i) => 0.13 * (wa === 0 ? i / (inner.length - 1) : wb === 0 ? 1 - i / (inner.length - 1) : 1); let run = 0, old = null, oldV = null;
      inner.forEach((p, i) => {
        const o = outer[i], before = inner[Math.max(0, i - 1)], next = inner[Math.min(inner.length - 1, i + 1)], l = Math.hypot(next[0] - before[0], next[2] - before[2]) || 1, nx = -(next[2] - before[2]) / l, nz = (next[0] - before[0]) / l; // out of the corner, to the road
        run += Math.hypot(p[0] - before[0], p[2] - before[2]); const y = p[1] - 0.006 + (outer === inner ? 0 : high(i)), wide = Math.hypot(o[0] - p[0], o[2] - p[2]);
        // from the road outwards, away from it
        let ox = o[0] - p[0], oz = o[2] - p[2]; if (wide < 0.5) { ox = -nx; oz = -nz; } const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
        const v = [];
        if (outer !== inner) { pave.at(look_[paved.e.id].walk, S.stone, 7); v.push(pave.v(p[0], p[1] - 0.02, p[2], -ox, 0.2, -oz, 0.6, 0.1, run), pave.v(p[0] + ox * 0.04, y, p[2] + oz * 0.04, -ox, 0.2, -oz, 0.95, 0.1, run), pave.v(p[0] + ox * 0.04, y, p[2] + oz * 0.04, 0, 1, 0, 1, 0.04, run), pave.v(o[0], y, o[2], 0, 1, 0, 1, wide, run)); }
        const m = [o[0] + ox * 0.9, 0, o[2] + oz * 0.9], f = [o[0] + ox * 1.7, 0, o[2] + oz * 1.7], q = (clamp(Math.round((m[2] + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((m[0] + HALF) / CELL), 0, N - 1)) * 3; m[1] = world.land(m[0], m[2]) + 0.01; if (m[1] < y - 1.5) m[1] = y - 1.5; f[1] = Math.min(m[1], world.land(f[0], f[2]) - 0.3);
        pave.at(VERGE, S.plaster, 0); pave.r = colour[q]; pave.g = colour[q + 1]; pave.b = colour[q + 2]; v.push(pave.v(o[0], y, o[2], 0, 1, 0, 0.85), pave.v(...m, 0, 1, 0, 0.95), pave.v(...f, 0, 1, 0, 0.95));
        if (old) for (const [s, t] of v.length > 3 ? [[0, 1], [2, 3], [4, 5], [5, 6]] : [[0, 1], [1, 2]]) pave.quad(v[s], v[t], old[t], old[s]);
        old = v;
      });
    });
    pave.at(tar, S.asphalt, 6); let y = 0; for (const a of arms) y += a.y / arms.length;
    const mid = pave.v(n.x, y, n.z, 0, 1, 0), first = ring.map((p) => pave.v(p[0], p[1], p[2], 0, 1, 0));
    first.forEach((v, i) => pave.ix.push(mid, first[(i + 1) % first.length], v));
  }
  const STEEL = lin('#b4b8bc'), DULL = lin('#7d838a');
  function rail(a, b) {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l, pt = (p, o, v) => [p[0] + nx * o, p[2] + v, p[1] + nz * o];
    for (const [v0, v1, o0, o1, k] of [[0.42, 0.52, 0.02, 0.07, DULL], [0.52, 0.6, 0.07, 0.02, STEEL], [0.6, 0.68, 0.02, 0.07, DULL], [0.68, 0.78, 0.07, 0.02, STEEL]]) for (const s of [1, -1]) { stuff.at(k, S.metal); s > 0 ? stuff.face(pt(b, o0, v0), pt(a, o0, v0), pt(a, o1, v1), pt(b, o1, v1)) : stuff.face(pt(a, -o0, v0), pt(b, -o0, v0), pt(b, -o1, v1), pt(a, -o1, v1)); }
    stuff.at(DULL, S.metal); const n = Math.max(1, Math.round(l / 4)); // posts
    for (let i = 0; i < n; i++) { const t = i / n, x = a[0] + dx * t, z = a[1] + dz * t, y = a[2] + (b[2] - a[2]) * t, w = 0.05, tx = dx / l, tz = dz / l, q = (o, k, v) => [x + nx * o * w + tx * k * w, y + v, z + nz * o * w + tz * k * w]; for (const [o0, k0, o1, k1] of [[1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1], [-1, 1, 1, 1]]) stuff.face(q(o0, k0, -0.6), q(o1, k1, -0.6), q(o1, k1, 0.72), q(o0, k0, 0.72)); }
  }
  // Between the directions: a wall of concrete on the highway, a bed with a hedge and flowers in town
  const SHAPES = { wall: [[0.32, -0.1], [0.32, 0.1], [0.17, 0.36], [0.1, 0.92], [-0.1, 0.92], [-0.17, 0.36], [-0.32, 0.1], [-0.32, -0.1]], bed: [[0.62, -0.1], [0.6, 0.2], [0.45, 0.22], [-0.45, 0.22], [-0.6, 0.2], [-0.62, -0.1]], hedge: [[0.4, 0.2], [0.46, 0.55], [0.3, 0.86], [-0.3, 0.86], [-0.46, 0.55], [-0.4, 0.2]] }, HEDGE = [lin('#4b6b2c'), lin('#587a30'), lin('#6a7f35')], MOLD = lin('#6f7d3a');
  function strip(shape, a, b, na, nb, ends) {
    for (let k = 0; k < shape.length - 1; k++) { const [o0, y0] = shape[k], [o1, y1] = shape[k + 1], at = (p, n, o, y) => [p[0] + n[0] * o, p[1] + y, p[2] + n[1] * o]; stuff.face(at(a, na, o0, y0), at(b, nb, o0, y0), at(b, nb, o1, y1), at(a, na, o1, y1), y1 > 0.3 && y0 > 0.3 ? 1 : 0.9, y0 < 0.3 ? 0.7 : 0.9); }
    if (ends) for (const [p, n, s] of [[a, na, 1], [b, nb, -1]]) for (let k = 0, m = shape.length - 1; k < m - k - 1; k++) { const q = [k, k + 1, m - k - 1, m - k].map((i) => [p[0] + n[0] * shape[i][0], p[1] + shape[i][1], p[2] + n[1] * shape[i][0]]); s > 0 ? stuff.face(q[3], q[0], q[1], q[2], 0.7) : stuff.face(q[0], q[3], q[2], q[1], 0.7); }
  }
  function divide(list, i) {
    const a = list[i], b = list[i + 1], over = (k) => { const p = list[Math.max(0, k - 1)], q = list[Math.min(list.length - 1, k + 1)], l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1; return [-(q[2] - p[2]) / l, (q[0] - p[0]) / l]; }, na = over(i), nb = over(i + 1), end = i === 0 || i === list.length - 2;
    if (list.wall) { stuff.at(CONCRETE, S.stone); strip(SHAPES.wall, a, b, na, nb, end); return; }
    stuff.at(CONCRETE, S.stone); strip(SHAPES.bed.slice(0, 3), a, b, na, nb); strip(SHAPES.bed.slice(3), a, b, na, nb); stuff.at(MOLD, S.grass); strip(SHAPES.bed.slice(2, 4), a, b, na, nb); if (end) { stuff.at(CONCRETE, S.stone); strip(SHAPES.bed, a, b, na, nb, true); }
    const n = 3, mix3 = (t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t), mix2 = (t) => [na[0] + (nb[0] - na[0]) * t, na[1] + (nb[1] - na[1]) * t];
    for (let k = 0; k < n; k++) { const luck = hash(a[0] * 7 + k, a[2] * 3); if (luck < 0.16) continue; stuff.at(HEDGE[Math.floor(luck * 29) % 3], S.foliage); const h = 0.75 + 0.35 * hash(a[2] + k, a[0]), t0 = (k + 0.06) / n, t1 = (k + 0.94) / n; strip(SHAPES.hedge.map(([o, y]) => [o, 0.2 + (y - 0.2) * h]), mix3(t0), mix3(t1), mix2(t0), mix2(t1), true); }
  }

  /* ---------- Pieces of 240 m. Around the camera they show everything, elsewhere a simple ground does ---------- */
  const T = 40, P = (N - 1) / T, SIZE = T * CELL, E = T + 1, REACH = weak ? 1 : 2, spots = Array.from({ length: P * P }, (_, id) => ({ id, p: id % P, q: Math.floor(id / P), runs: [], nodes: [], rails: [], walls: [], extras: [], meshes: null }));
  const spotOf = (x, z) => spots[clamp(Math.floor((z + HALF) / SIZE), 0, P - 1) * P + clamp(Math.floor((x + HALF) / SIZE), 0, P - 1)];
  for (const e of edges) { let from = 0, was = null; for (let i = 0; i < e.n - 1; i++) { const o = spotOf((e.x[i] + e.x[i + 1]) / 2, (e.z[i] + e.z[i + 1]) / 2); if (was && (o !== was || i - from >= 6)) { was.runs.push([e, from, i]); from = i; } was = o; } was?.runs.push([e, from, e.n - 1]); }
  for (const n of nodes) if (!open(n.id)) spotOf(n.x, n.z).nodes.push(n);
  for (const l of world.rails) for (let i = 0; i < l.length - 1; i++) spotOf(l[i][0], l[i][1]).rails.push([l[i], l[i + 1], l.look]);
  placeExtras();
  for (const l of world.dividers) { const m = l[l.length >> 1]; l.wall = world.road(m[0], m[2], 1, m[1])?.edge.kind === 'highway'; for (let i = 0; i < l.length - 1; i++) spotOf(l[i][0], l[i][2]).walls.push([l, i]); }
  // Car parks, gardens, yards and stone banks from places.js: each is drawn with the piece of land it lies on
  function placeExtras() {
    const add = (x, z, job) => spotOf(x, z).extras.push(job);
    for (const o of world.slabs ?? []) add(o.x, o.z, () => slab(pave, o, world.ground));
    for (const o of world.borders ?? []) { const p = o.points; for (let i = 0; i < p.length - 1; i++) add(p[i][0], p[i][2], () => border(stuff, o.kind, p[i], p[i + 1], o.tint ?? 0, (i ? 0 : 1) + (i === p.length - 2 ? 2 : 0))); }
    for (const o of world.props ?? []) add(o.x, o.z, () => PROPS[o.kind](stuff, o));
    for (const o of world.quays ?? []) add(o.a[0], o.a[2], () => quay(stuff, o));
  }
  const rims = [Array.from({ length: E }, (_, i) => i), Array.from({ length: E }, (_, i) => i * E + T), Array.from({ length: E }, (_, i) => T * E + T - i), Array.from({ length: E }, (_, i) => (T - i) * E)], tiles = [];
  for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const a = j * E + i; tiles.push(a, a + E, a + 1, a + 1, a + E, a + E + 1); }
  rims.forEach((e, s) => { for (let i = 0; i < T; i++) { const a = e[i], b = e[i + 1], d = E * E + s * E + i; tiles.push(a, b, d, b, d + 1, d); } }); // a skirt hides the cracks at the rim
  const tileIndex = new THREE.BufferAttribute(new Uint16Array(tiles), 1);
  function ground(o) {
    const n = E * E + 4 * E, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), sur = new Float32Array(n); let top = -99, low = 99;
    const put = (v, i, j, drop) => {
      const k = (o.q * T + j) * N + o.p * T + i, y = height[k] - drop, a = v * 3, b = k * 3;
      pos[a] = (o.p * T + i) * CELL - HALF; pos[a + 1] = y; pos[a + 2] = (o.q * T + j) * CELL - HALF; if (y > top) top = y; if (y < low) low = y;
      for (let m = 0; m < 3; m++) { nor[a + m] = normal[b + m]; col[a + m] = colour[b + m]; } sur[v] = bare[k];
    };
    for (let j = 0; j < E; j++) for (let i = 0; i < E; i++) put(j * E + i, i, j, 0);
    rims.forEach((e, s) => e.forEach((v, i) => put(E * E + s * E + i, v % E, Math.floor(v / E), 5)));
    if (top < -8) return null;
    const g = new THREE.BufferGeometry(); for (const [name, a, m] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['surface', sur, 1]]) g.setAttribute(name, new THREE.BufferAttribute(a, m));
    g.setIndex(tileIndex); g.boundingSphere = new THREE.Sphere(new THREE.Vector3((o.p + 0.5) * SIZE - HALF, (top + low) / 2, (o.q + 0.5) * SIZE - HALF), Math.hypot(SIZE * 0.71, (top - low) / 2));
    const m = new THREE.Mesh(g, soil); m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = 2; m.visible = false; scene.add(m); return m;
  }
  function* build(o) { // in steps of about a millisecond
    const list = [ground(o)]; yield;
    for (const [e, i, j] of o.runs) { ribbon(e, i, j); yield; }
    for (const n of o.nodes) { crossing(n); yield; }
    for (let i = 0; i < o.rails.length; i++) { o.rails[i][2] === 'parapet' ? parapet(stuff, ...o.rails[i]) : rail(...o.rails[i]); if (i % 12 === 11) yield; }
    for (let i = 0; i < o.walls.length; i++) { divide(...o.walls[i]); if (i % 6 === 5) yield; }
    for (let i = 0; i < o.extras.length; i++) { o.extras[i](); if (i % 10 === 9) yield; }
    yield; const m = stuff.done(things); if (m) m.userData.casts = true; list.push(m); yield; list.push(pave.done(street)); o.meshes = list.filter(Boolean);
  }

  // The simple ground: a grid of 24 m that stays below the roads, and roads without kerbs
  {
    const K = 4, n = (N - 1) / K + 1, low = new Float32Array(n * n), B = 40;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * K * N + i * K; let h = height[k];
      if (away[k] < 34) for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const x = i * K + a, z = j * K + b; if (x >= 0 && z >= 0 && x < N && z < N && away[z * N + x] < 9) h = Math.min(h, height[z * N + x] - 0.3); }
      low[j * n + i] = h;
    }
    for (let q = 0; q < (n - 1) / B; q++) for (let p = 0; p < (n - 1) / B; p++) {
      const M = B + 1, pos = new Float32Array(M * M * 3), nor = new Float32Array(M * M * 3), col = new Float32Array(M * M * 3), sur = new Float32Array(M * M), ix = [];
      for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const gi = p * B + i, gj = q * B + j, k = gj * K * N + gi * K, v = j * M + i; pos[v * 3] = gi * K * CELL - HALF; pos[v * 3 + 1] = low[gj * n + gi]; pos[v * 3 + 2] = gj * K * CELL - HALF; for (let m = 0; m < 3; m++) { nor[v * 3 + m] = normal[k * 3 + m]; col[v * 3 + m] = colour[k * 3 + m]; } sur[v] = bare[k]; }
      const y = (v) => pos[v * 3 + 1];
      for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const a = j * M + i; if (Math.max(y(a), y(a + 1), y(a + M), y(a + M + 1)) > -6) ix.push(a, a + M, a + 1, a + 1, a + M, a + M + 1); }
      if (!ix.length) continue;
      const g = new THREE.BufferGeometry(); for (const [name, a, m] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['surface', sur, 1]]) g.setAttribute(name, new THREE.BufferAttribute(a, m));
      g.setIndex(ix); g.computeBoundingSphere(); const m = new THREE.Mesh(g, soil); m.position.y = -0.01; m.updateMatrix(); m.matrixAutoUpdate = false; m.renderOrder = 2; scene.add(m);
    }
    const groups = new Map(), key = (x, z) => Math.floor((x + HALF) / 1200) * 4 + Math.floor((z + HALF) / 1200);
    const add = (x, z, job) => { const k = key(x, z); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(job); };
    for (const e of edges) for (let i = 0; i < e.n - 1; i += 3) add(e.x[i], e.z[i], () => {
      const [from, to] = cut[e.id], j = Math.min(e.n - 1, i + 3), rows = [clamp(i * e.step, from, to), clamp(j * e.step, from, to)]; if (rows[1] - rows[0] < 0.1) return; const { kind, tar, walk } = look_[e.id], H = e.half + e.walk, h = e.half;
      const lines = rows.map((s) => { const r = world.along(e, s, here), v = (o, y, nx, nz, w = 0) => pave.v(r.x - r.tz * o, r.y + y, r.z + r.tx * o, nx, nx || nz ? 0.3 : 1, nz, 1, o, s, 0, 0); pave.at(tar, S.asphalt, kind % 8 + 128 * (e.id % 61)); const list = [v(-h, 0, 0, 0), v(h, 0, 0, 0)]; pave.at(e.walk ? walk : VERGE, S.stone, 0); list.push(v(-H, 0.1, 0, 0), v(-h, 0.1, 0, 0), v(h, 0.1, 0, 0), v(H, 0.1, 0, 0)); pave.at(e.bridge.length ? CONCRETE : VERGE, S.stone, 0); const d = hung(e, s) ? -1.2 : -4; list.push(v(-H, d, r.tz, -r.tx), v(-H, 0.1, r.tz, -r.tx), v(H, 0.1, -r.tz, r.tx), v(H, d, -r.tz, r.tx)); return list; });
      const [a, b] = lines; for (const [m, n_] of e.walk ? [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9]] : [[0, 1], [6, 7], [8, 9]]) pave.quad(a[m], a[n_], b[n_], b[m]);
    });
    for (const o of nodes) if (!open(o.id)) add(o.x, o.z, () => crossing(o, true));
    for (const list of groups.values()) { for (const job of list) job(); pave.done(street, true); }
  }

  /* ---------- The sea ---------- */
  const heightMap = new THREE.DataTexture(new Uint16Array(N * N * 4), N, N, THREE.RGBAFormat, THREE.HalfFloatType), hf = THREE.DataUtils.toHalfFloat;
  for (let k = 0; k < N * N; k++) { heightMap.image.data[k * 4] = hf(height[k]); heightMap.image.data[k * 4 + 1] = hf(away[k]); heightMap.image.data[k * 4 + 2] = hf(bare[k]); heightMap.image.data[k * 4 + 3] = hf(1); }
  // No grass on the floors of petrol stations and at home
  for (const p of [...world.stations, world.home, ...(world.views ?? [])]) { const c = Math.cos(p.turn), q = Math.sin(p.turn), far = Math.hypot(p.hw, p.hd) + CELL, i0 = Math.floor((p.x - far + HALF) / CELL), j0 = Math.floor((p.z - far + HALF) / CELL), n = Math.ceil((2 * far) / CELL) + 1;
    for (let j = j0; j <= j0 + n; j++) for (let i = i0; i <= i0 + n; i++) { const dx = i * CELL - HALF - p.x, dz = j * CELL - HALF - p.z; if (Math.abs(dx * c - dz * q) < p.hw + 4 && Math.abs(dx * q + dz * c) < p.hd + 4) heightMap.image.data[(j * N + i) * 4 + 2] = hf(1); } }
  heightMap.minFilter = heightMap.magFilter = THREE.LinearFilter; heightMap.needsUpdate = true;
  const tint = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) for (let m = 0; m < 4; m++) tint[k * 4 + m] = m < 3 ? Math.round(Math.sqrt(colour[k * 3 + m]) * 255) : 255;
  const tintMap = new THREE.DataTexture(tint, N, N); tintMap.minFilter = tintMap.magFilter = THREE.LinearFilter; tintMap.needsUpdate = true;
  const sea = new THREE.Mesh(new THREE.CircleGeometry(7000, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { ...sky.uniforms, land: { value: heightMap }, tint: { value: tintMap }, night: light.night },
    vertexShader: 'varying vec3 vAt; void main() { vAt = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * viewMatrix * vec4( vAt, 1.0 ); }',
    // Waves smaller than a pixel are left out and counted as roughness instead, so far water is calm, not striped
    fragmentShader: `varying vec3 vAt; uniform sampler2D land, tint; uniform vec3 sunColour; uniform float night; ${SKY_QUICK}
      void main() { vec3 toEye = cameraPosition - vAt; float far = length( toEye ); vec3 v = toEye / far;
        vec2 uv = vAt.xz / ${(2 * HALF).toFixed(1)} * ${((N - 1) / N).toFixed(8)} + 0.5; float deep = 14.0; vec3 floor_ = vec3( 0.0 );
        if ( all( greaterThan( uv, vec2( 0.002 ) ) ) && all( lessThan( uv, vec2( 0.998 ) ) ) ) { deep = - textureLod( land, uv, 0.0 ).r; floor_ = textureLod( tint, uv, 0.0 ).rgb; floor_ *= floor_; }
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
        gl_FragColor = vec4( c, gl_FragCoord.w ); }`, // the distance, see post.js
  }));
  sea.renderOrder = 4; sea.frustumCulled = false; scene.add(sea);

  /* ---------- Grass around the camera, placed by the graphics card: two thirds close by, the rest up to 50 m ---------- */
  const NEAR = 40, WIDE = 104, tuft = new THREE.InstancedBufferGeometry(), bp = [], bt = [], bi = [];
  for (let k = 0; k < 4; k++) { // blades that lean outwards
    const a = k * 2.4 + 0.4, x = Math.cos(a), z = Math.sin(a), l = 0.2 + 0.12 * (k % 3), w = 0.05, o = 0.07 * (k % 2 ? 1 : -0.6), v = bp.length / 3;
    bp.push(-z * w + x * o, 0, x * w + z * o, z * w + x * o, 0, -x * w + z * o, x * l, 1 - 0.13 * (k % 3), z * l); bt.push(0, 0, 1); bi.push(v, v + 1, v + 2);
  }
  bp.push(-0.09, 1.02, 0, 0, 0.94, 0.08, 0.09, 1.02, 0, 0, 1.12, -0.06); bt.push(2, 2, 2, 2); bi.push(12, 13, 14, 12, 14, 15); // the head of a flower, only used by some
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
        bool flower = pick < 0.02 + 0.12 * smoothstep( 0.35, 0.8, patch_ ), dry = ! flower && pick > 0.968 - 0.08 * smoothstep( 0.2, 0.9, - patch_ );
        float a = seed.w * 6.2832, broad = 1.7; vec3 p = position;
        flower = flower && size > 0.09 && here.g > 4.3; dry = dry && here.g > 4.3; // the tall ones would come through the pavement
        if ( flower ) { size = 0.22 + 0.13 * seed.z; broad = 0.7; }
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

  // Is there any place for grass where it could stand? In the middle of the city there is none, so nothing has to be drawn
  let looks_ = 0;
  function meadow(x, z) {
    const r = Math.ceil((WIDE * 0.88 + 8) / CELL), i0 = Math.round((x + HALF) / CELL), j0 = Math.round((z + HALF) / CELL);
    for (let j = Math.max(0, j0 - r); j <= Math.min(N - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r), k = j * N + i; i <= Math.min(N - 1, i0 + r); i++, k++) if (bare[k] < 0.6 && height[k] > 3.4 && away[k] > 0.2) return true;
    return false;
  }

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
    fragmentShader: 'varying vec3 vInk; void main() { gl_FragColor = vec4( vInk, gl_FragCoord.w ); }',
  }));
  birds.frustumCulled = false; scene.add(birds);

  /* ---------- Everything that is repeated: only what the camera can see is sent to be drawn, near things first ---------- */
  const groups = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), BINS = 48;
  // cuts: up to which distance each level is used. shadow: a simpler shape that only throws shadows
  function group(items, geometries, cuts, { skin = things, shadow = null, big = 0 } = {}) {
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
    geometries[0].computeBoundingBox(); const tall = big ? 60 : geometries[0].boundingBox.max.y * size * 1.2 + 1;
    groups.push({ n, tall, data, at, meshes, dark, cuts, big: big || geometries[0].boundingSphere.radius * size + 4, list: new Int32Array(n), bin: new Uint8Array(n), start: new Int32Array(BINS + 1), used: new Int32Array(meshes.length) });
  }
  const split = (list, n) => Array.from({ length: n }, (_, k) => list.filter((_, i) => i % n === k)), five = [0, 1, 2, 3, 4];
  const kinds = [0, 1, 2].map((k) => world.trees.filter((t) => t.kind === k));
  kinds.flat().forEach((t) => { t.tall = 0.88 + rand() * 0.3; });
  const forest = (list, make, kind) => { const g = five.map((l) => (l < 4 ? make(l) : farTree(kind))); group(list, g, [27, 72, 170, 380, 2300], { skin: leaves, shadow: g[2] }); };
  split(kinds[0], 3).forEach((list, i) => forest(list, (l) => roundTree(i, l), 0));
  split(kinds[1], 2).forEach((list, i) => forest(list, (l) => pineTree(i, l), 1));
  forest(kinds[2], palmTree, 2);
  { const g = [bush(0), bush(1), bush(2)]; group(world.bushes, g, [22, 60, 220], { skin: leaves, shadow: g[2] }); }
  split(world.rocks, 2).forEach((list, i) => { const g = [rock(i, 0), rock(i, 1)]; group(list, g, [50, 420], { shadow: g[1] }); });
  { const g = umbrella(0); group(world.umbrellas, [g, umbrella(1)], [60, 700], { skin: dyed, shadow: g }); }
  { const list = []; for (const o of world.containers) for (let k = 0; k < o.high; k++) list.push({ ...o, y: o.y + k * 2.6 }); const far = container(1); group(list, [container(0), far], [80, 1600], { skin: dyed, shadow: far }); }
  { // columns are one metre high and get stretched, their heads are as wide as the road they carry
    const feet = [], heads = [];
    for (const o of world.pillars) { const c = Math.cos(o.turn), s = Math.sin(o.turn), wide = world.road(o.x, o.z, 1, o.top + 1.2)?.edge.kind === 'ramp' ? 0.62 : 1; feet.push({ matrix: [1, 0, 0, 0, 0, o.top - o.y + 1, 0, 0, 0, 0, 1, 0, o.x, o.y - 1, o.z, 1] }); heads.push({ matrix: [c * wide, 0, -s * wide, 0, 0, 1, 0, 0, s, 0, c, 0, o.x, o.top, o.z, 1] }); }
    const p = pillar(), h = pillarHead(); group(feet, [p], [1200], { shadow: p, big: 12 }); group(heads, [h], [900], { shadow: h });
  }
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
    const { n, at, data, list, bin, start, used, cuts, meshes, dark, big, tall } = g, last = cuts[cuts.length - 1] * reach, last2 = last * last, limit = eye.side * eye.side, scale = (BINS - 1) / last;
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
      if (d > 3600) { const a = dx * eye.fx + dz * eye.fz + big; if (a < 0 || a * a < limit * d || skyline.hides(x, z, big, at[i * 3 + 1] + tall)) continue; }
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
  /* ---------- Which pieces are shown, and building the next ones in small steps ---------- */
  let middle = null, job = null; const built = [], SPARE = (2 * REACH + 5) ** 2 + 8;
  const around = (o, r) => { const list = []; for (let q = Math.max(0, o.q - r); q <= Math.min(P - 1, o.q + r); q++) for (let p = Math.max(0, o.p - r); p <= Math.min(P - 1, o.p + r); p++) list.push(spots[q * P + p]); return list; };
  const gap = (o, x, z) => Math.max(Math.abs((o.p + 0.5) * SIZE - HALF - x), Math.abs((o.q + 0.5) * SIZE - HALF - z));
  function show(o) {
    if (middle) for (const s of around(middle, REACH)) for (const m of s.meshes ?? []) m.visible = m.userData.shown = false;
    middle = o; for (const s of around(o, REACH)) for (const m of s.meshes) { m.visible = m.userData.shown = true; m.castShadow = !!m.userData.casts && Math.max(Math.abs(s.p - o.p), Math.abs(s.q - o.q)) < 2; }
    nearBox.value.set(Math.max(0, o.p - REACH) * SIZE - HALF, Math.max(0, o.q - REACH) * SIZE - HALF, Math.min(P, o.p + REACH + 1) * SIZE - HALF, Math.min(P, o.q + REACH + 1) * SIZE - HALF);
  }
  // A finished piece goes to the graphics card one mesh a frame, drawn without any triangles, long before it is seen
  const unsent = []; let sending = null;
  function sent() { if (!sending) return; sending.geometry.setDrawRange(0, Infinity); sending.frustumCulled = true; sending.visible = !!sending.userData.shown; sending = null; }
  function send_() { let m; do m = unsent.shift(); while (m && (m.userData.shown || !m.parent)); if (!m) return; sending = m; m.geometry.setDrawRange(0, 0); m.frustumCulled = false; m.visible = true; }
  let want = [], wanted = null;
  function pieces(now) {
    const o = spotOf(eye.x, eye.z);
    if (o !== wanted) { wanted = o; want = around(o, REACH + 1).filter((s) => !s.meshes).sort((a, b) => gap(b, eye.x, eye.z) - gap(a, eye.x, eye.z)); }
    const finish = () => { for (const s of around(o, REACH)) if (!s.meshes) return false; return true; }, urgent = now || !middle || gap(middle, eye.x, eye.z) > (REACH + 0.4) * SIZE, end = performance.now() + 2.2;
    while (urgent ? !finish() : performance.now() < end) {
      if (!job) { let s; do s = want.pop(); while (s && s.meshes); if (!s) break; job = { s, steps: build(s) }; }
      if (job.steps.next().done) { built.push(job.s); unsent.push(...job.s.meshes); job = null; }
    }
    if (o !== middle && finish()) show(o);
    if (built.length > SPARE && !job) { // the farthest makes room
      let far = 0; for (let i = 1; i < built.length; i++) if (gap(built[i], eye.x, eye.z) > gap(built[far], eye.x, eye.z)) far = i;
      const s = built.splice(far, 1)[0]; for (const m of s.meshes) { if (m.geometry.index === tileIndex) m.geometry.index = null; m.geometry.dispose(); scene.remove(m); } s.meshes = null;
    }
  }
  const scenery = {
    get ready() { const list = around(spotOf(world.start.x, world.start.z), REACH); return list.filter((s) => s.meshes).length / list.length; },
    update(camera, now = false) {
      look(camera); sent(); pieces(now); send_();
      lawnU.middle.value.set(eye.x, eye.z); lawnU.facing.value.set(eye.fx, eye.fz);
      sea.position.set(eye.x, 0, eye.z); if (now || ++looks_ % 12 === 0) grass.visible = meadow(eye.x, eye.z);
      for (const [from, to] of variants) if (to.envMap !== from.envMap || to.envMapIntensity !== from.envMapIntensity) { to.envMap = from.envMap; to.envMapIntensity = from.envMapIntensity; to.needsUpdate = true; }
      if (now || fresh) { for (const g of groups) sort(g); fresh = false; return; }
      const share = shares[turn = (turn + 1) % ROUND]; for (const g of share.groups) sort(g);
    },
    setQuality(q) {
      tuft.instanceCount = Math.min(MOST, q.grass ?? MEDIUM.grass); reach = 0.4 + 0.8 * (q.detail ?? MEDIUM.detail); fresh = true;
    },
    grass,
  };
  scenery.setQuality(weak ? LOW : MEDIUM);
  return scenery;
}
