// One material for the road, the scenery and the traffic. It reads the maps from textures.js:
// bumps, roughness and shade for each surface, picked by a number stored on every vertex.
import * as THREE from './vendor/three.min.js';
import { addLight } from './light.js';
import { SKY } from './sky.js';
import { SURFACE, LAYERS, TILE, SIZE, makeSurfaceData } from './textures.js';

// How strongly each surface shows its maps.
// normal: height of the bumps. shade: light and dark detail, 1 is as drawn. rough: multiplies the roughness.
// vary: slow light and dark patches that hide the repeat, made for flat ground only.
export const LOOK = {
  plain:   { normal: 0.5, shade: 1.0, rough: 1.0, vary: 0 },
  asphalt: { normal: 0.55, shade: 1.5, rough: 1.0, vary: 0.07 },
  grass:   { normal: 0.55, shade: 0.8, rough: 1.0, vary: 0.12 },
  roof:    { normal: 1.2, shade: 1.2, rough: 1.0, vary: 0 },
  plaster: { normal: 1.5, shade: 1.0, rough: 1.0, vary: 0 },
  foliage: { normal: 0.8, shade: 0.9, rough: 1.0, vary: 0 },
  stone:   { normal: 1.6, shade: 1.4, rough: 1.0, vary: 0 },
  metal:   { normal: 1.5, shade: 1.5, rough: 1.0, vary: 0 },
  paint:   { normal: 1.0, shade: 1.0, rough: 1.0, vary: 0 },
  rubber:  { normal: 1.0, shade: 1.0, rough: 1.0, vary: 0 },
  glass:   { normal: 0,   shade: 1.0, rough: 1.0, vary: 0 },
  bark:    { normal: 1.0, shade: 1.0, rough: 1.0, vary: 0 },
};
// A graphics card cannot skip a branch in which a texture picks its own mipmap level, so it works out both sides for every
// pixel. The sky and the shadow pictures have one level only. Asking for that level gives the same colours and real branches.
export const SKY_QUICK = 'vec4 skyPick( sampler2D m, vec2 p ) { return textureLod( m, p, 0.0 ); }\n' + SKY.replaceAll('texture2D(', 'skyPick(');
const quickShadows = (f) => f.replace('#include <shadowmap_pars_fragment>', () => 'float shadePick( highp sampler2DShadow m, vec3 p ) { return textureLod( m, p, 0.0 ); }\n' + THREE.ShaderChunk.shadowmap_pars_fragment.replaceAll('texture( shadowMap,', 'shadePick( shadowMap,')).replaceAll('texture( farMap,', 'shadePick( farMap,')
  .replace('sunShade( directionalLightShadow, litAt, litNormal )', '( dot( geometryNormal, directLight.direction ) > 0.0 ? sunShade( directionalLightShadow, litAt, litNormal ) : 1.0 )'); // what faces away from the sun needs no shadow
const colour = (r, g, b) => ({ value: new THREE.Color(r, g, b) });
const EVENING = {
  cloudA: { value: null }, cloudB: { value: null }, cloudMix: { value: 0 }, skyRain: { value: 0 }, // no clouds
  sunDir: { value: new THREE.Vector3(-0.449, 0.292, 0.844) }, clock: { value: 0 },
  skyTop: colour(0.075, 0.2, 0.48), skyLow: colour(0.92, 0.6, 0.4), skyGlow: colour(1.5, 0.62, 0.2), cloudLit: colour(1.35, 0.86, 0.6), cloudDark: colour(0.42, 0.4, 0.52),
};
// Metres from the camera where the bumps start to fade, and where they are gone.
export const FADE = [40, 120];

