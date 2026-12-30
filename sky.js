// Sky, sun and the three times of day. The same sky colours are used for the dome, the sea,
// the haze in the distance and the reflections on the car, so they always agree.
import * as THREE from './vendor/three.min.js';

const c = (r, g, b) => new THREE.Color(r, g, b);
export const TIMES = {
  evening: {
    name: 'Evening', high: 17, round: 118,
    sun: c(1.0, 0.63, 0.33), sunPower: 6.2, skyLight: c(0.56, 0.7, 1.0), groundLight: c(0.36, 0.33, 0.18), soft: 1.9,
    top: c(0.075, 0.2, 0.48), low: c(0.92, 0.6, 0.4), glow: c(1.5, 0.62, 0.2), cloudLit: c(1.35, 0.86, 0.6), cloudDark: c(0.42, 0.4, 0.52), haze: 1 / 1500,
    exposure: 0.9, shadows: c(0.86, 0.98, 1.16), lights: c(1.06, 1.0, 0.9), saturation: 1.12, contrast: 1.1,
  },
  noon: {
    name: 'Noon', high: 52, round: 140,
    sun: c(1.0, 0.93, 0.8), sunPower: 5.0, skyLight: c(0.62, 0.8, 1.0), groundLight: c(0.45, 0.42, 0.28), soft: 1.9,
    top: c(0.06, 0.22, 0.6), low: c(0.55, 0.74, 0.92), glow: c(0.5, 0.42, 0.3), cloudLit: c(1.3, 1.3, 1.28), cloudDark: c(0.62, 0.7, 0.82), haze: 1 / 2100,
    exposure: 0.86, shadows: c(0.92, 1.0, 1.1), lights: c(1.03, 1.0, 0.95), saturation: 1.14, contrast: 1.08,
  },
  dusk: {
    name: 'Dusk', high: 5.5, round: 105,
    sun: c(1.0, 0.4, 0.22), sunPower: 4.6, skyLight: c(0.52, 0.5, 0.95), groundLight: c(0.36, 0.24, 0.28), soft: 1.7,
    top: c(0.05, 0.075, 0.26), low: c(0.86, 0.36, 0.38), glow: c(1.7, 0.5, 0.2), cloudLit: c(1.3, 0.52, 0.42), cloudDark: c(0.26, 0.2, 0.38), haze: 1 / 1250,
    exposure: 1.05, shadows: c(0.92, 0.92, 1.2), lights: c(1.08, 0.98, 0.92), saturation: 1.1, contrast: 1.08,
  },
};

export const SKY = `
uniform vec3 sunDir, skyTop, skyLow, skyGlow, cloudLit, cloudDark;
uniform float clock;
vec3 skyBase( vec3 d ) {
  float y = max( d.y, 0.0 ), s = max( dot( d, sunDir ), 0.0 );
  vec3 c = mix( skyLow, skyTop, 1.0 - exp( - y * 4.2 ) );
  float flat_ = max( dot( normalize( d.xz + 1e-5 ), normalize( sunDir.xz ) ), 0.0 );
  c += skyGlow * ( 0.34 * pow( flat_, 5.0 ) * exp( - y * 6.0 ) + 0.4 * pow( s, 24.0 ) );
  return c;
}
float skyHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float skyNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( skyHash( i ), skyHash( i + vec2( 1, 0 ) ), f.x ), mix( skyHash( i + vec2( 0, 1 ) ), skyHash( i + 1.0 ), f.x ), f.y ); }
float skyFbm( vec2 p ) { float a = 0.0, k = 0.5; for ( int i = 0; i < 5; i ++ ) { a += k * skyNoise( p ); p = mat2( 1.6, 1.2, - 1.2, 1.6 ) * p; k *= 0.5; } return a; }
vec3 skyFull( vec3 d ) {
  vec3 c = skyBase( d );
  if ( d.y > 0.0 ) {
    vec2 p = d.xz / ( d.y + 0.14 ) * 1.15 + clock * 0.004;
    float n = skyFbm( p ), cover = smoothstep( 0.5, 0.78, n ) * smoothstep( 0.02, 0.2, d.y );
    float lit = clamp( 0.55 + 2.2 * ( n - skyFbm( p + sunDir.xz * 0.22 ) ), 0.0, 1.0 );
    c = mix( c, mix( cloudDark, cloudLit, lit ) * ( 0.75 + 0.6 * pow( max( dot( d, sunDir ), 0.0 ), 6.0 ) ), cover * 0.85 );
  }
  return c;
}`;

