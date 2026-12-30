// Procedural surface maps, made in code when the game starts. No image files.
//
// The contract, shared with surface.js:
// - One texture array, one layer per surface. Every layer tiles seamlessly in both directions.
// - R, G: tangent normal x and y. 128 is flat. +x points to +u, +y points to +v.
// - B: roughness, 0 is a mirror and 255 is fully matt.
// - A: brightness of the base colour. 128 leaves it unchanged, 64 halves it, 255 nearly doubles it.
// - TILE is the size of one repeat in metres. Road and grass must divide 60 (the chunk length).
// - No imports, no DOM, so it also runs in Node.

export const SURFACE = { plain: 0, asphalt: 1, grass: 2, roof: 3, plaster: 4, foliage: 5, stone: 6, metal: 7, paint: 8, rubber: 9, glass: 10, bark: 11 };
export const LAYERS = 12;
export const TILE = [2, 4, 5, 3, 3, 2, 2, 2, 2, 0.5, 2, 1];
export const SIZE = 512;

// How it works: every layer fills three fields, height H in metres, roughness R (0 to 255) and
// brightness C (1 is unchanged). finish() turns the height into normals and packs the texels.
// Everything is counted in repeats per tile, so a smaller size gives the same picture with less detail.
// Soft shapes are worked out at half size and enlarged with grow(), which is most of the speed.
// size must be a power of two.

const random = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const smooth = (a, b, x) => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};

const ANGLES = 256;
const COS = new Float32Array(ANGLES), SIN = new Float32Array(ANGLES);
for (let i = 0; i < ANGLES; i++) { COS[i] = Math.cos((i / ANGLES) * Math.PI * 2); SIN[i] = Math.sin((i / ANGLES) * Math.PI * 2); }

// Shared random numbers for things with an id, such as one stone or one roof tile.
const RND = new Float32Array(4096);
{ const r = random(77); for (let i = 0; i < RND.length; i++) RND[i] = r(); }

// Adds periodic gradient noise, fx by fy cells per tile, roughly -amp to amp.
// For one row the noise between two lattice columns is a blend of two straight lines, so each
// row first works out those lines and the inner loop stays very small.
function noise(out, size, fx, fy, amp, seed) {
  if (fx * 2 > size || fy * 2 > size) return out; // finer than the texels can show
  const rand = random(seed), gx = new Float32Array(fx * fy), gy = new Float32Array(fx * fy);
  for (let i = 0; i < gx.length; i++) { const a = (rand() * ANGLES) | 0; gx[i] = COS[a] * amp * 1.5; gy[i] = SIN[a] * amp * 1.5; }
  const first = new Uint16Array(fx + 1), part = new Float32Array(size), fade = new Float32Array(size);
  for (let c = 0; c <= fx; c++) first[c] = Math.ceil((c * size) / fx);
  for (let x = 0; x < size; x++) {
    const p = (x * fx) / size, t = p - Math.floor(p);
    part[x] = t; fade[x] = t * t * t * (t * (t * 6 - 15) + 10);
  }
  const slope = new Float32Array(fx + 1), base = new Float32Array(fx + 1);
  for (let y = 0; y < size; y++) {
    const p = (y * fy) / size, y0 = Math.floor(p), t = p - y0, f = t * t * t * (t * (t * 6 - 15) + 10);
    const a = y0 * fx, b = ((y0 + 1) % fy) * fx, row = y * size;
    for (let c = 0; c < fx; c++) {
      slope[c] = gx[a + c] + (gx[b + c] - gx[a + c]) * f;
      const top = gy[a + c] * t;
      base[c] = top + (gy[b + c] * (t - 1) - top) * f;
    }
    slope[fx] = slope[0]; base[fx] = base[0];
    for (let c = 0; c < fx; c++) {
      const s0 = slope[c], b0 = base[c], s1 = slope[c + 1] - s0, b1 = base[c + 1] - slope[c + 1] - b0;
      for (let x = first[c], end = first[c + 1]; x < end; x++) {
        const u = part[x];
        out[row + x] += s0 * u + b0 + (s1 * u + b1) * fade[x];
      }
    }
  }
  return out;
}

