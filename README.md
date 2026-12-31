# Overtake

An open world driving game for the browser. You pick one of seven cars and drive anywhere in a seaside city: beach front, downtown, homes with gardens, harbour, highway, country roads and hills.

Live: https://overtake-smoky.vercel.app

## Play

- Arrow keys or WASD to drive, Space for the handbrake. The Fortuner can do a G-Turn: stand still, hold Space and steer, and it spins on the spot
- F to get out of the car and in again. On foot: arrow keys or WASD to walk, Shift to run, Space to jump, hold a mouse button to look around
- C changes the camera (behind, far behind, on the bonnet, inside the car), T the time of day, R puts you back on a road, P pauses, M turns the sound off
- N switches the other traffic on and off, H hides the display
- A gamepad works too, also in the menus: left stick to steer, triggers for gas and brake, A or the right shoulder button for the handbrake
- On a phone, drag a finger left or right to steer. The car drives by itself, and the buttons brake or go faster. Tilt steering is in the settings.

There are two modes. In Infinite you just drive. In Fuel the tank lasts about eight minutes, and an arrow shows the way to the nearest petrol station. Stop beside a pump to fill up. The run ends when the tank is empty. Each mode keeps its own best score. Points come from passing cars closely, sliding and jumping.

You start at home. Drive into the garage there, or open it from the menu, to change the car, its paint, wheels, windows, height and tyres.

## Run it

There is no build step. Serve the folder with any static server, for example `npx serve`.

- `npm install` once, for the tests. The game itself needs nothing installed.
- `npm test` checks the city, the traffic, the driving, the menus and the surface maps
- `node test/shots.mjs` opens the game in Chrome, drives it and saves pictures in `shots/`. Add an address to test the live site, or `views`, `cars`, `traffic`, `tall` or `live` to run one part. `only=fortuner` limits `cars` to one car. It uses your own Chrome and asks for the integrated graphics; set `GPU=high` for the separate card. The result names the graphics card that was used.
- `node test/parked.mjs` photographs the cars that stand at home from close by. Two car names pick which ones.
- `node test/cost.mjs` measures what one frame costs in five places, and what each part of the picture adds. It stops when the times are not steady.

## Publish

Every push to `main` goes live by itself through Vercel. Work on a branch and merge once the tests pass.

## Files

| File | What it does |
| --- | --- |
| `world.js` | The city: heights, roads, plots, buildings, trees, lamps, traffic lights, petrol stations and the home. Pure data. |
| `input.js` | Keyboard, gamepad, touch and tilt, turned into one input |
| `audio.js` | Tyres, wind, traffic and effects, all made in code |
| `drive.js` | Car physics, collisions, fuel, stations, modes and points. No drawing. |
| `scenery.js` | Draws the ground, roads, bridges, sea, grass and trees |
| `sky.js` | Sky, clouds, sun, moon, rain, and the four times of day with their grading values |
| `quality.js` | The graphics settings and the automatic choice between them |
| `light.js` | Night, wet ground, rain and headlights, shared by all materials |
| `post.js` | Haze, glow, sun rays, speed blur and colour grading |
| `main.js` | Connects all parts, and the game loop |
| `flow.js` | The other traffic: lanes, traffic lights, overtaking |
| `traffic.js` | Draws the other vehicles and parked cars |
| `city.js`, `city-models.js` | Buildings, signs, lamps and traffic lights |
| `places.js`, `outskirts.js`, `place-models.js` | Car parks, gardens, quays, signs to the petrol stations, beach life, pier, viewpoints and farms |
| `driveway.js` | Two of your other cars on the parking places at home |
| `hidden.js` | Leaves out what stands behind houses |
| `stations.js`, `home.js` | Petrol stations, and the home with its garage |
| `engines.js` | The engine sounds. Some belong to one car, others to a family such as `v8` or `three`, which a car picks with `engine` |
| `camera.js` | The chase camera |
| `particles.js` | Smoke, dust, spray, sparks and leaves |
| `atmosphere.js` | The colours of the sky, worked out from sunlight and air |
| `ui.js`, `icons.js` | Menus and the driving display |
| `garage.js`, `tune.js` | The garage hall, and what can be changed on a car |
| `models.js` | Small models built from polygons |
| `surface.js`, `textures.js` | Procedural normal, roughness and brightness maps |
| `cars.js` | The cars: name, speed, grip, size, credit, and which ones appear in traffic |
| `doors.js` | Cuts the driver's door out of each car, so that it opens when the player gets in or out |
| `people.js`, `people-models.js` | People on the pavements and the player on foot: where they walk, and how they are drawn |
| `cockpit.js` | The inside of the car for the view from the driver's seat |
| `car-finish.js` | Paint, glass and metal of the cars you drive |

The first version, a top down arcade game with three lanes, is kept under the git tag `arcade-v1`.

## Credit

The car models are by other people, modified. Names, links and licences are in `assets/LICENSE.txt`, in `cars.js` and on the start screen, and must stay there. The three Ferraris by Ddiaz Design may not be used commercially.

## Adding a car

1. Add its settings to `MORE` in `tools/cars_import.py` (the first cars are in `tools/build-car.py`): real length, which end is the front, which parts are wheels, and which materials are paint, glass and lamps. If the wheels are not separate parts, name the tyre material in `tyre` and they are found by position.
2. Run `blender -b --python tools/build-car.py -- <id> <source.glb> assets/cars`. It writes `<id>.glb` for driving and `<id>.far` for traffic.
3. Add it to `cars.js` and `assets/LICENSE.txt`, and to `GUESTS` in `driveway.js` so it can stand at home. Take its picture with `node tools/thumbs.mjs <id>`. Then run `npm test` and `node test/shots.mjs cars only=<id>`.
