// One material for the road, the scenery and the traffic. It reads the maps from textures.js:
// bumps, roughness and shade for each surface, picked by a number stored on every vertex.
import * as THREE from './vendor/three.min.js';
import { addLight } from './light.js';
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
  glass:   { normal: 1.0, shade: 1.0, rough: 1.0, vary: 0 },
  bark:    { normal: 1.0, shade: 1.0, rough: 1.0, vary: 0 },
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

// The pattern is laid on in metres, in the object's own space, so it moves with chunks and cars.
// u runs level and v runs up the face: up a wall, up a roof slope. On flat ground u is +x and v is -z.
const VERTEX_HEAD = `
attribute float surface;
uniform vec4 surfaceLook[ ${LAYERS} ];
uniform float surfaceRepeat[ ${LAYERS} ];
varying vec4 vSurfaceU;    // direction of +u in view space, layer
varying vec4 vSurfaceSpot; // metres along u and v, repeats per metre, vary
varying vec3 vSurfaceLook; // normal, shade, rough
`;
const VERTEX = `
#include <begin_vertex>
{
  int id = int( surface + 0.5 );
  vec3 n = normalize( normal );
  #ifdef SURFACE_LAND
    id = ${SURFACE.grass}; // here "surface" says how bare the ground is, 0 to 1
  #endif
  #if defined( SURFACE_LAND ) || defined( SURFACE_ROAD )
    vec3 u = vec3( 1.0, 0.0, 0.0 ), v = vec3( 0.0, 0.0, - 1.0 ); // laid out from above, so hills do not stretch it
  #else
    vec3 u = abs( n.y ) > 0.999 ? vec3( 1.0, 0.0, 0.0 ) : normalize( vec3( n.z, 0.0, - n.x ) );
    vec3 v = cross( n, u );
  #endif
  vec3 turned = u;
  #ifdef USE_INSTANCING
    turned = mat3( instanceMatrix ) * u;
  #endif
  vSurfaceU = vec4( normalize( normalMatrix * turned ), surface );
  vSurfaceSpot = vec4( dot( position, u ), dot( position, v ), surfaceRepeat[ id ], surfaceLook[ id ].w );
  vSurfaceLook = surfaceLook[ id ].xyz;
}
`;
const FRAGMENT_HEAD = `
uniform sampler2DArray surfaceMap;
uniform vec2 surfaceFade;
varying vec4 vSurfaceU;
varying vec4 vSurfaceSpot;
varying vec3 vSurfaceLook;
`;
// The patches repeat every 60 m along the road (one chunk), so they meet at the joins.
const COLOUR = `
#include <color_fragment>
#ifdef SURFACE_LAND
  vec4 surfaceTexel = texture( surfaceMap, vec3( vSurfaceSpot.xy * vSurfaceSpot.z, ${SURFACE.grass}.0 ) );
  vec4 bareTexel = texture( surfaceMap, vec3( vSurfaceSpot.xy * 0.21, ${SURFACE.plaster}.0 ) );
  surfaceTexel = mix( surfaceTexel, bareTexel, smoothstep( 0.35, 0.65, vSurfaceU.w + ( 0.5 - surfaceTexel.a ) * 0.6 ) );
#else
  vec4 surfaceTexel = texture( surfaceMap, vec3( vSurfaceSpot.xy * vSurfaceSpot.z, floor( vSurfaceU.w + 0.5 ) ) );
#endif
diffuseColor.rgb *= 1.0 + ( surfaceTexel.a * ( 255.0 / 128.0 ) - 1.0 ) * vSurfaceLook.y;
if ( vSurfaceSpot.w > 0.0 ) {
  vec2 p = vSurfaceSpot.xy, k = p * vec2( 0.23, 0.10471976 );
  diffuseColor.rgb *= 1.0 + vSurfaceSpot.w * sin( 2.0 * k.y + 2.1 * sin( p.x * 0.11 ) ) * sin( k.x + 1.7 * sin( 3.0 * k.y ) );
}
`;
const ROUGHNESS = `float roughnessFactor = clamp( surfaceTexel.b * vSurfaceLook.z * roughness, 0.0, 1.0 );`;
const NORMAL = `
{
  vec2 bump = ( surfaceTexel.rg * 255.0 - 128.0 ) / 127.0;
  float rise = sqrt( max( 0.05, 1.0 - dot( bump, bump ) ) );
  bump *= vSurfaceLook.x * ( 1.0 - smoothstep( surfaceFade.x, surfaceFade.y, vViewPosition.z ) );
  vec3 u = normalize( vSurfaceU.xyz );
  normal = normalize( u * bump.x + cross( normal, u ) * bump.y + normal * rise );
}
`;

// options go to MeshStandardMaterial, for example { envMap, envMapIntensity }.
// A reflection map only adds reflections here. Its soft light is left out, because the hemisphere light already gives that.
// use: 'road' or 'land' for ground that is mapped from above, nothing for everything else.
export function surfaceMaterial(texture, options = {}, use = '') {
  const names = Object.entries(SURFACE).sort((a, b) => a[1] - b[1]).map(([n]) => n);
  const uniforms = {
    surfaceMap: { value: texture },
    surfaceFade: { value: new THREE.Vector2(...FADE) },
    surfaceRepeat: { value: TILE.map((t) => 1 / t) },
    surfaceLook: { value: names.map((n) => new THREE.Vector4(LOOK[n].normal, LOOK[n].shade, LOOK[n].rough, LOOK[n].vary)) },
  };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, ...options });
  material.userData.surface = uniforms;
  if (use) material.defines = { ...material.defines, ['SURFACE_' + use.toUpperCase()]: '' };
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
    f = swap(f, '#include <lights_fragment_maps>',
      swap(THREE.ShaderChunk.lights_fragment_maps, 'iblIrradiance += getIBLIrradiance( geometryNormal );', ''));
    // Leaves and grass scatter light. Without this they shine white against a low sun.
    f = swap(f, '#include <lights_fragment_end>', `#include <lights_fragment_end>
  #ifdef SURFACE_LAND
    reflectedLight.directSpecular *= 0.12;
  #else
    if ( abs( vSurfaceU.w - ${SURFACE.foliage}.0 ) < 0.5 ) reflectedLight.directSpecular *= 0.1;
  #endif`);
    shader.fragmentShader = f;
    addLight(shader);
  };
  material.customProgramCacheKey = () => 'surface';
  return material;
}
