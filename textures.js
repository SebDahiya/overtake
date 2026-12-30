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

// Placeholder: flat and evenly rough.
export function makeSurfaceData(size = SIZE) {
  const data = new Uint8Array(size * size * 4 * LAYERS);
  for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 3] = 128; data[i + 2] = 200; }
  return data;
}
