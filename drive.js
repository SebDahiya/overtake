// The rules: how the car drives, what the traffic does, fuel and points. No drawing in here.
// Heading 0 looks along -z. Forward is (-sin h, -cos h), right is (cos h, -sin h).
import { clamp, smooth, bed, HALF } from './world.js';
import { CARS as GARAGE } from './cars.js';

export const CARS = 42;
export const KINDS = {
  fortuner: { l: 4.8, v: 1 }, scorpio: { l: 4.7, v: 1.03 }, xuv700: { l: 4.7, v: 1.06 }, purosangue: { l: 5, v: 1.15 }, '812comp': { l: 4.7, v: 1.22 }, '599xx': { l: 4.7, v: 1.25 },
  sedan: { l: 4.8, v: 1 }, coupe: { l: 4.4, v: 1.12 }, muscle: { l: 4.6, v: 1.2 }, truck: { l: 7.4, v: 0.85 },
};
// The light model of the xuv700 has no side windows, so it stays out of traffic until it is made again.
const PICK = ['fortuner', 'scorpio', 'sedan', 'fortuner', 'scorpio', 'sedan', 'purosangue', '812comp', 'truck', 'sedan', 'coupe', 'sedan', 'coupe', 'truck', '599xx'];
const toward = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
const TRIM = 11; // traffic leaves its lane this far from a crossing and turns

/* ---------- Numbers of the car. Forces are per kilogram, so they read as m/s² ---------- */
// These are the numbers of the Porsche. The other cars in cars.js are worked out from them by comparing the two entries.
function numbers(c) {
  const p = GARAGE.porsche, fast = c.top / p.top, strong = c.pull / p.pull, power = strong * fast;
  return { fast, pull: strong, power, drag: power / fast ** 3, brake: (12 + c.turn * 0.7) / (12 + p.turn * 0.7), road: c.turn / p.turn, off: c.offTurn / p.offTurn, thick: p.offTop / c.offTop };
}
const G = 9.81, FRONT = 1.3, REAR = 1.15, BASE = FRONT + REAR, TRACK = 0.8; // centre of mass to each axle, and to each side
const TALL = 0.5, INERTIA = 1.6; // height of the mass, and how hard the car is to turn
const STIFF = 11, SHAPE = 1.4, PEAK = Math.tan(Math.PI / 2 / SHAPE) / STIFF; // tyre curve, and the slip angle with the most grip
const PULL = 10.5, POWER = 300, BRAKE = 21, BIAS = 0.62, DRAG = 0.00085;
export const RADIUS = 0.346; // wheel
const GROUND = { // grip, drag when rolling, drag that grows with speed, how rough it is
  road: { grip: 1.55, roll: 0.12, thick: 0, rough: 0.08 },
  grass: { grip: 1.05, roll: 0.9, thick: 0.12, rough: 0.6 },
  sand: { grip: 0.9, roll: 1.4, thick: 0.15, rough: 0.4 },
};
const FALL = 14, SPRING = 125, DAMP = 9, DROOP = 0.12; // the car falls a little faster than in life, so jumps do not float
const TOPS = [17, 29, 41, 53, 64, 78]; // speed at the red line in each gear
export const IDLE = 900, REDLINE = 7500;
const SHIFT = 0.14;
const tyre = (a) => Math.sin(SHAPE * Math.atan(STIFF * a));

