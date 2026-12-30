// Materials for the player's car. The model has no texture coordinates, so every
// detail is noise worked out in the shader from the position on the model (metres).
// Each pattern fades out before it gets finer than a pixel, and what it did to the
// reflections turns into plain roughness instead, so nothing crawls from far away.
import * as THREE from './vendor/three.min.js';
import { addLight } from './light.js';
import { shadowOnly } from './traffic.js';

/* ---------- What the car reflects ---------- */
// Road, trees, sky with a few soft clouds, and one long bright strip above the car.
export function reflections(renderer) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 vDir;
      float wave(float a) { return 0.5 + 0.25 * sin(a * 7.0 + 1.3) + 0.15 * sin(a * 17.0) + 0.1 * sin(a * 31.0 + 2.0); }
      void main() {
        vec3 d = normalize(vDir);
        float side = abs(d.x) / max(0.001, length(d.xz)); // 0 along the road, 1 beside it
        // Sky
        vec3 c = mix(vec3(0.95, 0.86, 0.68), vec3(0.17, 0.24, 0.30), smoothstep(0.0, 0.20, d.y));
        c = mix(c, vec3(0.05, 0.10, 0.17), smoothstep(0.18, 0.7, d.y));
        vec2 q = d.xz / max(0.15, d.y);
        float cloud = sin(q.x * 1.7 + sin(q.y * 1.1) * 1.4) * sin(q.y * 1.3 + 0.8 + sin(q.x * 0.9));
        c = mix(c, vec3(0.45, 0.44, 0.42), 0.5 * smoothstep(0.15, 0.8, cloud) * smoothstep(0.12, 0.4, d.y));
        // Trees on both sides, open sky ahead and behind
        float top = 0.03 + 0.20 * wave(atan(d.z, d.x)) * smoothstep(0.3, 0.8, side);
        c = mix(vec3(0.045, 0.085, 0.02), c, smoothstep(top - 0.02, top + 0.03, d.y));
        // Grass, then the road under the car
        vec3 ground = mix(vec3(0.15, 0.125, 0.10), vec3(0.17, 0.27, 0.05), smoothstep(0.75, 1.0, abs(d.x) / max(0.02, -d.y) * 0.13));
        c = mix(ground, c, smoothstep(-0.015, 0.01, d.y));
        // The strip: long along the road, soft at the ends
        vec2 s = vec2(d.x / max(0.05, d.y) + 0.62, d.z / max(0.05, d.y));
        c += vec3(3.6, 3.4, 3.1) * step(0.05, d.y) * smoothstep(0.20, 0.13, abs(s.x)) * smoothstep(1.15, 0.6, abs(s.y));
        // The sun, same place as the light in the scene
        c += vec3(6.0, 5.4, 4.4) * smoothstep(0.975, 0.992, dot(d, normalize(vec3(-50.0, 72.0, -8.0))));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Scene(), ball = new THREE.SphereGeometry(10, 32, 20);
  sky.add(new THREE.Mesh(ball, material));
  const maker = new THREE.PMREMGenerator(renderer), map = maker.fromScene(sky, 0.012).texture;
  maker.dispose(); ball.dispose(); material.dispose();
  return map;
}

/* ---------- Shader parts ---------- */
const TOOLS = `
varying vec3 vCar;
uniform mat3 normalMatrix;
float foot;     // how many metres one pixel covers
vec3 slope;     // which way the surface leans, in the model's own space
vec3 coatSlope; // the same for the clear coat
float grain;    // added to the roughness
float coatGrain;
vec3 hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float hash1(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
// Smooth noise from -1 to 1. yzw is its slope per cell.
vec4 noise(vec3 p) {
  vec3 i = floor(p), f = p - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = hash1(i), b = hash1(i + vec3(1, 0, 0)), c = hash1(i + vec3(0, 1, 0)), d = hash1(i + vec3(1, 1, 0));
  float e = hash1(i + vec3(0, 0, 1)), g = hash1(i + vec3(1, 0, 1)), h = hash1(i + vec3(0, 1, 1)), k = hash1(i + vec3(1, 1, 1));
  float kx = b - a, ky = c - a, kz = e - a, kxy = a - b - c + d, kyz = a - c - e + h, kzx = a - b - e + g, kxyz = b - a + c - d + e - g - h + k;
  return vec4(2.0 * (a + kx * u.x + ky * u.y + kz * u.z + kxy * u.x * u.y + kyz * u.y * u.z + kzx * u.z * u.x + kxyz * u.x * u.y * u.z) - 1.0,
    2.0 * du * (vec3(kx, ky, kz) + kxy * u.yxx * vec3(1, 1, 0) + kyz * u.zzy * vec3(0, 1, 1) + kzx * u.zzx * vec3(1, 0, 1) + kxyz * u.yzx * u.zxy));
}
// 1 while a pattern with this many cells per metre is well above pixel size, 0 before it gets below.
float seen(float cells) { return 1.0 - smoothstep(0.25, 0.7, foot * cells); }
// Few polygons mean that some normals point away from the eye near an edge, which
// turns the coat into a mirror there. This keeps them facing us.
vec3 facing(vec3 n, vec3 eye) { return normalize(n + eye * max(0.0, 0.28 - dot(n, eye))); }
vec3 lean(vec3 n, vec3 s) {
  vec3 v = normalMatrix * s;
  return normalize(n - (v - n * dot(v, n)));
}
`;

