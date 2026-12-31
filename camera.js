// The camera in all four views: behind the car, far behind it, on the bonnet and in the driver's seat.
// Everything that catches up does so on springs that are solved exactly, so 30 and 144 frames a second look the same.
import * as THREE from './vendor/three.min.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, ease = (k, dt) => 1 - Math.exp(-k * dt);

/* ---------- Springs ---------- */
export const spring = (x = 0) => ({ x, v: 0, to: x });
export function settle(s, x) { s.x = s.to = x; s.v = 0; }
// Moves s towards `to`. w is how quick it is, in radians a second, z how much it is held back: under 1 swings over a little.
// The goal is taken to move evenly since the last call. That makes the result independent of the frame rate.
export function follow(s, to, w, z, dt) {
  const pace = (to - s.to) / dt, lag = (2 * z * pace) / w, turn = w * Math.sqrt(1 - z * z), k = Math.exp(-z * w * dt), c = Math.cos(turn * dt), q = Math.sin(turn * dt);
  const a = s.x - s.to + lag, b = (s.v - pace + z * w * a) / turn;
  s.x = to - lag + k * (a * c + b * q); s.v = pace + k * ((turn * b - z * w * a) * c - (z * w * b + turn * a) * q); s.to = to;
  return s.x;
}
// 0 to 1, how fast it feels. Little below 120 km/h, then it climbs quickly; slower cars get there earlier.
export const rushAt = (speed, top) => smooth(27, clamp(top, 48, 82) * 0.98, speed);

const VIEWS = [{ back: 5.6, up: 1.92, aim: 0.98 }, { back: 9, up: 3.45, aim: 0.95 }]; // close and far
const ROOM = 0.4; // metres kept free round the camera

