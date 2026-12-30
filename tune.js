// What can be changed on a car in the garage, and what it does to the numbers of the car. No drawing in here.
const COLOURS = ['#101a2b', '#1b3f8f', '#2c7fb8', '#0f5a50', '#5f7a3a', '#e8b400', '#e86a17', '#c00a05', '#6d1230', '#5a3d8a', '#e9a3b5', '#d9cdb4', '#eceeef', '#9aa1a8', '#4a4f55', '#0c0d0f'];
const WORDS = ['Navy', 'Royal blue', 'Sea blue', 'Deep green', 'Olive', 'Yellow', 'Orange', 'Red', 'Wine', 'Violet', 'Pink', 'Sand', 'White', 'Silver', 'Graphite', 'Black'];
const plain = (name, text) => ({ id: 'own', name, text });
export const PARTS = {
  paint: { name: 'Paint', options: [plain('Original', 'The colour this car came with.'), ...COLOURS.map((colour, i) => ({ id: colour, name: WORDS[i], colour, text: `The body in ${WORDS[i].toLowerCase()}, with a clear coat.` }))] },
  wheels: { name: 'Wheels', options: [plain('Original', 'The wheel colour this car came with.'), ...[['#d8dbde', 'Silver'], ['#5b6067', 'Gunmetal'], ['#15161a', 'Black'], ['#b8862c', 'Gold'], ['#8a5a3a', 'Bronze'], ['#f2f3f4', 'White'], ['#a8140c', 'Red']].map(([id, name]) => ({ id, name, colour: id, text: `Wheels in ${name.toLowerCase()}.` }))] },
  tint: { name: 'Windows', options: [plain('Original', 'The glass this car came with.'), { id: '#8fa3ad', name: 'Light', colour: '#8fa3ad', text: 'Bright glass with a hint of blue.' }, { id: '#23282d', name: 'Dark', colour: '#23282d', text: 'Dark glass.' }, { id: '#08090a', name: 'Black', colour: '#08090a', text: 'Black glass. Nobody can look in.' }, { id: '#7a4a1c', name: 'Bronze', colour: '#7a4a1c', text: 'Warm bronze glass.' }] },
  height: { name: 'Height', options: [{ id: 'low', name: 'Low', text: 'Four centimetres lower. The body leans less and grips a little better, but it dislikes grass and sand.' }, plain('Normal', 'The height this car came with.'), { id: 'high', name: 'High', text: 'Five centimetres higher. Better away from the road, a little softer in bends.' }] },
  tyres: { name: 'Tyres', options: [plain('Road', 'Good on every surface, in the dry and in rain.'), { id: 'sport', name: 'Sport', text: 'More grip in bends and shorter braking on the road. Weak on grass and sand.' }, { id: 'terrain', name: 'All terrain', text: 'Made for grass and sand. A little less grip on the road.' }] },
};
const LIFT = { low: -0.04, own: 0, high: 0.05 };
const HEIGHT = { low: { turn: 1.03, offTop: 0.88, offTurn: 0.92, lean: 0.75 }, high: { turn: 0.96, offTop: 1.1, offTurn: 1.06, lean: 1.2 } };
const TYRES = { sport: { turn: 1.08, offTop: 0.85, offTurn: 0.85 }, terrain: { turn: 0.92, offTop: 1.18, offTurn: 1.2 } };

// Which parts can be changed on this car. The author of the Scorpio-N wants its look left alone. has: { rim, glass }
export const partsOf = (spec, has = {}) => (spec.id === 'scorpio' ? ['tyres'] : ['paint', ...(has.rim === false ? [] : ['wheels']), ...(has.glass === false ? [] : ['tint']), ...(spec.open ? [] : ['height']), 'tyres']);
export const choiceOf = (saved, part) => (PARTS[part].options.some((o) => o.id === saved?.[part]) ? saved[part] : 'own');
// The car with its parts: a new entry like those in cars.js, so the driving rules need to know nothing about parts
export function tuned(spec, saved = {}) {
  const c = { ...spec }, can = partsOf(spec);
  for (const [part, table] of [['height', HEIGHT], ['tyres', TYRES]]) if (can.includes(part)) for (const [k, v] of Object.entries(table[choiceOf(saved, part)] ?? {})) c[k] *= v;
  c.raise = can.includes('height') ? LIFT[choiceOf(saved, 'height')] : 0;
  return c;
}
// Speed, acceleration, grip, braking, off road, each from 0 to 1 against the best of all cars. Braking follows the grip of the tyres, as in drive.js.
const share = (v, low, high) => Math.min(1, Math.max(0.12, (v - low) / (high - low)));
export const chart = (c) => [share(c.top, 35, 100), share(c.pull, 5, 24), share(c.turn, 10, 31), share(12 + c.turn * 0.7, 19, 33.5), share(c.offTop * 0.6 + c.offTurn * 1.6, 22, 62)];
