// What stands behind houses does not have to be drawn. The houses round the eye are kept as a skyline: how high the view is blocked,
// for every direction and for a few distances. city.js fills it once a frame, and everything that is drawn many times asks it.
// Houses count as a little smaller than they are and things as a little larger, so nothing goes missing when it comes into view.
const WAYS = 1024, SHELLS = [40, 70, 110, 160, 240, 400], ROOM = 2, TURN = WAYS / (2 * Math.PI), PER = SHELLS.length;
const line = new Float32Array(WAYS * PER), eye = { x: 0, y: 0, z: 0, on: true };
export const skyline = {
  set on(v) { eye.on = v; }, get on() { return eye.on; }, // for measuring
  start(x, y, z) { eye.x = x; eye.y = y; eye.z = z; line.fill(-1e9); },
  // A house: its middle, how it is turned (cosine, sine), half its width and depth, and the height that is solid all over
  add(x, z, c, s, hw, hd, top) {
    const dx = x - eye.x, dz = z - eye.z, u = dx * c - dz * s, v = dx * s + dz * c; // the eye looks at it from here, in the house's own directions
    if (Math.abs(u) < hw + 1 && Math.abs(v) < hd + 1) return;
    const middle = Math.atan2(dz, dx); let low = 0, high = 0, far = 0;
    for (let k = 0; k < 4; k++) {
      const a = k & 1 ? hw : -hw, b = k & 2 ? hd : -hd, px = dx + a * c + b * s, pz = dz - a * s + b * c; let w = Math.atan2(pz, px) - middle; if (w > Math.PI) w -= 2 * Math.PI; else if (w < -Math.PI) w += 2 * Math.PI;
      if (w < low) low = w; if (w > high) high = w; const d = px * px + pz * pz; if (d > far) far = d;
    }
    far = Math.sqrt(far); let shell = 0; while (shell < PER && SHELLS[shell] < far) shell++; if (shell === PER) return;
    const rise = (top - eye.y) / far, to = Math.floor((middle + high) * TURN);
    for (let i = Math.ceil((middle + low) * TURN); i < to; i++) { const k = (i & (WAYS - 1)) * PER + shell; if (rise > line[k]) line[k] = rise; }
  },
  done() { for (let i = 0; i < line.length; i += PER) for (let k = 1; k < PER; k++) if (line[i + k - 1] > line[i + k]) line[i + k] = line[i + k - 1]; },
  // Is a round thing (middle, radius, highest point) fully behind houses?
  hides(x, z, r, top) {
    if (!eye.on) return false;
    const dx = x - eye.x, dz = z - eye.z, d = Math.sqrt(dx * dx + dz * dz), near = d - r - ROOM; if (near < SHELLS[0]) return false;
    let shell = PER - 1; while (SHELLS[shell] > near) shell--;
    const up = top + 0.5 - eye.y, rise = up / (up > 0 ? near : d + r), half = Math.asin(Math.min(1, (r + ROOM) / d)), a = Math.atan2(dz, dx), to = Math.floor((a + half) * TURN);
    for (let i = Math.floor((a - half) * TURN); i <= to; i++) if (line[(i & (WAYS - 1)) * PER + shell] <= rise) return false;
    return true;
  },
};
// The height up to which a model is solid all over its ground plan. geometry: with its front at +z, w and d: the size of the plan
export function solidHeight(geometry, hw, hd) {
  const p = geometry.attributes.position.array, ix = geometry.index?.array, n = ix ? ix.length : p.length / 3, G = 7, tops = new Float32Array(G * G).fill(-1e9);
  for (let i = 0; i < n; i += 3) {
    const a = (ix ? ix[i] : i) * 3, b = (ix ? ix[i + 1] : i + 1) * 3, c = (ix ? ix[i + 2] : i + 2) * 3, ax = p[a], az = p[a + 2], ux = p[b] - ax, uz = p[b + 2] - az, vx = p[c] - ax, vz = p[c + 2] - az, det = ux * vz - uz * vx;
    if (Math.abs(det) < 1e-4) continue;
    for (let j = 0; j < G * G; j++) { const x = hw * ((j % G) / (G - 1) * 2 - 1) - ax, z = hd * (Math.floor(j / G) / (G - 1) * 2 - 1) - az, u = (x * vz - z * vx) / det, v = (ux * z - uz * x) / det; if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue; const y = p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]); if (y > tops[j]) tops[j] = y; }
  }
  return Math.min(...tops);
}
