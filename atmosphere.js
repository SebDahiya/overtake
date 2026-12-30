// The colour of a clear sky, worked out from how air and haze scatter sunlight. No drawing in here.
// The result is a small table: across is the angle to the sun around the horizon, up is the height above it.
export const WIDE = 48, TALL = 48;
const EARTH = 6360, TOP = 6440, AIR = [5.8e-3, 13.5e-3, 33.1e-3], OZONE = [0.65e-3, 1.88e-3, 0.085e-3], AIR_HIGH = 8, DUST_HIGH = 1.2; // kilometres
// Where a ray from height h (its cosine to the zenith is mu) leaves the air
const leave = (r, mu) => -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + TOP * TOP));
// Air, dust and ozone passed on the way out
function passed(r, mu, out) {
  const len = leave(r, mu), n = 8; let a = 0, d = 0, o = 0;
  for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, t = len * u * u, dt = (len * 2 * u) / n, h = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * mu * t) - EARTH); a += Math.exp(-h / AIR_HIGH) * dt; d += Math.exp(-h / DUST_HIGH) * dt; o += Math.max(0, 1 - Math.abs(h - 25) / 15) * dt; }
  out[0] = a; out[1] = d; out[2] = o;
}
// high: height of the sun in radians. haze: how much dust there is, 0.004 is a clear day.
export function skyTable(high, haze = 0.006) {
  const data = new Float32Array(WIDE * TALL * 4), sx = Math.cos(high), sy = Math.sin(high), out = [0, 0, 0], g = 0.76;
  for (let j = 0; j < TALL; j++) for (let i = 0; i < WIDE; i++) {
    const y = Math.max(0.004, (j / (TALL - 1)) ** 2), half = i / (WIDE - 1), around = 1 - 2 * half * half, flat = Math.sqrt(1 - y * y);
    const mu = flat * around * sx + y * sy, r0 = EARTH + 0.05, len = leave(r0, y), n = 18, sum = [0, 0, 0], dim = [0, 0, 0]; let a = 0, d = 0, o = 0;
    const air = 0.0597 * (1 + mu * mu), dust = (0.1194 * (1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n, t = len * u * u, dt = (len * 2 * u) / n, r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * y * t), h = r - EARTH, da = Math.exp(-h / AIR_HIGH) * dt, dd = Math.exp(-h / DUST_HIGH) * dt;
      a += da / 2; d += dd / 2; passed(r, Math.max(-0.02, (r0 * sy + t * mu) / r), out);
      for (let c = 0; c < 3; c++) { const through = Math.exp(-(AIR[c] * (a + out[0]) + haze * 1.1 * (d + out[1]) + OZONE[c] * (o + out[2]))); sum[c] += through * (da * AIR[c] * (air + 0.02) + dd * haze * (dust + 0.012)); } // the small extra is light scattered more than once
      a += da / 2; d += dd / 2; o += Math.max(0, 1 - Math.abs(h - 25) / 15) * dt;
    }
    data.set([sum[0], sum[1], sum[2], 1], (j * WIDE + i) * 4);
  }
  return data;
}
// Reads the table like the shader does. around: cosine of the angle to the sun around the horizon.
export function readSky(data, y, around) {
  const j = Math.round(Math.sqrt(Math.min(1, Math.max(0, y))) * (TALL - 1)), i = Math.round(Math.sqrt((1 - around) / 2) * (WIDE - 1)), k = (j * WIDE + i) * 4;
  return [data[k], data[k + 1], data[k + 2]];
}
