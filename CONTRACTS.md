# Contracts between the files

Units: metres, seconds, radians, m/s. y is up. Heading `h` 0 looks along -z, forward is (-sin h, -cos h), right is (cos h, -sin h). Positive `steer` is right. `yaw` is dh/dt, so turning right makes it negative.

## Rules for everyone
- Edit only the files you own. Only the lead edits main.js, index.html, style.css, README.md, CONTRACTS.md, package.json, tools/browser.mjs and test/shots.mjs, test/cost.mjs. Need a change there? Put it in your report as an exact snippet.
- The game must still run with the main.js of today. New arguments are optional and have defaults. Do not rename or remove an export, a `sky.uniforms` name, a `SURFACE` id or anything `window.__game` uses (`scenery.grass`, `scenery.update`, `post.main`, `post.size`, `post.smoothing`, `keys`).
- No downloads and no new packages. Everything is made in code. WebGL 2 only.
- Never change the number of lights, a define or `envMap` presence while driving: that rebuilds shaders and the game stutters. Use uniforms.
- world.js, drive.js and input.js stay free of drawing code. No garbage per frame in hot loops.
- Text the player reads is plain, full sentences. No map or minimap. The Porsche, its credit and assets/LICENSE.txt stay.
- Browser scripts must start Chrome with `launch()` from tools/browser.mjs. It waits until no other script uses the graphics card.

## Quality (quality.js, lead)
`setQuality(q)` on the objects returned by createScenery, createSky and createPost, called at the start and from menus only, never while driving. `q`:

| field | low | medium | high | ultra |
| --- | --- | --- | --- | --- |
| scale (render size, lead) | 0.8 | 0.85 | 1 | 1 |
| samples (0 is smoothing in the final pass) | 0 | 2 | 2 | 4 |
| shadowSize | 1024 | 1024 | 2048 | 2048 |
| shadowRanges | 1 | 2 | 2 | 2 |
| ao | 0 | 0 | 1 | 2 |
| grass (tufts) | 6000 | 16000 | 26000 | 40000 |
| detail (0 to 1, distance and number of small things) | 0.5 | 0.75 | 1 | 1 |
| rain (streaks) | 1500 | 3000 | 6000 | 6000 |

Medium is what integrated graphics should get.

## Frame time
Graphics card time on Intel UHD at 1920x912, measured by test/cost.mjs before this work: coast 13.2, town 14.2, hills 12.7 ms at scale 1. Scale 0.85 saves about 2.7. Medium must end at 14.5 ms or less everywhere, with rain at night too. What each part may ADD on medium:

| part | ms |
| --- | --- |
| World and scenery | 1.0 |
| Shadows, sky, headlights, rain, post | 1.5 |
| Vehicles and materials | 0.6 |
| Physics, input and sound, on the processor | 0.5 |

## Light (light.js, sky.js, post.js: light builder)
- light.js exports `light` (uniform values, see the file) and `addLight(shader)`. Materials already call it. The light builder puts headlights and the second shadow range in there. Other builders read `night`, `wetness`, `rainfall` in their shaders and do not declare them again.
- `TIMES` gains `night`. `sky.set(key)` sets `light.night` (dusk 0.45, evening 0.1, noon 0, night 1).
- `sky.setWeather(rain)` with 0 to 1 sets `rainfall` and `wetness` targets; `sky.update(dt, camera)` moves them slowly and draws the rain.
- `sky.headlights(x, y, z, h, pitch, on)` is called every frame by main.js.

## World (world.js, scenery.js: world builder)
- `createWorld()` keeps every field it returns and adds `fences`, `benches`, `bins`, `boards` (road signs with `kind`), `boats`, `buoys`. Anything solid is in `solids(x, z)` in today's shapes. The drive tests must keep passing.
- The models of trees, rocks, buildings, lamps and street furniture move to a new file scenery-models.js, owned by the world builder. It imports `Builder` from models.js. The vehicle builder leaves the old scenery models in models.js alone; the lead deletes them after the merge.
- Windows and lamp heads glow through a vertex attribute `glow` (0 to 1, missing means 0), read by surface.js: the colour gets `glow * night` as emitted light, switched on or off per building by the world position of the instance.

## Vehicles and materials (models.js, car-finish.js, surface.js, textures.js, assets/: vehicle builder)
- `vehicleGeometries()` keeps its shape: `{ player, sedan: [..], coupe: [..], muscle: [..], truck: [..], fuel: [..] }`, usable as today.
- New `createTraffic(scene, { envMap })` returns `{ update(cars, camera, dt), setEnv(envMap), setQuality(q) }` and draws all traffic, near and far, wheels that turn, brake lights from `c.braking`, head and tail lights with `night`. Lengths stay as in `KINDS` in drive.js.
- `finishCar(car, envMap)` also returns `headLamps` (material or null) and adds a simple `shadowProxy` mesh, so the Porsche is not drawn twice in full.
- `Builder` keeps its methods. surface.js supports smooth normals (a mapping that does not swirl), `glow`, wet ground on road and land, and window reflections.

## Physics and controls (drive.js, input.js, test/drive.test.mjs: physics builder)
- `createDrive(world, rand)` and `s.step(dt, input)`; input is `{ steer -1..1, gas 0..1, brake 0..1, hand bool, analog bool }`. `s.assists = { abs, traction, stability, drift }`, all true at first; `s.sensitivity` 0.5 to 1.5.
- All fields of today stay. New: `gear` (-1 to 6, 0 is neutral), `rpm`, `shift` (seconds left), `load` 0..1, `ax`, `ay` m/s², `beta` rad, `heave` m, `leanPitch`, `leanRoll` rad (body against the road), `wheelAngle` rad (front, right is positive), `slipF`, `slipR` 0..1, `abs` bool, `rough` 0..1, `surface` 'road' | 'grass' | 'sand', `wheels` [fl, fr, rl, rr] of `{ spin rad/s, travel m, load 0..2, slip 0..1, surface }`. `s.grip` 0..1 (default 1) lowers tyre grip on wet roads. New event `kerb` with `force`.
- input.js: `createInput({ canvas, pedals: { gas, brake }, coarse, settings })` returns `{ keys, read(sim) -> input, release(), enableTilt() -> Promise<bool>, calibrate(), vibrate(sim, events), device 'keyboard' | 'gamepad' | 'touch' | 'tilt', onAction(fn) }`. `onAction` gets 'pause', 'camera', 'time', 'reset', 'sound', 'confirm'. `keys` is the Set that tests fill with 'left', 'right', 'gas', 'brake', 'hand'. settings is `{ sensitivity, touch: 'drag' | 'sides', tilt: bool, vibration: bool }`. The math (curves, dead zones, tilt) is exported as pure functions and tested in Node.

## Sound (audio.js: sound builder)
- Exports of today stay. New `frame(state, dt)`, called every frame, also while paused: `{ rpm, gear, shift, load, gas, speed, slipF, slipR, surface, onRoad, air, rain 0..1, on bool }`. It replaces `drive` and `skid` once main.js calls it. `quiet()` silences all loops at once. No sound files.
