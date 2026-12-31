// Tyre smoke, dust, spray, sparks, leaves and exhaust pops. The graphics card works out where everything is from the
// moment and speed of its start, so JavaScript only writes down new ones and nothing is made anew each frame.
// Clouds (smoke, dust, spray, exhaust) live in their own scene. post.js draws them small, after the main scene,
// because then they can read the depth and fade out softly where they touch the ground, a wall or a car.
// Bright and hard things (sparks, leaves, flames) are one mesh in the main scene.
import * as THREE from './vendor/three.min.js';
import { HEAD_BEAM, CITY_LIGHT, light as shared } from './light.js';

const WORDS = 12; // numbers for each particle: place and birth, speed and life, kind, chance, size, ground
// drag: how quickly the air stops it. pull: metres a second per second upwards. grow: how many sizes it gains.
// loose: random speed sideways and up. life and size: least and most.
const CLOUDS = {
  smoke: { id: 0, tone: [0.9, 0.89, 0.88], thick: 0.08, drag: 1.7, pull: 0.55, grow: 2.6, loose: [0.8, 0.45], life: [0.8, 1.7], size: [0.17, 0.32] },
  dust: { id: 1, tone: [0.6, 0.47, 0.31], thick: 0.46, drag: 1.7, pull: -0.25, grow: 3.2, loose: [1.5, 0.7], life: [0.9, 1.9], size: [0.35, 0.6] },
  spray: { id: 2, tone: [0.85, 0.92, 1], thick: 0.13, drag: 1.7, pull: -4.4, grow: 2.7, loose: [0.7, 0.9], life: [0.35, 0.75], size: [0.14, 0.28] },
  exhaust: { id: 3, tone: [0.5, 0.5, 0.53], thick: 0.26, drag: 2.4, pull: 0.5, grow: 3, loose: [0.4, 0.2], life: [0.35, 0.7], size: [0.1, 0.16] },
};
const BITS = {
  spark: { id: 0, drag: 0.35, pull: -11, loose: [6, 2.5], life: [0.35, 0.9], size: [0.009, 0.016] },
  leaf: { id: 1, drag: 1.3, pull: -2.2, loose: [2.4, 1.6], life: [1.3, 2.6], size: [0.035, 0.07] },
  flame: { id: 2, drag: 0, pull: 0, loose: [0.2, 0.1], life: [0.06, 0.12], size: [0.12, 0.24] },
};
const list = (kinds, f) => Object.values(kinds).sort((a, b) => a.id - b.id).map(f);
// The place of a particle after t seconds, with drag and pull solved exactly
const MOVE = `attribute vec4 birth, flight, kind; uniform float now;
vec3 fly( vec3 v, vec3 pull, float drag, float t ) { if ( drag < 0.01 ) return v * t + 0.5 * pull * t * t; float s = ( 1.0 - exp( - drag * t ) ) / drag; return v * s + pull * ( t - s ) / drag; }`;