export function createSurfaceTexture(renderer, data = makeSurfaceData(SIZE)) {
  const size = Math.sqrt(data.length / 4 / LAYERS);
  const t = new THREE.DataArrayTexture(data, size, size, LAYERS);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = Math.min(6, renderer.capabilities.getMaxAnisotropy());
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

// Same, but starts flat and fills in when the maps are ready. ready resolves after that.
export function loadSurfaceTexture(renderer, size = SIZE) {
  const flat = new Uint8Array(4 * LAYERS);
  for (let i = 0; i < flat.length; i += 4) { flat[i] = flat[i + 1] = flat[i + 3] = 128; flat[i + 2] = 200; }
  const texture = createSurfaceTexture(renderer, flat);
  const ready = new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./textures-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { resolve(e.data); worker.terminate(); };
    worker.onerror = (e) => { reject(e); worker.terminate(); };
    worker.postMessage(size);
  }).catch(() => makeSurfaceData(size)).then((data) => {
    texture.dispose(); // the size changes, so the graphics card needs a new one
    texture.image = { data, width: size, height: size, depth: LAYERS };
    texture.needsUpdate = true;
  });
  return { texture, ready };
}

// The pattern is laid on in metres. Ground is mapped from above in world space.
// Everything else is mapped in the object's own space, so it moves with cars and repeated houses:
// a flat face gets u level and v up the face, up a wall or up a roof slope. A curved face, which is one whose normals
// change from pixel to pixel, is looked at along x, y or z, whichever it faces most, so nothing swirls.
//
// Optional attribute "glow", 0 to 1: light the surface gives off at night, in its own colour.
// On glass it means a lit window. Those switch on and off by house, floor and side, and windows with different glow
// values (0.70, 0.71, 0.72 and so on) decide for themselves. Everything else, such as a lamp head, is always on.
const VERTEX_HEAD = `
attribute float surface, glow;
varying vec4 vSurfaceAt; // where, and the layer. On land the fourth number says how bare the ground is, 0 to 1
#ifndef SURFACE_GROUND
  flat varying vec4 vSurfaceTurn; // how the object is turned on the ground (cosine, sine), a number for its place in the world, glow
#endif
`;
const VERTEX = `
#include <begin_vertex>
#ifdef SURFACE_GROUND
  vSurfaceAt = vec4( ( modelMatrix * vec4( position, 1.0 ) ).xyz, surface );
#else
  vSurfaceAt = vec4( position, surface );
  mat4 surfaceWorld = modelMatrix;
  #ifdef USE_INSTANCING
    surfaceWorld = modelMatrix * instanceMatrix;
  #endif
  vec3 home = floor( surfaceWorld[ 3 ].xyz * 4.0 );
  vSurfaceTurn = vec4( surfaceWorld[ 0 ].xz, fract( dot( fract( home * vec3( 0.1031, 0.1137, 0.0973 ) ), vec3( 7.13, 3.71, 11.9 ) ) ), glow );
#endif
`;
const FRAGMENT_HEAD = `
uniform sampler2DArray surfaceMap;
uniform vec2 surfaceFade;
varying vec4 vSurfaceAt;
uniform vec4 surfaceLook[ ${LAYERS} ]; // normal, shade, rough, vary
uniform float surfaceRepeat[ ${LAYERS} ];
#ifndef SURFACE_GROUND
  flat varying vec4 vSurfaceTurn;
#endif
${SKY_QUICK}
float surfaceHash( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1137, 0.0973 ) ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
#ifdef SURFACE_GROUND
  // Rings where drops fall: one drop per cell, each cell in its own rhythm
  vec2 rainRings( vec2 p ) {
    vec2 cell = floor( p ), q = fract( p ) - 0.5; float seed = skyHash( cell + 7.0 ), age = fract( clock * 1.6 + seed * 9.0 );
    q -= ( vec2( skyHash( cell + 3.0 + floor( clock * 1.6 + seed * 9.0 ) ), seed ) - 0.5 ) * 0.5;
    float d = length( q ), w = ( d - age * 0.42 ) * 42.0;
    return q / max( d, 0.01 ) * sin( w ) * exp( - w * w * 0.08 ) * ( 1.0 - age );
  }
#endif
`;
// The slow patches repeat every 60 m along the road.
const COLOUR = `
#include <color_fragment>
#ifdef SURFACE_GROUND
  vec2 surfaceSpot = vSurfaceAt.xz * vec2( 1.0, - 1.0 );
  vec3 surfaceU = viewMatrix[ 0 ].xyz;
  #ifdef SURFACE_LAND
    int surfaceId = ${SURFACE.grass};
  #else
    int surfaceId = int( vSurfaceAt.w + 0.5 );
  #endif
#else
  int surfaceId = int( vSurfaceAt.w + 0.5 );
  vec3 surfaceN = normalize( ( vec4( vNormal, 0.0 ) * viewMatrix ).xyz ), surfaceU, surfaceV; // in the world, then turned back with the object
  surfaceN = vec3( surfaceN.x * vSurfaceTurn.x + surfaceN.z * vSurfaceTurn.y, surfaceN.y, surfaceN.z * vSurfaceTurn.x - surfaceN.x * vSurfaceTurn.y ) / length( vSurfaceTurn.xy );
  if ( dot( fwidth( vNormal ), vec3( 1.0 ) ) > 0.01 * length( fwidth( vSurfaceAt.xyz ) ) ) {
    vec3 a = abs( surfaceN ) + 0.05 * sin( vSurfaceAt.yzx * 11.0 + vSurfaceAt.zxy * 7.0 ); // a wavy border between the three
    if ( a.y > max( a.x, a.z ) ) { surfaceU = vec3( 1.0, 0.0, 0.0 ); surfaceV = vec3( 0.0, 0.0, - 1.0 ); }
    else { surfaceV = vec3( 0.0, 1.0, 0.0 ); surfaceU = a.x > a.z ? vec3( 0.0, 0.0, - sign( surfaceN.x ) ) : vec3( sign( surfaceN.z ), 0.0, 0.0 ); }
  } else {
    surfaceU = abs( surfaceN.y ) > 0.999 ? vec3( 1.0, 0.0, 0.0 ) : normalize( vec3( surfaceN.z, 0.0, - surfaceN.x ) );
    surfaceV = cross( surfaceN, surfaceU );
  }
  vec2 surfaceSpot = vec2( dot( vSurfaceAt.xyz, surfaceU ), dot( vSurfaceAt.xyz, surfaceV ) );
  surfaceU = mat3( viewMatrix ) * vec3( surfaceU.x * vSurfaceTurn.x - surfaceU.z * vSurfaceTurn.y, surfaceU.y, surfaceU.x * vSurfaceTurn.y + surfaceU.z * vSurfaceTurn.x );
#endif
vec4 look = surfaceLook[ surfaceId ];
float surfaceRepeats = surfaceRepeat[ surfaceId ];
#ifdef SURFACE_LAND
  vec4 surfaceTexel = texture( surfaceMap, vec3( surfaceSpot * surfaceRepeats, ${SURFACE.grass}.0 ) );
  vec4 bareTexel = texture( surfaceMap, vec3( surfaceSpot * 0.21, ${SURFACE.plaster}.0 ) );
  float bare = smoothstep( 0.35, 0.65, vSurfaceAt.w + ( 0.5 - surfaceTexel.a ) * 0.6 );
  surfaceTexel = mix( surfaceTexel, bareTexel, bare );
#else
  vec4 surfaceTexel = texture( surfaceMap, vec3( surfaceSpot * surfaceRepeats, floor( vSurfaceAt.w + 0.5 ) ) );
#endif
diffuseColor.rgb *= 1.0 + ( surfaceTexel.a * ( 255.0 / 128.0 ) - 1.0 ) * look.y;
#ifdef SURFACE_GROUND
  if ( look.w > 0.0 ) {
    vec2 k = surfaceSpot * vec2( 0.23, 0.10471976 );
    diffuseColor.rgb *= 1.0 + look.w * sin( 2.0 * k.y + 2.1 * sin( surfaceSpot.x * 0.11 ) ) * sin( k.x + 1.7 * sin( 3.0 * k.y ) );
  }
  // Rain makes the ground darker and smoother, and water stands in the low spots
  float film = 0.0, pool = 0.0;
  if ( wetness > 0.0 ) {
    float low = 0.62 * skyNoise( vSurfaceAt.xz * vec2( 0.31, 0.27 ) + 40.0 ) + 0.38 * skyNoise( vSurfaceAt.xz * 0.93 );
    film = clamp( wetness * 1.5 - 0.5 * low, 0.0, 1.0 ) * min( 1.0, wetness * 4.0 );
    low += ( 0.5 - surfaceTexel.a ) * 0.14; // the stones stick out
    pool = smoothstep( 0.0, 0.1, low - mix( 0.93, 0.6, wetness ) ) * smoothstep( 0.975, 0.995, dot( normalize( vNormal ), viewMatrix[ 1 ].xyz ) );
    #ifdef SURFACE_LAND
      pool *= bare; film *= 0.35 + 0.4 * bare;
    #endif
    diffuseColor.rgb *= ( 1.0 - 0.5 * film ) * ( 1.0 - 0.45 * pool );
  }
#endif
`;
const ROUGHNESS = `
float roughnessFactor = clamp( surfaceTexel.b * look.z * roughness, 0.0, 1.0 );
#ifdef SURFACE_GROUND
  roughnessFactor = mix( mix( roughnessFactor, 0.34, film * 0.85 ), 0.06, pool );
#endif
`;
const NORMAL = `
{
  vec2 bump = ( surfaceTexel.rg * 255.0 - 128.0 ) / 127.0;
  float rise = sqrt( max( 0.05, 1.0 - dot( bump, bump ) ) );
  bump *= look.x * ( 1.0 - smoothstep( surfaceFade.x, surfaceFade.y, vViewPosition.z ) );
  #ifdef SURFACE_GROUND
    bump *= ( 1.0 - 0.5 * film ) * ( 1.0 - pool );
    if ( rainfall * pool > 0.0 && vViewPosition.z < 30.0 ) bump += ( rainRings( surfaceSpot * 3.1 ) + rainRings( surfaceSpot * 4.7 + 9.0 ) ) * 0.16 * rainfall * pool * smoothstep( 30.0, 12.0, vViewPosition.z );
  #endif
  vec3 u = normalize( surfaceU );
  normal = normalize( u * bump.x + cross( normal, u ) * bump.y + normal * rise );
}
`;
const GLOW = `
#include <emissivemap_fragment>
#ifndef SURFACE_GROUND
  if ( night * vSurfaceTurn.w > 0.0 ) {
    vec3 shine = diffuseColor.rgb * 5.0;
    if ( abs( vSurfaceAt.w - ${SURFACE.glass}.0 ) < 0.5 ) {
      vec3 which = vSurfaceTurn.z * 911.0 + vec3( floor( vSurfaceAt.y / 3.2 ) * 17.0, floor( vSurfaceTurn.w * 200.0 + 0.5 ) * 7.0, floor( surfaceN.x * 1.5 + 0.5 ) * 5.0 + floor( surfaceN.z * 1.5 + 0.5 ) * 11.0 );
      float pick = surfaceHash( which ), tone = surfaceHash( which + 19.0 );
      // Warm lamps, now and then a colder one. Nobody is home where pick is high
      shine = mix( vec3( 1.0, 0.58, 0.24 ), vec3( 0.75, 0.82, 0.95 ), step( 0.9, tone ) ) * ( 0.35 + 0.7 * tone ) * smoothstep( pick, pick + 0.08, night * 0.62 );
      shine *= ( 0.45 + 0.9 * skyNoise( surfaceSpot * vec2( 1.7, 0.8 ) + pick * 90.0 ) ) * ( 0.55 + 0.6 * fract( vSurfaceAt.y / 3.2 ) ); // furniture and curtains
    }
    totalEmissiveRadiance += shine * vSurfaceTurn.w * night;
  }
#endif
`;
// Leaves and grass scatter light. Without this they shine white against a low sun. Dry asphalt has no real gloss either.
const REFLECT = `
#include <lights_fragment_end>
#ifdef SURFACE_GROUND
  #ifdef SURFACE_LAND
    reflectedLight.directSpecular *= mix( 0.12, 1.0, max( pool, film * 0.3 ) );
  #else
    reflectedLight.directSpecular *= mix( 0.5, 1.0, max( pool, film * 0.3 ) );
  #endif
  if ( film > 0.0 ) {
    vec3 away = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix ); away.y = abs( away.y );
    float edge = 1.0 - max( dot( geometryNormal, geometryViewDir ), 0.0 );
    reflectedLight.indirectSpecular += skyBase( normalize( away + vec3( 0.0, 0.12 * ( 1.0 - pool ), 0.0 ) ) ) * ( 0.03 + 0.97 * edge * edge * edge * edge * edge ) * max( pool * 0.9, film * 0.65 );
    // Neon and lamps shine back from wet ground, drawn out towards the eye
    if ( night > 0.02 ) reflectedLight.indirectSpecular += cityLight( vSurfaceAt.xyz + vec3( away.x, 0.0, away.z ) * 8.0 ) * ( 0.05 + 0.4 * edge * edge * edge ) * max( pool, film * 0.55 );
  }
#else
  if ( abs( vSurfaceAt.w - ${SURFACE.foliage}.0 ) < 0.5 ) reflectedLight.directSpecular *= 0.1;
  #ifndef USE_ENVMAP
    if ( abs( vSurfaceAt.w - ${SURFACE.glass}.0 ) < 0.5 ) {
      vec3 away = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
      float edge = 1.0 - max( dot( geometryNormal, geometryViewDir ), 0.0 );
      vec3 seen = mix( skyLow * 0.16, skyFull( normalize( vec3( away.x, max( away.y, 0.02 ), away.z ) ) ), smoothstep( - 0.03, 0.07, away.y ) );
      reflectedLight.indirectSpecular += seen * ( 0.1 + 0.9 * edge * edge * edge * edge * edge );
    }
  #endif
#endif
`;

