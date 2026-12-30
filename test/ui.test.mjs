import test from 'node:test';
import assert from 'node:assert/strict';
import { nextBox, star } from '../ui.js';
import { CARS } from '../cars.js';
import { PARTS, partsOf, choiceOf, tuned, chart } from '../tune.js';

test('arrow keys reach every tile of the menu and go back the same way', () => {
  const big = { x: 0, y: 0, w: 400, h: 400 }, small = [0, 1].flatMap((r) => [0, 1, 2].map((c) => ({ x: 406 + c * 200, y: r * 203, w: 194, h: 197 }))), boxes = [big, ...small];
  assert.ok([1, 4].includes(nextBox(boxes, 0, 'right')));
  assert.equal(nextBox(boxes, 1, 'right'), 2); assert.equal(nextBox(boxes, 2, 'down'), 5); assert.equal(nextBox(boxes, 5, 'up'), 2);
  assert.equal(nextBox(boxes, 4, 'left'), 0); assert.equal(nextBox(boxes, 3, 'right'), -1);
  const seen = new Set([0]), todo = [0]; while (todo.length) { const a = todo.pop(); for (const w of ['left', 'right', 'up', 'down']) { const b = nextBox(boxes, a, w); if (b >= 0 && !seen.has(b)) { seen.add(b); todo.push(b); } } }
  assert.equal(seen.size, boxes.length);
});
test('the chart has five points inside its frame', () => {
  for (const c of Object.values(CARS)) { const v = chart(c); assert.equal(v.length, 5); for (const x of v) assert.ok(x > 0 && x <= 1, c.name); assert.equal(star(v, 0, 0, 10).split(' ').length, 5); }
  assert.ok(chart(CARS.sf26)[1] > chart(CARS.fortuner)[1]); assert.ok(chart(CARS.scorpio)[4] > chart(CARS.sf26)[4]);
});
test('parts change the numbers of a copy and never the car itself', () => {
  const before = JSON.stringify(CARS.porsche), sport = tuned(CARS.porsche, { tyres: 'sport' }), terrain = tuned(CARS.porsche, { tyres: 'terrain' });
  assert.ok(sport.turn > CARS.porsche.turn && sport.offTurn < CARS.porsche.offTurn); assert.ok(terrain.turn < CARS.porsche.turn && terrain.offTurn > CARS.porsche.offTurn);
  assert.ok(tuned(CARS.porsche, { height: 'low' }).raise < 0); assert.equal(JSON.stringify(CARS.porsche), before); assert.equal(tuned(CARS.porsche).turn, CARS.porsche.turn);
});
test('the look of the Scorpio-N cannot be changed', () => {
  assert.deepEqual(partsOf(CARS.scorpio), ['tyres']); assert.equal(tuned(CARS.scorpio, { height: 'low', paint: '#c00a05' }).raise, 0);
});
test('unknown saved parts fall back to the original', () => {
  assert.equal(choiceOf({ paint: 'gone' }, 'paint'), 'own'); assert.equal(choiceOf(undefined, 'tyres'), 'own');
  for (const p of Object.values(PARTS)) { assert.ok(p.options.some((o) => o.id === 'own')); assert.equal(new Set(p.options.map((o) => o.id)).size, p.options.length); for (const o of p.options) assert.ok(o.name && o.text && !/ [-–—] /.test(o.text)); }
});
