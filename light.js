// Values and shader code for light that every material shares: night, wet ground, rain, headlights, shadow ranges.
// surface.js, car-finish.js and the grass in scenery.js all call addLight, so a change here reaches everything.
import * as THREE from './vendor/three.min.js';

export const light = {
  night: { value: 0 },    // 0 by day, 1 at night. Windows and lamps glow with it.
  wetness: { value: 0 },  // 0 dry, 1 soaked ground
  rainfall: { value: 0 }, // 0 none, 1 heavy rain
  headOn: { value: 0 },   // brightness of the player's headlights, 0 is off
  headAt: { value: new THREE.Vector3() },           // middle between both lamps, world metres
  headDir: { value: new THREE.Vector3(0, 0, -1) },  // where they point, world, length 1
  farOn: { value: 0 },    // 1 while there is a second, wider shadow range. sky.js fills these four.
  farMap: { value: null },
  farMatrix: { value: new THREE.Matrix4() },
  farTexel: { value: 1 / 1024 },
  // The light that street lamps, shop windows and neon throw on the city, painted once by lightCity() in city-models.js.
  // rgb is the square root of the light, a the height of the ground. Until then it is black and changes nothing.
  cityLamps: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) },
  citySpan: { value: 1 / 4800 }, // 1 / metres that the picture covers, with 0, 0 in its middle
  roofLight: { value: new THREE.Color(0, 0, 0) },   // light from lamps right above the player's car. Only its own materials read it.
};
export const LIGHT_HEAD = 'uniform float night, wetness, rainfall, headOn; uniform vec3 headAt, headDir;\n';

export const CITY_LOW = -10, CITY_TALL = 200; // heights that fit into the a of the picture, metres
// Light of the city at a place in the world. It is strong near the ground and fades up the walls. Needs the uniform night.
export const CITY_LIGHT = `
uniform sampler2D cityLamps; uniform float citySpan;
vec3 cityLight( vec3 at ) {
  if ( night < 0.02 ) return vec3( 0.0 );
  vec4 c = textureLod( cityLamps, at.xz * citySpan + 0.5, 0.0 );
  return c.rgb * c.rgb * ( 1.15 * night * exp2( - max( 0.0, at.y - ${CITY_LOW}.0 - c.a * ${CITY_TALL}.0 - 0.8 ) * 0.13 ) );
}`;

// How much light the two headlights of the player throw on a point in the world. One formula for the pair:
// two soft lobes side by side, a low beam that ends just under the horizon, and a weak wide spill.
export const HEAD_BEAM = `
vec3 headBeam( vec3 at ) {
  vec3 d = at - headAt; float z = dot( d, headDir ), l = length( d );
  if ( z < 0.2 || l > 120.0 ) return vec3( 0.0 );
  vec3 side = normalize( vec3( - headDir.z, 0.0, headDir.x ) ), over = cross( side, headDir );
  float x = dot( d, side ), v = dot( d, over ) / z, wide = x / z;
  vec2 u = vec2( x - 0.62, x + 0.62 ) / z - vec2( 0.05, - 0.05 );
  float lobes = dot( exp( - u * u * 34.0 ), vec2( 1.0 ) ) + 0.28 * exp( - wide * wide * 2.5 );
  float shape = lobes * ( 0.05 + 0.95 * smoothstep( 0.05, - 0.035, v ) ) * ( 0.12 + 0.88 * smoothstep( - 0.42, - 0.03, v ) ) * smoothstep( 0.2, 2.0, z );
  shape *= headOn * smoothstep( 120.0, 60.0, l ) / ( 1.0 + l * l / 1700.0 );
  return vec3( 1.0, 0.94, 0.84 ) * shape / ( 1.0 + 1.1 * shape ); // the middle does not burn out, the edges stay
}`;