const DETAIL = {
  paint: `
    // Flakes: two loose grids of tiny tilted discs under the coat
    float near = seen(FLAKES);
    if (near > 0.0) for (int i = 0; i < 2; i++) {
      vec3 q = (i == 0 ? vCar : vCar.zxy * 0.77 + 3.1) * FLAKES, cell = floor(q), r = hash3(cell);
      float disc = smoothstep(0.46, 0.30, length(q - cell - 0.5 - (r - 0.5) * 0.15));
      slope += (hash3(cell + 71.7) - 0.5) * disc * near * FLAKE_TILT;
      diffuseColor.rgb *= 1.0 + (r.x - 0.25) * 0.45 * disc * near;
    }
    grain += (1.0 - near) * 0.07;
    // Orange peel, only in the coat
    float peel = seen(PEEL);
    if (peel > 0.0) coatSlope += noise(vCar * PEEL).yzw * PEEL_DEPTH * peel;
    // Wiped smudges
    vec4 big = noise(vCar * vec3(5.0, 7.0, 3.2) + 9.0);
    float smudge = smoothstep(-0.15, 0.75, big.x + 0.45 * noise(vCar * vec3(19.0, 31.0, 13.0)).x);
    coatGrain += smudge * SMUDGE;
    grain += smudge * 0.04;
    // Road dust on the lower edge, thicker behind the wheels
    float low = 1.0 - smoothstep(0.17, 0.47 + 0.10 * big.x, vCar.y);
    float dirt = low * low * (0.75 + 0.25 * noise(vCar.zxy * vec3(13.0, 47.0, 38.0) + vCar.yzx * 21.0).x) * DUST;
    float speck = seen(260.0);
    if (dirt > 0.01 && speck > 0.0) dirt *= 1.0 + 0.6 * speck * noise(vCar * 260.0).x;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.115, 0.075), clamp(dirt, 0.0, 1.0));
    grain += dirt * 0.5;
    coatGrain += dirt * 0.9;
  `,
  rubber: `
    float r = length(vCar.yz), turn = atan(vCar.z, vCar.y), wide = abs(vCar.x);
    vec3 out1 = vec3(0.0, vCar.yz) / max(r, 0.001), around = vec3(0.0, -out1.z, out1.y);
    float tread = smoothstep(0.328, 0.336, r);
    // Grooves that run around the tyre
    float line = fract((wide - TREAD_MID) / 0.038) - 0.5, cut = seen(110.0) * tread;
    float groove = smoothstep(0.17, 0.10, abs(line));
    slope += vec3(sign(vCar.x) * sign(line), 0.0, 0.0) * smoothstep(0.08, 0.12, abs(line)) * smoothstep(0.20, 0.15, abs(line)) * 0.45 * cut;
    // Slanted cuts between them, 64 around, turned the other way on the outer half
    float bend = wide > TREAD_MID ? 1.0 : -1.0;
    float s = fract(turn * 64.0 / 6.2831853 + bend * (wide - TREAD_MID) * 13.0) - 0.5, cutS = seen(75.0) * tread;
    float sipe = smoothstep(0.17, 0.08, abs(s));
    slope += around * sign(s) * smoothstep(0.06, 0.11, abs(s)) * smoothstep(0.20, 0.14, abs(s)) * 0.35 * cutS;
    float deep = max(groove * cut, sipe * cutS * 0.8) + 0.3 * tread * (1.0 - cutS);
    diffuseColor.rgb *= mix(1.0, 1.45, tread) * (1.0 - 0.9 * deep);
    // Sidewall: a few raised rings and faint ribs near the rim
    float ring = seen(160.0) * (1.0 - tread), k = (r - 0.285) * 150.0;
    slope += out1 * cos(k * 6.2831853 * 0.5) * 0.16 * ring * smoothstep(0.284, 0.290, r) * smoothstep(0.322, 0.314, r);
    // Rubber grain and a little road dust
    float fine = seen(420.0);
    if (fine > 0.0) slope += noise(vCar * 420.0).yzw * 0.10 * fine;
    float dusty = 0.5 + 0.5 * noise(vCar * vec3(9.0, 14.0, 14.0)).x;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.062, 0.05), dusty * mix(0.22, 0.45, tread) * (1.0 - 0.9 * deep));
    grain += 0.08 * tread - 0.10 * (1.0 - dusty) * (1.0 - tread);
  `,
  // Rims: turned on a lathe, so fine rings around the axle
  rim: `
    float r = length(vCar.yz);
    vec3 out1 = vec3(0.0, vCar.yz) / max(r, 0.001);
    for (int i = 0; i < 2; i++) {
      float f = i == 0 ? 330.0 : 950.0, w = seen(f);
      vec4 n = noise(vec3(r * f, vCar.x * 6.0, float(i) * 7.0));
      slope += out1 * n.y * 0.075 * w;
      grain += n.x * 0.07 * w + (1.0 - w) * 0.05;
    }
    // Brake dust gathers towards the hub and in patches
    float soot = smoothstep(0.24, 0.05, r) * 0.45 + 0.22 * noise(vCar * 17.0).x;
    soot = clamp(soot, 0.0, 0.6);
    diffuseColor.rgb *= 1.0 - 0.55 * soot;
    grain += 0.25 * soot;
  `,
  // Trim and exhausts: brushed along the car
  brushed: `
    float f = seen(520.0);
    vec4 n = noise(vCar * vec3(520.0, 520.0, 9.0));
    slope += vec3(n.yz, 0.0) * 0.05 * f;
    grain += 0.08 * n.x * f + 0.05 * noise(vCar * 21.0).x + 0.04 * (1.0 - f);
    // The strips round the windows are 1 to 2 cm wide. As chrome they mirrored sky and sun, and broke up into blue and
    // white specks where they get thinner than a pixel. Black trim, as on the real car, has nothing to break up.
    float strip = smoothstep(0.70, 0.78, vCar.y);
    diffuseColor.rgb *= 1.0 - 0.94 * strip; grain += 0.3 * strip; slope *= 1.0 - strip;
  `,
  plastic: `
    float a = seen(700.0), b = seen(240.0);
    if (a > 0.0) slope += noise(vCar * 700.0).yzw * 0.07 * a;
    if (b > 0.0) slope += noise(vCar * 240.0 + 5.0).yzw * 0.035 * b;
    grain += 0.07 * (1.0 - b) + 0.09 * noise(vCar * vec3(7.0, 11.0, 7.0)).x;
    diffuseColor.rgb *= 1.0 + 0.25 * noise(vCar * 31.0).x;
  `,
  // Faint wiped streaks, almost nothing in the shape itself
  glass: `
    float a = noise(vCar * vec3(3.0, 5.0, 2.2) + 2.0).x;
    float b = noise(vec3(vCar.x * 11.0 + vCar.z * 16.0, vCar.y * 9.0, vCar.z * 5.0 - vCar.x * 4.0)).x;
    grain += smoothstep(-0.1, 0.9, a + 0.6 * b) * 0.13;
    slope += noise(vCar * 2.1).yzw * 0.006;
  `,
  caliper: `
    float a = seen(300.0);
    if (a > 0.0) slope += noise(vCar * 300.0).yzw * 0.07 * a;
    grain += 0.10 * noise(vCar * 40.0).x;
  `,
};

