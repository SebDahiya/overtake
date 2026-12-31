# Report of the night

The game is now an open city by the sea, and it is live on `main`. The work stopped at 05:37, because the usage limit of the assistant was reached until 08:30. So about two hours of planned polish are missing. Two later commits by the other owner (finer car models, Scorpio-N and XUV700 removed) are part of this version.

## What is new, and what to try first
1. **Press Drive.** You start at home. Two of your other cars stand in front of the house. Drive into the garage to change the car, paint, wheels, windows, height and tyres.
2. **Take the coast road in the evening, then at night in rain.** Hotels with neon, palms, a pier with a big wheel, coloured reflections on the wet road.
3. **Choose Fuel in the menu.** An arrow and blue signs lead to 19 petrol stations in three layouts. Stop beside a pump for three seconds.
4. **Drive downtown, onto the highway and into the hills.** 83 km of roads with lanes, traffic lights, ramps and bridges.
5. Also new: ten kinds of traffic (key N), an engine sound for each car, a chase camera with weight, motion blur, a new view from inside the car, new menus, key H to hide the display.

## Frame times
GPU time of one frame in ms, medium quality, window 1920x912, Intel UHD, standing still. The old game had no city, so its places are not the same.

| place | before | first live stage, by day | first live stage, night in rain |
| --- | --- | --- | --- |
| coast | 9.7 | 12.5 | 11.9 |
| town, downtown | 13.1 | 12.0 | 13.8 |
| homes | none | 10.5 | 11.4 |
| highway | none | 9.5 | 10.6 |
| hills | 9.7 | 7.6 | 9.2 |

- Later runs downtown at night in rain gave 12.4 to 14.6 ms. The limit is 14.5, so there is no reserve.
- **For the version that is live now there are no trustworthy numbers from `test/cost.mjs`.** Four runs after 08:30 were unsteady, because something else used the graphics chip.
- Real driving with the live version, automatic quality, at 08:33: 55 to 66 frames a second at night in rain, 58 to 71 by day. Lowest is downtown. No frame took longer than 28 ms. Before the finer car models it was 60 to 69.
- A first visit is ready after about 4 s, before about 8 s.

## Not finished, not tested, or not as good as it should be
- Downtown at night in rain falls just below 60 frames a second.
- Nobody has listened to the engine and traffic sounds. They were only checked by calculation.
- Not tried on a weaker laptop, a real phone or with a real gamepad. Phones were only checked as a small window.
- The second round of reviewers (bugs and pictures) stopped at the usage limit. The pier, the viewpoints and the new places were tested by calculation, but hardly driven.
- High and ultra quality were hardly checked after the last merges. Not every area was looked at in all four times of day.
- One measuring run ended with a crashed page while the computer had little free memory. It did not happen again.
- About one small texture is not freed when the quality changes.
- No models were downloaded, because the browser tool was not connected. Everything new is made in code.
- The mirror in the car shows a painted street with the real cars behind you, not the real surroundings.

## Decisions you may want to change
- Medium draws 80 percent of the pixels in each direction, low 60 percent. The picture gets smaller by itself when a place is heavy, and sharp again later.
- On phones the drive starts in the lane, not in the driveway, because the car drives off by itself there.
- Changing the mode while paused starts a new run.
- At night there is a little less traffic, and never more than 60 cars.
- The test for the time to build the world takes the better of two builds. A test for the automatic quality uses a slower pretend card, because the quality now drops a step later.

## The three things to improve next
1. More reserve downtown: the shader for windows costs 2 to 3 ms there.
2. Listen to all sounds and tune them by ear.
3. Finish the second review: drive the pier, viewpoints, harbour and hills, and fix what looks empty or wrong.

---

# Night plan and log

Started 02:27, ends 08:00. Branch `city`; `main` gets a stage only when it is good. Safe point: tag `before-city`.

## Start, medium quality, 1920x912, Intel UHD
| place | GPU ms | whole frame ms |
| --- | --- | --- |
| coast | 9.7 | 16.8 |
| town | 13.1 | 19.1 |
| hills | 9.7 | 15.3 |

73 tests pass.

## First live stage, 04:40, medium quality, same laptop, smaller picture (1536x730 drawn)
| place | GPU ms by day | GPU ms at night in rain |
| --- | --- | --- |
| coast | 12.5 | 11.9 |
| downtown | 12.0 | 13.8 |
| homes | 10.5 | 11.4 |
| highway | 9.5 | 10.6 |
| hills | 7.6 | 9.2 |

Real driving downtown on automatic quality in a 1000x562 window: 63 frames a second, no frame over 25 ms. 175 tests pass.

## Stages
1. [x] Two modes, traffic switch, camera, motion blur, particles
2. [x] City world: areas, highway, avenues, traffic lights, home, petrol stations
3. [x] City drawing and models
4. [x] Traffic models, engine sounds
5. [x] Interface and garage
6. [ ] Sky, textures and polish are done, the second round of reviewers is not

## Choices made
- Chrome extension is not connected to this session, so models are made in code instead of downloaded.
- Medium quality draws 80 percent of the pixels in each direction (before 85), to keep downtown at night in rain under 14.5 ms.
- On phones the first drive starts in the lane, because the car drives off by itself there.
- The player's other cars at home are light models. The SF-26 is never among them.
- Contracts between the files are in CONTRACTS.md, part "City".

## Log
- 02:30 contracts written, first four builders start: world, rules, models, camera.
- 02:41 new interface and garage hall on `city`.
- 03:36 merged: city world, building models, modes and traffic rules, camera with motion blur and particles. 133 tests pass. Running: drawing of ground and roads, placing of buildings, traffic models, engine sounds.
- 04:00 two fresh reviewers: nine bugs proven, eight fixed. Eighteen faults in pictures, the worst ones fixed.
- 04:33 merged: cheaper frame, car parks, gardens, quays, signs to petrol stations, new inside view, denser traffic.
- 04:40 first live stage.
- 05:08 merged: streets lit by lamps, shops and neon, lobbies with depth, thin smoke. Rain at night costs about 1 ms less.
- 05:12 merged: pier, big wheel, hotel rows, viewpoints, fields, cliffs, sports grounds, foot bridges.
- 05:13 one measuring run ended with a crashed page while the computer had little free memory. Two more runs and 98 jumps over the map showed no crash and no growing memory.
- The test for the time to build the world now takes the better of two builds, with the same limit of 1.5 s, because the test files run at the same time.
- 05:32 merged: no freezes (worst frame while driving at night in rain 28 ms, before 70), first visit ready in 3.9 s (before 7.9), low quality costs 60 percent of medium. Real driving on automatic quality in a 1920x912 window: 60 to 69 frames a second in downtown, highway and coast, by day and at night in rain.
- 05:36 second live stage.
- 05:36 a check on the live site showed that a key held down before the game was ready got lost. Drive now waits and starts by itself.
- 05:37 to 08:30 no work, usage limit. 08:33 all 186 tests pass on the live version, and it loads and drives.
