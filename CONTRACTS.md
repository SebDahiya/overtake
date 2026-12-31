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

On automatic the picture also gets smaller while driving, never below 0.72 of its width, when the graphics card needs more than 13.5 ms, or more than 9.5 ms while over 15 % of the frames come late.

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

---

# City (night of 31 December 2026)

This part replaces every older rule above that says something else. The full wish list is private: never copy it or its pictures into this repo. Player cars, driving feel, quality settings, light.js and tests of today stay.

## Rules
- Each agent works in its own worktree and branch and edits only its files. The lead alone edits main.js, index.html, style.css, quality.js, README.md, CONTRACTS.md, NIGHT.md, tools/browser.mjs, test/shots.mjs, test/cost.mjs, and merges. Needs elsewhere go into the report as exact snippets.
- Commit small and often. Never push, never touch `main`. Never weaken a test; replace it only when the rule itself changed, and say so.
- Only CC0 or CC BY downloads, by direct link, never "NoAI", "non commercial", "standard" or from another game; source and licence go to assets/LICENSE.txt through the lead. No real brands. Never run downloaded code. Making things in code is preferred.
- Medium quality must stay at 14.5 ms GPU or less at 1920x912 on the Intel chip in the busiest street, at night, in rain. Budgets are below. Draw calls: under 420 in a frame, all together. No work over 4 ms in one frame while driving.
- Browser scripts use `launch()` from tools/browser.mjs, at most about a minute per run. If another program uses the chip, do not trust times.
- Text for the player: plain English, no dashes as punctuation. No map or minimap.
- About 40 minutes per problem, then the simpler solution.

## World data (world.js: world agent. Pure data, runs in Node)
`createWorld(seed)` in under 1.5 s on this PC. `HALF`, `CELL`, `N` stay exports; the map grows to about 4.8 km across (HALF 2400, CELL 6). Sea level 0, sea all round. The world agent decides the plan of the city; all others only read this:

- `nodes[i]`: `{ id, x, z, y, edges: [edge ids], signal: null | { offset, groups: [[edge ids], [edge ids]] }, r }` (r: size of the crossing).
- `signalOf(node, edgeId, time)` gives 'green', 'yellow' or 'red'. Same answer for drawing and for rules.
- `edges[i]`: as today `{ id, a, b, n, x, z, tx, tz, len, step, lanes, half, kind }`, plus `y` (Float32Array, height of the road), `kind` 'highway' (3 lanes each way), 'avenue' (2), 'coast' (2), 'street' (1), 'country' (1), 'ramp' (1, oneway), `oneway` (true: traffic only from a to b), `median` (half width of the divider, 0 without), `walk` (width of the pavement, 0 without), `limit` (m/s), `bridge` (list of [from, to] in metres along the edge), `area`.
- From places.js: `slabs` (paving `{ x, z, y, turn, hw, hd, look, lines }`; driveways also `edge, s, side`), `borders` (`{ kind: 'hedge'|'lowwall'|'boards', points, tint }`), `props` (`{ kind: 'shed'|'kiosk'|'planter', x, z, y, turn, hw, hd, look }`), `quays` (`{ a, b, c, d, kind, under, cap }`), `fuelSigns` (`{ x, z, y, turn, edge, lane, at, metres, label, way, big }`). `rails` with `look: 'parapet'` are bridge railings. `taken(x, z, extra)`: the plot at a place, or null.
- Solid things in the scene must write `gl_FragCoord.w` as alpha when they use their own ShaderMaterial, post.js reads the distance from it on medium.
- `laneAt(e, way, lane)`: metres to the right of the middle, seen in the direction of travel. Lane 0 is the innermost. Positive for way 1 and -1 alike.
- `ground(x, z, y)`: height under the wheels. With roads above each other, the one at or just below y + 1.5 counts; without y the highest. `land(x, z)`, `clear(x, z)`, `road(x, z, reach, y)`, `along(e, s)` (now also y), `solids(x, z)` as today. A solid may carry `y0`, `y1`; without them it reaches everywhere up. `bed(x, z)` stays exported for old callers.
- `area(x, z)`: 'beach', 'downtown', 'homes', 'harbour', 'country', 'hills' or 'sea'.
- `buildings[i]`: `{ kind, x, z, y, turn, w, d, floors, area, look, r, box, hw, hd }`. kind: 'house', 'shop', 'block', 'hotel', 'office', 'tower', 'warehouse', 'tank', 'crane', 'barn'. The front faces +z turned by `turn`. Foundations reach `FOUNDATION` below y.
- `home`: `{ x, z, y, turn, hw, hd, garage: { x, z, h, hw, hd }, parking: [{ x, z, h }], start: { x, z, h } }`. garage is the floor inside, open to the driveway; h is the heading of a car that drove in. `start` is the same as `world.start`, on the driveway, facing the road.
- `stations[i]`: `{ id, x, z, y, turn, layout 0..2, area, edge, canopy: { x, z, hw, hd }, pumps: [{ x, z }], shop: { x, z, hw, hd }, sign: { x, z } }`. Flat ground, two entrances, reachable, at least 14; driving from anywhere the nearest is under 1.6 km by road. Solids for pumps, shop and sign are in `solids`; the canopy is open.
- Lists as today (`trees`, `rocks`, `rails`, `lamps`, `boards`, `benches`, `bins`, `bollards`, `stops`, `fences`, `bushes`, `boats`, `buoys`, `signs`), plus `dividers` (lists of points [x, y, z]), `parked` (`{ x, z, y, h, type, seed }`), `lights` (`{ x, z, y, turn, node, edge }`, traffic lights), `poles` (lists of points of a power line), `billboards` (`{ x, z, y, turn, look, w, h }`), `arches` (`{ x, z, y, turn, edge, s }`, signs over the highway).
- `cans` is an empty list.

