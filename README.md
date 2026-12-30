# Overtake

An open world driving game for the browser. You pick one of eight cars and drive anywhere on an island with a town, hills, beaches and a coast road.

Live: https://overtake-smoky.vercel.app

## Play

- Arrow keys or WASD to drive, Space for the handbrake
- C changes the camera (behind, far behind, on the bonnet, inside the car), T the time of day (noon, evening, dusk, night), R puts you back on a road, P pauses, M turns the sound off
- A gamepad works too: left stick to steer, triggers for gas and brake, A or the right shoulder button for the handbrake
- On a phone, drag a finger left or right to steer. The car drives by itself, and the buttons brake or go faster. Both together pull the handbrake. Tilt steering is in the settings.
- The settings on the start and pause screens change the graphics quality, steering sensitivity, camera distance, driving help and vibration.
- The field of view slider is on the start and pause screens. The view also widens by itself as you go faster.

Points come from passing cars closely, sliding and jumping. Fuel runs down, and the arrow next to the fuel gauge points to the nearest can.

## Run it

There is no build step. Serve the folder with any static server, for example `npx serve`.

- `npm install` once, for the tests. The game itself needs nothing installed.
- `npm test` checks the island, the driving and the surface maps
- `node test/shots.mjs` opens the game in Chrome, drives it and saves pictures in `shots/`. Add an address to test the live site, or `views`, `cars`, `traffic`, `tall` or `live` to run one part. `only=fortuner` limits `cars` to one car. It uses your own Chrome and asks for the integrated graphics; set `GPU=high` for the separate card. The result names the graphics card that was used.
- `node test/cost.mjs` measures what one frame costs in three places, and what each part of the picture adds. It stops when the times are not steady.

## Publish

Every push to `main` goes live by itself through Vercel. Work on a branch and merge once the tests pass.

## Files

| File | What it does |
| --- | --- |
| `world.js` | The island: heights, roads, buildings, trees. Pure data. |
| `input.js` | Keyboard, gamepad, touch and tilt, turned into one input |
| `audio.js` | Engine, tires, wind and effects, all made in code |
| `drive.js` | Car physics, traffic, collisions, fuel and points. No drawing. |
| `scenery.js` | Draws the ground, roads, sea, grass, buildings and trees |
| `sky.js` | Sky, clouds, sun, moon, rain, and the four times of day with their grading values |
| `quality.js` | The graphics settings and the automatic choice between them |
| `light.js` | Night, wet ground, rain and headlights, shared by all materials |
| `post.js` | Haze, glow, sun rays, speed blur and colour grading |
| `main.js` | Camera, input, effects, screens and the game loop |
| `models.js` | Traffic cars, trees, houses and signs built from polygons |
| `surface.js`, `textures.js` | Procedural normal, roughness and brightness maps |
| `cars.js` | The eight cars: name, speed, grip, size, credit, and which ones appear in traffic |
| `cockpit.js` | The inside of the car for the view from the driver's seat |
| `car-finish.js` | Paint, glass and metal of the cars you drive |

The first version, a top down arcade game with three lanes, is kept under the git tag `arcade-v1`.

## Credit

The car models are by other people, modified. Names, links and licences are in `assets/LICENSE.txt`, in `cars.js` and on the start screen, and must stay there. The three Ferraris by Ddiaz Design may not be used commercially. The author of the Scorpio-N asks that AI programs are not given the model, so `test/shots.mjs` leaves it out of every picture.

## Adding a car

1. Add its settings to `CARS` in `tools/build-car.py`: real length, which end is the front, which parts are wheels, and which materials are paint, glass and lamps.
2. Run `blender -b --python tools/build-car.py -- <id> <source.glb> assets/cars`. It writes `<id>.glb` for driving and `<id>.far` for traffic.
3. Add it to `cars.js` and `assets/LICENSE.txt`, then run `npm test` and `node test/shots.mjs cars only=<id>`.