// Worth turning: flakes per metre, how far they tilt, orange peel, smudges, dust.
const NUMBERS = { FLAKES: 560, FLAKE_TILT: 0.42, PEEL: 130, PEEL_DEPTH: 0.006, SMUDGE: 0.03, DUST: 0.45, TREAD_MID: 0.80 };
const defines = Object.entries(NUMBERS).map(([k, v]) => `#define ${k} ${v.toFixed(5)}\n`).join('');

DETAIL.lens = DETAIL.glass;
// Panes with a groove between them: its sharp edge mirrored the bright horizon as a thin white line. Glass that bends
// more than any window does (radians per metre) stays dark.
DETAIL.pane = DETAIL.glass + `
    float groove = smoothstep(8.0, 22.0, length(fwidth(vNormal)) / max(foot, 0.0002));
    diffuseColor.rgb *= 1.0 - 0.9 * groove; grain += 0.4 * groove;
  `;

// The hemisphere light already gives the soft light of the sky, so the reflection map must not add it again.
const NO_SOFT = THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '');
function plain(material) {
  material.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', NO_SOFT); addLight(shader); };
  material.customProgramCacheKey = () => 'car-plain';
  return material;
}

function detailed(material, kind) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCar;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + defines + TOOLS)
      .replace('#include <color_fragment>', `#include <color_fragment>
        foot = max(length(dFdx(vCar)), length(dFdy(vCar)));
        slope = coatSlope = vec3(0.0); grain = coatGrain = 0.0;
        {${DETAIL[kind]}}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + grain, 0.04, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = facing(lean(normal, slope), normalize(vViewPosition));')
      .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
        #ifdef USE_CLEARCOAT
          clearcoatNormal = facing(lean(clearcoatNormal, coatSlope), normalize(vViewPosition));
        #endif`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoatRoughness = min(1.0, material.clearcoatRoughness + coatGrain);
        #endif`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', NO_SOFT);
    if (kind === 'lens') shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      diffuseColor.a = clamp(opacity + max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)), 0.0, 1.0);
      #include <opaque_fragment>`);
    addLight(shader);
  };
  material.customProgramCacheKey = () => 'car-' + kind;
  return material;
}