function fbm(out, size, fx, fy, octaves, amp, seed) {
  for (let o = 0; o < octaves; o++) noise(out, size, fx << o, fy << o, amp / (1 << o), seed + o * 31);
  return out;
}

// Doubles a field in both directions with straight blends.
function grow(out, field, half) {
  const size = half * 2, last = half - 1;
  for (let y = 0; y < half; y++) {
    const a = y * half, b = (y === last ? 0 : y + 1) * half, o = y * 2 * size;
    let p = field[a], q = field[b];
    for (let x = 0; x < half; x++) {
      const next = x === last ? 0 : x + 1, r = field[a + next], s = field[b + next], k = o + x * 2;
      out[k] = p; out[k + 1] = (p + r) * 0.5;
      out[k + size] = (p + q) * 0.5; out[k + size + 1] = (p + q + r + s) * 0.25;
      p = r; q = s;
    }
  }
  return out;
}

// Rounds off hard steps: every texel becomes the average of itself and its neighbours.
function soften(out, field, size) {
  for (let y = 0, i = 0; y < size; y++) {
    const up = y === size - 1 ? size - size * size : size, down = y ? -size : size * size - size;
    for (let x = 0; x < size; x++, i++) {
      const l = x ? i - 1 : i + size - 1, r = x < size - 1 ? i + 1 : i + 1 - size;
      out[i] = field[i] * 0.25 + (field[l] + field[r] + field[i + up] + field[i + down]) * 0.125
        + (field[l + up] + field[r + up] + field[l + down] + field[r + down]) * 0.0625;
    }
  }
  return out;
}

// Points for cellular noise, one per cell, with a margin of repeated cells so lookups never wrap.
const PAD = 4;
function points(fx, fy, jitter, seed) {
  const rand = random(seed), w = fx + PAD * 2, h = fy + PAD * 2;
  const jx = new Float32Array(fx * fy), jy = new Float32Array(fx * fy);
  for (let i = 0; i < jx.length; i++) { jx[i] = 0.5 + (rand() - 0.5) * jitter; jy[i] = 0.5 + (rand() - 0.5) * jitter; }
  const px = new Float32Array(w * h), py = new Float32Array(w * h), ids = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = ((y - PAD + fy * PAD) % fy) * fx + ((x - PAD + fx * PAD) % fx), i = y * w + x;
    px[i] = x + jx[c]; py[i] = y + jy[c]; ids[i] = c;
  }
  return { w, px, py, ids };
}

// Periodic cellular noise. near is the distance to the closest point in cells, gap is how much further
// the second closest is (0 on the border between two cells), id is the closest point.
// wx and wy bend the lookup (domain warping), by less than two cells. Texels where mask is 0 are skipped.
function cells(near, gap, id, size, fx, fy, jitter, seed, wx, wy, warp, mask) {
  const { w, px, py, ids } = points(fx, fy, jitter, seed);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    if (mask && mask[i] <= 0) { gap[i] = 9; continue; }
    const u = (x * fx) / size + PAD + wx[i] * warp, v = (y * fy) / size + PAD + wy[i] * warp;
    const c = (v | 0) * w + (u | 0);
    let d1 = 9, d2 = 9, best = c;
    for (let row = c - w - 1; row <= c + w; row += w) for (let k = row; k < row + 3; k++) {
      const dx = px[k] - u, dy = py[k] - v, d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; best = k; } else if (d < d2) d2 = d;
    }
    const a = Math.sqrt(d1);
    near[i] = a; gap[i] = Math.sqrt(d2) - a; id[i] = ids[best];
  }
}