// settings: { fov, distance }, read every frame. calm: true, or a media query whose `matches` is read every frame.
// seat: { group, body }, the eyes of the driver and the leaning body of the car; only the inside view needs it.
export function createCamera({ camera, world, settings = {}, calm = false, seat = null }) {
  const turn = spring(), high = spring(), push = spring(), dip = spring(), swing = spring(), bend = spring(), roll = spring(), slope = spring(), wide = spring(), hurry = spring(), glance = spring();
  const all = [turn, high, push, dip, swing, bend, roll, slope, wide, hurry, glance];
  const eye = new THREE.Vector3(), aim = new THREE.Vector3(), head = new THREE.Quaternion(), nod = new THREE.Euler();
  let snap = true, time = 0, room = 1, buzz = 0, kick = 0;
  // Shaking from a few slow and quick waves instead of new chance every frame, so it is the same at every frame rate
  const wave = (a) => Math.sin(time * 41 + a) * 0.5 + Math.sin(time * 63.7 + a * 2.3) * 0.32 + Math.sin(time * 23.3 + a * 4.1) * 0.4;
  const go = (s, to, w, z, dt) => (snap ? settle(s, to) : follow(s, to, w, z, dt));

  /* ---------- Walls ---------- */
  // How much of the way from the car to the camera is free, 0 to 1
  function free(x0, z0, x1, z1, y) {
    const dx = x1 - x0, dz = z1 - z0, far = Math.hypot(dx, dz), steps = Math.max(1, Math.ceil(far / 3)); let best = 1;
    for (let i = 0; i <= steps; i++) {
      const list = world.solids(x0 + (dx * i) / steps, z0 + (dz * i) / steps);
      for (let j = 0; j < list.length; j++) {
        const o = list[j]; let t = 1;
        if (o.y0 !== undefined && y < o.y0 - ROOM) continue;
        if (o.box) {
          if (y > (o.y1 ?? (o.y ?? 0) + 3.5 + (o.type > 2 ? 30 : 0)) + ROOM) continue;
          const c = Math.cos(o.turn), q = Math.sin(o.turn), ox = x0 - o.x, oz = z0 - o.z, lx = ox * c - oz * q, lz = ox * q + oz * c, mx = dx * c - dz * q, mz = dx * q + dz * c, hw = o.hw + ROOM, hd = o.hd + ROOM;
          if (Math.abs(lx) < hw && Math.abs(lz) < hd) { if (Math.abs(lx) < o.hw && Math.abs(lz) < o.hd) continue; t = lx * mx + lz * mz > 0 ? 1 : 0.25; } // the car leans on this wall
          else {
            let near = 0, end = 1;
            if (Math.abs(mx) > 1e-6) { const a = (-hw - lx) / mx, b = (hw - lx) / mx; near = Math.max(near, Math.min(a, b)); end = Math.min(end, Math.max(a, b)); } else if (Math.abs(lx) > hw) continue;
            if (Math.abs(mz) > 1e-6) { const a = (-hd - lz) / mz, b = (hd - lz) / mz; near = Math.max(near, Math.min(a, b)); end = Math.min(end, Math.max(a, b)); } else if (Math.abs(lz) > hd) continue;
            if (near < end) t = near;
          }
        } else if (o.wall) { // rails and fences are low, the camera looks over them. Only walls that say how high they are count
          if (o.y1 === undefined || y > o.y1 + ROOM) continue;
          const wx = o.x1 - o.x0, wz = o.z1 - o.z0, d = dx * wz - dz * wx; if (Math.abs(d) < 1e-6) continue;
          const a = ((o.x0 - x0) * wz - (o.z0 - z0) * wx) / d, b = ((o.x0 - x0) * dz - (o.z0 - z0) * dx) / d;
          if (a > 0 && b > -0.02 && b < 1.02) t = a - ((ROOM + (o.r ?? 0)) * Math.hypot(wx, wz)) / Math.abs(d);
        } else if (o.r > 0.8) { // rocks. Trunks and poles are too thin to stop for
          if (y > (o.y1 ?? (o.y ?? world.land(o.x, o.z)) + o.r) + ROOM) continue;
          const r = o.r + ROOM, ox = x0 - o.x, oz = z0 - o.z, b = (ox * dx + oz * dz) / (far * far || 1), c = (ox * ox + oz * oz - r * r) / (far * far || 1), d = b * b - c;
          if (c > 0 && d > 0 && b < 0) t = -b - Math.sqrt(d);
        }
        if (t < best) best = t;
      }
    }
    return Math.max(best, 0);
  }

  /* ---------- The start screen: a slow walk round the car ---------- */
  function show(sim) {
    const tall = camera.aspect < 0.8, a = sim.h + 0.42 + (calm === true || calm?.matches ? 0 : Math.sin(time * 0.12) * 0.3), r = (tall ? 11 : 3.3) + (sim.car.length - 4.6) + Math.max(0, sim.car.tall - 1.3) * 1.6, off = camera.aspect > 1.2 ? 0.15 : 0; // close, so that the car stands large behind the tiles
    eye.set(sim.x - Math.sin(a) * r, 0, sim.z - Math.cos(a) * r); eye.y = Math.max(world.ground(eye.x, eye.z, sim.y + 1) + 0.5, sim.y + (tall ? 1.25 : 1.05));
    aim.set(sim.x + Math.cos(a) * off, sim.y + (tall ? -3.1 : 0.56), sim.z - Math.sin(a) * off);
    camera.position.copy(eye); camera.up.set(0, 1, 0); camera.lookAt(aim);
  }

  const cam = {
    h: 0, rush: 0, fresh: true, // h: where the camera looks. fresh: the view jumped, whoever sorts things by distance sets it back to false
    get kick() { return kick; }, set kick(v) { kick = clamp(v, 0, 1); },
    cut() { snap = true; },
    // view: 0 behind, 1 far behind, 2 bonnet, 3 driver's seat. phase: 'ready', 'playing', 'over'
    update(sim, dt, view = 0, phase = sim.phase) {
      dt = clamp(dt, 1e-4, 0.1); time += dt;
      const still = calm === true || !!calm?.matches, base = settings.fov ?? 70, narrow = camera.aspect < 0.8;
      let fov = 48; const ready = phase === 'ready', seated = !ready && view === 3 && !!seat && !sim.on; // sim.on: the player on foot, who has no seat
      if (ready) { show(sim); cam.h = Math.atan2(camera.position.x - sim.x, camera.position.z - sim.z); cam.rush = 0; snap = true; }
      else {
        if (snap) { cam.fresh = true; room = 1; for (const s of all) s.v = 0; }
        const spec = sim.car, chase = view < 2, moves = still || view === 2 ? 0 : 1, speed = sim.speed, ax = sim.ax || 0, ay = sim.ay || 0;
        const flow = smooth(3, 9, speed) * (sim.ahead > 0 ? 1 : 0), away = flow ? wrap(Math.atan2(-sim.vx, -sim.vz) - sim.h) * flow : 0; // the angle between the car and its way: large in a slide
        const fast = clamp(speed / 33, 0, 1); go(hurry, rushAt(speed, spec.top), 5, 0.95, dt); const rush = cam.rush = clamp(hurry.x, 0, 1);

        // Weight: the camera falls back when the car pulls, comes close and low when it brakes, and swings to the outside of a bend
        go(push, moves * clamp(ax * (ax > 0 ? 0.105 : 0.06), -1.15, 1.35), ax > 0 ? 4.2 : 6.5, 0.78, dt);
        go(dip, moves * clamp(-ax * 0.02, -0.12, 0.38), 7, 0.7, dt);
        go(swing, moves * clamp(-ay * 0.034, -0.55, 0.55), 5, 0.8, dt);
        go(roll, moves * clamp(sim.yaw * speed * 0.0013, -0.04, 0.04), 5, 0.8, dt);
        go(bend, clamp(sim.yaw * (still ? 0.06 : 0.13), -0.15, 0.15), 5, 0.9, dt);
        go(slope, clamp(sim.pitch, -0.4, 0.4), chase ? 7 : 16, 0.9, dt);
        // The view opens with speed, and once more while the car pulls hard
        go(wide, fast * 6 + rush * 16 + (still ? 0 : clamp(ax, 0, 14) * 0.42 + (sim.gas || 0) * 2 * fast - clamp(-ax, 0, 20) * 0.16), 4.5, 0.85, dt);

        // Heading. In a slide it goes with the way of the car, so its side shows.
        // During a G-Turn the outside cameras stay where they are, so the car is seen turning
        const want = chase && sim.pivot ? turn.x : sim.h + (chase ? clamp(away, -1, 1) * 0.72 : 0), goal = turn.to + wrap(want - turn.to);
        if (snap) settle(turn, want); else if (Math.abs(goal - turn.x) > 2.6) settle(turn, goal); else follow(turn, goal, chase ? 10.5 + 5 * fast : 60, 0.92, dt);
        go(high, sim.y, chase ? (sim.air > 0.1 ? 9 : 22) : 60, 0.92, dt);
        if (high.x < sim.y - 1.1 || high.x > sim.y + 1.6) high.x = clamp(high.x, sim.y - 1.1, sim.y + 1.6);
        cam.h = wrap(turn.x);

        // Shaking: a hit, the wind at speed and the ground
        kick = Math.max(0, kick - dt * 1.7);
        buzz += (((sim.air ? 0 : (sim.onRoad ? 0.35 : 1) * Math.min(1, speed / 18) * (0.12 + (sim.rough || 0))) + rush * rush * 0.55) - buzz) * ease(9, dt);
        const j = still ? 0 : kick * kick * 7 + buzz;

        if (seated) { // the eyes move with the car, look a little into the bend, and sway with the forces
          const s = seat.group.position; go(glance, clamp(away * 0.6 - sim.steer * 0.1, -0.5, 0.5), 7, 0.9, dt);
          seat.body.updateWorldMatrix(true, false);
          camera.position.set(s.x + swing.x * 0.075, s.y + wave(1) * j * 0.0022, s.z + push.x * 0.045).applyMatrix4(seat.body.matrixWorld);
          seat.body.getWorldQuaternion(camera.quaternion); camera.quaternion.multiply(head.setFromEuler(nod.set(-0.055 + wave(3) * j * 0.0008, glance.x, 0, 'YXZ')));
          fov = base + wide.x * 0.5;
        } else {
          const fx = -Math.sin(turn.x), fz = -Math.cos(turn.x), v = VIEWS[view] ?? VIEWS[0], tall = Math.max(0, spec.tall - 1.3);
          if (chase) {
            const back = Math.max(2.4, (v.back + tall * 1.3 + (spec.length - 4.6) * 0.6) * (settings.distance ?? 1) + (narrow ? 1.4 : 0) - rush * 0.75 + push.x), up = v.up + tall * 0.75 - rush * 0.2 - dip.x;
            eye.set(sim.x - fx * back - fz * swing.x, high.x + up, sim.z - fz * back + fx * swing.x);
            const open = free(sim.x, sim.z, eye.x, eye.z, eye.y); room = snap ? open : Math.min(open, room + (open - room) * ease(2.6, dt)); // in at once, out slowly
            if (room < 1) { eye.x = sim.x + (eye.x - sim.x) * room; eye.z = sim.z + (eye.z - sim.z) * room; eye.y += (1 - room) * 0.8; }
            const mx = (eye.x + sim.x) / 2, mz = (eye.z + sim.z) / 2; // never in the ground, nor behind a hill top
            eye.y = Math.max(eye.y, world.ground(eye.x, eye.z, eye.y) + 0.7, world.land(eye.x, eye.z) + 0.7, world.land(mx, mz) + 0.55, 0.6);
          } else eye.set(sim.x + fx * spec.eye[1], high.x + spec.eye[0], sim.z + fz * spec.eye[1]);
          const reach = 7, look = turn.x + bend.x, lift = Math.tan(slope.x) * reach * (chase ? 0.55 : 1);
          aim.set(sim.x - Math.sin(look) * reach, high.x + (chase ? v.aim + tall * 0.6 - dip.x * 0.9 + (narrow ? 0.4 : 0) : spec.eye[0] - 0.07) + lift, sim.z - Math.cos(look) * reach);
          camera.position.set(eye.x + wave(0) * j * 0.004, eye.y + wave(2) * j * 0.005, eye.z + wave(5) * j * 0.004);
          camera.up.set(0, 1, 0); camera.lookAt(aim);
          if (j) camera.rotateX(wave(7) * j * 0.0011);
          camera.rotateZ(roll.x + wave(9) * j * 0.0009);
          fov = base + wide.x;
        }
        snap = false;
      }
      camera.near = seated ? 0.2 : 0.4;
      // On narrow screens keep at least 50 degrees from side to side
      const least = camera.aspect < 1 ? (2 * Math.atan(Math.tan((50 * Math.PI) / 360) / camera.aspect) * 180) / Math.PI + (ready ? 0 : wide.x * 0.6) : 0;
      camera.fov = clamp(Math.max(fov, least), 30, 112);
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    },
  };
  return cam;
}
