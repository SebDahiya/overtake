// Sky, clouds, sun, moon and rain, and the four times of day. The same sky colours are used for the dome, the sea,
// the haze in the distance and the reflections on the car, so they always agree.
import * as THREE from './vendor/three.min.js';
import { light, HEAD_BEAM, DIM } from './light.js';
import { skyTable, WIDE as AIR_W, TALL as AIR_H } from './atmosphere.js';

const c = (r, g, b) => new THREE.Color(r, g, b);
// high, round: where the sun or moon stands, in degrees. lift is added to the darkest parts of the picture,
// shadows and lights tint dark and bright parts, rays is how strong the beams of light are.
export const TIMES = {
  evening: {
    name: 'Evening', high: 17, round: 118, night: 0.1, air: [13, 11.5, 13.5], dust: 0.007,
    sun: c(1.0, 0.63, 0.33), sunPower: 6.2, skyLight: c(0.56, 0.7, 1.0), groundLight: c(0.36, 0.33, 0.18), soft: 2.15,
    top: c(0.075, 0.2, 0.48), low: c(0.92, 0.6, 0.4), glow: c(1.5, 0.62, 0.2), cloudLit: c(1.45, 0.92, 0.6), cloudDark: c(0.44, 0.4, 0.5), haze: 1 / 1500,
    exposure: 0.94, shadows: c(0.86, 0.98, 1.16), lights: c(1.06, 1.0, 0.9), lift: c(0.004, 0.006, 0.014), saturation: 1.12, contrast: 1.1, rays: 0.55, cloud: 0.5,
  },
  noon: {
    name: 'Noon', high: 52, round: 140, night: 0, air: [8.5, 11.5, 15.5], dust: 0.004,
    sun: c(1.0, 0.94, 0.83), sunPower: 5.4, skyLight: c(0.6, 0.78, 1.0), groundLight: c(0.45, 0.42, 0.28), soft: 1.7,
    top: c(0.035, 0.17, 0.52), low: c(0.5, 0.71, 0.92), glow: c(0.5, 0.42, 0.3), cloudLit: c(1.45, 1.43, 1.38), cloudDark: c(0.56, 0.65, 0.8), haze: 1 / 2100,
    exposure: 0.84, shadows: c(0.9, 0.99, 1.1), lights: c(1.04, 1.005, 0.94), lift: c(0.0, 0.004, 0.012), saturation: 1.1, contrast: 1.13, rays: 0.4, cloud: 0.54,
  },
  dusk: {
    name: 'Dusk', high: 5.5, round: 105, night: 0.45, air: [15, 13, 24], dust: 0.008, city: [0.05, 0.02, 0.05],
    sun: c(1.0, 0.42, 0.2), sunPower: 4.4, skyLight: c(0.46, 0.5, 0.86), groundLight: c(0.34, 0.23, 0.22), soft: 1.55,
    top: c(0.03, 0.065, 0.24), low: c(0.8, 0.34, 0.27), glow: c(2.0, 0.62, 0.16), cloudLit: c(1.6, 0.58, 0.32), cloudDark: c(0.2, 0.17, 0.32), haze: 1 / 1250,
    exposure: 1.08, shadows: c(0.9, 0.97, 1.13), lights: c(1.1, 0.98, 0.86), lift: c(0.004, 0.006, 0.022), saturation: 1.08, contrast: 1.1, rays: 0.6, cloud: 0.54,
  },
  night: {
    name: 'Night', high: 27, round: 128, night: 1, city: [0.13, 0.055, 0.12],
    sun: c(0.5, 0.68, 1.0), sunPower: 1.25, skyLight: c(0.3, 0.44, 0.88), groundLight: c(0.13, 0.15, 0.22), soft: 0.7,
    top: c(0.006, 0.014, 0.046), low: c(0.035, 0.065, 0.135), glow: c(0.07, 0.1, 0.17), cloudLit: c(0.17, 0.215, 0.32), cloudDark: c(0.018, 0.027, 0.055), haze: 1 / 1500,
    exposure: 1.35, shadows: c(0.84, 0.97, 1.18), lights: c(1.05, 1.0, 0.93), lift: c(0.003, 0.007, 0.02), saturation: 1.2, contrast: 1.1, rays: 0.16, cloud: 0.47,
  },
};
const CLOUD_TIME = 5; // seconds in which one new picture of the clouds is painted, a few rows every frame