// Cellular noise for separate round spots: squared distance to the closest point, and its id.
// Looks at four cells instead of nine, which is exact up to a distance of 1 - jitter / 2.
function spots(near, id, size, f, jitter, seed) {
  const { w, px, py, ids } = points(f, f, jitter, seed);
  for (let y = 0, i = 0; y < size; y++) {
    const v = (y * f) / size + PAD, row = ((v - 0.5) | 0) * w;
    for (let x = 0; x < size; x++, i++) {
      const u = (x * f) / size + PAD, a = row + ((u - 0.5) | 0), b = a + w;
      let dx = px[a] - u, dy = py[a] - v, d1 = dx * dx + dy * dy, best = a;
      dx = px[a + 1] - u; dy = py[a + 1] - v; let d = dx * dx + dy * dy; if (d < d1) { d1 = d; best = a + 1; }
      dx = px[b] - u; dy = py[b] - v; d = dx * dx + dy * dy; if (d < d1) { d1 = d; best = b; }
      dx = px[b + 1] - u; dy = py[b + 1] - v; d = dx * dx + dy * dy; if (d < d1) { d1 = d; best = b + 1; }
      near[i] = d1; id[i] = ids[best];
    }
  }
}

// Outlines for stamp(): half width along the length, from root to tip, stored as 1 / width.
const BLADE = new Float32Array(33), LEAF = new Float32Array(33), TROWEL = new Float32Array(33);
for (let i = 0; i < 33; i++) {
  const s = i / 32;
  BLADE[i] = Math.min(1, s * 6 + 0.4) * Math.sqrt(1 - s) * (1 - 0.3 * s);
  LEAF[i] = Math.pow(Math.sin(Math.PI * Math.pow(s, 0.75)), 0.85);
  TROWEL[i] = Math.pow(1 - Math.pow(Math.abs(s * 2 - 1), 4), 0.5);
  for (const shape of [BLADE, LEAF, TROWEL]) shape[i] = 1 / Math.max(1e-3, shape[i]);
}

// Lays one blade, leaf or trowel stroke on the field, only where it lies higher than what is there.
// Sizes and x, y are fractions of the tile, heights are metres. Wraps around the edges.
function stamp(H, C, R, size, shape, x, y, angle, length, width, z, rise, tilt, crown, shade, tipShade, rough) {
  const ca = COS[angle], sa = SIN[angle], len = length * size, half = Math.max(0.75, width * size * 0.5), mask = size - 1;
  const along = ca / len, across = sa / half;
  const cx = x * size, cy = y * size, ex = cx + ca * len, ey = cy + sa * len;
  const left = Math.min(cx, ex) - half, right = Math.max(cx, ex) + half;
  const y1 = Math.floor(Math.max(cy, ey) + half), flat = Math.abs(sa) < 0.02, steep = Math.abs(ca) < 0.02;
  for (let py = Math.ceil(Math.min(cy, ey) - half); py <= y1; py++) {
    const dy = py - cy, row = (py & mask) * size;
    let from = left, to = right;
    // Only the part of this row that crosses the stroke.
    if (!flat) { const m = cx + (dy * ca) / sa, r = Math.abs(half / sa); if (m - r > from) from = m - r; if (m + r < to) to = m + r; }
    if (!steep) {
      const p = cx - (dy * sa) / ca, q = p + len / ca, lo = p < q ? p : q, hi = p < q ? q : p;
      if (lo > from) from = lo; if (hi < to) to = hi;
    }
    const s0 = (dy * sa) / len, e0 = (dy * ca) / half;
    for (let px = Math.ceil(from); px <= to; px++) {
      const dx = px - cx, s = s0 + dx * along;
      if (s < 0 || s > 1) continue;
      const e = (e0 - dx * across) * shape[(s * 32) | 0], round = e * e;
      if (round > 1) continue;
      const top = z + rise * s + tilt * e + crown * (1 - round), i = row + (px & mask);
      if (top > H[i]) { H[i] = top; C[i] = shade + tipShade * s - round * 0.06; R[i] = rough; }
    }
  }
}

