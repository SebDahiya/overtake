import { LANES } from '../sim.js';

export const seeded = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const DT = 1 / 60;

// A driver that searches six seconds ahead. Every 0.4 s it may pick a lane and go or brake,
// and it keeps the 60 most promising routes. It never uses the faster pedal.
export function driver(s, state) {
  state.wait = (state.wait ?? 0) - DT;
  if (state.wait <= 0) {
    state.wait = 0.4;
    const cars = s.cars.filter((c) => !c.hit && c.z > -150 && c.z < 25);
    const step = 0.4 / 3;
    let beam = [{ x: s.x, v: s.v, z: 0, gain: 0, plan: null, got: null }];
    for (let turn = 0; turn < 15 && beam.length; turn++) {
      const next = new Map();
      for (const b of beam) for (const lane of [0, 1, 2]) for (const brake of [false, true]) {
        let { x, v, z, gain, got } = b, safe = true;
        for (let n = 1; n <= 3 && safe; n++) {
          const t = turn * 0.4 + n * step;
          v = brake ? Math.max(14, v - 24 * step) : Math.min(44, v + 6 * step);
          z += v * step;
          x += Math.max(-8, Math.min(8, (LANES[lane] - x) * 4)) * step;
          for (const c of cars) {
            const near = Math.min(Math.abs(c.x - x), Math.abs(LANES[c.lane] - x)), dz = Math.abs(c.z + z - c.v * t);
            if (c.type === 'fuel') { if (near < 1.6 && dz < 2.6 && got !== c.id) { got = c.id; gain += 70; } }
            else if (near < 2.3 && dz < (c.l + 4.6) / 2 + 1) { safe = false; break; }
          }
        }
        if (!safe) continue;
        const key = Math.round(x) * 1e4 + Math.round(v / 5) * 100 + Math.round((z + gain) / 4);
        const route = { x, v, z, gain, got, plan: b.plan ?? { lane, brake } };
        if (!next.has(key) || next.get(key).z + next.get(key).gain < z + gain) next.set(key, route);
      }
      const sorted = [...next.values()].sort((p, q) => q.z + q.gain + q.v * 0.5 - p.z - p.gain - p.v * 0.5);
      // Keep the leaders and a spread of slower ones, so waiting for a gap stays an option.
      beam = sorted.length <= 60 ? sorted : [...sorted.slice(0, 30), ...sorted.slice(30).filter((_, i, l) => i % Math.ceil(l.length / 30) === 0)];
      if (beam.length) state.plan = beam[0].plan;
      else state.plan = { lane: state.plan.lane, brake: true };
    }
  }
  const dx = LANES[state.plan.lane] - s.x;
  return { steer: Math.max(-1, Math.min(1, dx * 0.45)), gas: false, brake: state.plan.brake };
}

