// People: the ones who walk on the pavements, and the player on foot. No drawing in here.
// Heading 0 looks along -z, like the car. Everybody has x, y, z, h, v (metres a second), phase (of the steps) and air (seconds in the air).
import { clamp, HALF } from './world.js';
import { DOORS } from './cars.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), far2 = (x, z) => Math.sqrt(x * x + z * z);
export const BODY = 0.32; // how wide a person is, as a radius
const LEG = 0.88; // hip to sole
// How far the legs swing at a speed, and how quickly, so that the feet do not slide over the ground
export const swing = (v) => 0.12 * Math.min(1, v / 0.4) + 0.62 * clamp(v / 5.5, 0, 1) ** 0.62;
const pace = (v) => (v < 0.05 ? 0 : (Math.PI * v) / (2 * LEG * Math.sin(swing(v))));

/* ---------- What a person can walk into ---------- */
const out = { x: 0, z: 0, hit: false };
function apart(o, x, z, y, r) { // moves the point out of o, into `out`
  out.x = x; out.z = z; out.hit = false; let nx, nz, deep;
  if ((o.y1 !== undefined && y > o.y1 - 0.1) || (o.y0 !== undefined && y + 1.75 < o.y0)) return out;
  if (o.wall) {
    const dx = o.x1 - o.x0, dz = o.z1 - o.z0, t = clamp(((x - o.x0) * dx + (z - o.z0) * dz) / (dx * dx + dz * dz), 0, 1);
    nx = x - o.x0 - dx * t; nz = z - o.z0 - dz * t; const d = far2(nx, nz) || 1e-3; deep = r + o.r - d; nx /= d; nz /= d;
  } else if (o.box) {
    const c = Math.cos(o.turn), q = Math.sin(o.turn), dx = x - o.x, dz = z - o.z, lx = dx * c - dz * q, lz = dx * q + dz * c, ex = Math.abs(lx) - o.hw, ez = Math.abs(lz) - o.hd;
    let ax, az;
    if (ex > 0 && ez > 0) { const d = far2(ex, ez); deep = r - d; ax = (Math.sign(lx) * ex) / d; az = (Math.sign(lz) * ez) / d; }
    else if (ex > ez) { deep = r - ex; ax = Math.sign(lx) || 1; az = 0; } else { deep = r - ez; ax = 0; az = Math.sign(lz) || 1; }
    nx = ax * c + az * q; nz = -ax * q + az * c;
  } else { nx = x - o.x; nz = z - o.z; const d = far2(nx, nz) || 1e-3; deep = r + o.r - d; nx /= d; nz /= d; }
  if (deep > 0) { out.hit = true; out.x += nx * deep; out.z += nz * deep; }
  return out;
}
const boxes = [{}, {}]; // a car as a box, the other way round in x and z than its heading
const carBox = (c, i = 0) => Object.assign(boxes[i], { box: true, x: c.x, z: c.z, turn: c.h, hw: c.w ? c.w / 2 : 0.96, hd: (c.l ?? c.car?.length ?? 4.6) / 2, y0: c.y - 0.5, y1: c.y + 2.2 });
const blocked = (world, x, z, y, r) => { const list = world.solids(x, z); for (let i = 0; i < list.length; i++) if (apart(list[i], x, z, y, r).hit) return true; return false; };

/* ---------- People on the pavements ---------- */
const BUSY = { downtown: 1, beach: 1, harbour: 0.35, homes: 0.45, country: 0.2 }; // how many walk there, against downtown
const NEAR = 42, FAR = 135, GONE = 165, CELL = 80;