// Height to normals with wrapped central differences, then packs all four channels into one number
// (red in the lowest byte, as every browser stores it).
// limit softens cliffs such as a leaf edge, so no slope is steeper than that.
// Brightness is shifted so the layer averages 128 and the palette stays as it was.
function finish(texels, layer, size, H, R, C, limit) {
  const n = size * size, scale = size / (2 * TILE[layer]), soft = 1 + 1 / (limit * limit);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += C[i];
  const shift = 128.5 - (sum / n) * 128;
  for (let y = 0, i = 0, o = layer * n; y < size; y++) {
    const up = y === size - 1 ? size - n : size, down = y ? -size : n - size, end = i + size - 1;
    let left = H[end], here = H[i];
    for (; i <= end; i++, o++) {
      const right = H[i === end ? i + 1 - size : i + 1];
      const dx = (left - right) * scale, dy = (H[i + down] - H[i + up]) * scale;
      const k = 127 / Math.sqrt(1 + (dx * dx + dy * dy) * soft);
      let rough = R[i], light = C[i] * 128 + shift;
      if (rough < 0) rough = 0; else if (rough > 255) rough = 255;
      if (light < 0) light = 0; else if (light > 255) light = 255;
      texels[o] = ((128.5 + dx * k) | 0) | (((128.5 + dy * k) | 0) << 8) | ((rough | 0) << 16) | ((light | 0) << 24);
      left = here; here = right;
    }
  }
}

// The layers. Capital letters are full size fields, small letters half size ones, all shared scratch
// space that starts out dirty. a, b and d are cleared before each layer. Each returns its slope limit.

// Stones about 4 cm across, patches that are worn a little. Large differences in roughness look like
// puddles against a low sun, so they stay small. No cracks: they gave the 4 m repeat away.
function asphalt({ size, half, H, R, C, A, B, D, N, ID, a, b, d }) {
  fbm(a, half, 3, 3, 3, 1, 101); // broad unevenness
  noise(noise(b, half, 4, 3, 0.7, 131), half, 7, 6, 0.45, 132); // wear
  fbm(d, half, 5, 5, 4, 1, 141);
  for (let i = 0; i < b.length; i++) { b[i] = smooth(-0.25, 0.5, b[i]); }
  grow(A, a, half); grow(B, b, half); grow(D, d, half);
  spots(N, ID, size, 92, 0.75, 161);
  for (let i = 0; i < H.length; i++) {
    const r = RND[ID[i] & 4095], q = RND[(ID[i] * 7 + 13) & 4095] - 0.5, near = N[i];
    const worn = B[i], dome = near > 0.38 ? 0 : 1 - near / 0.38;
    H[i] = 0.0045 * dome * (0.45 + 0.55 * r) * (1 - 0.65 * worn) + A[i] * 0.004;
    R[i] = 224 - 14 * worn + q * 16 - dome * 6;
    C[i] = q * 0.36 * dome + dome * 0.06 + worn * 0.04 + A[i] * 0.03 + D[i] * 0.07;
  }
  return 4;
}

// Blades that lean together in clumps.
function grass({ size, half, H, R, C, A, a, b, d }) {
  fbm(a, half, 7, 7, 2, 1, 201); // clump height
  noise(b, half, 5, 5, 1, 211); // lean
  noise(d, half, 3, 3, 1, 221); // broad tone
  grow(A, a, half);
  for (let i = 0; i < H.length; i++) { H[i] = A[i] * 0.05 - 0.05; C[i] = 0.6 + A[i] * 0.15; }
  R.fill(240);
  const rand = random(231);
  for (let k = 0; k < 7000; k++) {
    const x = rand(), y = rand(), i = ((y * half) | 0) * half + ((x * half) | 0), up = a[i], tone = rand();
    const angle = ((b[i] * 1.1 + (rand() - 0.5) * 0.4 + 2) * ANGLES) & (ANGLES - 1);
    stamp(H, C, R, size, BLADE, x, y, angle, (0.17 + rand() * 0.16) / 5, (0.034 + rand() * 0.026) / 5,
      up * 0.05 + tone * 0.03 - 0.03, 0.035, 0, 0.007, 0.74 + up * 0.28 + tone * 0.24 + d[i] * 0.08, 0.3, 236 - tone * 20);
  }
  return 0.9;
}

