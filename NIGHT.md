# Night plan

Started 02:27, ends 08:00. Branch `city`; `main` gets a stage only when it is good. Safe point: tag `before-city`.

## Start, medium quality, 1920x912, Intel UHD
| place | GPU ms | whole frame ms |
| --- | --- | --- |
| coast | 9.7 | 16.8 |
| town | 13.1 | 19.1 |
| hills | 9.7 | 15.3 |

73 tests pass.

## Stages
1. [ ] Two modes, traffic switch, camera, motion blur, particles
2. [ ] City world: areas, highway, avenues, traffic lights, home, petrol stations
3. [ ] City drawing and models
4. [ ] Traffic models, engine sounds
5. [ ] Interface and garage
6. [ ] Sky, textures, polish, fresh reviewer

## Choices made
- Chrome extension is not connected to this session, so models are made in code instead of downloaded.
- Contracts between the files are in CONTRACTS.md, part "City".

## Log
- 02:30 contracts written, first four builders start: world, rules, models, camera.
- 02:41 new interface and garage hall on `city`.
- 03:36 merged: city world, building models, modes and traffic rules, camera with motion blur and particles. 133 tests pass. Running: drawing of ground and roads, placing of buildings, traffic models, engine sounds.