// step(dt, eye, car, walker). eye: { x, z, h }, where the player is and looks. car: the sim. walker: the player on foot, or null
export function createPeople(world, rand = Math.random) {
  const list = [], cells = new Map(), key = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL), roads = world.edges.filter((e) => e.walk > 0);
  const first = (e) => (world.nodes[e.a]?.r ?? 0) + 1.5, last = (e) => e.len - (world.nodes[e.b]?.r ?? 0) - 1.5;
  for (const e of roads) for (let s = first(e) + 4; s < last(e) - 4; s += 9) { const p = world.along(e, s), k = key(p.x, p.z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push({ e, s, x: p.x, z: p.z }); }
  // How many there should be: many downtown and at the beach, few between houses, fewer at night and in rain
  const enough = (eye) => (people.on ? Math.round(people.most * Math.min(1, (BUSY[world.area(eye.x, eye.z)] ?? 0.2) * 1.1) * (1 - 0.45 * people.night) * (1 - 0.4 * people.rain)) : 0);
  const people = { list, night: 0, rain: 0, most: 34, on: true, clear() { list.length = 0; } };
  let wait = 0, seed = 0;

  const spot = { x: 0, z: 0 };
  function lane(e, hand, f, s) { const p = world.along(e, clamp(s, 0, e.len)), o = (e.half + e.walk * f) * hand; spot.x = p.x - p.tz * o; spot.z = p.z + p.tx * o; return spot; }
  const keepRight = (p) => (p.hand * p.way > 0 ? 0.66 : 0.42) + p.off; // they pass each other on the right

  function add(all) {
    const eye = people.eye, cx = Math.floor(eye.x / CELL), cz = Math.floor(eye.z / CELL), i = cx + Math.floor(rand() * 5) - 2, j = cz + Math.floor(rand() * 5) - 2, cell = cells.get(i * 4096 + j);
    if (!cell) return false;
    const at = cell[Math.floor(rand() * cell.length)], hand = rand() < 0.5 ? -1 : 1, way = rand() < 0.5 ? -1 : 1; if (rand() > (BUSY[at.e.area] ?? 0.3)) return false;
    const p = { id: ++seed, e: at.e, s: at.s + rand() * 8 - 4, hand, way, off: (rand() - 0.5) * 0.12, dodge: 0, look: 0, x: 0, y: 0, z: 0, h: 0, v: 0, walk: 1.15 + rand() * 0.55, phase: rand() * 6, air: 0, rest: 0, scare: 0, sx: 0, sz: 0, turn: null, seed: rand() };
    const q = lane(p.e, hand, keepRight(p), p.s), dx = q.x - eye.x, dz = q.z - eye.z, d = far2(dx, dz), front = -dx * Math.sin(eye.h) - dz * Math.cos(eye.h) > 0.35 * d;
    if (d > FAR || d < (all ? 9 : front ? 88 : NEAR)) return false; // nobody appears before the player's eyes
    p.x = q.x; p.z = q.z; p.y = world.ground(p.x, p.z, world.along(p.e, p.s).y); if (blocked(world, p.x, p.z, p.y, BODY)) return false;
    for (const o of list) if (Math.abs(o.x - p.x) + Math.abs(o.z - p.z) < 2.5) return false;
    const t = lane(p.e, hand, keepRight(p), p.s + way); p.h = Math.atan2(-(t.x - p.x), -(t.z - p.z)); p.v = p.walk; list.push(p); return true;
  }

  // At the end of a pavement: round the corner to the next one. They stay on their side, so nobody crosses a road.
  function corner(p) {
    const n = world.nodes[p.way > 0 ? p.e.b : p.e.a], leave = (e) => { const at = e.a === n.id, q = world.along(e, at ? Math.min(e.len, n.r + 3) : Math.max(0, e.len - n.r - 3)); return Math.atan2(q.z - n.z, q.x - n.x); };
    const from = leave(p.e), side = p.way > 0 ? -p.hand : p.hand; let best = null, least = 9; // side 1: the next road the way angles grow
    for (const id of n.edges) { const e = world.edges[id]; if (e === p.e) continue; let a = wrap(leave(e) - from) * side; if (a <= 0) a += Math.PI * 2; if (a < least) { least = a; best = e; } }
    if (best?.walk > 0 && least > 0.5 && least < 5.5) {
      const start = best.a === n.id, hand = start ? -side : side, way = start ? 1 : -1, s = start ? first(best) : last(best), q = lane(best, hand, 0.5, s), d = far2(q.x - p.x, q.z - p.z); let ok = d < 36 && first(best) < last(best);
      for (let k = 1; k < 8 && ok; k++) { const x = p.x + ((q.x - p.x) * k) / 8, z = p.z + ((q.z - p.z) * k) / 8, r = world.road(x, z, 3, p.y); if ((r && r.d < 0.35) || blocked(world, x, z, p.y, BODY)) ok = false; }
      if (ok) { p.e = best; p.hand = hand; p.way = way; p.s = s; p.dodge = 0; return; }
    }
    p.way = -p.way; p.dodge = 0;
  }

  // Looks a few steps ahead and takes the place on the pavement that is free
  function lookAhead(p, car) {
    p.look = 0.35 + rand() * 0.15;
    const base = keepRight(p), y = p.y, solid = car && carBox(car);
    for (const f of [base, 0.55, 0.4, 0.7, 0.25, 0.82, 0.08, -0.14]) { // the last one is the edge of the road, for cars that stand across the pavement
      let ok = true;
      for (const d of [0.9, 1.7, 2.5]) { const q = lane(p.e, p.hand, f, p.s + p.way * d); if (blocked(world, q.x, q.z, y, BODY) || (solid && apart(solid, q.x, q.z, y, BODY + 0.1).hit)) { ok = false; break; } }
      if (ok) { p.dodge = f - base; return; }
    }
    p.way = -p.way; p.dodge = 0;
  }

  function walk(p, dt, car, walker) {
    // A car comes straight at them: they jump out of its way
    const speed = car.speed; let run = false;
    if (Math.abs(car.x - p.x) + Math.abs(car.z - p.z) < 60 && Math.abs(car.y - p.y) < 3) {
      const dx = p.x - car.x, dz = p.z - car.z;
      if (speed > 2.5) {
        const ux = car.vx / speed, uz = car.vz / speed, along = dx * ux + dz * uz, aside = -dx * uz + dz * ux;
        if (along > -3 && along < 3.5 + speed * 1.1 && Math.abs(aside) < 2.1) {
          if (p.scare <= 0) { let way = Math.sign(aside) || 1; if (blocked(world, p.x - uz * way * 1.6, p.z + ux * way * 1.6, p.y, BODY)) way = -way; p.sx = -uz * way; p.sz = ux * way; }
          p.scare = 0.55;
        }
      }
      const b = apart(carBox(car), p.x, p.z, p.y, BODY + (speed > 2.5 ? 0.35 : 0.05)); if (b.hit) { p.x = b.x; p.z = b.z; } // the car never touches anybody
    }
    let tx, tz, want = p.walk;
    if (p.scare > 0) { p.scare -= dt; tx = p.sx; tz = p.sz; want = 6.2; run = true; }
    else {
      if (p.rest > 0) { p.rest -= dt; want = 0; } else if (rand() < dt * 0.012) p.rest = 2 + rand() * 6; // now and then somebody stops
      if ((p.look -= dt) < 0) lookAhead(p, car.speed < 2 ? car : null);
      const end = p.way > 0 ? p.s > last(p.e) : p.s < first(p.e); if (end) corner(p);
      const q = lane(p.e, p.hand, keepRight(p) + p.dodge, p.s + p.way * 0.8); tx = q.x - p.x; tz = q.z - p.z; const d = far2(tx, tz) || 1; tx /= d; tz /= d;
      if (d < 1.7) p.s += p.way * p.v * dt; else if (want) want = Math.max(want, d > 4 ? 2.2 : 1.6); // back to the way after a jump
      if (walker) { const wx = walker.x - p.x, wz = walker.z - p.z, w = far2(wx, wz); if (w < 1.3 && Math.abs(walker.y - p.y) < 1.5 && wx * tx + wz * tz > 0.4 * w) want = 0; } // waits for the player
    }
    if (want || run) p.h += wrap(Math.atan2(-tx, -tz) - p.h) * (1 - Math.exp(-(run ? 18 : 6) * dt));
    p.v += clamp(want - p.v, -9 * dt, (run ? 26 : 4) * dt);
    let x = p.x + (run ? tx : -Math.sin(p.h)) * p.v * dt, z = p.z + (run ? tz : -Math.cos(p.h)) * p.v * dt; const solids = world.solids(x, z);
    for (let i = 0; i < solids.length; i++) { const b = apart(solids[i], x, z, p.y, BODY - 0.04); x = b.x; z = b.z; }
    if (world.ground(x, z, p.y) > -0.5) { p.x = x; p.z = z; }
    const y = world.ground(p.x, p.z, p.y); p.y += (y - p.y) * (1 - Math.exp(-16 * dt));
    p.phase += pace(p.v) * dt;
  }

  people.step = (dt, eye, car, walker = null) => {
    people.eye = eye; const most = enough(eye); let kept = 0;
    for (let i = 0; i < list.length; i++) { const p = list[i]; if (far2(p.x - eye.x, p.z - eye.z) < GONE && people.on) list[kept++] = p; }
    list.length = kept;
    if (list.length < most && (wait -= dt) < 0) { wait = 0.05; add(false); }
    for (let i = 0; i < list.length; i++) walk(list[i], dt, car, walker);
  };
  // Everybody around the player at once, while nothing is on the screen yet
  people.fill = (eye) => { list.length = 0; people.eye = eye; const most = enough(eye); for (let i = 0; i < most * 20 && list.length < most; i++) add(true); };
  return people;
}