// Staggered rows of clay tiles, each with a rounded lower lip facing -v.
function roof({ size, half, H, R, C, A, B, a, b }) {
  grow(A, fbm(a, half, 6, 6, 3, 1, 301), half); grow(B, noise(b, half, 40, 40, 1, 311), half);
  const cols = 10, rows = 8;
  for (let y = 0, i = 0; y < size; y++) {
    const q = (y * rows) / size, r0 = Math.floor(q), odd = (r0 & 1) * 0.5;
    for (let x = 0; x < size; x++, i++) {
      const u = (x * cols) / size, p = u + odd + 0.25, p2 = u + 0.75 - odd; // the quarter keeps joints off the border
      let row = r0, f = q - r0, col = Math.floor(p), a = p - col - 0.5;
      const col2 = Math.floor(p2), a2 = p2 - col2 - 0.5;
      let lip = 0.95 * a * a, above = 1 + 0.95 * a2 * a2 - f;
      if (f < lip) { above = lip - f; row = r0 ? r0 - 1 : rows - 1; f += 1; a = a2; col = col2; lip = 0.95 * a * a; } // still on the row below
      const id = (row * cols + (col % cols)) * 5, r1 = RND[id] - 0.5, r2 = RND[id + 1] - 0.5, r3 = RND[id + 2] - 0.5;
      const edge = f - lip, round = edge < 0.09 ? 1 - edge / 0.09 : 0, arch = 1 - 4 * a * a;
      const side = Math.abs(a), joint = side > 0.44 ? smooth(0.44, 0.5, side) : 0, shadow = above < 0.16 ? 1 - smooth(0, 0.16, above) : 0;
      H[i] = 0.024 * arch + 0.03 * (1 - f) + r1 * 0.01 + r3 * 0.02 * a - round * round * 0.008 - joint * 0.006 + B[i] * 0.0006;
      R[i] = 196 + r1 * 24 + A[i] * 16 + shadow * 14;
      C[i] = r2 * 0.3 + A[i] * 0.09 + B[i] * 0.03 - shadow * 0.34 - joint * 0.22 + arch * 0.08 + round * 0.06;
    }
  }
  return 2;
}

// Overlapping trowel strokes under a light sand finish.
function plaster({ size, half, H, R, C, B, a, b, d, h, r, c }) {
  fbm(a, half, 3, 3, 3, 1, 401); // stains
  noise(d, half, 14, 14, 1, 421); // bumps
  h.fill(-0.001); r.fill(225); c.fill(1);
  const rand = random(431);
  for (let k = 0; k < 520; k++) {
    const tone = rand();
    stamp(h, c, r, half, TROWEL, rand(), rand(), (rand() * ANGLES) | 0, (0.3 + rand() * 0.3) / 3, (0.14 + rand() * 0.12) / 3,
      rand() * 0.006, (rand() - 0.5) * 0.008, (rand() - 0.5) * 0.007, -0.002, 0.98 + tone * 0.08, 0, 218 + tone * 14);
  }
  soften(b, h, half);
  for (let i = 0; i < h.length; i++) { h[i] = b[i] + d[i] * 0.004; c[i] += a[i] * 0.07 + d[i] * 0.03; r[i] += a[i] * 10; }
  grow(H, h, half); grow(C, c, half); grow(R, r, half);
  B.fill(0); noise(B, size, 60, 60, 1, 411);
  for (let i = 0; i < H.length; i++) { H[i] += B[i] * 0.0012; C[i] += B[i] * 0.045; }
  return 4;
}

