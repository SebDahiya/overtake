# Overtake

A low poly traffic driving game for the browser. Three.js, no build step.

- `sim.js` game rules, `models.js` cars and scenery, `main.js` drawing and input, `audio.js` sound
- Run: `npx serve .`
- Test the rules: `npm test`
- Test in Chrome and save pictures to `shots/`: `node test/shots.mjs` (uses Playwright from `../kivel`)
- `vendor/three.min.js` is Three.js 0.187 bundled with esbuild
- `assets/car.glb` is the player car, made by `tools/slim-car.py` from a Sketchfab model. Credit and licence in `assets/LICENSE.txt`
- `tools/three-entry.js` is what goes into `vendor/three.min.js`
- `textures.js` makes the noise, normal and roughness maps in code (in `textures-worker.js`, off the page thread); `surface.js` puts them on the world and traffic; `car-finish.js` does the Porsche
- See the maps: `node tools/texture-sheet.mjs`. See the car up close: `node tools/car-preview.mjs`
