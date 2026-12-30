import test from 'node:test';
import assert from 'node:assert/strict';
import { skyTable, readSky } from '../atmosphere.js';
const rad = Math.PI / 180;
test('a high sun makes a blue sky that is paler at the horizon', () => {
  const t = skyTable(52 * rad), up = readSky(t, 0.9, 0), low = readSky(t, 0.02, 0);
  assert.ok(up[2] > up[1] && up[1] > up[0]); assert.ok(low[2] / low[0] < up[2] / up[0]); assert.ok(t.every((v) => v >= 0 && Number.isFinite(v)));
});
test('a low sun is warm on its own side and darker on the other', () => {
  const t = skyTable(5.5 * rad), near = readSky(t, 0.03, 1), away = readSky(t, 0.03, -1), sum = (c) => c[0] + c[1] + c[2];
  assert.ok(near[0] > near[2]); assert.ok(sum(near) > 1.5 * sum(away)); assert.ok(sum(near) < sum(readSky(skyTable(52 * rad), 0.03, 1)) * 5);
});