// Leaves piled up in clumps, dark in the gaps.
function foliage({ size, half, H, R, C, B, N, G, ID, a, b, d }) {
  noise(a, half, 6, 6, 1, 501); noise(d, half, 5, 5, 1, 502);
  cells(N, G, ID, half, 5, 5, 0.9, 511, a, d, 0.25);
  for (let i = 0; i < b.length; i++) b[i] = 1 - Math.min(1, N[i] * 1.25);
  grow(B, b, half);
  for (let i = 0; i < H.length; i++) H[i] = B[i] * 0.12 - 0.2;
  C.fill(0.35); R.fill(225);
  const rand = random(521);
  for (let k = 0; k < 1100; k++) {
    const x = rand(), y = rand(), up = b[((y * half) | 0) * half + ((x * half) | 0)], tone = rand(), gloss = rand();
    stamp(H, C, R, size, LEAF, x, y, (rand() * ANGLES) | 0, (0.13 + rand() * 0.09) / 2, (0.07 + rand() * 0.04) / 2,
      up * 0.12 + tone * 0.05 - 0.05, (rand() - 0.35) * 0.05, (rand() - 0.5) * 0.024, 0.006,
      0.48 + up * 0.6 + tone * 0.34, 0.16, gloss > 0.88 ? 165 : 205 + gloss * 20);
  }
  return 0.9;
}

// Poured concrete with small pits and speckle.
function stone({ size, half, H, R, C, A, B, D, N, ID, a, d }) {
  grow(A, fbm(a, half, 4, 4, 4, 1, 601), half); grow(D, noise(d, half, 22, 22, 1, 621), half);
  B.fill(0); fbm(B, size, 60, 60, 2, 1, 611);
  spots(N, ID, size, 24, 0.95, 631);
  for (let i = 0; i < H.length; i++) {
    const v = RND[ID[i]], radius = v < 0.62 ? 0 : 0.07 + (v - 0.62) * (v - 0.62) * 1.5;
    const pit = radius && N[i] < 0.1 ? 1 - smooth(radius * 0.4, radius, Math.sqrt(N[i]) + D[i] * 0.05) : 0;
    H[i] = A[i] * 0.008 + D[i] * 0.0016 + B[i] * 0.0008 - pit * 0.005;
    R[i] = 212 + A[i] * 18 + B[i] * 8 + pit * 22;
    C[i] = A[i] * 0.12 + D[i] * 0.08 + B[i] * 0.11 - pit * 0.26;
  }
  return 4;
}

// Brushed along u, with the faint crystal pattern of galvanising.
function metal({ size, half, H, R, C, A, B, D, N, G, ID, a, b, d }) {
  A.fill(0); noise(noise(A, size, 3, 90, 0.6, 701), size, 5, 200, 0.6, 702);
  noise(noise(b, half, 2, 28, 0.7, 711), half, 3, 5, 0.5, 712);
  noise(a, half, 12, 12, 1, 721);
  cells(N, G, ID, half, 18, 18, 1, 731, a, b, 0.15);
  for (let i = 0; i < d.length; i++) d[i] = RND[ID[i]] - 0.5;
  grow(B, b, half); grow(D, d, half);
  for (let i = 0; i < H.length; i++) {
    H[i] = A[i] * 0.0005 + B[i] * 0.0012;
    R[i] = 100 + A[i] * 20 + B[i] * 12 + D[i] * 20;
    C[i] = A[i] * 0.09 + B[i] * 0.07 + D[i] * 0.1;
  }
  return 4;
}

// Soft orange peel, faint smudges.
function paint({ half, H, R, C, A, a, b }) {
  grow(A, fbm(a, half, 3, 4, 4, 1, 801), half);
  noise(noise(b, half, 36, 36, 0.0004, 811), half, 70, 70, 0.00013, 812);
  grow(H, b, half);
  for (let i = 0; i < H.length; i++) { R[i] = 72.5 + A[i] * 13; C[i] = A[i] * 0.02; }
  return 4;
}

