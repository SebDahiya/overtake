# Night plan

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
6. [ ] Sky, textures, polish, fresh reviewer

## Choices made
- Chrome extension is not connected to this session, so models are made in code instead of downloaded.
- Medium quality draws 80 percent of the pixels in each direction (before 85), to keep downtown at night in rain under 14.5 ms.
- On phones the first drive starts in the lane, because the car drives off by itself there.
- The player's other cars at home are light models. The Scorpio-N and the SF-26 are never among them.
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
