// Game rules only. No drawing in here, so the tests can run it in Node.
// The player stays at z = 0. Ahead is negative z. Distances in metres, speeds in m/s.

export const LANES = [-3.3, 0, 3.3];
export const X_LIMIT = 4.65;
export const SPAWN_Z = -200;
export const CRUISE = 44;
export const TOP = 64;
export const SLOW = 14;

export const TYPES = {
  sedan: { w: 2.1, l: 4.8, v: 26 },
  coupe: { w: 2.0, l: 4.4, v: 26 },
  muscle: { w: 2.05, l: 4.6, v: 26, weaves: true },
  truck: { w: 2.3, l: 7.4, v: 26 },
  fuel: { w: 1.5, l: 1.3, v: 26 },
};
const PLAYER = { w: 2.05, l: 4.6 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const toward = (v, t, step) => (v < t ? Math.min(t, v + step) : Math.max(t, v - step));

export function createSim(rand = Math.random) {
  const s = {
    phase: 'ready', // ready, playing, over
    x: 0, vx: 0, v: CRUISE, yaw: 0,
    fuel: 100, score: 0, distance: 0, passed: 0,
    spin: 0, safe: 0, scraping: 0, boosting: false,
    cars: [], events: [], nextFuel: 450, id: 0,
  };
  let scoreMetres = 0;

  const level = () => clamp(s.distance / 9000, 0, 1);
  const inLane = (c, lane) => c.lane === lane || c.from === lane;

  function laneClear(lane, z, room, skip) {
    return !s.cars.some((c) => c !== skip && !c.hit && inLane(c, lane) && Math.abs(c.z - z) < room);
  }

  function add(type, lane, z) {
    const spec = TYPES[type];
    const base = spec.v + rand() * 0.4 - 0.2;
    s.cars.push({
      id: s.id++, type, ...spec, lane, from: lane, x: LANES[lane], z, base, v: base,
      yaw: 0, vx: 0, signal: 0, wait: 0.6 + rand() * 1.6, passed: false, hit: 0,
    });
  }

  // Traffic comes in rows. A row leaves at least one lane open, and there is room
  // to change lane before the next one, so there is always a way through.
  function row(z) {
    const lane = Math.floor(rand() * 3);
    if (s.phase === 'playing' && s.distance > s.nextFuel) {
      s.nextFuel = s.distance + 520 + rand() * 260;
      return add('fuel', lane, z);
    }
    const pair = rand() < 0.22 + 0.4 * level();
    const r = rand(), weave = pair ? 0 : 0.2 + 0.25 * level();
    add(r < weave ? 'muscle' : r < weave + 0.15 ? 'truck' : r < 0.68 ? 'sedan' : 'coupe', lane, z);
    if (pair) add(rand() < 0.5 ? 'sedan' : 'coupe', (lane + 1 + Math.floor(rand() * 2)) % 3, z + rand() * 3 - 1.5);
  }

  function fill() {
    let far = 0;
    for (const c of s.cars) if (c.z < far) far = c.z;
    const gap = () => 33 - 6 * level() + rand() * (22 - 10 * level());
    let next = Math.min(far, -60) - gap();
    while (next > SPAWN_Z) {
      row(next);
      next -= gap();
    }
  }

  // A weaving car may only move if the row it ends up in still has a way round it.
  function mayMove(c, to) {
    return laneClear(to, c.z, 15, c) && !s.cars.some((o) => {
      const d = Math.abs(o.z - c.z);
      return o !== c && !o.hit && o.lane !== to && d > 4 && d < 19;
    });
  }

  function moveTraffic(dt) {
    for (const c of s.cars) {
      if (c.hit) {
        c.hit += dt;
        c.v = toward(c.v, 0, 16 * dt);
        c.x += c.vx * dt;
        c.vx *= Math.exp(-2.5 * dt);
        c.yaw += c.vx * 0.9 * dt;
        c.z += (s.v - c.v) * dt;
        continue;
      }
      let target = c.base;

      // Keep a gap to whatever is ahead in the same lane.
      for (const o of s.cars) {
        if (o === c || o.z >= c.z) continue;
        if (!(inLane(o, c.lane) || inLane(o, c.from))) continue;
        const gap = c.z - o.z - (c.l + o.l) / 2;
        if (gap < 3) target = Math.min(target, o.v - 3);
        else if (gap < 11) target = Math.min(target, o.v);
      }
      if (c.z > 0 && Math.abs(c.x - s.x) < 2.6) {
        const gap = c.z - (c.l + PLAYER.l) / 2;
        if (gap < 14) target = Math.min(target, s.v - (gap < 5 ? 4 : 0));
      }

      c.v = Math.max(0, toward(c.v, target, (target < c.v ? 24 : 6) * dt));

      // Weaving cars signal first, then change lane.
      if (c.weaves && c.z < -14 && c.z > -130) {
        if (c.signal) {
          c.wait -= dt;
          if (c.wait <= 0) {
            const to = c.lane + c.signal;
            if (mayMove(c, to)) { c.from = c.lane; c.lane = to; }
            c.signal = 0;
            c.wait = 1.6 + rand() * 2;
          }
        } else if (c.from === c.lane) {
          c.wait -= dt;
          if (c.wait <= 0) {
            c.signal = c.lane === 0 ? 1 : c.lane === 2 ? -1 : rand() < 0.5 ? -1 : 1;
            c.wait = 0.7;
          }
        }
      } else c.signal = 0;

      const dx = LANES[c.lane] - c.x;
      const move = clamp(dx * 3, -3.6, 3.6);
      c.x += move * dt;
      c.yaw = -move * 0.05;
      if (Math.abs(dx) < 0.08) c.from = c.lane;
      c.z += (s.v - c.v) * dt;
    }
    s.cars = s.cars.filter((c) => c.z < 34 && c.z > SPAWN_Z - 60);
  }

  function contacts() {
    for (const c of s.cars) {
      if (c.hit || c.taken) continue;
      const dx = Math.abs(c.x - s.x);
      const nearX = dx < (c.w + PLAYER.w) / 2 - 0.18;
      const nearZ = Math.abs(c.z) < (c.l + PLAYER.l) / 2 - 0.2;
      if (c.type === 'fuel') {
        if (dx < 2 && nearZ) {
          c.taken = true;
          s.fuel = Math.min(100, s.fuel + 28);
          s.events.push({ type: 'fuel', x: c.x, z: c.z });
        }
        continue;
      }
      if (nearX && nearZ && !s.safe) {
        c.hit = 0.001;
        const side = Math.sign(c.x - s.x) || (rand() < 0.5 ? -1 : 1);
        c.vx = side * 5;
        c.v = Math.max(c.v, s.v * 0.85);
        s.vx = -side * 5;
        s.v *= 0.55;
        s.spin = 1.1;
        s.safe = 2.6;
        s.fuel = Math.max(0, s.fuel - 10);
        s.events.push({ type: 'crash', x: (c.x + s.x) / 2, z: c.z / 2 });
      } else if (!c.passed && c.z > 1.5) {
        c.passed = true;
        if (s.spin || s.safe) continue;
        s.passed++;
        const close = dx < 2.85;
        s.score += close ? 100 : 50;
        s.events.push({ type: close ? 'close' : 'pass', x: c.x, z: c.z });
      }
    }
    s.cars = s.cars.filter((c) => !c.taken);
  }

  // input: steer from -1 to 1, gas and brake true or false
  s.step = (dt, input) => {
    if (s.phase === 'over') {
      s.v = toward(s.v, 0, 20 * dt);
      moveTraffic(dt);
      return;
    }
    const playing = s.phase === 'playing';
    const steer = playing && !s.spin ? clamp(input.steer || 0, -1, 1) : 0;
    const dry = playing && s.fuel <= 0;

    s.safe = Math.max(0, s.safe - dt);
    s.spin = Math.max(0, s.spin - dt);
    s.boosting = playing && !!input.gas && !input.brake && !dry && !s.spin;

    let target = CRUISE;
    if (s.boosting) target = TOP;
    if (playing && input.brake) target = SLOW;
    if (s.spin) target = 8;
    if (dry) target = 0;
    const rate = target > s.v ? 15 * (1.12 - s.v / (TOP * 1.12)) : dry ? 7 : input.brake || s.spin ? 26 : 9;
    s.v = toward(s.v, target, rate * dt);

    const grip = clamp(s.v / 26, 0, 1);
    s.vx += (steer * 9.5 * grip - s.vx) * (1 - Math.exp(-(s.spin ? 2 : 9) * dt));
    s.x += s.vx * dt;
    s.scraping = 0;
    if (Math.abs(s.x) > X_LIMIT) {
      s.scraping = Math.sign(s.x);
      s.x = X_LIMIT * s.scraping;
      s.vx = 0;
      if (s.v > 24) s.v = toward(s.v, 24, 24 * dt);
    }

    if (playing) {
      const metres = s.v * dt;
      s.distance += metres;
      scoreMetres += metres;
      while (scoreMetres >= 10) { scoreMetres -= 10; s.score += 1; }
      s.fuel = Math.max(0, s.fuel - (0.95 + 1.0 * level()) * (s.boosting ? 1.55 : 1) * dt);
    }

    moveTraffic(dt);
    if (playing) contacts();
    fill();

    if (playing && s.fuel <= 0 && s.v < 1) {
      s.phase = 'over';
      s.events.push({ type: 'over' });
    }
  };

  s.start = () => {
    Object.assign(s, {
      phase: 'playing', x: 0, vx: 0, v: 18, fuel: 100, score: 0, distance: 0, passed: 0,
      spin: 0, safe: 0, scraping: 0, cars: [], events: [], nextFuel: 450,
    });
    scoreMetres = 0;
    fill();
  };

  fill();
  return s;
}
