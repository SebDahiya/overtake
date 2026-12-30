// The view from the driver's seat. The car models have no inside, so one is made here: dashboard, dials with moving
// needles, a steering wheel that turns, doors, roof, a mirror with a picture of what is behind, and the bonnet in the colour of the car.
// Everything is placed around the eyes of the driver, which are at 0, 0, 0. Front points to negative z.
import * as THREE from './vendor/three.min.js';
import { TIMES } from './sky.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), SWEEP = 4.1; // how far a needle turns, radians
const DARK = '#3b3c41', SOFT = '#46484e', CLOTH = '#7b7c80', HIDE = '#6b4430', TRIM = '#747982', BLACK = '#08090a', THREAD = '#b99c7c';
const PLASTIC = 0, LEATHER = 1, METAL = 2, GLOSS = 3, FABRIC = 4;
export const MIRROR_CARS = 6;

/* ---------- Soft shapes: everything has rounded edges, and is a little darker in corners and below ---------- */
class Shape {
  pos = []; nor = []; col = []; kind = []; ix = [];
  add(g, colour, kind = PLASTIC, m = null, shade = null) {
    const p = g.attributes.position, n = g.attributes.normal, from = this.pos.length / 3, c = new THREE.Color(colour), v = V(0, 0, 0), w = V(0, 0, 0), turn = m && new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); w.fromBufferAttribute(n, i); if (m) { v.applyMatrix4(m); w.applyMatrix3(turn).normalize(); }
      const k = (0.72 + 0.28 * w.y) * (shade ? shade(v, i) : 1); this.pos.push(v.x, v.y, v.z); this.nor.push(w.x, w.y, w.z); this.col.push(c.r * k, c.g * k, c.b * k); this.kind.push(kind);
    }
    if (g.index) for (const i of g.index.array) this.ix.push(from + i); else for (let i = 0; i < p.count; i++) this.ix.push(from + i);
    return this;
  }
  // A surface from a function of u and v, both 0 to 1. colour and kind may depend on v.
  skin(nu, nv, at, colour, kind = PLASTIC, shade = null) {
    const g = new THREE.BufferGeometry(), p = [], ix = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = at(i / nu, j / nv); p.push(q.x, q.y, q.z); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
    return this.add(g, colour, kind, null, shade && ((v, i) => shade((i % (nu + 1)) / nu, Math.floor(i / (nu + 1)) / nv)));
  }
  // A box with round edges
  pad(x, y, z, w, h, d, r, colour, kind = PLASTIC, rx = 0, ry = 0, rz = 0) {
    r = Math.min(r, w / 2, h / 2, d / 2); const n = r > 0.004 ? 7 : 1, g = new THREE.BoxGeometry(w, h, d, n, n, n), p = g.attributes.position, m = g.attributes.normal, a = V(0, 0, 0), b = V(0, 0, 0);
    if (n > 1) for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i); const near = (v, half) => { const k = Math.abs(v) / half, t = Math.sign(v); return t * (k > 0.99 ? half : k > 0.7 ? half - r * 0.3 : k > 0.4 ? half - r : (half - r) * k * 2); }; // most points sit in the round edges
      a.set(near(a.x, w / 2), near(a.y, h / 2), near(a.z, d / 2)); b.set(THREE.MathUtils.clamp(a.x, r - w / 2, w / 2 - r), THREE.MathUtils.clamp(a.y, r - h / 2, h / 2 - r), THREE.MathUtils.clamp(a.z, r - d / 2, d / 2 - r));
      a.sub(b); if (a.lengthSq() < 1e-12) a.fromBufferAttribute(m, i); a.normalize(); m.setXYZ(i, a.x, a.y, a.z); b.addScaledVector(a, r); p.setXYZ(i, b.x, b.y, b.z);
    }
    return this.add(g, colour, kind, new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1)));
  }
  tube(points, r, colour, kind = PLASTIC, closed = false) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), points.length * 6, r, 12, closed), colour, kind); }
  ring(x, y, z, r, thick, colour, kind = METAL, rx = 0) { return this.add(new THREE.TorusGeometry(r, thick, 10, 40), colour, kind, new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z)); }
  // Short threads along a line: at(t) gives a place, t from 0 to 1
  seam(at, long, every = 0.0115) { const n = Math.round(long / every); for (let i = 0; i < n; i++) { const a = at((i + 0.2) / n), b = at((i + 0.8) / n), way = b.clone().sub(a), g = new THREE.BoxGeometry(way.length(), 0.0021, 0.0021); this.add(g, THREAD, FABRIC, new THREE.Matrix4().compose(a.lerp(b, 0.5), new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), way.normalize()), V(1, 1, 1))); } return this; }
  build() { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['kind', this.kind, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(this.ix); return g; }
}

