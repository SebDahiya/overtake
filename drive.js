// The rules: how the car drives, what the traffic does, fuel and points. No drawing in here.
// Heading 0 looks along -z. Forward is (-sin h, -cos h), right is (cos h, -sin h).
import { clamp, bed, HALF } from './world.js';
import { CARS as GARAGE } from './cars.js';

export const CARS = 42;
export const KINDS = {
  fortuner: { l: 4.8, v: 1 }, scorpio: { l: 4.7, v: 1.03 }, xuv700: { l: 4.7, v: 1.06 }, purosangue: { l: 5, v: 1.15 }, '812comp': { l: 4.7, v: 1.22 }, '599xx': { l: 4.7, v: 1.25 }, truck: { l: 7.4, v: 0.85 },
};
const PICK = ['fortuner', 'scorpio', 'xuv700', 'fortuner', 'scorpio', 'xuv700', 'purosangue', '812comp', 'truck', 'fortuner', 'scorpio', 'xuv700', 'purosangue', 'truck', '599xx'];
const toward = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
const TRIM = 11; // traffic leaves its lane this far from a crossing and turns

export function createDrive(world, rand = Math.random) {
  const s = {
    phase: 'ready', car: GARAGE.porsche, x: 0, z: 0, y: 0, h: 0, vx: 0, vz: 0, vy: 0, yaw: 0, steer: 0, ahead: 0, side: 0, speed: 0,
    pitch: 0, roll: 0, air: 0, onRoad: true, slip: 0, gas: 0, brake: 0, hand: false,
    fuel: 100, score: 0, distance: 0, passed: 0, wet: 0, drift: 0, hurt: 0, cars: [], events: [], can: null, id: 0,
  };
  const say = (type, more = {}) => s.events.push({ type, ...more });

  function put(x, z, h) { Object.assign(s, { x, z, h, y: world.ground(x, z), vx: 0, vz: 0, vy: 0, yaw: 0, steer: 0, air: 0, wet: 0, drift: 0 }); }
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
    if (force > 9 && s.hurt <= 0) { s.hurt = 1.2; s.drift = 0; if (s.phase === 'playing') s.fuel = Math.max(0, s.fuel - Math.min(10, Math.round(force * 0.4))); }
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

  /* ---------- The car ---------- */
  function car(dt, input) {
    const dry = s.fuel <= 0, free = s.wet <= 0 && s.phase === 'playing';
    const gas = free && !dry ? clamp(input.gas || 0, 0, 1) : 0, brake = free ? clamp(input.brake || 0, 0, 1) : 0, hand = free && !!input.hand;
    s.gas = gas; s.brake = brake; s.hand = hand;
    s.steer += ((free ? clamp(input.steer || 0, -1, 1) : 0) - s.steer) * (1 - Math.exp(-(input.steer ? 7 : 11) * dt));

    const r = world.clear(s.x, s.z) < 8 ? world.road(s.x, s.z) : null;
    s.onRoad = !!r && r.d < 1.2;
    const flying = s.air > 0.06;
    let fx = -Math.sin(s.h), fz = -Math.cos(s.h);
    let ahead = s.vx * fx + s.vz * fz, side = s.vx * -fz + s.vz * fx;

    if (!flying) {
      const spec = s.car, top = s.onRoad ? spec.top : spec.offTop, dir = ahead >= -0.5 ? 1 : -1;
      const fast = Math.abs(ahead), turn = Math.min(fast * 0.24, (s.onRoad ? spec.turn : spec.offTurn) / Math.max(8, fast)) * (hand && fast > 6 ? 1.75 : 1);
      s.yaw += (-s.steer * turn * dir - s.yaw) * (1 - Math.exp(-(hand ? 5 : 9) * dt));
      let a = 0;
      if (gas) a += ahead < -0.5 ? 22 * gas : spec.pull * gas * Math.max(0, 1 - (Math.max(0, ahead) / top) ** 1.7);
      if (brake) a -= ahead > 0.6 ? (12 + spec.turn * 0.7) * brake : 9 * brake * Math.max(0, 1 + ahead / 9);
      if (hand) a -= Math.sign(ahead) * Math.min(9, fast * 3);
      a -= ahead * (gas ? 0.004 : 0.06) + (gas || brake ? 0 : Math.sign(ahead) * Math.min(1.6, fast * 2));
      if (dry) a -= Math.sign(ahead) * Math.min(3, fast * 3); // an empty tank rolls to a stop in a few seconds
      if (ahead > top) a -= (ahead - top) * 0.9;
      if (!s.onRoad) a -= ahead * 0.05;
      a -= Math.sin(s.pitch) * 7 * (fast > 0.6 || gas || brake ? 1 : 0);
      ahead += a * dt;
      const grip = hand ? 1.25 : s.onRoad ? 7.5 - 3.6 * Math.min(1, Math.abs(side) / 12) : 3.4;
      const kept = side * Math.exp(-grip * dt);
      ahead += Math.sign(ahead) * Math.abs(side - kept) * 0.3; // sliding turns into going forward again
      side = kept;
    } else s.yaw *= Math.exp(-0.6 * dt);

    s.h += s.yaw * dt;
    if (!flying) { s.vx = fx * ahead - fz * side; s.vz = fz * ahead + fx * side; }
    // The car turns first and the speed follows, which is what makes it slide
    s.x = clamp(s.x + s.vx * dt, -HALF + 5, HALF - 5); s.z = clamp(s.z + s.vz * dt, -HALF + 5, HALF - 5);
    contacts();

    fx = -Math.sin(s.h); fz = -Math.cos(s.h);
    const g = world.ground(s.x, s.z), was = s.y;
    s.vy -= 20 * dt;
    const y = s.y + s.vy * dt;
    if (y <= g + 0.02 || (s.air === 0 && y - g < 0.05 + 0.0012 * s.speed)) {
      if (s.air > 0.55) { const p = Math.round(s.air * 10) * 10; if (s.phase === 'playing') { s.score += p; say('jump', { x: s.x, y: s.y, z: s.z, points: p }); } }
      if (s.air > 0.25) say('land', { x: s.x, y: g, z: s.z, force: Math.min(1, s.air) });
      s.y = g; s.vy = clamp((g - was) / dt, -30, 14); s.air = 0;
    } else { s.y = y; s.air += dt; }
    if (s.air < 0.06) {
      const rx = -fz, rz = fx, w = (a, b) => world.ground(s.x + fx * a + rx * b, s.z + fz * a + rz * b);
      const p = Math.atan2(w(1.4, 0) - w(-1.4, 0), 2.8), q = Math.atan2(w(0, 0.9) - w(0, -0.9), 1.8), k = 1 - Math.exp(-14 * dt);
      s.pitch += (p - s.pitch) * k; s.roll += (q - s.roll) * k;
    } else s.pitch += (clamp(s.vy * 0.02, -0.4, 0.3) - s.pitch) * (1 - Math.exp(-2 * dt));

    s.ahead = s.vx * fx + s.vz * fz; s.side = s.vx * -fz + s.vz * fx; s.speed = Math.hypot(s.vx, s.vz);
    s.slip = s.air ? 0 : clamp((Math.abs(s.side) - 2.2) / 7, 0, 1);

    if (free) {
      if (s.slip > 0.25 && s.ahead > 9) { s.drift += s.speed * dt * 0.8; s.still = 0; }
      else if (s.drift && (s.still = (s.still || 0) + dt) > 0.35) {
        const p = Math.round(s.drift / 10) * 10;
        if (p >= 30) { s.score += p; say('drift', { x: s.x, y: s.y, z: s.z, points: p }); }
        s.drift = 0;
      }
    }
    if (s.wet > 0) { s.wet -= dt; s.vx *= Math.exp(-3 * dt); s.vz *= Math.exp(-3 * dt); if (s.wet <= 0) { s.reset(); say('back'); } }
    else if (g < -1.1 && s.y < -0.9) { s.wet = 1.2; s.fuel = Math.max(0, s.fuel - 5); say('splash', { x: s.x, y: 0, z: s.z }); }
  }

  // input: steer -1 to 1, gas and brake 0 to 1, hand true or false
  s.step = (dt, input = {}) => {
    s.hurt = Math.max(0, s.hurt - dt);
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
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
