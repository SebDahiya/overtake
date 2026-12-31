// Every car you can drive, how it handles, and who made the model. No drawing in here.
// top: metres per second. pull: how hard it speeds up. turn: grip in corners. offTop and offTurn: the same away from roads.
// nose: distance from the middle to the front and rear bumper circles. eye: hood camera height and distance forward.
// pivot: can turn on the spot, see G-Turn in drive.js.
// open: one seat and no roof. lean: how much the body rolls. note: engine pitch. lift: see darkInside in car-finish.js.
const BY = 'http://creativecommons.org/licenses/by/4.0/', BYSA = 'http://creativecommons.org/licenses/by-sa/4.0/', NC = 'http://creativecommons.org/licenses/by-nc-sa/4.0/';
const at = (slug) => 'https://sketchfab.com/3d-models/' + slug;
export const CARS = {
  porsche: { name: 'Porsche 911 Carrera 4S', file: 'assets/car.glb', top: 74, pull: 14.5, turn: 19, offTop: 36, offTurn: 13, length: 4.6, nose: 1.3, tall: 1.3, eye: [1.12, 0.55], lean: 1, note: 1,
    by: 'Lionsharp Studios', from: at('free-porsche-911-carrera-4s-d01b254483794de3819786d93e0e1ebf'), license: ['CC BY-SA 4.0', BYSA] },
  '812comp': { name: 'Ferrari 812 Competizione', top: 94, pull: 16.5, turn: 20, offTop: 32, offTurn: 12, length: 4.7, nose: 1.35, tall: 1.26, eye: [1.1, 0.5], lean: 0.8, note: 1.35,
    by: 'Ddiaz Design', from: at('2023-ferrari-812-competizione-2a1c6415c50048e0abdca02067fae59d'), license: ['CC BY-NC-SA 4.0', NC] },
  '599xx': { name: 'Ferrari 599XX Evolution', top: 88, pull: 17, turn: 23.5, offTop: 27, offTurn: 11, length: 4.7, nose: 1.35, tall: 1.25, eye: [1.1, 0.5], lean: 0.5, note: 1.45,
    by: 'Ddiaz Design', from: at('2011-ferrari-599xx-evolution-6fe49993c4a94984ae01d6d10923a544'), license: ['CC BY-NC-SA 4.0', NC] },
  purosangue: { name: 'Ferrari Purosangue', top: 86, pull: 14, turn: 17.5, offTop: 43, offTurn: 14, length: 4.97, nose: 1.45, tall: 1.58, eye: [1.38, 0.5], lean: 1.1, note: 1.25,
    by: 'Ddiaz Design', from: at('2023-ferrari-purosangue-541dc84c37174356a7b0efd44904593d'), license: ['CC BY-NC-SA 4.0', NC] },
  sf26: { name: 'Ferrari SF-26', top: 97, pull: 24, turn: 30, offTop: 22, offTurn: 9, length: 5.45, nose: 1.7, tall: 1.2, eye: [1.02, 0.15], lean: 0.2, note: 1.75, open: true,
    by: 'Dave Love SketchFab', from: at('2026-ferrari-sf-26-e5ca6cecdc42449283f4bed27360f2a7'), license: ['CC BY 4.0', BY] },
  fortuner: { name: 'Toyota Fortuner', top: 50, pull: 9, turn: 14.5, offTop: 44, offTurn: 14, length: 4.8, nose: 1.4, tall: 1.82, eye: [1.62, 0.6], lean: 1.7, note: 0.72, lift: 0.008, pivot: true,
    by: 'Asadawut.Kaewma', from: at('toyota-fortuner-2021-a70b997f11b7482e9affbf318a508f85'), license: ['CC BY 4.0', BY] },
};
for (const [id, c] of Object.entries(CARS)) { c.id = id; c.file ??= `assets/cars/${id}.glb`; }

// Other drivers on the road, each with a few paint colours. null keeps the colour of the model.
export const TRAFFIC = {
  fortuner: [null, '#17191c', '#6d1f1a', '#5b6066'],
  purosangue: [null, '#20262b', '#c9b27a'], '812comp': ['#b01208', '#d6a400', null], '599xx': [null],
};

// The driver's door, seen from the left: points [z, y] in metres along the gaps of the model, z grows towards the back.
// Both parts must be convex. seat: where the hips of the driver are [x, y, z]. out: where the driver stands after getting out [x, z].
export const DOORS = {
  porsche: { seat: [-0.37, 0.4, 0.26], out: [-1.5, 0.5], lower: [[-0.72, 0.285], [0.33, 0.305], [0.42, 0.36], [0.53, 0.52], [0.595, 0.7], [0.605, 0.8], [0.57, 0.885], [0.52, 0.912], [-0.48, 0.9], [-0.56, 0.88], [-0.66, 0.82], [-0.715, 0.7]],
    window: [[-0.48, 0.9], [0.52, 0.912], [0.565, 1.19], [0.4, 1.23], [0.15, 1.23], [0, 1.185], [-0.15, 1.105]] },
  '812comp': { seat: [-0.38, 0.38, 0.52], out: [-1.5, 0.75], lower: [[-0.43, 0.2], [0.65, 0.225], [0.75, 0.36], [0.83, 0.55], [0.86, 0.72], [0.85, 0.82], [0.8, 0.915], [-0.36, 0.86], [-0.43, 0.8], [-0.46, 0.65], [-0.46, 0.45]],
    window: [[-0.36, 0.86], [0.8, 0.915], [0.8, 1.17], [0.55, 1.19], [0.3, 1.175], [0.1, 1.115], [-0.1, 1.02], [-0.2, 0.963]] },
  '599xx': { seat: [-0.38, 0.37, 0.45], out: [-1.5, 0.7], lower: [[-0.46, 0.175], [0.42, 0.215], [0.5, 0.24], [0.58, 0.33], [0.68, 0.48], [0.78, 0.64], [0.81, 0.72], [0.78, 0.81], [0.71, 0.885], [-0.36, 0.79], [-0.41, 0.77], [-0.48, 0.68], [-0.515, 0.55], [-0.505, 0.4]],
    window: [[-0.36, 0.79], [0.71, 0.885], [0.73, 1.07], [0.45, 1.12], [0.25, 1.11], [0.05, 1.055], [-0.15, 0.96]] },
  purosangue: { seat: [-0.38, 0.56, 0.12], out: [-1.55, 0.4], lower: [[-0.55, 0.235], [0.3, 0.25], [0.36, 0.5], [0.44, 0.9], [0.48, 1.13], [-0.45, 1.11], [-0.56, 1.06], [-0.68, 0.95], [-0.72, 0.8], [-0.7, 0.55], [-0.65, 0.36]],
    window: [[-0.45, 1.11], [0.48, 1.13], [0.56, 1.485], [0.35, 1.49], [0.1, 1.437], [-0.1, 1.352], [-0.3, 1.25]] },
  fortuner: { seat: [-0.38, 0.8, -0.12], out: [-1.6, 0.12], lower: [[-0.8, 0.49], [0.185, 0.5], [0.17, 1.265], [-0.86, 1.3], [-0.9, 1.1], [-0.905, 0.9], [-0.885, 0.6], [-0.85, 0.51]],
    window: [[-0.86, 1.3], [0.17, 1.265], [0.225, 1.7], [0.2, 1.72], [-0.1, 1.715], [-0.3, 1.665], [-0.5, 1.56], [-0.7, 1.44]] },
  sf26: { seat: [0, 0.34, 0.12], out: [-1.35, 0.1] }, // open: the driver climbs over the side
};