/* ---------- The player on foot ---------- */
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const OPEN = 0.45, TRIP = 1.75; // getting out: the door takes OPEN seconds, everything together TRIP. Getting in is the same backwards.
const WALK = 2.1, RUN = 5.8, JUMP = 4.7, FALL = 13;
// h: where the body points. view: where the camera looks. on: out of the car.
export function createWalker(world) {
  const w = { on: false, trip: null, door: 0, sit: 0, low: 0.4, floor: 0, // trip: getting out or in at the moment. door: 0 shut to 1 open. sit: 1 in the seat, low: how high the hips are there, floor: how high the feet are
     x: 0, y: 0, z: 0, h: 0, view: 0, v: 0, vx: 0, vz: 0, vy: 0, air: 0, phase: 0, speed: 0, ahead: 0, steps: 0, turned: 9, left: null, l: 0.7, wide: 0.7,
    car: { length: 0.4, tall: 1.3, top: 60, eye: [1.62, 0.14] }, yaw: 0, pitch: 0, ax: 0, ay: 0, steer: 0, gas: 0, pivot: 0, onRoad: true, rough: 0 }; // what the camera and the traffic ask of a car
  let jumped = false;
  // How far the walker is from the side of the car
  w.gap = (car) => { const c = Math.cos(car.h), q = Math.sin(car.h), dx = w.x - car.x, dz = w.z - car.z; return Math.abs(car.y - w.y) > 2 ? 99 : far2(Math.max(0, Math.abs(dx * c - dz * q) - 0.96), Math.max(0, Math.abs(dx * q + dz * c) - car.car.length / 2)); };
  const clear = (x, z, y) => { const g = world.ground(x, z, y); return g > -0.4 && Math.abs(g - y) < 0.9 && !blocked(world, x, z, g, BODY + 0.05); };
  // Beside the driver's door, or wherever there is room. False when there is none.
  // slowly: through the door, which takes a moment. That works on the driver's side only, elsewhere the player just stands there.
  w.leave = (car, slowly = false) => {
    const fx = -Math.sin(car.h), fz = -Math.cos(car.h), long = car.car.length / 2 + 0.75;
    const door = DOORS[car.car.id] ?? DOORS.porsche; w.trip = null; w.door = w.sit = 0;
    for (const [side, ahead] of [[door.out[0], -door.out[1]], [-1.55, 0.1], [1.55, 0.1], [-1.55, -1.3], [1.55, -1.3], [0, -long], [0, long]]) {
      const x = car.x + fx * ahead - fz * side, z = car.z + fz * ahead + fx * side; if (!clear(x, z, car.y)) continue;
      let near = false; for (const c of car.cars) if (Math.abs(c.y - car.y) < 2 && apart(carBox(c), x, z, car.y, BODY + 0.2).hit) near = true; if (near) continue;
      Object.assign(w, { on: true, x, z, y: world.ground(x, z, car.y), h: car.h, view: car.h, v: 0, vx: 0, vz: 0, vy: 0, air: 0, speed: 0, phase: 0, steps: 0, turned: 9 }); jumped = true;
      w.left = { x: car.x, y: car.y, z: car.z, h: car.h, vx: 0, vz: 0, v: 0, l: car.car.length, w: 2, loose: 1 };
      if (side === door.out[0] && slowly) { w.view = wrap(car.h - 0.75); w.trip = { out: true, t: 0, path: [] }; seated(car, 0); }
      return true;
    }
    return false;
  };
  w.enter = () => { w.on = false; w.left = w.trip = null; w.door = w.sit = 0; };
  // From the car into the world: right and back are metres from its middle
  const spot = (car, right, back) => { const c = Math.cos(car.h), q = Math.sin(car.h); return { x: car.x + right * c + back * q, z: car.z - right * q + back * c }; };
  // The moment t of getting out, 0 in the seat to TRIP on both feet
  function seated(car, t) {
    const d = DOORS[car.car.id] ?? DOORS.porsche, k = smooth(OPEN * 0.75, 1.3, t), rise = smooth(OPEN * 0.9, 1.3, t), at = spot(car, d.seat[0] + (d.out[0] - d.seat[0]) * k, d.seat[2] + (d.out[1] - d.seat[2]) * smooth(OPEN * 0.75, 1.05, t)), g = world.ground(at.x, at.z, car.y);
    w.x = at.x; w.z = at.z; w.y = car.y + (g - car.y) * k + (d.lower ? 0 : Math.sin(Math.PI * k) * 0.42); w.sit = 1 - rise; w.low = d.seat[1]; w.floor = (d.lower ? Math.min(...d.lower.map((p) => p[1])) + 0.06 : 0.22) * (1 - smooth(0, 0.6, k)); w.h = wrap(car.h + 1.45 * smooth(OPEN * 0.6, 0.95, t));
    w.door = d.lower ? smooth(0, OPEN, t) * (1 - smooth(1.25, TRIP, t)) : 0; w.v = w.vx = w.vz = w.speed = w.vy = w.air = 0;
  }
  // Walks round the car to the driver's door and gets in. False when there is no room at the door.
  w.board = (car) => {
    const d = DOORS[car.car.id] ?? DOORS.porsche, goal = spot(car, ...d.out); if (!clear(goal.x, goal.z, car.y)) return false;
    const c = Math.cos(car.h), q = Math.sin(car.h), dx = w.x - car.x, dz = w.z - car.z, right = dx * c - dz * q, back = dx * q + dz * c, end = car.car.length / 2 + 0.55, path = [];
    if (right > -0.95) { const way = back > 0 ? end : -end; if (right > 0.95) path.push(spot(car, 1.5, way)); path.push(spot(car, -1.5, way)); }
    w.trip = { out: false, t: 0, path: [...path, goal], wait: 0, near: false }; return true;
  };
  function travel(dt, input, car) {
    const trip = w.trip;
    if (trip.path.length) { // on the way to the door
      if ((trip.wait += dt) > 0.4 && (far2(input.x, input.y) > 0.3 || trip.wait > 6)) { w.trip = null; return; } // changed their mind, or something is in the way
      const p = trip.path[0], dx = p.x - w.x, dz = p.z - w.z, d = far2(dx, dz), pace_ = trip.path.length > 1 || d > 1.6 ? 4.4 : 2.2; w.h = wrap(w.h + wrap(Math.atan2(-dx, -dz) - w.h) * (1 - Math.exp(-14 * dt))); w.v += clamp(pace_ - w.v, -20 * dt, 14 * dt);
      const k = Math.min(1, (w.v * dt) / (d || 1)); w.x += dx * k; w.z += dz * k; w.y += (world.ground(w.x, w.z, w.y) - w.y) * (1 - Math.exp(-20 * dt)); w.phase += pace(w.v) * dt; w.view = wrap(w.view + wrap(car.h - 0.75 - w.view) * (1 - Math.exp(-2.5 * dt)));
      if (d < 0.12 || k === 1) trip.path.shift(); if (!trip.path.length) { trip.t = TRIP; trip.from = w.h; } return;
    }
    trip.t += trip.out ? dt : -dt; const from = w.h; seated(car, clamp(trip.t, 0, TRIP));
    if (!trip.out && trip.t > 0.95) w.h = wrap(from + wrap(w.h - from) * (1 - Math.exp(-10 * dt)));
    if (trip.out && trip.t >= TRIP) { w.trip = null; w.door = w.sit = 0; } else if (!trip.out && trip.t <= 0) { w.enter(); w.seatedNow = true; }
  }
  w.turn = (by) => { if (by) { w.view = wrap(w.view + by); w.turned = 0; } };

  // input: x (to the right) and y (forward), -1 to 1, seen from the camera; run, jump true or false
  w.step = (dt, input, car, people = []) => {
    Object.assign(w.left, { x: car.x, y: car.y, z: car.z, h: car.h, vx: car.vx, vz: car.vz }); w.turned += dt;
    if (w.trip) { travel(dt, input, car); return; }
    const push = Math.min(1, far2(input.x, input.y)), want = push < 0.08 ? 0 : push * (input.run ? RUN : WALK);
    if (want) {
      const goal = w.view - Math.atan2(input.x, input.y); w.h = wrap(w.h + wrap(goal - w.h) * (1 - Math.exp(-(w.air ? 3 : 12) * dt)));
      const off = wrap(w.h - w.view); if (w.turned > 1.2 && Math.abs(off) < 2.4) w.view = wrap(w.view + off * (1 - Math.exp(-(input.run ? 2.1 : 1.5) * dt))); // the camera comes round behind
    }
    w.v += clamp(want - w.v, -(w.air ? 3 : 22) * dt, (w.air ? 3 : 16) * dt);
    if (input.jump && !jumped && !w.air) { w.vy = JUMP; w.air = 1e-3; } jumped = !!input.jump;
    const parts = Math.max(1, Math.ceil((w.v * dt) / 0.15)), wasX = w.x, wasZ = w.z;
    for (let n = 0; n < parts; n++) {
      let x = w.x - (Math.sin(w.h) * w.v * dt) / parts, z = w.z - (Math.cos(w.h) * w.v * dt) / parts;
      for (let k = 0; k < 2; k++) {
        const solids = world.solids(x, z); for (let i = 0; i < solids.length; i++) { const b = apart(solids[i], x, z, w.y, BODY); x = b.x; z = b.z; }
        const own = apart(carBox(car), x, z, w.y, BODY); x = own.x; z = own.z;
        for (const c of car.cars) if (Math.abs(c.x - x) < 9 && Math.abs(c.z - z) < 9) { const b = apart(carBox(c), x, z, w.y, BODY); x = b.x; z = b.z; }
      }
      for (const p of people) { const dx = x - p.x, dz = z - p.z, d = far2(dx, dz); if (d < 0.6 && d > 1e-3 && Math.abs(p.y - w.y) < 1.5) { x += (dx / d) * (0.6 - d) * 0.5; z += (dz / d) * (0.6 - d) * 0.5; } }
      x = clamp(x, -HALF + 5, HALF - 5); z = clamp(z, -HALF + 5, HALF - 5);
      const free = (a, b) => { const g = world.ground(a, b, w.y); return g > -0.45 && g < w.y + 0.55; }; // no walls to climb, no swimming
      if (free(x, z)) { w.x = x; w.z = z; } else if (free(x, w.z)) w.x = x; else if (free(w.x, z)) w.z = z;
    }
    w.vx = (w.x - wasX) / dt; w.vz = (w.z - wasZ) / dt; w.speed = far2(w.vx, w.vz); if (w.speed < w.v * 0.3) w.v = Math.max(w.speed, w.v - 30 * dt); // stands before a wall
    const g = world.ground(w.x, w.z, w.y);
    if (w.air || w.y > g + 0.35) { w.air += dt; w.vy -= FALL * dt; w.y += w.vy * dt; if (w.y <= g && w.vy <= 0) { w.y = g; w.vy = 0; w.air = 0; w.landed = true; } }
    else { w.y += (g - w.y) * (1 - Math.exp(-20 * dt)); w.vy = 0; }
    const was = Math.floor(w.phase / Math.PI); w.phase += pace(w.v) * dt; if (!w.air && Math.floor(w.phase / Math.PI) !== was) w.steps++;
  };
  return w;
}
