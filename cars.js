// Every car you can drive, how it handles, and who made the model. No drawing in here.
// top: metres per second. pull: how hard it speeds up. turn: grip in corners. offTop and offTurn: the same away from roads.
// nose: distance from the middle to the front and rear bumper circles. eye: hood camera height and distance forward.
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
  fortuner: { name: 'Toyota Fortuner', top: 50, pull: 9, turn: 14.5, offTop: 44, offTurn: 14, length: 4.8, nose: 1.4, tall: 1.82, eye: [1.62, 0.6], lean: 1.7, note: 0.72, lift: 0.008,
    by: 'Asadawut.Kaewma', from: at('toyota-fortuner-2021-a70b997f11b7482e9affbf318a508f85'), license: ['CC BY 4.0', BY] },
  scorpio: { name: 'Mahindra Scorpio-N', top: 52, pull: 9.8, turn: 14.5, offTop: 46, offTurn: 14.5, length: 4.66, nose: 1.35, tall: 1.85, eye: [1.66, 0.6], lean: 1.8, note: 0.76,
    by: 'BHP3D', from: at('2022-mahindra-scorpio-n-538b10f2860f44e694dc3e9d3e223bf8'), license: ['CC BY 4.0', BY] },
  xuv700: { name: 'Mahindra XUV700', top: 56, pull: 10.8, turn: 15.5, offTop: 41, offTurn: 13, length: 4.7, nose: 1.35, tall: 1.78, eye: [1.56, 0.6], lean: 1.5, note: 0.85,
    by: 'DogeAvalon2006', from: at('2022-mahindra-xuv700-27ca02ad7d4f49e9832e27325a4621b7'), license: ['Free Standard', 'https://sketchfab.com/licenses'] },
};
for (const [id, c] of Object.entries(CARS)) { c.id = id; c.file ??= `assets/cars/${id}.glb`; }

// Other drivers on the road, each with a few paint colours. null keeps the colour of the model.
export const TRAFFIC = {
  fortuner: [null, '#17191c', '#6d1f1a', '#5b6066'], scorpio: [null, '#d9d9d5', '#16181b', '#5a1512'], xuv700: [null, '#1c3350', '#7d1c1c', '#3b3f43'],
  purosangue: [null, '#20262b', '#c9b27a'], '812comp': ['#b01208', '#d6a400', null], '599xx': [null],
};
