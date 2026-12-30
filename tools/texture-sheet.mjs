// Draws every surface layer to shots/textures/ so the maps can be judged by eye.
// Each row is one layer: brightness, normal map, roughness, then sun-lit and tiled 2 by 2.
// v points up in the pictures. Usage: node tools/texture-sheet.mjs [other-textures.js]
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const source = process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : new URL('../textures.js', import.meta.url);
const { SURFACE, SIZE, makeSurfaceData } = await import(source);
const out = fileURLToPath(new URL('../shots/textures/', import.meta.url));
mkdirSync(out, { recursive: true });

function png(file, w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  const chunk = (type, body) => {
    const b = Buffer.alloc(body.length + 12);
    b.writeUInt32BE(body.length); b.write(type, 4); body.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, body.length + 8)), body.length + 8);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  writeFileSync(file, Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

const COLOUR = { plain: 0xcccccc, asphalt: 0x6f7480, grass: 0x8cc152, roof: 0xd9704a, plaster: 0xf2e3c8, foliage: 0x5fa845, stone: 0xb9b6ae, metal: 0xb8c0c8, paint: 0xe0483c, rubber: 0x3c3f45, glass: 0x8fb8cc, bark: 0x8a6244 };
const linear = (c) => Math.pow(c / 255, 2.2), screen = (c) => Math.min(255, 255 * Math.pow(Math.max(0, c), 1 / 2.2));

let start = performance.now();
const data = makeSurfaceData(SIZE);
console.log(`cold ${(performance.now() - start).toFixed(0)} ms`);
start = performance.now(); makeSurfaceData(SIZE);
console.log(`warm ${(performance.now() - start).toFixed(0)} ms`);

const CELL = 384, GAP = 8, names = Object.keys(SURFACE), PER = 4;
const sun = [-0.5, 0.45, 0.74], half = [-0.27, 0.24, 0.93]; // looking straight down, sun from the upper left
for (let page = 0; page * PER < names.length; page++) {
  const list = names.slice(page * PER, (page + 1) * PER), W = CELL * 4 + GAP * 3, Hh = list.length * (CELL + GAP) - GAP, rgb = new Uint8Array(W * Hh * 3).fill(20);
  list.forEach((name, line) => {
    const layer = SURFACE[name], from = layer * SIZE * SIZE * 4, base = [16, 8, 0].map((s) => linear((COLOUR[name] >> s) & 255));
    // Shade every texel once, then shrink by averaging, as mipmaps would.
    const lit = new Float32Array(SIZE * SIZE * 3), raw = new Float32Array(SIZE * SIZE * 3), rough = new Float32Array(SIZE * SIZE * 3), light = new Float32Array(SIZE * SIZE * 3);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const o = from + i * 4, nx = (data[o] - 128) / 127, ny = (data[o + 1] - 128) / 127, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), r = data[o + 2] / 255;
      const diffuse = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]), nh = Math.max(0, nx * half[0] + ny * half[1] + nz * half[2]);
      const a2 = Math.max(0.002, r ** 4), d = nh * nh * (a2 - 1) + 1, shine = Math.min(4, (a2 / (Math.PI * d * d)) * 0.05) * diffuse;
      for (let c = 0; c < 3; c++) {
        lit[i * 3 + c] = base[c] * (data[o + 3] / 128) * (0.35 + diffuse * 0.95) + shine * 2;
        raw[i * 3 + c] = c < 2 ? data[o + c] : 128 + nz * 127; rough[i * 3 + c] = data[o + 2]; light[i * 3 + c] = data[o + 3];
      }
    }
    [light, raw, rough, lit].forEach((src, column) => {
      const repeat = column === 3 ? 2 : 1, step = (SIZE * repeat) / CELL;
      for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) for (let c = 0; c < 3; c++) {
        let sum = 0; const S = 4;
        for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) sum += src[((((CELL - 1 - y + (sy + 0.5) / S) * step) | 0) % SIZE * SIZE + (((x + (sx + 0.5) / S) * step) | 0) % SIZE) * 3 + c];
        rgb[((line * (CELL + GAP) + y) * W + column * (CELL + GAP) + x) * 3 + c] = column === 3 ? screen(sum / 16) : sum / 16;
      }
    });
  });
  png(`${out}sheet-${page + 1}.png`, W, Hh, rgb);
  console.log(`sheet-${page + 1}.png: ${list.join(', ')}`);
}