/* ---------- Materials by the name they have in the file ---------- */
const FINISH = {
  // The red sits in the metal under the coat, so highlights stay red instead of turning pink.
  paint: { kind: 'paint', color: '#c00a05', metalness: 0.42, roughness: 0.34, envMapIntensity: 1.5, clearcoat: 1, clearcoatRoughness: 0.025 },
  // A metal this dark is all reflection and no colour of its own, like tinted glass.
  window: { kind: 'pane', color: '#4d565d', metalness: 1, roughness: 0.03, envMapIntensity: 1.2 },
  // Clear lamp covers: see through, except where something bright is reflected
  glass: { kind: 'lens', color: '#aab6bf', metalness: 0, roughness: 0.06, envMapIntensity: 1, transparent: true, opacity: 0.16, depthWrite: false },
  lights: { kind: 'glass', color: '#e8eef2', metalness: 0.3, roughness: 0.1, emissive: '#fff1da', emissiveIntensity: 0 },
  silver: { kind: 'brushed', color: '#d2d5d8', metalness: 1, roughness: 0.13, envMapIntensity: 1.3 },
  'silver wheel': { kind: 'rim', color: '#c2c6ca', metalness: 1, roughness: 0.22, envMapIntensity: 1.5 },
  plastic: { kind: 'plastic', color: '#101012', metalness: 0.1, roughness: 0.55 },
  panel: { color: '#060607', metalness: 0, roughness: 0.12, envMapIntensity: 0.9 }, // where the model had letters
  full_black: { color: '#050505', metalness: 0, roughness: 0.9 },
  rubber: { kind: 'rubber', color: '#141414', metalness: 0, roughness: 0.82, envMapIntensity: 0.45 },
  'Material.001': { kind: 'caliper', color: '#f0a500', metalness: 0.2, roughness: 0.45 },
};