// A ring of particles in one buffer. It is filled backwards: the newest, close to the car, is drawn before the older ones behind it.
function ring(most, material) {
  const g = new THREE.InstancedBufferGeometry(), data = new Float32Array(most * WORDS), buffer = new THREE.InstancedInterleavedBuffer(data, WORDS, 1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  ['birth', 'flight', 'kind'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.visible = false; g.instanceCount = most;
  const parts = [{ start: 0, count: 0 }, { start: 0, count: 0 }]; let head = 0, limit = most, fresh = 0;
  buffer.onUpload(() => { fresh = 0; });
  return {
    mesh, until: 0, get limit() { return limit; },
    resize(n) { limit = Math.min(most, n); g.instanceCount = limit; head = 0; data.fill(0); fresh = limit; this.until = 0; },
    // Room for one more: returns where its numbers go
    next() { head = head ? head - 1 : limit - 1; if (fresh < limit) fresh++; return head * WORDS; }, data,
    send(now) {
      mesh.visible = now < this.until;
      if (!fresh || !mesh.visible) return;
      const r = buffer.updateRanges, a = Math.min(fresh, limit - head); r.length = 0; // the two parts are used again and again
      parts[0].start = head * WORDS; parts[0].count = a * WORDS; r.push(parts[0]);
      if (fresh > a) { parts[1].start = 0; parts[1].count = (fresh - a) * WORDS; r.push(parts[1]); }
      buffer.needsUpdate = true;
    },
  };
}
// Lumps for the clouds, made once: soft noise that repeats, 64 by 64
function lumps() {
  const N = 64, out = new Uint8Array(N * N * 4), grid = (n, seed) => { let s = seed; return Float32Array.from({ length: n * n }, () => (s = (s * 16807) % 2147483647) / 2147483647); };
  const layers = [[4, 0.42], [8, 0.33], [16, 0.25]].map(([n, k], i) => [n, k, grid(n, 71 + i * 13)]);
  const at = (x, y) => layers.reduce((sum, [n, k, g]) => {
    const u = (((x + N) % N) / N) * n, v = (((y + N) % N) / N) * n, i = Math.floor(u), j = Math.floor(v), e = (t) => t * t * (3 - 2 * t), a = e(u - i), b = e(v - j), q = (p, r) => g[(r % n) * n + (p % n)];
    return sum + k * ((q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b);
  }, 0);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 4; out[k] = at(x, y) * 255; out[k + 1] = 128 + (at(x + 1, y) - at(x - 1, y)) * 500; out[k + 2] = 128 + (at(x, y + 1) - at(x, y - 1)) * 500; out[k + 3] = 255; }
  const t = new THREE.DataTexture(out, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// light: from light.js. sky: what createSky returns, for the colour of the light. world: for the ground under sparks and for leaves.
export function createParticles(scene, { light = shared, quality = null, sky = null, world = null, rand = Math.random } = {}) {
  const now = { value: 0 }, sunLight = { value: new THREE.Color(0.8, 0.75, 0.7) }, skyLight = { value: new THREE.Color(0.4, 0.45, 0.55) }, lowLight = { value: new THREE.Color(0.2, 0.2, 0.18) };
  const u = {
    now, sunLight, skyLight, lowLight, headOn: light.headOn, headAt: light.headAt, headDir: light.headDir, night: light.night, cityLamps: light.cityLamps, citySpan: light.citySpan, tailOn: { value: 0 }, deep: { value: null }, px: { value: new THREE.Vector2() }, nearFar: { value: new THREE.Vector2(0.4, 5000) }, noise: { value: lumps() },
    sunView: { value: new THREE.Vector3(0, 1, 0) }, upView: { value: new THREE.Vector3(0, 1, 0) }, tone: { value: list(CLOUDS, (k) => new THREE.Vector4(...k.tone, k.thick)) }, ways: { value: list(CLOUDS, (k) => new THREE.Vector3(k.drag, k.pull, k.grow)) },
  };
  const soft = ring(384, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `${MOVE} uniform float headOn, tailOn, night; uniform vec3 headAt, headDir; uniform vec4 tone[ 4 ]; uniform vec3 ways[ 4 ];
      varying vec2 vAt, vRoll; varying vec4 vPuff, vTone; varying vec3 vLamp; ${HEAD_BEAM} ${CITY_LIGHT}
      void main() {
        float t = now - birth.w, k = t / max( flight.w, 0.001 ); int id = int( kind.x + 0.5 );
        if ( k < 0.0 || k >= 1.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        vec3 way = ways[ id ], p = birth.xyz + fly( flight.xyz, vec3( 0.0, way.y, 0.0 ), way.x, t ); float size = kind.z * ( 1.0 + way.z * ( 1.0 - exp( - 2.6 * k ) ) );
        p.y = max( p.y, kind.w + size * 0.12 );
        vec4 eye = viewMatrix * vec4( p, 1.0 ); float z = - eye.z;
        float fade = ( 1.0 - k ) * ( 1.0 - k * 0.35 ) * min( 1.0, 0.15 + t * 4.5 ) * smoothstep( 0.5, 1.6 + size * 1.1, z ); // thin right in front of the lens
        if ( fade < 0.01 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        float turn = kind.y * 6.2832 + ( kind.y - 0.5 ) * 5.0 * ( 1.0 - exp( - 1.4 * t ) ); // rolls, and slows down
        vAt = position.xy; vRoll = vec2( cos( turn ), sin( turn ) ); vPuff = vec4( z, size, kind.y, t ); vTone = vec4( tone[ id ].rgb, tone[ id ].a * fade );
        vec3 back = p - headAt + headDir * 4.4; float l = dot( back, back );
        vLamp = headBeam( p ) * 0.4 + cityLight( p ) * 0.32 + vec3( 1.0, 0.07, 0.03 ) * tailOn / ( 1.0 + l * 0.55 );
        // Torn out along its way: the quicker it flies, the longer it is, also away from the eye
        vec3 run = mat3( viewMatrix ) * flight.xyz; run *= min( 1.3, 0.16 * length( run ) ) / max( length( run ), 0.01 ); float lie = dot( position.xy, normalize( run.xy + vec2( 1e-4, 0.0 ) ) );
        eye.xy += position.xy * size; eye.xyz += run * lie * size; eye.z = min( eye.z, - 0.45 ); gl_Position = projectionMatrix * eye; }`,
    fragmentShader: `uniform sampler2D deep, noise; uniform vec2 nearFar, px; uniform vec3 sunLight, skyLight, lowLight, sunView, upView; varying vec2 vAt, vRoll; varying vec4 vPuff, vTone; varying vec3 vLamp;
      void main() {
        float r = dot( vAt, vAt ); if ( r > 1.0 ) discard;
        float ball = sqrt( 1.0 - r ), z = textureLod( deep, gl_FragCoord.xy * px, 0.0 ).r; z = nearFar.x * nearFar.y / ( nearFar.y - ( nearFar.y - nearFar.x ) * z );
        float room = ( z - vPuff.x + ball * vPuff.y * 0.55 ) / ( vPuff.y * 0.75 ); if ( room <= 0.0 ) discard; // soft where something solid is close behind
        vec2 p = vec2( vRoll.x * vAt.x + vRoll.y * vAt.y, vRoll.x * vAt.y - vRoll.y * vAt.x );
        vec3 n = texture2D( noise, p * 0.42 + vPuff.z * 7.0 ).rgb, m = texture2D( noise, p * 0.7 - vPuff.z * 3.0 + vec2( vPuff.w * 0.09, 0.0 ) ).rgb;
        float lump = clamp( ( n.r * 0.6 + m.r * 0.4 - 0.5 ) * 2.4 + 0.5, 0.0, 1.0 ), a = smoothstep( 0.0, 0.7, ball * 1.12 - ( 1.0 - lump ) * ( 0.62 + min( vPuff.w, 2.0 ) * 0.12 ) ) * vTone.a * min( room, 1.0 ); if ( a < 0.004 ) discard;
        vec2 g = ( n.gb + m.gb - 1.0 ) * 1.3; g = vec2( vRoll.x * g.x - vRoll.y * g.y, vRoll.x * g.y + vRoll.y * g.x );
        vec3 normal_ = normalize( vec3( vAt - g, ball + 0.25 ) ); float up = dot( normal_, upView ) * 0.5 + 0.5, sun = dot( normal_, sunView ) * 0.5 + 0.5;
        vec3 c = vTone.rgb * ( mix( lowLight, skyLight, up ) * ( 0.7 + 0.45 * lump ) + sunLight * sun * sun * ( 0.45 + 0.75 * lump ) + vLamp );
        gl_FragColor = vec4( c * a, a ); }`,
  }));
  const hard = ring(256, new THREE.ShaderMaterial({
    uniforms: { now, sunLight, skyLight, pixel: { value: 0.0015 }, ways: { value: list(BITS, (k) => new THREE.Vector2(k.drag, k.pull)) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `${MOVE} uniform float pixel; uniform vec2 ways[ 3 ]; uniform vec3 sunLight, skyLight; varying vec2 vAt; varying vec4 vTint; varying float vKind;
      void main() {
        float t = now - birth.w, k = t / max( flight.w, 0.001 ), seed = kind.y; int id = int( kind.x + 0.5 ); vAt = position.xy; vKind = kind.x;
        if ( k < 0.0 || k >= 1.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
        vec2 way = ways[ id ]; vec3 pull = vec3( 0.0, way.y, 0.0 ), p = birth.xyz + fly( flight.xyz, pull, way.x, t ); float size = kind.z;
        if ( id == 0 ) { // a spark: a line along its way, which jumps once when it meets the road
          vec3 v = flight.xyz * exp( - way.x * t ); v.y += way.y * t; float high = birth.y - kind.w, hit = ( flight.y + sqrt( max( 0.0, flight.y * flight.y - 2.0 * way.y * high ) ) ) / - way.y;
          if ( t > hit ) { float up = 0.42 * - ( flight.y + way.y * hit ), s = t - hit; p.y = kind.w + max( 0.0, up * s + 0.5 * way.y * s * s ); v.y = up + way.y * s; }
          vec4 eye = viewMatrix * vec4( p, 1.0 ); vec3 run = mat3( viewMatrix ) * v; float w = max( size, - eye.z * pixel * 0.7 ), cool = 1.0 - k;
          vec2 flat_ = run.xy / max( length( run.xy ), 0.01 ); eye.xyz += run * 0.011 * position.y; eye.xy += vec2( flat_.y, - flat_.x ) * w * position.x;
          vTint = vec4( mix( vec3( 1.6, 0.25, 0.03 ), vec3( 11.0, 6.5, 2.4 ), cool * cool ) * min( 1.0, cool * 3.0 ) * size / w, 0.0 ); gl_Position = projectionMatrix * eye;
        } else if ( id == 1 ) { // a leaf: tumbles and sways
          float a = seed * 40.0 + t * ( 5.0 + 9.0 * seed ), b = seed * 91.0 + t * 4.0; p += vec3( sin( b ), 0.35 * sin( b * 1.7 ), cos( b * 0.8 ) ) * 0.3 * min( t, 1.0 ); p.y = max( p.y, kind.w + 0.03 );
          vec3 side = vec3( cos( a ), 0.0, sin( a ) ), over = vec3( - sin( a ) * sin( b ), cos( b ), cos( a ) * sin( b ) ); p += ( side * position.x * 0.62 + over * position.y ) * size;
          vec3 tone = mix( vec3( 0.13, 0.17, 0.035 ), vec3( 0.3, 0.13, 0.03 ), fract( seed * 7.3 ) ); vTint = vec4( tone * ( skyLight + sunLight * ( 0.3 + 0.7 * abs( cross( side, over ).y ) ) ), min( 1.0, ( 1.0 - k ) * 5.0 ) ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
        } else { vec4 eye = viewMatrix * vec4( p, 1.0 ); eye.xy += position.xy * size * ( 0.7 + 0.8 * k ); vTint = vec4( mix( vec3( 7.0, 4.2, 2.6 ), vec3( 5.0, 1.3, 0.2 ), k ) * ( 1.0 - k ), 0.0 ); gl_Position = projectionMatrix * eye; }
      }`,
    fragmentShader: `varying vec2 vAt; varying vec4 vTint; varying float vKind; void main() {
      float a; if ( vKind < 0.5 ) a = ( 1.0 - vAt.x * vAt.x ) * ( 1.0 - vAt.y * vAt.y ); else if ( vKind < 1.5 ) { a = step( abs( vAt.x ), 1.0 - vAt.y * vAt.y ) ; a *= vTint.a; } else { a = max( 0.0, 1.0 - dot( vAt, vAt ) ); a *= a; }
      if ( a < 0.01 ) discard; gl_FragColor = vec4( vTint.rgb * a, vKind > 0.5 && vKind < 1.5 ? a : 0.0 ); }`,
  }));
  hard.mesh.renderOrder = 9; scene.add(hard.mesh);
  const clouds = new THREE.Scene(); clouds.matrixWorldAutoUpdate = false; clouds.add(soft.mesh);
  const between = (r) => r[0] + rand() * (r[1] - r[0]), some = () => rand() - 0.5;

  // age: seconds since this one really started, so a quick car leaves an even trail at every frame rate
  function one(store, spec, x, y, z, vx, vy, vz, ground, age, scale) {
    const i = store.next(), d = store.data, life = between(spec.life); d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = now.value - age;
    d[i + 4] = vx + some() * 2 * spec.loose[0]; d[i + 5] = vy + rand() * spec.loose[1]; d[i + 6] = vz + some() * 2 * spec.loose[0]; d[i + 7] = life;
    d[i + 8] = spec.id; d[i + 9] = rand(); d[i + 10] = between(spec.size) * scale; d[i + 11] = ground;
    if (now.value + life > store.until) store.until = now.value + life;
  }
  // side and long: metres from the middle of the car, to the right and forward
  function at(sim, store, spec, side, long, up, share, push, scale, age) {
    const fx = -Math.sin(sim.h), fz = -Math.cos(sim.h);
    one(store, spec, sim.x + fx * long - fz * side - sim.vx * age, sim.y + up, sim.z + fz * long + fx * side - sim.vz * age, sim.vx * share - fx * push, 0.25, sim.vz * share - fz * push, sim.y, age, scale);
  }
  const due = { since: 0.1, puffs: 0.1, dusty: 0.1, drops: 0.1, leaves: 0.1, mist: 0.1, gassed: 0.1, looked: -0.1, tail: 0.1 }; let shifting = false, green = false;
  const api = {
    clouds, get cloudy() { return soft.mesh.visible; }, uniforms: u,
    // n particles of a kind from one place. The random spread belongs to the kind.
    emit(kind, x, y, z, vx = 0, vy = 0, vz = 0, n = 1, scale = 1) {
      const spec = CLOUDS[kind] ?? BITS[kind]; if (!spec) return;
      const store = CLOUDS[kind] ? soft : hard, ground = world ? world.ground(x, z, y) : y - 0.3;
      for (let i = 0; i < n; i++) one(store, spec, x, y, z, vx, vy, vz, ground, 0, scale);
    },
    setQuality(q) { const k = q.detail ?? 0.75; soft.resize(k < 1 ? Math.round(60 + 160 * k) : 360); hard.resize(Math.round(96 + 160 * k)); },
    // Everything the driving itself throws up: call it once a step with the sim
    trail(sim, dt) {
      const wet = light.wetness.value, fx = -Math.sin(sim.h), fz = -Math.cos(sim.h), v = sim.speed, down = !sim.air && !(sim.wet > 0), w = sim.wheels;
      due.tail = sim.brake > 0 || sim.hand ? 1 : 0.3;
      const start = sim.gas > 0.5 && sim.ahead < 9 && sim.ahead > 0.2 ? 0.7 : 0, lock = (sim.hand || sim.brake > 0.5) && v > 8 ? 0.3 : 0, turning = Math.abs(sim.pivot || 0), k = down ? Math.max(sim.slip, start, lock, turning * 0.45) : 0, axle = () => (turning && rand() < 0.5 ? 1.3 : -1.35);
      if (sim.onRoad) due.puffs += dt * (k > 0.1 ? k * 95 * (1 - 0.75 * wet) : 0); else if (down) due.dusty += dt * Math.min(46, Math.max(v, turning * 14) * 1.9);
      while (due.puffs > 1) { due.puffs--; at(sim, soft, CLOUDS.smoke, rand() < 0.5 ? -0.8 : 0.8, axle(), 0.22, 0.42, 1.2, 0.8 + 0.45 * k, rand() * dt); }
      while (due.dusty > 1) { due.dusty--; const g = w?.[2].surface === 'grass' && rand() < 0.35; at(sim, soft, CLOUDS.dust, rand() < 0.5 ? -0.8 : 0.8, axle(), 0.2, 0.4, 1, (g ? 0.6 : 0.8) + v * 0.012, rand() * dt); }
      if (wet > 0.12 && down && sim.onRoad && v > 7) due.drops += dt * wet * Math.min(80, (v - 5) * 2.1);
      while (due.drops > 1) { due.drops--; at(sim, soft, CLOUDS.spray, (rand() < 0.5 ? -0.82 : 0.82) + some() * 0.3, rand() < 0.75 ? -1.5 : 1.2, 0.18, 0.55, 0, 0.8 + v * 0.014, rand() * dt); }
      if (wet > 0.12) { // the cars around throw up water too
        due.mist += dt * wet * 18;
        while (due.mist > 1) { due.mist--; const c = sim.cars[Math.floor(rand() * sim.cars.length)]; if (!c || !(c.v > 8) || rand() > 0.12 * sim.cars.length || Math.abs(c.x - sim.x) + Math.abs(c.z - sim.z) > 90) continue;
          const cx = -Math.sin(c.h), cz = -Math.cos(c.h), s = some() * 1.7, b = c.l / 2; one(soft, CLOUDS.spray, c.x - cx * b - cz * s, c.y + 0.25, c.z - cz * b + cx * s, cx * c.v * 0.55, 0.5, cz * c.v * 0.55, c.y, rand() * dt, 1); }
      }
      if (world && (due.looked -= dt) < 0) { due.looked = 0.5; const r = world.road(sim.x, sim.z, 1, sim.y); green = !r || r.edge.kind === 'country'; }
      if (green && down && v > 14 && wet < 0.6) due.leaves += dt * Math.min(16, (v - 10) * (sim.onRoad ? 0.16 : 0.42));
      while (due.leaves > 1) { due.leaves--; at(sim, hard, BITS.leaf, some() * 2.4, -2.2, 0.1 + rand() * 0.5, 0.45, 0, 1, rand() * dt); }
      // Exhaust pops: a gear change under full gas, or letting go at high revs
      due.since += dt; due.gassed += ((sim.gas || 0) - due.gassed) * (1 - Math.exp(-5 * dt)); const change = sim.shift > 0, lift = due.gassed > 0.6 && !sim.gas && sim.rpm > 5200;
      if (((change && !shifting && due.gassed > 0.6 && sim.gear > 1) || lift) && due.since > 0.35 && v > 6) {
        due.since = 0; const back = -(sim.car.length / 2 + 0.05);
        for (const side of [-0.45, 0.45]) { for (let i = 0; i < 3; i++) at(sim, hard, BITS.flame, side, back - i * 0.09, 0.34, 1, 0, 1 - i * 0.2, 0); at(sim, soft, CLOUDS.exhaust, side, back - 0.1, 0.34, 0.8, 1, 1, 0); }
      }
      shifting = change;
    },
    update(dt, camera) {
      now.value += dt;
      if (sky?.sun) { // the same light that falls on the road
        sunLight.value.copy(sky.sun.color).multiplyScalar(sky.sun.intensity * 0.3); skyLight.value.copy(sky.hemi.color).multiplyScalar(sky.hemi.intensity * (0.36 - 0.2 * light.night.value)); lowLight.value.copy(sky.hemi.groundColor).multiplyScalar(sky.hemi.intensity * 0.3).lerp(skyLight.value, 0.25);
      }
      u.tailOn.value = light.headOn.value * due.tail * (0.04 + 0.12 * light.night.value);
      soft.send(now.value); hard.send(now.value);
      if (camera) hard.mesh.material.uniforms.pixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / 900;
    },
    // Called by post.js just before the clouds are drawn
    look(deep, camera, target) {
      u.px.value.set(1 / target.width, 1 / target.height); u.deep.value = deep; u.nearFar.value.set(camera.near, camera.far); u.upView.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
      if (sky?.uniforms) u.sunView.value.copy(sky.uniforms.sunDir.value).transformDirection(camera.matrixWorldInverse);
    },
  };
  api.setQuality(quality?.detail ? quality : { detail: 0.75 });
  return api;
}