// options go to MeshStandardMaterial, for example { envMap, envMapIntensity }.
// A reflection map only adds reflections here. Its soft light is left out, because the hemisphere light already gives that.
// options.sky: the uniforms of createSky, so that glass and wet ground show the sky of the moment. Without them they show an evening sky.
// use: 'road' or 'land' for ground that is mapped from above, nothing for everything else.
export function surfaceMaterial(texture, { sky = EVENING, ...options } = {}, use = '') {
  const names = Object.entries(SURFACE).sort((a, b) => a[1] - b[1]).map(([n]) => n);
  const uniforms = {
    surfaceMap: { value: texture },
    surfaceFade: { value: new THREE.Vector2(...FADE) },
    surfaceRepeat: { value: TILE.map((t) => 1 / t) },
    surfaceLook: { value: names.map((n) => new THREE.Vector4(LOOK[n].normal, LOOK[n].shade, LOOK[n].rough, LOOK[n].vary)) },
  };
  Object.assign(uniforms, EVENING, sky); // everything the sky code may ask for, also what is added there later
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, ...options });
  material.userData.surface = uniforms;
  if (use) material.defines = { ...material.defines, SURFACE_GROUND: '', ['SURFACE_' + use.toUpperCase()]: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const swap = (text, part, by) => {
      if (!text.includes(part)) throw new Error('surface.js: shader part not found: ' + part);
      return text.replace(part, () => by);
    };
    shader.vertexShader = VERTEX_HEAD + swap(shader.vertexShader, '#include <begin_vertex>', VERTEX);
    let f = FRAGMENT_HEAD + shader.fragmentShader;
    f = swap(f, '#include <color_fragment>', COLOUR);
    f = swap(f, '#include <roughnessmap_fragment>', ROUGHNESS);
    f = swap(f, '#include <normal_fragment_maps>', NORMAL);
    f = swap(f, '#include <emissivemap_fragment>', GLOW);
    f = swap(f, '#include <lights_fragment_maps>',
      swap(THREE.ShaderChunk.lights_fragment_maps, 'iblIrradiance += getIBLIrradiance( geometryNormal );', ''));
    f = swap(f, '#include <lights_fragment_end>', REFLECT);
    shader.fragmentShader = f;
    addLight(shader); shader.fragmentShader = quickShadows(shader.fragmentShader);
  };
  material.customProgramCacheKey = () => 'surface';
  return material;
}
