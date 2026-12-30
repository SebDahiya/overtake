import test from 'node:test';
import assert from 'node:assert/strict';
import { SURFACE, LAYERS, TILE, SIZE, makeSurfaceData } from '../textures.js';

const start = performance.now(), data = makeSurfaceData(SIZE), took = performance.now() - start;
const N = SIZE * SIZE, names = Object.keys(SURFACE);
const at = (layer, x, y, c) => data[(layer * N + y * SIZE + x) * 4 + c];
const channel = (layer, c) => { const out = new Uint8Array(N); for (let i = 0; i < N; i++) out[i] = data[(layer * N + i) * 4 + c]; return out; };
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const share = (a, p) => a.slice().sort()[Math.floor((a.length - 1) * p)];

test('the contract holds', () => {
  assert.equal(LAYERS, 12); assert.equal(TILE.length, LAYERS); assert.equal(SIZE, 512);
  assert.deepEqual(Object.values(SURFACE), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(60 % TILE[SURFACE.asphalt], 0); assert.equal(60 % TILE[SURFACE.grass], 0);
  assert.ok(data instanceof Uint8Array);
  assert.equal(data.length, N * 4 * LAYERS);
});

// Measured at about 0.4 s. The limit is loose because the other tests run at the same time.
test('it is quick enough for page load', () => assert.ok(took < 3000, `${took.toFixed(0)} ms`));

test('it gives the same picture every time, and works at other sizes', () => {
  assert.ok(Buffer.from(data.buffer).equals(Buffer.from(makeSurfaceData(SIZE).buffer)));
  for (const size of [64, 128, 256, 1024]) assert.equal(makeSurfaceData(size).length, size * size * 4 * LAYERS);
});

// The step across the border must look like any other step between neighbouring rows or columns.
test('every layer wraps without a seam', () => {
  for (const name of names) for (let c = 0; c < 4; c++) for (const across of [true, false]) {
    const steps = [];
    for (let i = 0; i < SIZE; i++) {
      const next = (i + 1) % SIZE;
      let sum = 0;
      for (let j = 0; j < SIZE; j++) sum += Math.abs(across ? at(SURFACE[name], i, j, c) - at(SURFACE[name], next, j, c) : at(SURFACE[name], j, i, c) - at(SURFACE[name], j, next, c));
      steps.push(sum / SIZE);
    }
    const border = steps.pop(), largest = Math.max(...steps);
    assert.ok(border <= largest * 1.05 + 0.1, `${name} channel ${c} ${across ? 'u' : 'v'}: border ${border.toFixed(2)}, largest inside ${largest.toFixed(2)}`);
  }
});

test('normals are valid and flat on average', () => {
  for (const name of names) {
    const r = channel(SURFACE[name], 0), g = channel(SURFACE[name], 1);
    let longest = 0;
    for (let i = 0; i < N; i++) longest = Math.max(longest, Math.hypot((r[i] - 128) / 127, (g[i] - 128) / 127));
    assert.ok(longest <= 1, `${name}: ${longest}`);
    // Roof tiles overlap, so each one really does tip up a little towards its lower lip.
    for (const m of [mean(r), mean(g)]) assert.ok(Math.abs(m - 128) < (name === 'roof' ? 6 : 2), `${name}: mean normal ${m}`);
  }
});

test('brightness averages 128, so the colours of the game stay as chosen', () => {
  for (const name of names) assert.ok(Math.abs(mean(channel(SURFACE[name], 3)) - 128) < 1.5, name);
});

// Lowest and highest roughness allowed for the middle 96 percent of the texels.
const ROUGH = { plain: [200, 200], asphalt: [140, 240], grass: [205, 245], roof: [165, 225], plaster: [205, 245], foliage: [155, 230], stone: [185, 245], metal: [65, 135], paint: [58, 88], rubber: [200, 235], glass: [18, 37], bark: [205, 245] };
test('roughness stays in range', () => {
  for (const name of names) {
    const b = channel(SURFACE[name], 2), low = share(b, 0.02), high = share(b, 0.98);
    assert.ok(low >= ROUGH[name][0] && high <= ROUGH[name][1], `${name}: ${low} to ${high}`);
  }
});

test('the lower lip of every roof tile faces -v', () => {
  const g = channel(SURFACE.roof, 1);
  let facing = 0, away = 0;
  for (const v of g) { if (v < 128 - 60) facing++; if (v > 128 + 60) away++; }
  assert.ok(facing > N * 0.015 && facing > away * 4, `${facing} against ${away}`);
});