// Tread blocks between straight grooves along v, with a fine slit in each block.
function rubber({ size, half, H, R, C, A, B, a, b }) {
  grow(A, noise(a, half, 48, 48, 1, 901), half); grow(B, noise(b, half, 5, 5, 1, 911), half);
  const cols = 8, rows = 10;
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const u = (x * cols) / size, col = u | 0, side = u - col - 0.5, odd = col & 1;
    const v = (y * rows) / size + odd * 0.5 + side * (odd ? 0.35 : -0.35) + rows, row = v | 0;
    const across = Math.abs(side), along = Math.abs(v - row - 0.5);
    const block = across < 0.39 && along < 0.4 ? 1 : (1 - smooth(0.39, 0.45, across)) * (1 - smooth(0.4, 0.45, along));
    const slit = along < 0.05 && across < 0.32 ? (1 - smooth(0.02, 0.05, along)) * (1 - smooth(0.26, 0.32, across)) : 0;
    const top = block - slit * 0.5;
    H[i] = top * 0.005 + A[i] * 0.00012;
    R[i] = 214 + (1 - top) * 14 + A[i] * 7 + B[i] * 8;
    C[i] = top * 0.36 + RND[(row % rows) * cols + col + 900] * 0.06 + A[i] * 0.04 + B[i] * 0.05;
  }
  return 1.5;
}

// Nearly flat, faint wiped smears.
function glass({ half, H, R, C, A, a, b }) {
  noise(noise(a, half, 3, 9, 0.8, 1001), half, 5, 22, 0.4, 1002);
  grow(A, a, half); grow(H, noise(b, half, 4, 4, 0.0012, 1011), half);
  for (let i = 0; i < H.length; i++) { R[i] = 27.5 + A[i] * 8; C[i] = A[i] * 0.015; }
  return 4;
}

// Long plates along v with deep furrows between them.
function bark({ size, half, H, R, C, A, B, D, N, G, ID, a, b, d }) {
  fbm(a, half, 5, 3, 3, 1, 1101); fbm(d, half, 6, 4, 2, 1, 1111);
  B.fill(0); noise(noise(B, size, 36, 5, 0.7, 1121), size, 72, 10, 0.4, 1122); // fibres
  cells(N, G, ID, half, 9, 3, 0.95, 1131, a, d, 0.4);
  for (let i = 0; i < b.length; i++) { b[i] = smooth(0, 0.42, G[i]); d[i] = RND[ID[i] + 300] - 0.5; }
  grow(A, a, half); grow(C, b, half); grow(D, d, half);
  for (let i = 0; i < H.length; i++) {
    const plate = C[i], own = D[i];
    H[i] = plate * (0.015 + own * 0.006) + B[i] * 0.0016 + A[i] * 0.003;
    R[i] = 232 - plate * 18 + B[i] * 10;
    C[i] = plate * 0.44 + own * 0.16 + B[i] * 0.12 + A[i] * 0.08;
  }
  return 2;
}

const PAINTERS = { asphalt, grass, roof, plaster, foliage, stone, metal, paint, rubber, glass, bark };

export function makeSurfaceData(size = SIZE) {
  const n = size * size, half = size / 2, data = new Uint8Array(n * 4 * LAYERS), texels = new Uint32Array(data.buffer);
  const f = { size, half, ID: new Uint16Array(n) };
  for (const k of ['H', 'R', 'C', 'A', 'B', 'D', 'N', 'G']) f[k] = new Float32Array(n);
  for (const k of ['a', 'b', 'd', 'h', 'r', 'c']) f[k] = new Float32Array(half * half);
  texels.fill(0x80c88080, 0, n); // plain: flat, roughness 200
  for (const name in PAINTERS) {
    f.a.fill(0); f.b.fill(0); f.d.fill(0);
    const limit = PAINTERS[name](f);
    finish(texels, SURFACE[name], size, f.H, f.R, f.C, limit);
  }
  return data;
}
