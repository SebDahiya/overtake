# Overtake

A low poly traffic driving game for the browser. Three.js, no build step.

- `sim.js` game rules, `models.js` cars and scenery, `main.js` drawing and input, `audio.js` sound
- Run: `npx serve .`
- Test the rules: `npm test`
- Test in Chrome and save pictures to `shots/`: `node test/shots.mjs` (uses Playwright from `../kivel`)
- `vendor/three.min.js` is Three.js 0.187 bundled with esbuild