/* ---------- One material for the whole inside: grain of leather, cloth, metal and the glow of the dials ---------- */
function inside(light) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.night = light.night;
    s.vertexShader = 'attribute float kind; varying float vKind; varying vec3 vIn;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = kind; vIn = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform float night; varying float vKind; varying vec3 vIn;
      float h3( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
      float n3( vec3 p ) { vec3 i = floor( p ), f = p - i; f = f * f * ( 3.0 - 2.0 * f ); vec2 e = vec2( 0.0, 1.0 );
        return mix( mix( mix( h3( i ), h3( i + e.yxx ), f.x ), mix( h3( i + e.xyx ), h3( i + e.yyx ), f.x ), f.y ), mix( mix( h3( i + e.xxy ), h3( i + e.yxy ), f.x ), mix( h3( i + e.xyy ), h3( i + 1.0 ), f.x ), f.y ), f.z ); }
      bool isKind( float k ) { return abs( vKind - k ) < 0.5; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float grain = 0.0, fine = 1.0 - smoothstep( 0.2, 0.7, length( fwidth( vIn ) ) * 330.0 );
        if ( isKind( 1.0 ) && fine > 0.0 ) { float a = abs( n3( vIn * 330.0 ) - 0.5 ); grain = fine * smoothstep( 0.0, 0.16, a ); diffuseColor.rgb *= 1.0 - 0.22 * fine + 0.26 * grain; }

        if ( isKind( 4.0 ) ) diffuseColor.rgb *= 0.94 + 0.12 * n3( vIn * 190.0 );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = isKind( 1.0 ) ? 0.62 - 0.12 * grain : isKind( 2.0 ) ? 0.32 : isKind( 3.0 ) ? 0.16 : isKind( 4.0 ) ? 1.0 : 0.82;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 lamp = vIn - vec3( 0.0, - 0.2, - 0.72 ); totalEmissiveRadiance += diffuseColor.rgb * night * ( vec3( 1.0, 0.62, 0.45 ) * 0.42 * exp( - dot( lamp, lamp ) * 9.0 ) + 0.03 );`);
  };
  return m;
}

/* ---------- The mirror: sky, skyline, road and the real cars behind, painted in one small rectangle ---------- */
function mirrorGlass(light) {
  const uniforms = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, night: light.night, gone: { value: 0 }, bend: { value: 0 }, onRoad: { value: 1 }, sun: { value: 1 }, cars: { value: Array.from({ length: MIRROR_CARS }, () => new THREE.Vector4(0, -1, 1, 0)) } };
  return new THREE.ShaderMaterial({ uniforms,
    vertexShader: 'varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `
      varying vec2 at; uniform vec3 top, low; uniform float night, gone, bend, onRoad, sun; uniform vec4 cars[ ${MIRROR_CARS} ];
      float h1( float n ) { return fract( sin( n * 91.7 ) * 4375.5 ); }
      float box( vec2 p, vec2 b, float soft ) { vec2 q = smoothstep( b + soft, b - soft, abs( p ) ); return q.x * q.y; }
      void main() {
        vec2 q = abs( at ) - vec2( 0.86, 0.5 ); q = max( q, 0.0 ) / vec2( 0.14, 0.5 ); float edge = dot( q, q ); if ( edge > 1.0 ) discard;
        vec2 d = vec2( at.x * 0.42, at.y * 0.105 - 0.022 ); // direction backwards: right is right, 0 is the horizon
        vec3 c = mix( low, top, smoothstep( 0.0, 0.2, d.y ) ), land = mix( vec3( 0.075, 0.105, 0.035 ), vec3( 0.12 ), 0.35 ) * sun;
        // Trees and houses along the horizon, with lit windows at night
        float x = d.x * 46.0 + 3.0, cell = floor( x ), tall = ( 0.008 + 0.034 * h1( cell ) * smoothstep( 0.02, 0.22, abs( d.x ) ) );
        float house = smoothstep( 0.002, - 0.002, d.y - tall ); vec3 wall = mix( low, land * ( 0.5 + 0.6 * h1( cell + 7.0 ) ), 0.72 );
        vec2 w = vec2( fract( x ) * 5.0, d.y * 260.0 ); wall += night * vec3( 1.0, 0.62, 0.28 ) * 0.16 * step( 0.8, h1( floor( w.x ) + 17.0 * floor( w.y ) + cell * 5.0 ) ) * step( 0.25, fract( w.x ) ) * step( 0.35, fract( w.y ) );
        c = mix( c, wall, house );
        if ( d.y < 0.0 ) {
          float far = 1.15 / max( - d.y, 0.0012 ), a = d.x * far - bend * far * far * 0.5, px = far * 0.004 + 0.02, step_ = far * far * 0.0012 + 0.1;
          vec3 ground = land * ( 0.85 + 0.3 * h1( floor( ( far - gone ) * 0.4 ) ) * smoothstep( 6.0, 1.0, step_ ) );
          float road = onRoad * smoothstep( px, - px, abs( a + 1.8 ) - 5.6 ); vec3 tar = vec3( 0.1, 0.1, 0.105 ) * sun + night * vec3( 0.05, 0.035, 0.02 );
          float line = max( smoothstep( 0.1 + px, 0.05, abs( a + 1.8 ) ) * mix( 0.45, step( 0.55, fract( ( far - gone ) / 9.0 ) ), smoothstep( 4.0, 1.0, step_ ) ), smoothstep( 0.1 + px, 0.05, abs( abs( a + 1.8 ) - 5.2 ) ) );
          c = mix( mix( ground, mix( tar, vec3( 0.55 ) * sun + 0.02, 0.75 * line ), road ), low, 1.0 - exp( - far / 420.0 ) );
        }
        if ( night > 0.3 ) for ( int i = 0; i < 4; i ++ ) { // street lamps
          float far = float( i ) * 34.0 + mod( gone, 34.0 ) + 8.0; vec2 p = ( d - vec2( bend * far * 0.5, 0.0 ) - vec2( 6.0, 6.0 ) / far ) * 260.0, o = ( d - vec2( bend * far * 0.5, 0.0 ) - vec2( - 9.6, 6.0 ) / far ) * 260.0;
          c += vec3( 1.0, 0.68, 0.36 ) * night * onRoad * ( exp( - dot( p, p ) * 0.5 ) + exp( - dot( o, o ) * 0.5 ) );
        }
        for ( int i = 0; i < ${MIRROR_CARS}; i ++ ) { // the farthest first. x: metres to the right, y: metres behind, z: height, w: colour, negative when it drives away
          vec4 k = cars[ i ]; if ( k.y < 0.0 ) continue;
          vec2 p = ( d - vec2( k.x, - 1.15 ) / k.y ) * k.y; float soft = 0.02 + k.y * 0.0022, wide = 0.5 + 0.27 * k.z, shade = abs( k.w );
          float body = box( p - vec2( 0.0, 0.52 ), vec2( wide, 0.34 ), soft ), cab = box( p - vec2( 0.0, 0.5 + k.z * 0.45 ), vec2( wide * ( 0.98 - 0.16 * p.y ), k.z * 0.45 ), soft ), glass = box( p - vec2( 0.0, k.z * 0.76 ), vec2( wide * 0.76, k.z * 0.14 ), soft );
          vec3 coat = mix( vec3( 0.5, 0.52, 0.55 ), shade < 0.55 ? vec3( 0.07, 0.09, 0.13 ) : shade < 0.8 ? vec3( 0.4, 0.05, 0.04 ) : vec3( 0.75 ), step( 0.3, shade ) ) * ( sun + 0.05 );
          c *= 1.0 - 0.6 * box( p - vec2( 0.0, 0.04 ), vec2( wide * 1.05, 0.12 ), soft * 2.0 );
          c = mix( c, coat * ( 0.7 + 0.35 * p.y ), max( body, cab ) ); c = mix( c, top * 0.6 + 0.01, glass );
          vec2 l = vec2( abs( p.x ) - wide * 0.74, p.y - 0.62 ); float spot = exp( - dot( l, l ) / ( 0.012 + soft * soft * 2.0 ) ), halo = exp( - dot( l, l ) / ( 0.12 + soft * soft * 9.0 ) );
          c += k.w > 0.0 ? vec3( 1.0, 0.94, 0.8 ) * ( spot * ( 0.35 * sun + 4.0 * night ) + halo * 0.7 * night ) : vec3( 1.0, 0.04, 0.02 ) * spot * ( 0.2 + 1.6 * night );
        }
        gl_FragColor = vec4( c * mix( 0.86, 0.35, smoothstep( 0.72, 1.0, edge ) ), 1.0 );
      }` });
}
// The nearest cars behind the player, the farthest of them first. Same x, y, z, w as in the picture above.
const found = [];
export function carsBehind(sim, into) {
  const s = Math.sin(sim.h), c = Math.cos(sim.h); let n = 0;
  for (let i = 0; i < sim.cars.length; i++) {
    const q = sim.cars[i], dx = q.x - sim.x, dz = q.z - sim.z, d = dx * s + dz * c, a = dx * c - dz * s;
    if (d < 4 || d > 160 || Math.abs(a) > d * 0.5 + 2 || Math.abs(q.y - sim.y) > 5) continue;
    let k = n < into.length ? n++ : into.length; while (k > 0 && found[k - 1].d > d) { if (k < into.length) { const f = found[k] ??= { d: 0, a: 0, q }, e = found[k - 1]; f.d = e.d; f.a = e.a; f.q = e.q; } k--; }
    if (k < into.length) { const f = found[k] ??= { d: 0, a: 0, q }; f.d = d; f.a = a; f.q = q; }
  }
  for (let i = 0; i < into.length; i++) {
    const f = i < n ? found[n - 1 - i] : null; if (!f) { into[i].set(0, -1, 1, 0); continue; }
    const same = Math.cos(f.q.h - sim.h) > 0; into[i].set(f.a, f.d, Math.min(3.1, f.q.tall ?? (f.q.l > 7 ? 3 : f.q.l < 2.5 ? 1.4 : 1.55)), (same ? 1 : -1) * (0.05 + (((f.q.id ?? 0) * 0.618) % 1) * 0.95));
  }
  for (let i = 0; i < n; i++) found[i].q = null; // a car that is gone must not stay in memory
  return n;
}

/* ---------- Dials ---------- */
export const turnOf = (value, most) => SWEEP / 2 - THREE.MathUtils.clamp(value / most, 0, 1) * SWEEP; // of a needle, radians
export const scaleOf = (top) => Math.ceil((top * 3.6 + 15) / 80) * 80; // the last number of the speed dial
// The face of a dial, painted once: numbers from 0 to most, red from the value hot
function face(most, step, hot, word) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.scale(2, 2);
  const back = g.createRadialGradient(128, 128, 20, 128, 128, 126); back.addColorStop(0, '#17191d'); back.addColorStop(0.75, '#0b0c0e'); back.addColorStop(1, '#030304');
  g.fillStyle = back; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.textAlign = 'center'; g.textBaseline = 'middle';
  if (hot < most) { g.strokeStyle = '#d92f1d'; g.lineWidth = 7; g.beginPath(); g.arc(128, 128, 119, -Math.PI / 2 - SWEEP / 2 + (hot / most) * SWEEP, -Math.PI / 2 + SWEEP / 2); g.stroke(); }
  for (let i = 0, n = Math.round(most / step) * 4; i <= n; i++) {
    const v = (i * step) / 4, a = -Math.PI / 2 - SWEEP / 2 + (v / most) * SWEEP, x = Math.cos(a), y = Math.sin(a), big = i % 4 === 0;
    g.strokeStyle = g.fillStyle = v >= hot ? '#ff5a43' : big ? '#ffffff' : '#a9b0b8'; g.lineWidth = big ? 5 : i % 2 ? 1.6 : 2.6;
    g.beginPath(); g.moveTo(128 + x * 121, 128 + y * 121); g.lineTo(128 + x * (big ? 102 : 111), 128 + y * (big ? 102 : 111)); g.stroke();
    if (big) { g.font = `700 ${most > 20 ? 27 : 36}px Saira, sans-serif`; g.fillText(String(v), 128 + x * 79, 128 + y * 79); }
  }
  g.fillStyle = '#c3c9d0'; g.font = '600 21px Saira, sans-serif'; g.fillText(word, 128, 194);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createCockpit(light) {
  const group = new THREE.Group(), stuff = inside(light), paint = new THREE.MeshStandardMaterial({ color: '#c00a05', roughness: 0.3, metalness: 0.2, side: THREE.DoubleSide });
  const part = (build, material = stuff, parent = group) => { const b = new Shape(); build(b); const m = new THREE.Mesh(b.build(), material); parent.add(m); return m; };
  const closed = new THREE.Group(), open = new THREE.Group(); group.add(closed, open); // a normal car, and a racing car without a roof
  const curve = (list) => new THREE.CatmullRomCurve3(list.map(([a, b]) => V(0, b, a)), false, 'centripetal');

  /* ---------- A normal car: the driver sits on the left ---------- */
  part((b) => {
    // The dashboard: one skin for each material, all following the same line from the windscreen to the knees
    const L = -0.62, R = 1.34, wide = R - L, ends = (x) => Math.abs((x - 0.36) / 0.98) ** 6, sweep = (list, colour, kind, nv, shade) => { const c = curve(list); return b.skin(36, nv, (u, v) => { const p = c.getPoint(v), x = L + wide * u; return V(x, p.y, p.z + 0.05 * ends(x)); }, colour, kind, shade); };
    sweep([[-1.5, -0.4], [-1.25, -0.315], [-1.0, -0.277], [-0.84, -0.272], [-0.755, -0.284], [-0.712, -0.312], [-0.704, -0.345], [-0.722, -0.374], [-0.748, -0.386]], DARK, LEATHER, 40, (u, v) => 1 - 0.55 * THREE.MathUtils.smoothstep(v, 0.86, 1) - 0.3 * THREE.MathUtils.smoothstep(v, 0.3, 0));
    sweep([[-0.748, -0.387], [-0.713, -0.396], [-0.707, -0.402], [-0.713, -0.408], [-0.74, -0.413]], TRIM, METAL, 8, (u, v) => 0.55 + 0.45 * Math.sin(v * Math.PI));
    sweep([[-0.74, -0.412], [-0.695, -0.42], [-0.67, -0.45], [-0.66, -0.505], [-0.672, -0.56], [-0.705, -0.605], [-0.77, -0.63], [-0.8, -0.72], [-0.8, -0.98]], HIDE, LEATHER, 34, (u, v) => (0.45 + 0.55 * THREE.MathUtils.smoothstep(v, 0, 0.14)) * (1 - 0.7 * THREE.MathUtils.smoothstep(v, 0.4, 0.7)));
    const line = (y, z) => (t) => { const x = L + 0.03 + (wide - 0.06) * t; return V(x, y, z + 0.05 * ends(x)); };
    b.seam(line(-0.298, -0.7225), wide); b.seam(line(-0.4335, -0.6765), wide);
    for (const [x, w] of [[-0.42, 0.17], [0.315, 0.13], [0.485, 0.13], [1.13, 0.17]]) { // vents: a dark opening with thin slats
      b.pad(x, -0.345, -0.7, w, 0.054, 0.03, 0.014, '#17181a', PLASTIC); b.pad(x, -0.345, -0.688, w - 0.016, 0.039, 0.01, 0.005, '#020203', FABRIC);
      for (const y of [-0.357, -0.345, -0.333]) b.pad(x, y, -0.6835, w - 0.02, 0.0028, 0.008, 0.001, '#26282c', PLASTIC, 0.35);
      b.pad(x, -0.345, -0.681, 0.007, 0.03, 0.006, 0.002, '#3c3f44', METAL);
    }
    b.pad(0.4, -0.238, -0.705, 0.27, 0.155, 0.016, 0.008, '#0b0c0e', GLOSS, -0.16, -0.12); // the screen in the middle, its picture is below
    for (const x of [0.31, 0.4, 0.49]) { b.add(new THREE.CylinderGeometry(0.0205, 0.0225, 0.026, 32), '#1a1b1e', PLASTIC, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, -0.485, -0.652)); b.ring(x, -0.485, -0.64, 0.0205, 0.0022, TRIM); b.pad(x, -0.474, -0.638, 0.003, 0.011, 0.003, 0, '#e9ecef', PLASTIC); }
    // Between the seats, with the lever
    b.pad(0.36, -0.7, -0.12, 0.27, 0.22, 1.2, 0.05, DARK, LEATHER); b.pad(0.36, -0.588, -0.4, 0.16, 0.012, 0.36, 0.006, '#0d0e10', GLOSS); b.pad(0.36, -0.57, -0.4, 0.075, 0.05, 0.09, 0.024, '#17181a', LEATHER); b.pad(0.36, -0.515, -0.41, 0.046, 0.08, 0.055, 0.022, DARK, LEATHER, -0.2); b.pad(0.36, -0.474, -0.418, 0.036, 0.006, 0.04, 0.003, TRIM, METAL, -0.2);
    for (const s of [-1, 1]) { // doors, turned round for the other side
      const at = (x) => 0.36 + s * (0.36 + x), c = curve([[0.7, -0.33], [0.665, -0.303], [0.62, -0.3], [0.59, -0.318], [0.583, -0.36], [0.59, -0.43], [0.585, -0.475], [0.54, -0.495], [0.522, -0.52], [0.535, -0.553], [0.575, -0.58], [0.585, -0.66], [0.585, -0.98]].map(([a, y]) => [a, y]));
      const door = (from, to, colour) => b.skin(26, 26, (u, v) => { const p = c.getPoint(from + (to - from) * v), z = -1.12 + 2.1 * u; return V(at(p.z - 0.02), p.y - 0.02 * Math.max(0, -z - 0.6), z); }, colour, LEATHER, (u, v) => { const k = from + (to - from) * v; return 1 - 0.45 * Math.exp(-(((k - 0.47) / 0.05) ** 2)) - 0.5 * THREE.MathUtils.smoothstep(k, 0.72, 1); });
      door(0, 0.36, DARK); door(0.36, 1, HIDE); b.seam((t) => V(at(0.566), -0.369 - 0.02 * Math.max(0, 0.45 - 1.5 * t), -1.05 + 1.5 * t), 1.5);
      b.pad(at(0.548), -0.428, -0.42, 0.014, 0.02, 0.13, 0.007, TRIM, METAL); b.pad(at(0.505), -0.49, -0.3, 0.05, 0.012, 0.2, 0.006, '#0d0e10', GLOSS);
      b.tube([V(at(0.62), -0.4, -1.24), V(at(0.585), -0.24, -0.98), V(at(0.53), -0.02, -0.73), V(at(0.475), 0.18, -0.5), V(at(0.43), 0.3, -0.28), V(at(0.41), 0.345, 0.1), V(at(0.41), 0.345, 0.8)], 0.034, CLOTH, FABRIC);
      b.tube([V(at(0.6), -0.35, 0.6), V(at(0.53), 0.05, 0.52), V(at(0.42), 0.36, 0.42)], 0.055, CLOTH, FABRIC);
      b.pad(0.36 + s * 0.37, 0.338, -0.3, 0.56, 0.02, 0.17, 0.01, '#55575b', FABRIC, -0.12); // sun visor
    }
    b.skin(20, 16, (u, v) => { const x = (u - 0.5) * 1.66, f = Math.max(0, 1 - v * 6); return V(0.36 + x, 0.385 - 0.05 * (x / 0.83) ** 4 - 0.035 * f * f, -0.42 + 0.02 * f + 1.4 * v); }, CLOTH, FABRIC, (u, v) => 1.5 - 0.5 * v);
    b.pad(0.3, 0.19, -0.505, 0.236, 0.071, 0.03, 0.015, '#0d0e10', PLASTIC, 0, -0.27); b.tube([V(0.305, 0.2, -0.52), V(0.32, 0.27, -0.5), V(0.33, 0.345, -0.42)], 0.009, '#0d0e10'); b.pad(0.33, 0.345, -0.41, 0.07, 0.03, 0.06, 0.014, '#17181a');
  }, stuff, closed);
  const glass = mirrorGlass(light), look = glass.uniforms, mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.222, 0.057), glass); mirror.position.set(0.2956, 0.19, -0.4888); mirror.rotation.y = -0.27; closed.add(mirror);

  /* ---------- A racing car: narrow, open, with a ring round the head ---------- */
  part((b) => {
    b.skin(28, 14, (u, v) => { const a = (u - 0.5) * 2, z = -0.56 - 0.5 * v; return V(a * (0.35 - 0.1 * v), -0.33 + 0.06 * v - 0.2 * Math.abs(a) ** 3 - 0.05 * Math.max(0, 1 - v * 7) ** 2, z); }, DARK, LEATHER);
    const ring = []; for (let i = -9; i <= 9; i++) { const a = (i / 9) * 1.5; ring.push(V(0.36 * Math.sin(a), 0.185 - 0.02 * Math.abs(i / 9), -0.68 * Math.cos(a) + 0.02)); }
    b.tube(ring, 0.024, '#1b1c1f', GLOSS); b.tube([V(0, 0.18, -0.66), V(0, 0, -0.76), V(0, -0.3, -0.92)], 0.012, '#1b1c1f', GLOSS);
    for (const s of [-1, 1]) { b.pad(s * 0.385, -0.45, 0, 0.13, 0.34, 1.4, 0.06, SOFT, LEATHER); b.seam((t) => V(s * 0.345, -0.284, -0.6 + 1.1 * t), 1.1); }
  }, stuff, open);

  /* ---------- Dials ---------- */
  const lit = [], needles = [], shine = new THREE.MeshBasicMaterial({ color: '#ff5a3c' }), capped = new THREE.MeshBasicMaterial({ color: '#0c0d0f' });
  part((b) => { // a rounded hood over the dials
    const rim = new THREE.CatmullRomCurve3([[-0.98, 0.004], [-0.86, 0.012], [-0.74, 0.012], [-0.712, 0.006], [-0.704, -0.004], [-0.712, -0.012], [-0.74, -0.015], [-0.84, -0.018]].map(([z, o]) => V(o, 0, z)), false, 'centripetal');
    const at = (a, o, z) => V(Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.8 * (0.212 + o), -0.312 + Math.sin(a) ** 0.62 * (0.176 + o) - (z < -0.86 ? (-0.86 - z) * 0.5 : 0), z);
    b.skin(48, 22, (u, v) => { const p = rim.getPoint(v); return at(Math.PI * u, p.x, p.z); }, DARK, LEATHER, (u, v) => 1 - 0.75 * THREE.MathUtils.smoothstep(v, 0.62, 0.95)); b.seam((t) => at(Math.PI * (0.03 + 0.94 * t), 0.0135, -0.735), 0.66);
    b.skin(48, 1, (u, v) => at(Math.PI * u, -0.012 - 0.19 * v, -0.826), BLACK, FABRIC); b.pad(0, -0.235, -0.829, 0.38, 0.14, 0.004, 0, BLACK, FABRIC); for (const x of [-0.082, 0.082]) b.ring(x, -0.245, -0.795, 0.0725, 0.0032, TRIM, METAL, -0.2);
  });
  for (const x of [-0.082, 0.082]) {
    const m = new THREE.MeshBasicMaterial({ transparent: true }), disc = new THREE.Mesh(new THREE.CircleGeometry(0.071, 48), m), n = new THREE.Group();
    disc.position.set(x, -0.245, -0.797); disc.rotation.x = -0.2; const stick = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.0028, -0.012, 0.004, 0.0028, -0.012, 0.004, 0.0009, 0.061, 0.004, -0.0028, -0.012, 0.004, 0.0009, 0.061, 0.004, -0.0009, 0.061, 0.004], 3)), shine), cap = new THREE.Mesh(new THREE.CircleGeometry(0.0115, 24).translate(0, 0, 0.005), capped);
    n.add(stick); disc.add(n, cap); group.add(disc); lit.push(m); needles.push(n);
  }
  lit[0].map = face(8, 1, 7, 'x1000');
  // The screen in the middle: speed and gear in figures. Painted again only when a figure changes.
  const paper = document.createElement('canvas'); paper.width = 256; paper.height = 144; const pen = paper.getContext('2d'), picture = new THREE.CanvasTexture(paper); picture.colorSpace = THREE.SRGBColorSpace; let shown = '';
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.1406), new THREE.MeshBasicMaterial({ map: picture })); screen.position.set(0.3989, -0.2367, -0.6962); screen.rotation.set(-0.16, -0.12, 0); closed.add(screen); lit.push(screen.material);
  const write = (speed, gear) => {
    const now = speed + '/' + gear; if (now === shown) return; shown = now;
    pen.fillStyle = '#07090c'; pen.fillRect(0, 0, 256, 144); pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.fillStyle = '#f4f6f8'; pen.font = '700 78px Saira, sans-serif'; pen.fillText(speed, 104, 66);
    pen.fillStyle = '#8f98a3'; pen.font = '600 20px Saira, sans-serif'; pen.fillText('km/h', 104, 118); pen.fillText('gear', 216, 118); pen.fillStyle = '#ff7a55'; pen.font = '700 54px Saira, sans-serif'; pen.fillText(gear, 216, 68); pen.fillStyle = '#23282f'; pen.fillRect(176, 26, 2, 98); picture.needsUpdate = true;
  };

  /* ---------- Steering wheel ---------- */
  const wheel = new THREE.Group(), hold = new THREE.Group(); hold.position.set(0, -0.386, -0.5); hold.rotation.x = -0.36; hold.add(wheel); group.add(hold);
  part((b) => {
    b.skin(72, 14, (u, v) => { // the rim is thicker where the hands hold it, and flatter below
      const a = u * 2 * Math.PI, w = -v * 2 * Math.PI, up = Math.sin(a), r = 0.0158 + 0.0034 * Math.exp(-(((Math.abs(Math.atan2(Math.abs(Math.cos(a)), up)) - 1.05) / 0.32) ** 2)), R = 0.178 * (1 - 0.055 * Math.max(0, -up) ** 6), k = R + Math.cos(w) * r;
      return V(Math.cos(a) * k, up * k, Math.sin(w) * r);
    }, '#1c1d20', LEATHER, (u, v) => 1 - 0.3 * Math.cos((v - 0.5) * 2 * Math.PI) ** 2);
    b.seam((t) => { const a = t * 2 * Math.PI, k = 0.178 * (1 - 0.055 * Math.max(0, -Math.sin(a)) ** 6) - 0.0145; return V(Math.cos(a) * k, Math.sin(a) * k, 0.0085); }, 1.02, 0.0105);
    b.pad(0, -0.004, 0.0, 0.135, 0.104, 0.046, 0.022, '#1d1e21', LEATHER); b.ring(0, 0, 0.0235, 0.0165, 0.0018, TRIM); b.pad(0, 0, 0.022, 0.02, 0.006, 0.004, 0.0018, TRIM, METAL);
    for (const s of [-1, 1]) { b.pad(s * 0.112, 0.002, -0.004, 0.12, 0.036, 0.016, 0.0078, '#5c6067', METAL, 0, 0, s * 0.06); b.pad(s * 0.094, 0.002, 0.006, 0.044, 0.024, 0.008, 0.004, '#0d0e10', GLOSS); b.pad(s * 0.028, -0.108, -0.004, 0.017, 0.12, 0.014, 0.0068, '#5c6067', METAL, 0, 0, s * 0.12); }

  }, stuff, wheel);

  /* ---------- Bonnet ---------- */
  const bonnet = part((b) => b.skin(30, 18, (u, v) => { const x = (u - 0.5) * 2, k = Math.abs(x), z = -1.27 - 1.2 * v; return V(x * (0.84 - 0.12 * v * v), -0.332 - 0.03 * v - 0.16 * v ** 3 + 0.022 * THREE.MathUtils.smoothstep(k, 0.42, 0.68) * (1 - v * 0.5) - 0.13 * Math.max(0, k - 0.74) ** 2 * 16, z); }, '#ffffff', GLOSS), paint);
  paint.onBeforeCompile = (s) => { // the sky in the clear coat, stronger where the bonnet runs away from the eye
    s.uniforms.low = look.low; s.fragmentShader = 'uniform vec3 low;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = outgoingLight * 0.8 + low * 0.12 * pow( 1.0 - abs( dot( normal, normalize( vViewPosition ) ) ), 3.0 );\n#include <opaque_fragment>');
  };

  let car = null, most = 0, wasX = 0, wasZ = 0, wasH = 0; group.visible = false; group.traverse((o) => { o.castShadow = o.receiveShadow = false; o.renderOrder = -5; }); // first, so the city behind it is not painted for nothing
  return {
    group,
    // spec: the entry of cars.js. colour: of its paint.
    fit(spec, colour) {
      if (car !== spec) {
        car = spec; const single = !!spec.open; closed.visible = !single; open.visible = single;
        group.position.set(single ? 0 : -0.36, spec.tall * (single ? 0.8 : 0.85), single ? 0.05 : 0.12);
        bonnet.position.x = single ? 0 : 0.36; bonnet.scale.x = single ? 0.3 : 1;
        most = scaleOf(spec.top); lit[1].map?.dispose(); lit[1].map = face(most, most > 240 ? 80 : 40, 1e9, 'km/h'); lit[1].needsUpdate = true;
      }
      if (colour) paint.color.copy(colour);
    },
    update(sim) {
      wheel.rotation.z = -THREE.MathUtils.clamp(sim.steer * 0.75 + sim.wheelAngle * 2.4, -2.3, 2.3);
      needles[0].rotation.z = turnOf(sim.rpm, 8000); needles[1].rotation.z = turnOf(sim.speed * 3.6, most);
      const night = light.night.value, glow = 0.8 - 0.4 * night; for (const m of lit) m.color.setScalar(glow); shine.color.set('#ff4a2c').multiplyScalar(0.7 + glow);
      if (!closed.visible) return;
      write(String(Math.round(sim.speed * 3.6)), sim.gear < 0 ? 'R' : String(sim.gear || 'N'));
      // The mirror: colours of this hour, the road rolls away, and bends as the car turns
      let t = TIMES.noon; for (const k in TIMES) if (Math.abs(TIMES[k].night - night) < Math.abs(t.night - night)) t = TIMES[k];
      const rain = light.rainfall.value; look.top.value.setRGB(...rgb(t.top)).lerp(grey.setScalar(0.32 * (1 - 0.9 * night)), rain * 0.7); look.low.value.setRGB(...rgb(t.low)).lerp(grey, rain * 0.6); look.sun.value = 1.5 - 1.42 * Math.min(1, night * 1.1);
      const dx = sim.x - wasX, dz = sim.z - wasZ, moved = Math.sqrt(dx * dx + dz * dz), turned = Math.atan2(Math.sin(sim.h - wasH), Math.cos(sim.h - wasH)); wasX = sim.x; wasZ = sim.z; wasH = sim.h;
      if (moved < 20) { look.gone.value = (look.gone.value + moved) % 612; if (moved > 0.02) look.bend.value += (THREE.MathUtils.clamp(turned / moved, -0.012, 0.012) - look.bend.value) * 0.06; }
      look.onRoad.value = sim.onRoad ? 1 : 0; carsBehind(sim, look.cars.value);
    },
  };
}
const grey = new THREE.Color(), rgb = (c) => (Array.isArray(c) ? c : [c.r ?? c.x, c.g ?? c.y, c.b ?? c.z]);