export const SKY = `
uniform vec3 sunDir, skyTop, skyLow, skyGlow, cloudLit, cloudDark;
uniform float clock, cloudMix, skyRain, skyPlain;
uniform vec3 cityGlow;
uniform sampler2D skyAir;
uniform sampler2D cloudA, cloudB;
vec3 skyBase( vec3 d ) {
  float y = max( d.y, 0.0 ), s = max( dot( d, sunDir ), 0.0 );
  vec3 c = mix( skyLow, skyTop, 1.0 - exp( - y * 4.2 ) );
  float flat_ = max( dot( normalize( d.xz + 1e-5 ), normalize( sunDir.xz ) ), 0.0 );
  c += skyGlow * ( 0.34 * pow( flat_, 5.0 ) * exp( - y * 6.0 ) + 0.4 * pow( s, 24.0 ) );
  float around = dot( normalize( d.xz + 1e-5 ), normalize( sunDir.xz ) );
  vec3 air = texture2D( skyAir, vec2( 0.0104 + 0.9792 * sqrt( max( 0.0, 0.5 - 0.5 * around ) ), 0.0104 + 0.9792 * sqrt( y ) ) ).rgb; // worked out in atmosphere.js
  c = mix( air, c, skyPlain ) + cityGlow * exp( - y * 7.0 );
  return c;
}
float skyHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float skyNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( skyHash( i ), skyHash( i + vec2( 1, 0 ) ), f.x ), mix( skyHash( i + vec2( 0, 1 ) ), skyHash( i + 1.0 ), f.x ), f.y ); }
// The clouds are a picture of the whole sky seen from below: x is light, y is how much they cover, z is thin edges
vec3 skyClouds( vec3 d ) { vec2 q = d.xz / ( 1.0 + max( d.y, 0.0 ) ) * 0.5 + 0.5; return mix( texture2D( cloudA, q ).xyz, texture2D( cloudB, q ).xyz, cloudMix ); }
vec3 skyFull( vec3 d ) {
  vec3 c = skyBase( d );
  if ( d.y > 0.0 ) {
    vec3 k = skyClouds( d ); float s = max( dot( d, sunDir ), 0.0 ), s2 = s * s, s8 = s2 * s2; s8 *= s8;
    vec3 l = mix( cloudDark, cloudLit, k.x ) * ( 0.8 + 0.45 * s2 * s2 ) + skyGlow * k.z * ( 0.12 + 1.1 * s8 );
    c = mix( c, l, k.y * smoothstep( 0.015, 0.16, d.y ) );
  }
  return c;
}`;

// Paints the clouds. Only a strip of rows at a time, so it may use many layers of noise.
const PAINT = `varying vec2 vUv; uniform float at, amount; ${SKY}
  float layers( vec2 p, int n ) { float a = 0.0, k = 0.5; for ( int i = 0; i < n; i ++ ) { a += k * skyNoise( p ); p = mat2( 1.6, 1.2, - 1.2, 1.6 ) * p + 3.7; k *= 0.5; } return a; }
  float heap( vec2 p, int n ) { // round heaps with frayed edges
    float big = layers( p * 0.42 + 11.0, 2 ) * 1.33, body = layers( p, n );
    return smoothstep( 0.0, 0.3, body + 0.55 * ( big - 0.5 ) - mix( 0.66, 0.3, amount ) ); }
  void main() {
    vec2 q = vUv * 2.0 - 1.0; float r = dot( q, q ); if ( r > 1.06 ) { gl_FragColor = vec4( 0.0 ); return; }
    vec3 d = vec3( 2.0 * q.x, max( 1.0 - r, 0.0 ), 2.0 * q.y ) / ( 1.0 + r );
    vec2 p = d.xz / ( d.y + 0.13 ) * 1.7 + vec2( at * 0.006, at * 0.0035 );
    p += 0.22 * vec2( skyNoise( p * 2.1 + 5.0 ), skyNoise( p * 2.1 + 9.0 ) );
    float near = heap( p, 6 ), thick = 0.0;
    if ( near > 0.0 ) for ( int i = 1; i < 6; i ++ ) thick += heap( p + normalize( sunDir.xz ) * float( i * i ) * 0.022, 4 );
    float lit = exp( - thick * mix( 0.62, 0.42, sunDir.y ) ) * ( 1.0 - 0.5 * near * near ) + 0.5 * ( layers( p * 2.6 + 4.0, 4 ) - 0.3 ) * near;
    // Thin high streaks above them
    vec2 h = mat2( 0.8, 0.6, - 0.6, 0.8 ) * d.xz / ( d.y + 0.3 ) + at * 0.002; h *= vec2( 0.8, 3.4 );
    float high = smoothstep( 0.48, 0.95, layers( h + 0.8 * skyNoise( h * 0.7 ), 5 ) ) * 0.5 * ( 1.0 - 0.8 * amount );
    float cover = near + high * ( 1.0 - near ), edge = near * ( 1.0 - near ) * 4.0;
    gl_FragColor = vec4( mix( 0.9, clamp( lit, 0.0, 1.0 ), near / max( cover, 0.001 ) ), cover, edge * exp( - thick * 0.5 ) + high * 0.35, 1.0 ); }`;