function makeMaterial(name, old, envMap) {
  const look = FINISH[name] || FINISH[name.replace(' wheel', '')];
  if (look) {
    const { kind, ...values } = look;
    const material = new THREE[values.clearcoat ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial']({ ...values, envMap });
    return kind ? detailed(material, kind) : plain(material);
  }
  if (old.map) { // tail lamps and other lit pictures
    const tail = name === 'tail';
    return plain(new THREE.MeshStandardMaterial({ map: old.map, color: tail ? '#ff3a2a' : '#ffffff', emissive: tail ? '#ff2a18' : '#ffffff', emissiveMap: old.map, emissiveIntensity: 0.35, roughness: 0.3, envMap }));
  }
  return plain(new THREE.MeshStandardMaterial({ color: old.color, metalness: Math.min(0.6, old.metalness ?? 0), roughness: Math.max(0.3, old.roughness ?? 0.6), envMap }));
}

// The cars made by tools/build-car.py name their materials "kind~number".
const KINDS = {
  paint: { ...FINISH.paint, metalness: 0.3 }, glass: { ...FINISH.window, kind: 'glass' }, lens: FINISH.glass,
  gloss: { roughness: 0.32, metalness: 0.15, envMapIntensity: 0.9 }, chrome: { metalness: 1, roughness: 0.14, envMapIntensity: 1.4 }, rim: { metalness: 0.75, roughness: 0.4, envMapIntensity: 0.8 },
  caliper: { metalness: 0.1, roughness: 0.4 }, badge: { roughness: 0.3, metalness: 0.2 }, rubber: { roughness: 0.85, envMapIntensity: 0.45 }, part: { roughness: 0.55, metalness: 0.1, envMapIntensity: 0.8 },
  lamp: { roughness: 0.16, metalness: 0.2, envMapIntensity: 1.2, emissive: '#ffffff', emissiveIntensity: 0.25 }, tail: { roughness: 0.22, metalness: 0.1, emissive: '#ff1408', emissiveIntensity: 0.4 },
  decal: { roughness: 0.4, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 },
};
// The bodies are thin shells, so anything seen from its inner side (wheel arches, small gaps) is drawn dark
// lift: metres that black trim is moved outwards, so the paint under it does not poke through
function darkInside(material, lift = 0) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, r) => { before.call(material, shader, r); if (lift) shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * ${lift.toFixed(4)};`); shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb *= 0.04;'); };
  material.customProgramCacheKey = () => key + ' dark inside ' + lift;
  return material;
}
export function finishModel(car, envMap, { lift = 0 } = {}) {
  const made = {}, wheels = [], front = [];
  car.traverse((o) => {
    if (o.name.startsWith('wheel_') && !o.parent.name.startsWith('wheel_')) wheels.push(o);
    if (!o.isMesh) return;
    const old = o.material, kind = old.name.split('~')[0], { kind: detail, ...look } = KINDS[kind] ?? KINDS.part;
    o.castShadow = kind !== 'decal' && kind !== 'lens'; o.receiveShadow = kind !== 'lens';
    if (made[old.name]) { o.material = made[old.name]; return; }
    const own = kind !== 'glass' && kind !== 'lens';
    const m = new THREE[look.clearcoat ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial']({ ...look, ...(own ? { color: old.color, map: old.map } : {}), envMap, side: THREE.DoubleSide });
    if (kind === 'lamp' || kind === 'tail') m.emissiveMap = old.map;
    if (m.map) m.map.anisotropy = 4;
    o.material = made[old.name] = Object.assign(darkInside(detail ? detailed(m, detail) : plain(m), kind === 'part' ? lift : 0), { name: old.name });
  });
  // The front wheels hang in a hub that steers, and spin inside it
  for (const w of wheels) {
    const size = new THREE.Box3().setFromObject(w); w.userData.radius = (size.max.y - size.min.y) / 2;
    if (!w.name.includes('front')) continue;
    const hub = new THREE.Group(); hub.position.copy(w.position); w.position.set(0, 0, 0); w.parent.add(hub); hub.add(w); front.push({ hub, spin: w });
  }
  return { wheels, front, tail: Object.values(made).filter((m) => m.name.startsWith('tail')), headLamps: Object.values(made).filter((m) => m.name.startsWith('lamp')), materials: Object.values(made) };
}

/* ---------- A simple shape for the shadow ---------- */
// The car is cut across at some places. From the middle of each cut, rays go out all round to the outermost point,
// and the shape is drawn a little inside that. The wheels are plain discs. Everything is closed.
function shadowShape(parts, wheels) {
  const CUTS = 16, RAYS = 18, INSIDE = 0.05, MIDDLE = 0.6, from = -2.2, to = 2.21, reach = Array.from({ length: CUTS }, () => new Float32Array(RAYS)), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const at = (i) => from + ((to - from) * i) / (CUTS - 1), rays = Array.from({ length: RAYS }, (_, k) => [Math.sin((k / RAYS) * 2 * Math.PI), Math.cos((k / RAYS) * 2 * Math.PI)]);
  for (const { geometry: g } of parts) for (let t = 0; t < g.index.count; t += 3) {
    v.forEach((p, k) => p.fromBufferAttribute(g.attributes.position, g.index.getX(t + k)));
    if (v.some((p) => Math.abs(p.x) > 0.8 && p.y > 0.74 && p.z < -0.2 && p.z > -0.9)) continue; // the mirrors
    const lo = Math.min(v[0].z, v[1].z, v[2].z), hi = Math.max(v[0].z, v[1].z, v[2].z);
    for (let i = Math.max(0, Math.ceil(((lo - from) / (to - from)) * (CUTS - 1))); i < CUTS && at(i) <= hi; i++) {
      const cut = []; // where this triangle crosses the cut
      for (let k = 0; k < 3; k++) { const p = v[k], q = v[(k + 1) % 3], s = (at(i) - p.z) / (q.z - p.z); if (s >= 0 && s <= 1) cut.push([p.x + (q.x - p.x) * s, p.y + (q.y - p.y) * s - MIDDLE]); }
      if (cut.length < 2) continue;
      const [[ax, ay], [bx, by]] = cut, dx = bx - ax, dy = by - ay;
      rays.forEach(([x, y], k) => { const d = x * dy - y * dx; if (Math.abs(d) < 1e-9) return; const s = (y * ax - x * ay) / d, r = (ax * dy - ay * dx) / d; if (s >= 0 && s <= 1 && r > reach[i][k]) reach[i][k] = r; });
    }
  }
  const pos = [], tri = (...p) => pos.push(...p.flat());
  const ring = reach.map((row, i) => rays.map(([x, y], k) => { const r = Math.max(0.05, row[k] - INSIDE); return [x * r, Math.max(0.16, MIDDLE + y * r), at(i)]; }));
  for (let k = 0; k < RAYS; k++) {
    const n = (k + 1) % RAYS;
    for (let i = 0; i < CUTS - 1; i++) { tri(ring[i][k], ring[i + 1][n], ring[i + 1][k]); tri(ring[i][k], ring[i][n], ring[i + 1][n]); }
    tri([0, MIDDLE, from], ring[0][n], ring[0][k]); tri([0, MIDDLE, to], ring[CUTS - 1][k], ring[CUTS - 1][n]);
  }
  for (const w of wheels) for (const side of [-1, 1]) for (let k = 0; k < 10; k++) {
    const p = (j, x) => [side * x, w.y + 0.325 * Math.cos((j / 10) * 2 * Math.PI), w.z + 0.325 * Math.sin((j / 10) * 2 * Math.PI)], [a, b, c, d] = [p(k, 0.88), p(k + 1, 0.88), p(k + 1, 0.66), p(k, 0.66)], mid = [side * 0.88, w.y, w.z], back = [side * 0.66, w.y, w.z];
    for (const t of [[a, b, c], [a, c, d], [mid, b, a], [back, d, c]]) side > 0 ? tri(t[0], t[2], t[1]) : tri(...t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeBoundingSphere();
  return g;
}

// Moves the triangles behind z = 1.7 into a mesh of their own. The model has small unreadable letters there.
function cutPanel(mesh) {
  const g = mesh.geometry, ix = g.index, keep = [], move = [];
  for (let i = 0; i < ix.count; i += 3) (g.attributes.position.getZ(ix.getX(i)) > 1.7 ? move : keep).push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2));
  const h = g.clone(); g.setIndex(keep); h.setIndex(move);
  const panel = new THREE.Mesh(h, new THREE.Material()); panel.name = 'panel'; panel.material.name = 'panel';
  mesh.parent.add(panel);
}

// Gives the loaded model its materials. wheels: what to turn around x. tail: the brake lamps. headLamps: raise its
// emissiveIntensity to switch them on. shadowProxy: the only part that casts a shadow.
export function finishCar(car, envMap) {
  const wheels = [], made = {}, outside = [], letters = [];
  car.traverse((o) => { if (o.isMesh && o.material.name === 'tex_shiny') letters.push(o); });
  letters.forEach(cutPanel);
  car.traverse((o) => {
    const inWheel = o.name.startsWith('wheels') || o.parent?.name.startsWith('wheels');
    // Each wheel pair is a group; its parts turn along with it.
    if (o.name.startsWith('wheels') && !o.parent?.name.startsWith('wheels')) wheels.push(o);
    if (!o.isMesh) return;
    const name = o.material.name, key = name + (inWheel ? ' wheel' : '');
    o.castShadow = false; o.receiveShadow = name !== 'glass';
    if (name === 'paint' || name === 'window' || name === 'plastic') if (!inWheel) outside.push(o);
    o.material = made[key] ??= Object.assign(makeMaterial(key, o.material, envMap), { name: key });
  });
  const shadowProxy = new THREE.Mesh(shadowShape(outside, wheels.map((w) => w.position)), shadowOnly());
  shadowProxy.name = 'shadow'; shadowProxy.castShadow = true; shadowProxy.renderOrder = 7;
  car.add(shadowProxy);
  return { wheels, tail: made.tail ?? null, headLamps: made.lights ?? null, shadowProxy, materials: Object.values(made) };
}