const TOOLS = `
#include <shadowmap_pars_fragment>
${HEAD_BEAM}
${CITY_LIGHT}
#ifdef UNDER_LAMPS
uniform vec3 roofLight;
#endif
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
uniform highp sampler2DShadow farMap;
uniform mat4 farMatrix;
uniform float farOn, farTexel;
// Sharp shadows near the camera, soft and wide ones further out, mixed where they meet
float sunShade( DirectionalLightShadow s, vec3 at, vec3 n ) {
  vec2 e = abs( vDirectionalShadowCoord[ 0 ].xy - 0.5 ) * 2.0;
  float out_ = smoothstep( 0.8, 0.97, max( e.x, e.y ) ), shade = 1.0;
  if ( out_ < 1.0 ) shade = getShadow( directionalShadowMap[ 0 ], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[ 0 ] );
  if ( out_ > 0.0 ) {
    float wide = 1.0;
    if ( farOn > 0.5 ) {
      vec3 c = ( farMatrix * vec4( at + n * 0.3, 1.0 ) ).xyz; e = abs( c.xy - 0.5 ) * 2.0; float end = max( e.x, e.y );
      if ( end < 1.0 && c.z < 1.0 ) {
        vec2 r = vec2( farTexel, - farTexel ) * 0.8; c.z -= 0.0006;
        wide = 0.25 * ( texture( farMap, vec3( c.xy + r.xx, c.z ) ) + texture( farMap, vec3( c.xy + r.xy, c.z ) ) + texture( farMap, vec3( c.xy + r.yx, c.z ) ) + texture( farMap, vec3( c.xy + r.yy, c.z ) ) );
        wide = mix( wide, 1.0, smoothstep( 0.85, 1.0, end ) );
      }
    }
    shade = mix( shade, wide, out_ );
  }
  return shade;
}
#endif
`;

const PLAIN = 'getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] )';
// The moon behind rain clouds is so weak that nobody sees its shadows. Below the first number they are left out, and sky.js does not draw them.
export const DIM = [0.1, 0.2];
const LIGHTS = `
vec3 cityHere = vec3( 0.0 );
vec3 litNormal = normal * mat3( viewMatrix ), litAt = cameraPosition - vViewPosition * mat3( viewMatrix ); // both in the world
${THREE.ShaderChunk.lights_fragment_begin.replace(PLAIN, `( directLight.color.g > ${DIM[0]} ? mix( 1.0, sunShade( directionalLightShadow, litAt, litNormal ), smoothstep( ${DIM[0]}, ${DIM[1]}, directLight.color.g ) ) : 1.0 )`)}
#if defined( RE_Direct )
if ( headOn > 0.0 ) {
  directLight.color = headBeam( litAt );
  if ( directLight.color.r > 0.002 ) {
    // The lamps are low, so a flat road would hardly be lit. Light from a little higher up looks right.
    vec3 from = headAt + vec3( 0.0, 0.7 + 0.13 * distance( headAt, litAt ), 0.0 );
    directLight.direction = normalize( ( viewMatrix * vec4( from - litAt, 0.0 ) ).xyz ); directLight.color *= mix( 11.0, 22.0, smoothstep( 5.0, 32.0, distance( headAt, litAt ) ) ); // less on what stands right in front
     directLight.visible = true;
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
}
#endif
#ifdef UNDER_LAMPS
reflectedLight.indirectDiffuse += 0.4 * cityLight( litAt ) * diffuseColor.rgb * ( 0.5 + 0.5 * litNormal.y ); // the rest comes from roofLight
reflectedLight.indirectDiffuse += roofLight * diffuseColor.rgb * ( 0.3 + 0.7 * smoothstep( - 0.2, 1.0, litNormal.y ) );
reflectedLight.indirectSpecular += roofLight * 0.16 * pow( clamp( reflect( - normalize( vViewPosition * mat3( viewMatrix ) ), litNormal ).y, 0.0, 1.0 ), 6.0 );
#else
cityHere = cityLight( litAt ); reflectedLight.indirectDiffuse += cityHere * diffuseColor.rgb * ( 0.5 + 0.5 * litNormal.y );
#endif
// A mirror of the sun on smooth paint can be a thousand times too bright and burn out everything round it
reflectedLight.directSpecular *= 7.0 / ( 7.0 + max( reflectedLight.directSpecular.r, max( reflectedLight.directSpecular.g, reflectedLight.directSpecular.b ) ) );
#ifdef USE_CLEARCOAT
clearcoatSpecularDirect *= 4.0 / ( 4.0 + max( clearcoatSpecularDirect.r, max( clearcoatSpecularDirect.g, clearcoatSpecularDirect.b ) ) );
#endif
`;
if (!LIGHTS.includes('sunShade( directionalLightShadow')) throw new Error('light.js: shadow code not found in this version of three.js');

// Call this last in onBeforeCompile of a lit material.
export function addLight(shader) {
  Object.assign(shader.uniforms, light);
  shader.fragmentShader = LIGHT_HEAD + shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', () => TOOLS).replace('#include <lights_fragment_begin>', () => LIGHTS);
}