## Rules of driving (drive.js, new flow.js: rules agent)
- `sim.mode` 'infinite' (default) or 'fuel'; set before `start()`. Infinite: fuel stays 100, no run ever ends. Fuel: a full tank lasts about 8 minutes of normal driving, crashes and the sea cost some, empty and standing ends the run as today. No cans in either mode.
- `sim.station`: `{ station, far, angle }` nearest by road or straight line, only in fuel mode, else null. `sim.filling` 0..1 (0 when not filling); stopped (under 1 m/s) within 3.2 m of a pump fills an empty tank in 3 s, in both modes only counted in fuel mode. Events `pump` (start), `filled`.
- `sim.garage`: true while the car stands (under 1.5 m/s) inside `world.home.garage`; events `garage` on entry. `sim.reset()` and `sim.start()` as today; start is at home.
- `sim.traffic` true or false: false removes all other cars at once and makes no new ones.
- Traffic moves to flow.js: `createFlow(world, rand)` with `{ cars, step(dt, player), clear() }`; `sim.cars` stays the list. Cars keep `{ id, type, l, x, y, z, h, pitch, v, braking, loose, vx, vz, spin }` and get `blink` (-1 left, 0, 1 right). Several lanes, lane changes with blinker, stop at red, right speed for each edge, ramps, yield at crossings without signal. Up to 60 cars. Types: `kei`, `sedan`, `hatch`, `suv`, `taxi`, `van`, `pickup`, `bus`, `truck`, `scooter`. `KINDS[type] = { l, w, v, tall }`. No player car in traffic.

## City models (new files city-models.js, stations.js, home.js: models agent)
Functions that return geometry in the style of scenery-models.js (`Kit`, vertex attributes position, normal, color, surface, glow), drawn with the shared surface material, no drawing calls of their own:
- city-models.js: `cityBuilding(spec, level)` for each `kind` of buildings, level 0 near, 1 middle, 2 far (a box with windows in the shader or colours, under 60 triangles); neon signs through a second list `neon` (`{ geometry, colour }`), `trafficLight()`, `billboard(look)`, `pole()`, `divider(points)`, `arch()`, `parkedCar` is not needed (traffic.js does it).
- stations.js: `station(layout, brand, level)` with the Japanese look, `BRANDS` (three invented ones); parts that shine at night use glow, the price digits too.
- home.js: `home(level)` with driveway, parking, open garage with a clean, lit inside.
- Signs with letters are painted on one shared canvas atlas 2048x2048: `signAtlas()`.

## Drawing the city (scenery.js, scenery-models.js, ground of roads: starts when the world is merged)
Pieces of 240 m around the player are built ahead of time, at most 3 ms a frame, never while they are visible as a jump. Everything repeated is instanced for each piece.

## Camera, speed and effects (new camera.js, new particles.js, post.js: camera agent)
- `createCamera({ camera, world, settings, calm })` with `{ update(sim, dt, view, phase), cut(), kick 0..1 }`: takes over `aim()` of main.js with all views. Weight, catching up, field of view kick, and the speed ramp in one number `rush` 0..1 that everything reads. The bonnet and inside views stay.
- post.js: motion blur from depth and the last camera matrix, the player's car stays sharp in the chase views (mask), `blur` strength 0 to 1 from settings, off with reduced motion. Cost on medium at most 1.0 ms.
- particles.js: `createParticles(scene, { light, quality })` with `emit(kind, x, y, z, vx, vy, vz, n)`, kinds 'smoke', 'dust', 'spray', 'spark', 'leaf', 'exhaust', and `update(dt, camera)`. Movement is worked out in the vertex shader from birth time and start values; JavaScript writes only new particles.

## Sound (audio.js, new engines.js), interface (new ui.js, ui.css, icons.js, garage-view.js), sky and textures (sky.js, light.js, textures.js, surface.js), traffic models (traffic.js): contracts follow when these agents start.

## Budgets on medium, GPU ms, on top of today
City drawing 1.5, stations and home 0.3, traffic 0.4, sky and light 0.4, blur and particles 1.2, interface 0.2. Find savings when you are over.
- `hidden.js` finds what stands behind houses, so that city.js does not draw it. It works out the solid heights from the building models by itself.
- `post.sort(scene)` puts solid things in a cheap order. `post.warm()` uses every shader once at the start, so that none stops the game while driving. main.js calls both in `build()`.
- While driving, only the picture inside post.js changes its size. The canvas changes with the window or the quality step, because that takes about 60 ms.
- people.js has no drawing. `createPeople(world)`: `list`, `most`, `fill(eye)`, `step(dt, eye, car, walker)`. Everybody stays on their pavement, never crosses a road, appears out of view and jumps away from cars, so nobody is ever hit. `createWalker(world)` is the player on foot, also `sim.walker`: `leave(sim)`, `enter()`, `gap(sim)`, `step(dt, { x, y, run, jump }, sim, people)`. While `walker.on` the traffic goes by the walker instead of the car, and the car left behind is `walker.left`.
- Getting in and out: `walker.leave(car, true)` starts it from the driver's seat and `walker.board(car)` walks to the driver's door and gets in, false when there is no room there. `walker.trip` is set until it is over, `walker.door` is 0 shut to 1 open, `walker.sit` is 1 in the seat. The car stands with its hand brake on meanwhile.
- doors.js cuts the driver's door out of the model along the outline in `DOORS` (cars.js). `createDoor(model, id)` gives `swing(k)`, or null for an open car. While the door is shut the untouched model is drawn. A new car needs an entry in `DOORS`.
- people-models.js draws them all in one batch.