export function createSky(renderer, scene) {
  const uniforms = { sunDir: { value: new THREE.Vector3() }, clock: { value: 0 }, sunBall: { value: 1 } };
  for (const k of ['skyTop', 'skyLow', 'skyGlow', 'cloudLit', 'cloudDark', 'sunColour']) uniforms[k] = { value: new THREE.Color() };
  const vertexShader = 'varying vec3 vDir; void main() { vDir = ( modelMatrix * vec4( position, 0.0 ) ).xyz; vec4 p = projectionMatrix * mat4( mat3( modelViewMatrix ) ) * vec4( position, 1.0 ); gl_Position = p.xyww; }';
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, vertexShader,
    fragmentShader: `varying vec3 vDir; uniform vec3 sunColour; ${SKY}
      void main() { vec3 d = normalize( vDir ), c = skyFull( d ); float s = dot( d, sunDir );
        c += sunColour * ( 26.0 * smoothstep( 0.99955, 0.9998, s ) + 0.5 * smoothstep( 0.996, 1.0, s ) ); gl_FragColor = vec4( c, 1.0 ); }`,
  }));
  dome.frustumCulled = false; dome.renderOrder = 5; // last of the solid things, so hidden sky costs nothing
  scene.add(dome);

  const hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -78, right: 78, top: 78, bottom: -78, near: 10, far: 420 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.08;
  scene.add(hemi, sun, sun.target);

  // What shiny things reflect: this sky, dark ground, and a soft treeline
  const mirror = new THREE.Scene();
  mirror.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `varying vec3 vDir; uniform vec3 sunColour; ${SKY}
      void main() { vec3 d = normalize( vDir ), c = skyFull( d ) * 0.85; float a = atan( d.z, d.x );
        float line = 0.05 + 0.05 * sin( a * 7.0 ) * sin( a * 3.0 + 1.0 ) + 0.02 * sin( a * 23.0 );
        vec3 low = mix( vec3( 0.1, 0.095, 0.085 ), vec3( 0.07, 0.085, 0.04 ), smoothstep( - 0.35, - 0.05, d.y ) ) * ( 0.6 + skyLow );
        c = mix( low, c, smoothstep( line - 0.03, line + 0.03, d.y ) );
        c += sunColour * 9.0 * smoothstep( 0.985, 0.997, dot( d, sunDir ) ); gl_FragColor = vec4( c, 1.0 ); }`,
  })));
  const maker = new THREE.PMREMGenerator(renderer);
  let baked = null;
  const sky = {
    uniforms, sun, hemi, time: null, env: null,
    set(key) {
      const t = TIMES[key], a = (t.round * Math.PI) / 180, e = (t.high * Math.PI) / 180;
      sky.time = t; sky.key = key;
      uniforms.sunDir.value.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
      uniforms.skyTop.value.copy(t.top); uniforms.skyLow.value.copy(t.low); uniforms.skyGlow.value.copy(t.glow);
      uniforms.cloudLit.value.copy(t.cloudLit); uniforms.cloudDark.value.copy(t.cloudDark); uniforms.sunColour.value.copy(t.sun);
      sun.color.copy(t.sun); sun.intensity = t.sunPower; hemi.color.copy(t.skyLight); hemi.groundColor.copy(t.groundLight); hemi.intensity = t.soft;
      const old = baked; baked = maker.fromScene(mirror, 0.01); sky.env = baked.texture; old?.dispose();
      return t;
    },
    // Keep the shadows around the car, moving in whole steps so their edges stay still
    follow(x, y, z) {
      const d = uniforms.sunDir.value, step = 156 / 2048, right = new THREE.Vector3(0, 1, 0).cross(d).normalize(), up = d.clone().cross(right);
      const p = new THREE.Vector3(x, y, z), a = p.dot(right), b = p.dot(up);
      p.addScaledVector(right, Math.round(a / step) * step - a).addScaledVector(up, Math.round(b / step) * step - b);
      sun.target.position.copy(p); sun.position.copy(p).addScaledVector(d, 210);
      sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    },
  };
  return sky;
}