export function createDrive(world, rand = Math.random) {
  const wheel = () => ({ spin: 0, travel: 0, load: 1, slip: 0, surface: 'road' });
  const s = {
    phase: 'ready', car: GARAGE.porsche, x: 0, z: 0, y: 0, h: 0, vx: 0, vz: 0, vy: 0, yaw: 0, steer: 0, ahead: 0, side: 0, speed: 0,
    pitch: 0, roll: 0, air: 0, onRoad: true, slip: 0, gas: 0, brake: 0, hand: false,
    fuel: 100, score: 0, distance: 0, passed: 0, wet: 0, drift: 0, hurt: 0, cars: [], events: [], can: null, id: 0,
    assists: { abs: true, traction: true, stability: true, drift: true }, sensitivity: 1, grip: 1,
    wheels: [wheel(), wheel(), wheel(), wheel()], // front left, front right, rear left, rear right
  };
  let own = numbers(s.car), owner = s.car;
  const say = (type, more = {}) => s.events.push({ type, ...more });

  const rest = { // everything the car carries from one moment to the next
    vx: 0, vz: 0, vy: 0, yaw: 0, steer: 0, ahead: 0, side: 0, speed: 0, air: 0, wet: 0, drift: 0, still: 0, slip: 0, gas: 0, brake: 0, hand: false,
    gear: 0, rpm: IDLE, shift: 0, load: 0, eager: 0, ax: 0, ay: 0, beta: 0, heave: 0, leanPitch: 0, leanRoll: 0, wheelAngle: 0, slipF: 0, slipR: 0, abs: false, rough: 0, surface: 'road',
    sliding: 0, slideWay: 0, press: 1, waited: 0, tipPitch: 0, tipRoll: 0, kerbWait: 0,
  };
  function put(x, z, h) {
    Object.assign(s, rest, { x, z, h, y: world.ground(x, z) });
    feel(); s.y = plane.y; s.pitch = plane.pitch; s.roll = plane.roll;
    for (const w of s.wheels) { w.spin = w.travel = w.slip = 0; w.load = 1; }
  }
  s.reset = () => { // back on the closest road, in the right hand lane
    const r = world.road(s.x, s.z, 2) ?? world.road(s.x, s.z, 60), p = world.along(r.edge, clamp(r.s, 14, r.edge.len - 14));
    const way = -Math.sin(s.h) * p.tx - Math.cos(s.h) * p.tz >= 0 ? 1 : -1, o = (r.edge.half / 2) * way;
    put(p.x - p.tz * o, p.z + p.tx * o, Math.atan2(-p.tx * way, -p.tz * way));
    for (const c of s.cars) if (Math.hypot(c.x - s.x, c.z - s.z) < 14) c.dead = true;
  };
  s.start = () => {
    Object.assign(s, { phase: 'playing', fuel: 100, score: 0, distance: 0, passed: 0, hurt: 0, cars: [], events: [] });
    for (const c of world.cans) c.gone = 0;
    put(world.start.x, world.start.z, world.start.h);
    crowd(true);
  };

  /* ---------- Traffic: each car follows a lane, then a curve through the crossing, then the next lane ---------- */
  const lanes = new Map();
  function measure(pts) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, cum, len: cum[cum.length - 1] };
  }
  function lanePath(e, way, lane) {
    const key = e.id * 8 + (way > 0 ? 4 : 0) + lane;
    if (!lanes.has(key)) {
      const trim = TRIM + (e.lanes - 1) * 3, o = e.lanes === 2 ? 1.85 + lane * 3.5 : 2.1, pts = [];
      const n = Math.max(2, Math.round((e.len - 2 * trim) / 5));
      for (let i = 0; i <= n; i++) {
        const t = trim + ((e.len - 2 * trim) * i) / n, p = world.along(e, way > 0 ? t : e.len - t);
        pts.push([p.x - p.tz * o * way, p.z + p.tx * o * way]);
      }
      lanes.set(key, { ...measure(pts), edge: e, way, lane });
    }
    return lanes.get(key);
  }
  function place(path, d) {
    let lo = 0, hi = path.cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (path.cum[m] <= d) lo = m; else hi = m; }
    const a = path.pts[lo], b = path.pts[lo + 1], l = path.cum[lo + 1] - path.cum[lo] || 1, t = clamp((d - path.cum[lo]) / l, 0, 1);
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l };
  }
  function nextPath(path) {
    if (path.next) return path.next;
    const at = path.way > 0 ? path.edge.b : path.edge.a, node = world.nodes[at];
    const ways = node.edges.filter((id) => id !== path.edge.id), e = world.edges[ways[Math.floor(rand() * ways.length)]];
    const to = lanePath(e, e.a === at ? 1 : -1, e.lanes === 2 ? Math.min(1, path.lane + (path.edge.lanes === 1 ? 1 : 0)) : 0);
    const p = place(path, path.len), q = place(to, 0), k = Math.hypot(q.x - p.x, q.z - p.z) * 0.42, pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, u = 1 - t, f = (a, da, b, db) => u * u * u * a + 3 * u * u * t * (a + da * k) + 3 * u * t * t * (b - db * k) + t * t * t * b;
      pts.push([f(p.x, p.dx, q.x, q.dx), f(p.z, p.dz, q.z, q.dz)]);
    }
    return { ...measure(pts), turn: true, next: to };
  }
  function crowd(now) {
    for (let tries = 0; s.cars.length < CARS && tries < (now ? 900 : 5); tries++) {
      const e = world.edges[Math.floor(rand() * world.edges.length)], path = lanePath(e, rand() < 0.5 ? 1 : -1, Math.floor(rand() * e.lanes));
      const d = rand() * path.len, p = place(path, d), far = Math.hypot(p.x - s.x, p.z - s.z);
      if (far > 420 || far < (now ? 35 : 190)) continue;
      if (s.cars.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 18)) continue;
      const type = PICK[Math.floor(rand() * PICK.length)], id = s.id++;
      s.cars.push({ id, type, l: KINDS[type].l, path, d, x: p.x, z: p.z, y: bed(p.x, p.z), h: Math.atan2(-p.dx, -p.dz), v: 10, pace: KINDS[type].v * (0.92 + rand() * 0.16), wait: 0, bold: 0, loose: 0, vx: 0, vz: 0, spin: 0, near: 99, pitch: 0, braking: false });
    }
  }
  function traffic(dt) {
    for (const c of s.cars) {
      const far = Math.hypot(c.x - s.x, c.z - s.z);
      if (far > 470 || (c.loose > 5 && far > 70)) { c.dead = true; continue; }
      if (c.loose) {
        c.loose += dt;
        const slow = Math.exp(-1.5 * dt), nx = c.x + c.vx * dt, nz = c.z + c.vz * dt;
        c.x = clamp(nx, -HALF, HALF); c.z = clamp(nz, -HALF, HALF); c.vx *= slow; c.vz *= slow; c.h += c.spin * dt; c.spin *= Math.exp(-2.2 * dt);
        c.y = toward(c.y, world.ground(c.x, c.z), 12 * dt);
        continue;
      }
      const fx = -Math.sin(c.h), fz = -Math.cos(c.h);
      const limit = (c.path.turn ? 8 : c.path.edge.lanes === 2 ? 24 : c.path.edge.kind === 'street' ? 12 : 17) * c.pace;
      let target = c.path.turn ? limit : Math.min(limit, 8 + Math.max(0, c.path.len - c.d) * 0.4);
      const see = 9 + c.v * 1.3;
      const watch = (x, z, vx, vz, l, crossing) => {
        const dx = x - c.x, dz = z - c.z, a = dx * fx + dz * fz;
        if (a <= 0 || a > see + l) return;
        if (Math.abs(dx * -fz + dz * fx) > 1.75 + (crossing ? a * 0.06 : 0)) return;
        const gap = a - (l + c.l) / 2;
        target = Math.min(target, Math.max(0, vx * fx + vz * fz + (gap - 2.5) * 0.9));
      };
      if (c.bold <= 0) for (const o of s.cars) if (o !== c) watch(o.x, o.z, o.loose ? o.vx : -Math.sin(o.h) * o.v, o.loose ? o.vz : -Math.cos(o.h) * o.v, o.l, true);
      watch(s.x, s.z, s.vx, s.vz, 4.6, true);
      c.braking = target < c.v - 0.5;
      c.v = toward(c.v, target, (target < c.v ? 13 : 3.5) * dt);
      // Two cars waiting for each other: after a while one just goes.
      c.wait = c.v < 0.6 ? c.wait + dt : 0; c.bold -= dt;
      if (c.wait > 2 + (c.id % 5) * 0.6) { c.bold = 2.5; c.wait = 0; }
      c.d += c.v * dt;
      if (c.d >= c.path.len) { c.d -= c.path.len; c.path = nextPath(c.path); }
      const p = place(c.path, c.d);
      c.x = p.x; c.z = p.z;
      let turn = Math.atan2(-p.dx, -p.dz) - c.h; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      c.h += turn * Math.min(1, 9 * dt);
      c.y = bed(c.x, c.z);
      c.pitch = Math.atan2(bed(c.x + fx * 2, c.z + fz * 2) - bed(c.x - fx * 2, c.z - fz * 2), 4);
      // Passing close by at speed is worth points
      const gap = Math.hypot(c.x - s.x, c.z - s.z);
      if (gap < 16) {
        c.near = Math.min(c.near, gap);
      } else if (c.near < 90) {
        const rel = Math.hypot(s.vx - fx * c.v, s.vz - fz * c.v);
        if (c.near < 3.5 && rel > 11 && s.speed > 14 && s.hurt <= 0 && s.phase === 'playing') { s.passed++; s.score += 100; say('close', { x: c.x, y: c.y, z: c.z }); }
        c.near = 99;
      }
    }
    if (s.cars.some((c) => c.dead)) s.cars = s.cars.filter((c) => !c.dead);
    crowd(false);
  }

  /* ---------- Bumping into things ---------- */
  function push(nx, nz, deep, at, hard, other) { // n points away from the thing, at is metres ahead of the middle
    s.x += nx * deep; s.z += nz * deep;
    const into = (s.vx - (other?.vx ?? 0)) * nx + (s.vz - (other?.vz ?? 0)) * nz;
    if (into >= 0) return 0;
    const k = other ? 0.75 : 1.25;
    s.vx -= into * k * nx; s.vz -= into * k * nz;
    if (!other) { s.vx *= 1 - 0.012 * Math.min(20, -into); s.vz *= 1 - 0.012 * Math.min(20, -into); }
    const rx = Math.cos(s.h), rz = -Math.sin(s.h);
    s.yaw += clamp(-(nx * rx + nz * rz) * Math.sign(at) * into * 0.05 * hard, -1.6, 1.6);
    return -into;
  }
  function bump(force, x, z) {
    if (force < 3) return;
    say(force > 9 ? 'crash' : 'scrape', { x, y: s.y + 0.6, z, force });
    if (force > 9 && s.hurt <= 0) { s.hurt = 1.2; s.drift = 0; s.sliding = 0; if (s.phase === 'playing') s.fuel = Math.max(0, s.fuel - Math.min(10, Math.round(force * 0.4))); }
  }
  function contacts() {
    const R = 0.98;
    for (const at of [s.car.nose, -s.car.nose]) {
      let px = s.x - Math.sin(s.h) * at, pz = s.z - Math.cos(s.h) * at;
      for (const o of world.solids(px, pz)) {
        let nx, nz, deep;
        if (o.wall) {
          const dx = o.x1 - o.x0, dz = o.z1 - o.z0, t = clamp(((px - o.x0) * dx + (pz - o.z0) * dz) / (dx * dx + dz * dz), 0, 1);
          nx = px - o.x0 - dx * t; nz = pz - o.z0 - dz * t;
          if (s.y > world.land(px, pz) + 1.2) continue;
          const d = Math.hypot(nx, nz) || 1e-3; deep = R + o.r - d; nx /= d; nz /= d;
        } else if (o.box) {
          const c = Math.cos(o.turn), q = Math.sin(o.turn), dx = px - o.x, dz = pz - o.z, lx = dx * c - dz * q, lz = dx * q + dz * c;
          const ex = Math.abs(lx) - o.hw, ez = Math.abs(lz) - o.hd;
          let ax, az;
          if (ex > 0 && ez > 0) { const d = Math.hypot(ex, ez); deep = R - d; ax = (Math.sign(lx) * ex) / d; az = (Math.sign(lz) * ez) / d; }
          else if (ex > ez) { deep = R - ex; ax = Math.sign(lx); az = 0; } else { deep = R - ez; ax = 0; az = Math.sign(lz); }
          nx = ax * c + az * q; nz = -ax * q + az * c;
        } else {
          nx = px - o.x; nz = pz - o.z;
          const d = Math.hypot(nx, nz) || 1e-3; deep = R + o.r - d; nx /= d; nz /= d;
        }
        if (deep <= 0) continue;
        bump(push(nx, nz, deep, at, o.wall ? 0.25 : 1), px - nx * R, pz - nz * R);
        px += nx * deep; pz += nz * deep;
      }
      for (const c of s.cars) {
        if (Math.abs(c.x - px) > 7 || Math.abs(c.z - pz) > 7 || Math.abs(c.y - s.y) > 2) continue;
        const reach = c.l / 2 - 1, fx = -Math.sin(c.h), fz = -Math.cos(c.h);
        const t = clamp((px - c.x) * fx + (pz - c.z) * fz, -reach, reach);
        let nx = px - c.x - fx * t, nz = pz - c.z - fz * t;
        const d = Math.hypot(nx, nz) || 1e-3, deep = R * 2 - d; nx /= d; nz /= d;
        if (deep <= 0) continue;
        if (!c.loose) { c.vx = fx * c.v; c.vz = fz * c.v; }
        const force = push(nx, nz, deep, at, 0.6, c);
        if (force > 1.5) {
          c.loose = Math.max(c.loose, 0.01);
          c.vx -= nx * force * 0.7; c.vz -= nz * force * 0.7;
          c.spin += clamp((nx * -fz + nz * fx) * t * force * 0.09 + (rand() - 0.5) * force * 0.05, -4, 4);
        }
        bump(force, px - nx * R, pz - nz * R);
        px += nx * deep; pz += nz * deep;
      }
    }
  }

  /* ---------- What the four wheels stand on ---------- */
  const under = [0, 0, 0, 0], was = [0, 0, 0, 0], plane = { y: 0, pitch: 0, roll: 0, middle: 0 };
  let wasX = 0, wasZ = 0;
  function feel() {
    const fx = -Math.sin(s.h), fz = -Math.cos(s.h), r = world.clear(s.x, s.z) < 8 ? world.road(s.x, s.z) : null;
    s.onRoad = !!r && r.d < 1.2;
    const moved = Math.hypot(s.x - wasX, s.z - wasZ); wasX = s.x; wasZ = s.z;
    let kerb = false;
    for (let i = 0; i < 4; i++) {
      const a = i < 2 ? FRONT : -REAR, b = i % 2 ? TRACK : -TRACK, x = s.x + fx * a - fz * b, z = s.z + fz * a + fx * b, g = world.ground(x, z);
      if (moved < 1.5 && Math.abs(g - was[i]) > 0.008 + 0.2 * moved) kerb = true;
      under[i] = was[i] = g;
      const d = !r ? 9 : Math.abs(r.d) < 2.2 ? world.road(x, z)?.d ?? 9 : r.d; // looks again only when an edge is near
      s.wheels[i].surface = d < 1.2 || (d < 2.6 && r.edge.kind === 'street') ? 'road' : g < 3.3 ? 'sand' : 'grass';
    }
    plane.middle = world.ground(s.x, s.z);
    plane.y = Math.max((under[0] + under[1] + under[2] + under[3]) / 4, plane.middle);
    plane.pitch = Math.atan2((under[0] + under[1] - under[2] - under[3]) / 2, BASE);
    plane.roll = Math.atan2((under[1] + under[3] - under[0] - under[2]) / 2, TRACK * 2);
    s.surface = s.onRoad ? 'road' : s.wheels[2].surface === 'road' ? s.wheels[1].surface : s.wheels[2].surface;
    // The edge of the pavement is far steeper than any street
    if (kerb && r && r.edge.kind === 'street' && s.kerbWait <= 0 && !s.air) { s.kerbWait = 0.16; say('kerb', { x: s.x, y: s.y, z: s.z, force: clamp(s.speed / 22, 0.1, 1) }); }
  }

  /* ---------- Engine and gears: they shape the sound and leave a short gap in the pull ---------- */
  function engine(dt, gas, brake, u, spinning) {
    s.shift = Math.max(0, s.shift - dt);
    if (u < -0.6) s.gear = -1;
    else if (s.speed < 0.6) { s.gear = s.waited > 0.25 ? -1 : gas ? 1 : 0; s.shift = 0; }
    else if (s.gear < 1) s.gear = 1;
    s.eager += (gas - s.eager) * (1 - Math.exp(-1.2 * dt)); // the last seconds of gas decide when to change up, so tapping it does not hunt
    if (s.gear > 0 && !s.shift && !s.air && s.sliding < 0.3 && !s.hand) {
      const at = u / (TOPS[s.gear - 1] * own.fast), up = 0.62 + 0.36 * Math.max(s.eager, s.speed < 12 ? gas : 0), down = s.gear > 1 ? u / (TOPS[s.gear - 2] * own.fast) : 9;
      if (at > up && s.gear < 6 && !brake) { s.gear++; s.shift = SHIFT; }
      else if (down < (brake ? 0.6 : up - 0.2)) { s.gear--; s.shift = SHIFT; }
    }
    const turns = s.gear === 0 ? 0 : Math.abs(u) / (s.gear < 0 ? 14 : TOPS[s.gear - 1] * own.fast), free = s.air > 0.06 || spinning;
    const want = clamp(Math.max(IDLE + (s.gear === 1 || s.gear < 0 ? 2300 * Math.max(gas, s.gear < 0 ? s.brake : 0) * Math.max(0, 1 - turns * 2.2) : 0), turns * REDLINE + (free ? 1800 * gas : 0)), IDLE, REDLINE + 150);
    s.rpm += (want - s.rpm) * (1 - Math.exp(-(s.shift ? 18 : 14) * dt));
    s.load += ((s.shift ? 0.15 : s.gear < 0 ? s.brake : gas) - s.load) * (1 - Math.exp(-16 * dt));
  }

  /* ---------- The car ---------- */
  function car(dt, input) {
    const dry = s.fuel <= 0, free = s.wet <= 0 && s.phase === 'playing', help = s.assists;
    const gas = free && !dry ? clamp(input.gas || 0, 0, 1) : 0, brake = free ? clamp(input.brake || 0, 0, 1) : 0, hand = free && !!input.hand;
    s.gas = gas; s.brake = brake; s.hand = hand;
    let fx = -Math.sin(s.h), fz = -Math.cos(s.h);
    // Bumps change vx, vz and yaw directly, so the speeds of the body are worked out again every time
    let u = s.vx * fx + s.vz * fz, v = s.vx * -fz + s.vz * fx, R = -s.yaw; // ahead, to the right, turning right
    const speed = Math.hypot(u, v), fast = Math.abs(u), ue = Math.max(fast, 3), beta = Math.atan2(v, ue), w4 = s.wheels;

    // A key is all or nothing, so the wheel moves at a limited pace: quick to straighten, calmer at speed.
    // At speed it starts gently and builds up while the key is held: a tap is a small correction, not a change of lane.
    const aim = free ? clamp(input.steer || 0, -1, 1) : 0;
    if (input.analog) s.steer += (aim - s.steer) * (1 - Math.exp(-30 * dt));
    else {
      const gentle = hand || s.sliding > 0 ? 0 : smooth(10, 34, fast), quick = 3 + 5 / (1 + fast / 28);
      const pace = aim * s.steer < 0 ? 9 : Math.abs(aim) < Math.abs(s.steer) ? 9 - 3 * gentle : quick + (2.7 + 3 * Math.abs(s.steer) - quick) * gentle;
      s.steer = toward(s.steer, aim, pace * s.sensitivity * dt);
    }
    const st = s.steer;

    // Grip under each axle. Speeding up moves weight to the back, braking to the front, a crest takes it away.
    const damp = clamp(s.grip, 0.2, 1), hold = (i) => GROUND[w4[i].surface].grip * (w4[i].surface === 'road' ? own.road : own.off) * (w4[i].surface === 'road' ? damp : 0.5 + 0.5 * damp);
    const bite = 1 + 0.25 * brake * smooth(3, 12, u); // braking presses the tyres into the road
    const muF = ((hold(0) + hold(1)) / 2) * bite, muR = ((hold(2) + hold(3)) / 2) * 1.065 * bite, touch = Math.min(1, s.press * 1.4);
    const moved = help.stability ? Math.max(s.ax, -4) : s.ax; // with help the rear wheels keep enough weight to stay in line under hard braking
    const capF = muF * Math.max(0.5, (G * REAR - TALL * moved) / BASE) * s.press + 1e-3, dr = help.drift ? s.sliding : 0;
    const capR = muR * Math.max(0.5, (G * FRONT + TALL * moved) / BASE) * s.press * (1 - 0.12 * dr) + 1e-3;

    // A slide starts with the handbrake and steering, stays while you steer into it with gas, and ends when you let go
    // Steering hard the other way with gas swings the car over into a slide to that side
    if (s.sliding > 0.35 && gas > 0.2 && speed > 9 && st * s.slideWay < -0.75 && !s.air) { s.slideWay = Math.sign(st); s.sliding = 0.75; }
    else if (hand && speed > 7 && u > 3 && Math.abs(st) > 0.12 && !s.air) { if (st * s.slideWay < 0) s.sliding *= 0.3; s.slideWay = Math.sign(st); s.sliding = Math.min(1, s.sliding + dt * 8); }
    else if (s.sliding > 0) s.sliding = clamp(s.sliding + (gas > 0.2 && speed > 7 && st * s.slideWay > 0.1 ? dt * 2 : -dt * 1.6), 0, 1);

    // Front wheels: full lock is the angle with the most grip, so a held key never washes out
    const lim = Math.min(0.56, Math.atan((BASE * muF * G * 0.92) / (ue * ue)) + PEAK * (0.8 - 0.62 * smooth(8, 50, fast)));
    const flow = Math.atan2(v + FRONT * R, ue);
    let want = st * lim;
    if (dr > 0) want += (clamp(flow + st * 0.1, -0.62, 0.62) - want) * dr; // in a slide they follow the road by themselves
    s.wheelAngle += (want - s.wheelAngle) * (1 - Math.exp(-25 * dt));
    const d = s.wheelAngle, cd = Math.cos(d), sd = Math.sin(d);

    // Along the car: pull, brakes, reverse
    s.waited = brake && u < 0.6 ? s.waited + dt : 0;
    const back = brake && (s.waited > 0.25 || u < -0.6) && u > -10; // stand still for a moment, then reverse
    let pull = gas ? (u < -0.6 ? BRAKE * 0.8 : Math.min(PULL * own.pull, (POWER * own.power) / Math.max(u, 1)) * (1 - 0.25 * dr) * (s.shift ? 0.35 : 1)) * gas : 0;
    if (back) pull -= 7 * brake * Math.max(0, 1 + u / 9);
    const split = dr > 0.3 || !help.traction ? 0.1 : 0.35, stop = brake && !back ? brake * BRAKE * own.brake * Math.sign(u) * Math.min(1, fast / 0.5) : 0, calm = help.stability ? 1 - 0.9 * smooth(0.05, 0.15, Math.abs(beta)) : 1;
    let xf = pull * split - stop * BIAS, xr = pull * (1 - split) - stop * (1 - BIAS) * calm, lockF = 0, lockR = 0;
    const turned = Math.min(1, Math.abs(d) / Math.max(0.02, lim)); // turning needs part of the grip
    s.abs = false;
    if (help.abs) {
      const f = capF * (0.97 - 0.3 * turned), b = capR * (0.94 - 0.55 * turned);
      if (stop && speed > 3 && Math.abs(xf) > f) s.abs = true;
      xf = clamp(xf, -f, f); xr = Math.max(xr, -b);
    } else {
      if (stop && Math.abs(xf) > capF) { lockF = 1; xf = Math.sign(xf) * capF * 0.8; }
      if (stop && Math.abs(xr) > capR) { lockR = 1; xr = Math.sign(xr) * capR * 0.8; }
      xf = clamp(xf, -capF, capF);
    }
    const most = capR * (help.traction ? 0.8 : 0.98), spinning = xr > most && !help.traction;
    xr = clamp(xr, -capR, most);
    if (hand) xr = -Math.sign(u) * capR * 0.55 * Math.min(1, fast / 2);

    // Across the car: slip angles at each axle. Slow or reversing, the wheels simply roll where they point.
    const af = Math.atan2(u * sd - (v + FRONT * R) * cd, Math.max(3, fast * cd)), ar = -Math.atan2(v - REAR * R, ue), rev = smooth(0, 3, -u);
    const w = smooth(1.5 + 6.5 * rev, 5 + 9 * rev, speed);
    const yf = w * capF * tyre(af) * (lockF ? 0.25 : Math.sqrt(1 - Math.min(0.96, (xf / capF) ** 2)));
    const yr = w * capR * tyre(ar) * (lockR ? 0.25 : Math.sqrt(1 - Math.min(0.96, (xr / capR) ** 2))) * (hand ? 0.55 : spinning ? 0.5 : 1);
    let roll = 0, thick = 0, rough = 0;
    for (let i = 0; i < 4; i++) { const q = GROUND[w4[i].surface]; roll += q.roll / 4; thick += (q.thick * own.thick) / 4; rough += q.rough / 4; }
    const slow = Math.min((roll + thick * fast + (dry ? 3 : gas || brake ? 0 : 1.2)) * touch, fast * 3);
    const hill = fast > 0.6 || gas || brake > 0 && back ? Math.sin(s.pitch) * (7 + 8 * Math.abs(Math.sin(s.pitch))) * touch : 0; // steep hills cost more than roads
    const ax = xf * cd - yf * sd + xr - DRAG * own.drag * u * fast - Math.sign(u) * slow - hill, ay = yf * cd + yr + xf * sd;
    let turn = (FRONT * (yf * cd + xf * sd) - REAR * yr) / INERTIA;
    if (help.stability && dr < 0.05 && u > 0) { // brakes single wheels to follow the steering
      const most = (muF * G) / ue, plan = st * Math.min((u * Math.tan(lim)) / BASE, most), side = Math.sign(beta) * Math.max(0, Math.abs(beta) - 0.08);
      const over = Math.max(0, Math.abs(R) - Math.abs(plan) * 1.05) * Math.sign(R); // swinging in too fast: catch it early
      turn += w * touch * clamp((plan - R) * (6 + fast * 0.15) - over * fast * 0.45 + 20 * side, -25, 25);
    }
    if (help.stability && u < 0 && speed > 9 && !hand) turn += touch * w * 5 * (Math.sign(v || 1) * 1.6 - R); // helps the nose round after a spin
    if (dr > 0) { // holds the angle of the slide
      const goal = -s.slideWay * (0.42 + 0.26 * st * s.slideWay), bend = (ay * Math.cos(beta) - ax * Math.sin(beta)) / Math.max(speed, 5);
      turn += dr * touch * clamp(26 * (beta - goal) + 9 * (bend - R), -26, 26);
    }
    R += turn * dt;
    if (s.press > 0) { const k = 1 - (1 - w) * touch; R = R * k + (1 - k) * ((u * Math.tan(d)) / BASE); v *= k + (1 - k) * Math.exp(-12 * dt); }
    if (s.air) R *= Math.exp(-0.6 * dt);
    u += ax * dt; v += ay * dt;
    s.yaw = -R; s.h -= R * dt;
    s.vx = fx * u - fz * v; s.vz = fz * u + fx * v;
    const k10 = 1 - Math.exp(-10 * dt); s.ax += (ax - s.ax) * k10; s.ay += (ay - s.ay) * k10;
    s.x = clamp(s.x + s.vx * dt, -HALF + 5, HALF - 5); s.z = clamp(s.z + s.vz * dt, -HALF + 5, HALF - 5);
    contacts();

    fx = -Math.sin(s.h); fz = -Math.cos(s.h);
    s.ahead = s.vx * fx + s.vz * fz; s.side = s.vx * -fz + s.vz * fx; s.speed = Math.hypot(s.vx, s.vz);
    s.beta = s.speed < 1 ? 0 : Math.atan2(s.side, s.ahead);
    ride(dt, rough);
    engine(dt, gas, brake, s.ahead, spinning);

    const grab = (a) => clamp((Math.abs(a) / PEAK - 0.75) / 1.6, 0, 1) * w * touch, launch = gas > 0.6 && u > 0.2 && u < 8 ? 0.35 * (1 - u / 8) : 0;
    s.slipF = s.air ? 0 : Math.max(grab(af), lockF, s.abs ? 0.25 : 0);
    s.slipR = s.air ? 0 : Math.max(grab(ar), lockR, spinning ? 0.8 : launch, hand && fast > 3 ? 0.6 : 0);
    s.slip = s.air ? 0 : clamp((Math.abs(Math.atan2(s.side, Math.max(3, Math.abs(s.ahead)))) - 0.12) / 0.45, 0, 1) * clamp((s.speed - 3) / 7, 0, 1); // 7 to 33 degrees sideways
    s.rough = s.air ? 0 : rough * Math.min(1, s.speed / 18);
    const load = s.press * 0.5, lean = clamp(s.ay * 0.028, -0.5, 0.5);
    for (let i = 0; i < 4; i++) {
      const q = w4[i], front = i < 2;
      q.load = clamp((front ? (G * REAR - TALL * s.ax) / (G * REAR) : (G * FRONT + TALL * s.ax) / (G * FRONT)) * load * 2 * (1 + (i % 2 ? -lean : lean)), 0, 2);
      q.slip = front ? s.slipF : s.slipR;
      q.spin = ((front && lockF) || (!front && (lockR || (hand && fast > 0.5))) ? 0 : s.ahead / RADIUS) + (front ? 0 : ((spinning ? 0.6 : launch) * 22));
    }

    if (free) {
      if (s.slip > 0.25 && s.ahead > 9) { s.drift += (s.speed * dt) / (1 + s.drift / 120); s.still = 0; } // slides can be held now, so long ones earn less and less
      else if (s.drift && (s.still += dt) > 0.35) {
        const p = Math.round(s.drift / 10) * 10;
        if (p >= 30) { s.score += p; say('drift', { x: s.x, y: s.y, z: s.z, points: p }); }
        s.drift = 0;
      }
    }
    if (s.wet > 0) { s.wet -= dt; s.vx *= Math.exp(-3 * dt); s.vz *= Math.exp(-3 * dt); if (s.wet <= 0) { s.reset(); say('back'); } }
    else if (plane.middle < -1.1 && s.y < -0.9) { s.wet = 1.2; s.fuel = Math.max(0, s.fuel - 5); say('splash', { x: s.x, y: 0, z: s.z }); }
  }

  /* ---------- Springs: y is where the wheels stand, heave is how far the body is above or below its rest ---------- */
  function ride(dt, rough) {
    s.kerbWait -= dt;
    feel();
    let body = s.y + s.heave;
    // How fast the ground rises under the car. The slope between the axles spreads a kerb over the length of the car.
    const rise = clamp(s.ahead * Math.tan(plane.pitch) + s.side * Math.tan(plane.roll), -30, 30);
    const bumps = rough > 0.2 ? 0.02 * rough * (Math.sin(s.x * 1.9 + s.z * 0.7) + Math.sin(s.z * 2.3 - s.x * 1.1)) : 0;
    const deep = plane.y + bumps - body, push = Math.max(0, FALL + SPRING * deep + DAMP * clamp(rise - s.vy, -1.6, 1.6) + Math.max(0, deep - 0.07) * 500);
    s.press = Math.min(1.8, push / FALL);
    s.vy += (push - FALL) * dt; body += s.vy * dt;
    const low = plane.y - DROOP - body;
    if (low > 0) { // on the bump stops
      s.vy = Math.max(s.vy, rise);
      body += low > 0.6 ? low : Math.min(low, 5 * dt);
    }
    const y = Math.max(plane.y, body - DROOP, Math.min(body, s.y + (s.vy - 3) * dt));
    if (!push && y - plane.y > 0.01) { if (!s.air) s.vy = Math.min(s.vy, 11); s.air += dt; } // nothing presses the wheels down any more
    else if (s.air) {
      if (s.air > 0.55) { const p = Math.round(s.air * 10) * 10; if (s.phase === 'playing') { s.score += p; say('jump', { x: s.x, y: s.y, z: s.z, points: p }); } }
      if (s.air > 0.25) say('land', { x: s.x, y: plane.y, z: s.z, force: clamp((rise - s.vy) / 14, 0.15, 1) });
      s.air = 0;
    }
    s.y = y; s.heave = body - y;

    if (!s.air) { const k = 1 - Math.exp(-14 * dt); s.pitch += (plane.pitch - s.pitch) * k; s.roll += (plane.roll - s.roll) * k; }
    else if (s.air > 0.06) s.pitch += (clamp(s.vy * 0.02, -0.4, 0.3) - s.pitch) * (1 - Math.exp(-2 * dt));
    // The body leans on its springs: nose down under braking, outwards in a bend
    s.tipPitch += (110 * (clamp(s.ax * 0.0038, -0.06, 0.06) * s.car.lean - s.leanPitch) - 10 * s.tipPitch) * dt; s.leanPitch += s.tipPitch * dt;
    s.tipRoll += (110 * (clamp(s.ay * 0.0048, -0.085, 0.085) * s.car.lean - s.leanRoll) - 10 * s.tipRoll) * dt; s.leanRoll += s.tipRoll * dt;
    for (let i = 0; i < 4; i++) {
      const a = i < 2 ? FRONT : -REAR, b = i % 2 ? TRACK : -TRACK;
      const want = s.air ? -DROOP : clamp(under[i] - body - a * (s.pitch + s.leanPitch) - b * (s.roll + s.leanRoll), -DROOP, 0.1);
      s.wheels[i].travel += (want - s.wheels[i].travel) * (1 - Math.exp(-40 * dt));
    }
  }

  // input: steer -1 to 1, gas and brake 0 to 1, hand true or false, analog true when steer comes from a stick, a finger or tilt
  s.step = (dt, input = {}) => {
    if (owner !== s.car) { owner = s.car; own = numbers(owner); }
    s.hurt = Math.max(0, s.hurt - dt);
    const n = Math.max(1, Math.ceil(dt * 120 - 1e-6)), h = dt / n;
    for (let i = 0; i < n; i++) car(h, input);
    traffic(dt);
    if (s.phase !== 'playing') return;
    s.distance += s.speed * dt;
    s.fuel = Math.max(0, s.fuel - (0.22 + 0.5 * s.gas) * dt);
    s.can = null; let best = Infinity;
    for (const c of world.cans) {
      if (c.gone > 0) { c.gone -= dt; continue; }
      const d = Math.hypot(c.x - s.x, c.z - s.z);
      if (d < 2.6 && Math.abs(c.y - s.y) < 3) { c.gone = 90; s.fuel = Math.min(100, s.fuel + 35); s.score += 50; say('fuel', { x: c.x, y: c.y, z: c.z }); }
      else if (d < best) { best = d; s.can = c; }
    }
    s.canFar = best;
    if (s.fuel <= 0 && s.speed < 1.2) { s.phase = 'over'; say('over'); }
  };
  put(world.start.x, world.start.z, world.start.h);
  crowd(true);
  return s;
}