const DOME = 'varying vec3 vDir; void main() { vDir = ( modelMatrix * vec4( position, 0.0 ) ).xyz; vec4 p = projectionMatrix * mat4( mat3( modelViewMatrix ) ) * vec4( position, 1.0 ); gl_Position = p.xyww; }';
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createSky(renderer, scene) {
  const uniforms = { sunDir: { value: new THREE.Vector3() }, clock: { value: 0 }, sunBall: { value: 1 }, moon: { value: 0 }, cloudA: { value: null }, cloudB: { value: null }, cloudMix: { value: 0 }, skyRain: { value: 0 }, skyPlain: { value: 0.3 }, cityGlow: { value: new THREE.Color(0, 0, 0) } };
  const airData = new Uint16Array(AIR_W * AIR_H * 4), airMap = new THREE.DataTexture(airData, AIR_W, AIR_H, THREE.RGBAFormat, THREE.HalfFloatType); airMap.magFilter = airMap.minFilter = THREE.LinearFilter; uniforms.skyAir = { value: airMap };
  const airs = {};
  function setAir(key, t) { // each time of day is worked out once
    const table = airs[key] ??= skyTable(Math.max(3, t.high) * THREE.MathUtils.DEG2RAD, t.dust ?? 0.006), k = t.air ?? [13, 13, 13];
    for (let i = 0; i < table.length; i++) airData[i] = i % 4 === 3 ? 15360 : THREE.DataUtils.toHalfFloat(Math.min(30, table[i] * k[i % 4]));
    airMap.needsUpdate = true;
  }
  for (const k of ['skyTop', 'skyLow', 'skyGlow', 'cloudLit', 'cloudDark', 'sunColour']) uniforms[k] = { value: new THREE.Color() };
  const quality = { shadowSize: 1024, shadowRanges: 2, rain: 3000 };

  /* ---------- Dome, moon and stars ---------- */
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, vertexShader: DOME,
    fragmentShader: `varying vec3 vDir; uniform vec3 sunColour; uniform float moon; ${SKY}
      void main() { vec3 d = normalize( vDir ), c = skyFull( d ); float s = dot( d, sunDir ), clear = 1.0 - smoothstep( 0.1, 0.65, skyRain );
        if ( s > 0.995 ) {
          if ( moon > 0.5 ) {
            clear *= 1.0 - 0.8 * skyClouds( d ).y; vec3 side = normalize( cross( sunDir, vec3( 0.0, 1.0, 0.0 ) ) ); vec2 m = vec2( dot( d, side ), dot( d, cross( side, sunDir ) ) ) / 0.018; float r = length( m );
            float seas = 0.62 + 0.38 * smoothstep( 0.36, 0.62, 0.65 * skyNoise( m * 1.7 + 4.0 ) + 0.35 * skyNoise( m * 4.3 ) );
            c += vec3( 0.8, 0.92, 1.12 ) * clear * ( 1.5 * seas * smoothstep( 1.0, 0.93, r ) + 0.09 * exp( - 0.55 * r ) );
          } else c += sunColour * clear * ( 26.0 * smoothstep( 0.99955, 0.9998, s ) + 0.5 * smoothstep( 0.996, 1.0, s ) );
        }
        gl_FragColor = vec4( c, 1.0 ); }`,
  }));
  dome.frustumCulled = false; dome.renderOrder = 5; // last of the solid things, so hidden sky costs nothing
  scene.add(dome);
  const STARS = 1500, starAt = new Float32Array(STARS * 3), starLook = new Float32Array(STARS * 3);
  { let s = 20; const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; for (let i = 0; i < 5; i++) rand();
    for (let i = 0; i < STARS; i++) { const a = rand() * Math.PI * 2, y = 0.02 + 0.98 * rand(), r = Math.sqrt(1 - y * y); starAt.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3); starLook.set([rand() ** 7, rand(), rand()], i * 3); } }
  const starShape = new THREE.BufferGeometry(); starShape.setAttribute('position', new THREE.BufferAttribute(starAt, 3)); starShape.setAttribute('look', new THREE.BufferAttribute(starLook, 3));
  const starU = { ...uniforms, starry: { value: 0 }, size: { value: 1 } };
  const stars = new THREE.Points(starShape, new THREE.ShaderMaterial({
    uniforms: starU, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `attribute vec3 look; varying vec3 vStar; uniform float starry, size; ${SKY}
      void main() { gl_Position = ( projectionMatrix * mat4( mat3( viewMatrix ) ) * vec4( position, 1.0 ) ).xyww;
        float shine = ( 0.16 + 1.5 * look.x ) * ( 0.85 + 0.15 * sin( clock * ( 1.5 + 3.0 * look.y ) + look.z * 40.0 ) ) * smoothstep( 0.03, 0.3, position.y );
        shine *= starry * ( 1.0 - smoothstep( 0.1, 0.6, skyRain ) ) * ( 1.0 - 0.95 * smoothstep( 0.0, 0.5, skyClouds( position ).y ) );
        vStar = mix( vec3( 1.0, 0.82, 0.66 ), vec3( 0.7, 0.84, 1.0 ), look.y ) * shine; gl_PointSize = size * ( 1.7 + 1.6 * look.x ); }`,
    fragmentShader: 'varying vec3 vStar; void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; gl_FragColor = vec4( vStar * smoothstep( 1.0, 0.2, dot( p, p ) ), 1.0 ); }',
  }));
  stars.frustumCulled = false; stars.renderOrder = 5.1; scene.add(stars);

  /* ---------- Clouds: three pictures. Two are mixed on screen while the third is painted. ---------- */
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), stage = new THREE.Scene();
  const paintU = { ...uniforms, at: { value: 0 }, amount: { value: 0.5 } };
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: paintU, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }', fragmentShader: PAINT }));
  sheet.frustumCulled = false; stage.add(sheet);
  const WIDE = 1024, pictures = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(WIDE, WIDE, { depthBuffer: false }));
  let painting = 0, done = 0, wasClock = 0;
  function paint(target, from, to) {
    const old = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false; target.scissorTest = true; target.scissor.set(0, from, WIDE, to - from);
    renderer.setRenderTarget(target); renderer.render(stage, flat);
    renderer.setRenderTarget(old); renderer.autoClear = auto;
  }
  const start = (now) => { paintU.at.value = now + CLOUD_TIME; paintU.amount.value = Math.min(1, (sky.time?.cloud ?? 0.5) + 0.5 * light.rainfall.value); done = 0; uniforms.cloudMix.value = 0; };
  function paintAll() {
    start(uniforms.clock.value); paint(pictures[painting], 0, WIDE);
    uniforms.cloudA.value = uniforms.cloudB.value = pictures[painting].texture;
    painting = (painting + 1) % 3; start(uniforms.clock.value);
  }
  function paintSome() {
    const now = uniforms.clock.value, dt = Math.min(0.1, Math.abs(now - wasClock)); wasClock = now;
    if (!dt) return;
    const to = Math.min(WIDE, done + Math.ceil((dt / CLOUD_TIME) * WIDE));
    paint(pictures[painting], done, to); done = to; uniforms.cloudMix.value = done / WIDE;
    if (done < WIDE) return;
    uniforms.cloudA.value = uniforms.cloudB.value; uniforms.cloudB.value = pictures[painting].texture;
    painting = (painting + 1) % 3; start(now);
  }

  /* ---------- Light and shadow ---------- */
  const hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight(), far = new THREE.DirectionalLight();
  // far never joins the scene, because a second light would light everything twice. It only owns the wide shadow picture.
  sun.castShadow = far.castShadow = true; sun.shadow.normalBias = 0.05;
  scene.add(hemi, sun, sun.target);
  const NEAR = { up: 210, half: 78, ahead: 0 }, FAR = { up: 420, half: 170, ahead: 118 }, right = new THREE.Vector3(), up = new THREE.Vector3(), spot = new THREE.Vector3(), face = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  function place(l, range, p) { // in whole steps of one shadow pixel, so the edges stay still
    const d = uniforms.sunDir.value, step = (2 * range.half) / l.shadow.mapSize.x;
    right.crossVectors(Y, d).normalize(); up.crossVectors(d, right);
    const a = p.dot(right), b = p.dot(up);
    p.addScaledVector(right, Math.round(a / step) * step - a).addScaledVector(up, Math.round(b / step) * step - b);
    l.target.position.copy(p); l.position.copy(p).addScaledVector(d, range.up);
    l.target.updateMatrixWorld(); l.updateMatrixWorld();
  }
  function shadows() {
    const two = quality.shadowRanges > 1, size = quality.shadowSize;
    Object.assign(NEAR, two ? { half: size > 1500 ? 46 : 32 } : { half: 78 }); NEAR.ahead = NEAR.half * 0.72;
    for (const [l, r] of [[sun, NEAR], [far, FAR]]) {
      l.shadow.mapSize.set(size, size); l.shadow.map?.depthTexture?.dispose(); l.shadow.map?.dispose(); l.shadow.map = null;
      Object.assign(l.shadow.camera, { left: -r.half, right: r.half, top: r.half, bottom: -r.half, near: 10, far: 2 * r.up }); l.shadow.camera.updateProjectionMatrix();
    }
    sun.shadow.bias = two ? -0.0002 : -0.0004; sun.shadow.normalBias = two ? 0.035 : 0.08;
    light.farOn.value = two ? 1 : 0; light.farTexel.value = 1 / size; wait = 0;
  }
  // three.js calls this once for every picture of the scene. The wide range is drawn less often, right after the sharp one.
  const real = renderer.shadowMap.render.bind(renderer.shadowMap), wide = [far]; let wait = 0;
  const wasAt = new THREE.Vector3(1e9, 0, 0);
  renderer.shadowMap.render = (lights, what, camera) => {
    const map = renderer.shadowMap;
    if (what !== scene || !lights.length || !map.enabled || (!map.autoUpdate && !map.needsUpdate)) return real(lights, what, camera);
    if (sun.shadow.map && sun.intensity * sun.color.g < DIM[0] && (light.farMap.value || !light.farOn.value)) { wait = 0; return; } // too dark for shadows, light.js leaves them out
    if (light.farOn.value) { camera.getWorldDirection(face).setY(0).normalize(); place(sun, NEAR, spot.copy(camera.position).addScaledVector(face, NEAR.ahead)); }
    real(lights, what, camera);
    if (!light.farOn.value || (--wait > 0 && wasAt.distanceToSquared(camera.position) < 100)) return;
    wait = 4; wasAt.copy(camera.position); place(far, FAR, spot.copy(camera.position).addScaledVector(face, FAR.ahead));
    const shown = sky.nearOnly.map((o) => o.visible); for (const o of sky.nearOnly) o.visible = false;
    map.needsUpdate = true; real(wide, what, camera);
    sky.nearOnly.forEach((o, i) => { o.visible = shown[i]; });
    light.farMap.value = far.shadow.map.depthTexture; light.farMatrix.value.copy(far.shadow.matrix);
  };

  /* ---------- What shiny things reflect: this sky without the sun, dark ground, and a soft treeline ---------- */
  // The sun is left out here. The light in the scene already makes its highlight, and twice is too much.
  const mirror = new THREE.Scene();
  mirror.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `varying vec3 vDir; ${SKY}
      void main() { vec3 d = normalize( vDir ), c = skyFull( d ) * 0.85; float a = atan( d.z, d.x );
        float line = 0.05 + 0.05 * sin( a * 7.0 ) * sin( a * 3.0 + 1.0 ) + 0.02 * sin( a * 23.0 );
        vec3 low = mix( vec3( 0.1, 0.095, 0.085 ), vec3( 0.07, 0.085, 0.04 ), smoothstep( - 0.35, - 0.05, d.y ) ) * ( 0.12 + skyLow * 1.4 );
        c = mix( low, c, smoothstep( line - 0.03, line + 0.03, d.y ) ); gl_FragColor = vec4( c, 1.0 ); }`,
  })));
  const maker = new THREE.PMREMGenerator(renderer), box = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), eyes = new THREE.CubeCamera(1, 20, box);
  let baked = null, bakedRain = -1;
  function bake() { // always into the same picture, so materials never have to change
    bakedRain = light.rainfall.value; const old = renderer.getRenderTarget();
    eyes.update(renderer, mirror); baked = maker.fromCubemap(box.texture, baked); sky.env = baked.texture; renderer.setRenderTarget(old);
  }

  /* ---------- Rain: thin streaks in a box that stays around the camera ---------- */
  const drops = new THREE.InstancedBufferGeometry(), MOST = 6000, seeds = new Float32Array(MOST * 4);
  { let s = 7; for (let i = 0; i < seeds.length; i++) { s = (s * 16807) % 2147483647; seeds[i] = s / 2147483647; } }
  drops.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); drops.setIndex([0, 1, 2, 0, 2, 3]);
  drops.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4)); drops.instanceCount = 0;
  const rainU = { headOn: light.headOn, headAt: light.headAt, headDir: light.headDir, tint: { value: new THREE.Color() }, eye: { value: new THREE.Vector3() }, middle: { value: new THREE.Vector3() }, moves: { value: new THREE.Vector3() }, pixel: { value: 0.001 }, roof: { value: 0 }, fall: { value: 0 } };
  const streaks = new THREE.Mesh(drops, new THREE.ShaderMaterial({
    uniforms: rainU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 seed; uniform vec3 eye, middle, moves, tint, headAt, headDir; uniform float pixel, fall, headOn, roof; varying vec4 vDrop; varying float vSide; ${HEAD_BEAM}
      void main() {
        const vec3 box = vec3( 30.0, 15.0, 30.0 ); float quick = 0.85 + 0.3 * seed.w;
        vec3 p = seed.xyz * box + vec3( 0.12, - 1.0, 0.07 ) * fall * quick; p = mod( p - middle + box * 0.5, box ) + middle - box * 0.5;
        vec3 v = vec3( 0.12, - 1.0, 0.07 ) * 9.5 * quick - moves; float speed = length( v ); vec3 along = v / speed, back = eye - p; float far = length( back );
        vec3 side = cross( along, back / far ); float w = max( 0.0035, far * pixel * 0.75 ); side /= max( length( side ), 0.05 );
        p += along * ( position.y - 0.5 ) * clamp( speed * 0.028, 0.2, 1.3 ) + side * position.x * w;
        vec3 gap = abs( p - middle ) / ( box * 0.5 );
        float a = min( 1.0, 0.0045 / w + 0.22 ) * smoothstep( 0.6 + 1.7 * roof, 2.2 + 1.3 * roof, far ) * smoothstep( 1.0, 0.7, max( gap.x, gap.z ) );
        vDrop = vec4( tint + headBeam( p ) * 1.6, a * 0.62 ); vSide = position.x; gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
    fragmentShader: 'varying vec4 vDrop; varying float vSide; void main() { gl_FragColor = vec4( vDrop.rgb, vDrop.a * ( 1.0 - vSide * vSide ) ); }',
  }));
  streaks.frustumCulled = false; streaks.renderOrder = 9; scene.add(streaks);

  /* ---------- Colours of this moment: time of day mixed with the rain ---------- */
  const grade = { haze: 0, exposure: 1, saturation: 1, contrast: 1, rays: 0, shadows: c(1, 1, 1), lights: c(1, 1, 1), lift: c(0, 0, 0), sun: c(1, 1, 1) }, grey = new THREE.Color();
  let target = 0, applied = -1;
  const toGrey = (colour, amount, dim = 1) => { const l = (0.3 * colour.r + 0.55 * colour.g + 0.15 * colour.b) * dim; return colour.lerp(grey.setRGB(l * 0.94, l, l * 1.08), amount); };
  function apply() {
    const t = sky.time, r = light.rainfall.value, u = uniforms, k = 0.85 * smooth(0, 0.7, r); applied = r;
    u.skyRain.value = k;
    u.skyPlain.value = Math.max(t.night > 0.9 ? 1 : 0.3, k); toGrey(u.skyTop.value.copy(t.top), k); toGrey(u.skyLow.value.copy(t.low), k, 0.78); u.skyTop.value.lerp(u.skyLow.value, 0.55 * k);
    u.skyGlow.value.copy(t.glow).multiplyScalar(1 - 0.9 * k); toGrey(u.cloudLit.value.copy(t.cloudLit), k, 0.62); toGrey(u.cloudDark.value.copy(t.cloudDark), k, 0.8);
    u.sunColour.value.copy(t.sun).multiplyScalar(1 - 0.9 * k);
    toGrey(sun.color.copy(t.sun), k * 0.8); sun.intensity = t.sunPower * (1 - 1.08 * k); toGrey(hemi.color.copy(t.skyLight), k * 0.7); toGrey(hemi.groundColor.copy(t.groundLight), k * 0.5); hemi.intensity = t.soft * (1 + 0.25 * k);
    grade.haze = t.haze * (1 + 2.4 * r); grade.exposure = t.exposure * (1 + (0.1 + 0.2 * t.night) * k); grade.saturation = t.saturation * (1 - 0.14 * k); grade.contrast = t.contrast * (1 - 0.03 * k); grade.rays = t.rays * (1 - k);
    grade.shadows.copy(t.shadows); grade.lights.copy(t.lights).lerp(grey.setRGB(0.98, 1, 1.02), k * 0.8); grade.lift.copy(t.lift); grade.sun.copy(u.sunColour.value);
    rainU.tint.value.copy(u.skyLow.value).multiplyScalar(0.75).addScalar(0.018);
    drops.instanceCount = Math.ceil(Math.min(MOST, quality.rain) * r);
  }

  const wasEye = new THREE.Vector3(), step = new THREE.Vector3();
  const sky = {
    uniforms, sun, hemi, time: null, env: null, grade,
    nearOnly: [], // things that throw a shadow only in the sharp range near the camera, such as the player's car
    set(key) {
      const t = TIMES[key], a = (t.round * Math.PI) / 180, e = (t.high * Math.PI) / 180;
      sky.time = t; sky.key = key; light.night.value = t.night;
      uniforms.sunDir.value.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
      setAir(key, t); uniforms.cityGlow.value.setRGB(...(t.city ?? [0, 0, 0])); uniforms.moon.value = key === 'night' ? 1 : 0; starU.starry.value = smooth(0.3, 1, t.night); stars.visible = t.night > 0.3;
      apply(); paintAll(); bake(); wait = 0;
      return t;
    },
    // The middle of the shadows when there is only one range. Two ranges follow the camera by themselves.
    follow(x, y, z) { place(sun, NEAR, spot.set(x, y, z)); paintSome(); renderer.getDrawingBufferSize(size); starU.size.value = Math.max(1, size.y / 900); },
    // rain from 0 to 1. now skips the slow change.
    roof(on) { rainU.roof.value = on ? 1 : 0; }, // keeps the rain out of a car we sit in
    setWeather(rain, now = false) {
      target = Math.min(1, Math.max(0, rain));
      if (now) { light.rainfall.value = light.wetness.value = target; apply(); paintAll(); bake(); }
    },
    update(dt, camera) {
      stars.visible = sky.time.night > 0.3 && uniforms.skyRain.value < 0.6; // no stars through rain clouds
      const r = light.rainfall, w = light.wetness, near = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
      r.value = near(r.value, target, dt / 6); w.value = near(w.value, target, dt / (w.value < target ? 14 : 45));
      if (r.value !== applied) apply();
      if (Math.abs(r.value - bakedRain) > (r.value === target ? 0.001 : 0.5)) bake();
      if (!drops.instanceCount) { wasEye.copy(camera.position); return; }
      step.copy(camera.position).sub(wasEye).divideScalar(Math.max(dt, 0.004)); wasEye.copy(camera.position);
      if (step.lengthSq() < 14400) rainU.moves.value.lerp(step, 1 - Math.exp(-10 * dt));
      rainU.fall.value += 9.5 * dt; rainU.eye.value.copy(camera.position);
      camera.getWorldDirection(face); rainU.middle.value.copy(camera.position).addScaledVector(face, 10);
      rainU.pixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, size.y);
    },
    // The player's lamps. x, y, z is the car on the ground, h its heading, pitch is nose up, on is 0 to 1.
    headlights(x, y, z, h, pitch, on) {
      const dx = -Math.sin(h), dz = -Math.cos(h), cp = Math.cos(pitch), sp = Math.sin(pitch);
      light.headOn.value = +on; light.headDir.value.set(dx * cp, sp, dz * cp); light.headAt.value.set(x + dx * 1.95 * cp, y + 0.66 + 1.95 * sp, z + dz * 1.95 * cp);
    },
    setQuality(q) { Object.assign(quality, { shadowSize: q.shadowSize, shadowRanges: q.shadowRanges, rain: q.rain }); shadows(); if (sky.time) apply(); },
  };
  const size = new THREE.Vector2(1, 1);
  shadows();
  return sky;
}
