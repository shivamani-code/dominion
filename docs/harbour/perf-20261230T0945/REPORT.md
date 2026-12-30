# Harbour performance pass · 30 December 2026

[Current Harbour development scene](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance) · [Before](../../../archive/iron-harbour-before-profile-20261230T0944/src) · [After](../../../archive/iron-harbour-profile-20261230T1002/src)

The largest measured improvement was the time to the playable menu, which fell from 43.23 to 20.20 seconds. Average GPU work fell 6.1%. Frame delivery stayed near 60 FPS most of the time. CPU time and the slowest 5% of crossing frames were worse in the second run. A recurring hover stall remains.

## Measurements

One matching route per source version. Both used isolated Microsoft Edge 159.0.4402.78, WebGL2 via ANGLE D3D11 on the RTX 3050 Laptop GPU, 1280 × 720, pixel ratio 1. Both reported Harbour Cinema, Medium, day, a 3072 shadow map, a 640 × 360 analysis buffer, one world draw and three film passes. The URL includes `motion=performance`. The game reported `full` camera motion in both fresh profiles. The saved settings and the motion interpretation were left alone.

| Metric | Before | After |
|---|---:|---:|
| Navigation to first tick | 12.77 s | 9.21 s |
| First tick to responsive menu | 30.46 s | 10.99 s |
| Total to responsive menu | 43.23 s | 20.20 s |
| All matched frame intervals | 961 | 958 |
| Mean frame time | 17.14 ms | 17.03 ms |
| Frames per second | 58.36 | 58.71 |
| 95th percentile frame time | 16.8 ms | 16.8 ms |
| Longest interval | 216.8 ms | 133.4 ms |
| Mean CPU callback time | 12.40 ms | 12.93 ms |
| Mean WebGL timer time | 10.82 ms | 10.16 ms |
| Reported triangles per frame, including shadows | 7.172 M | 6.765 M |
| Draw calls per frame | 803 | 803 |
| Three.js textures at street / hover | 558 / 562 | 441 / 445 |
| JS heap at street / hover | 645 / 672 MiB | 662 / 678 MiB |
| Largest JS heap sample on matched route | 672 MiB | 683 MiB |
| Largest NVIDIA adapter usage sample on matched route | 2078 MiB | 2074 MiB |

| Segment | Frame ms before → after | FPS before → after | GPU ms before → after | CPU ms before → after | p95 ms before → after |
|---|---:|---:|---:|---:|---:|
| Stationary street | 17.02 → 16.81 | 58.75 → 59.50 | 11.15 → 9.82 | 14.14 → 13.45 | 16.8 → 16.8 |
| Run toward shops | 16.67 → 16.67 | 60.00 → 60.00 | 10.28 → 9.77 | 11.85 → 12.22 | 16.8 → 16.8 |
| Lateral crossing | 19.45 → 18.63 | 51.42 → 53.68 | 11.66 → 10.86 | 14.33 → 14.19 | 17.1 → 33.4 |
| Takeoff and rise | 16.67 → 16.67 | 60.00 → 60.00 | 10.41 → 9.74 | 11.32 → 11.44 | 16.8 → 16.8 |
| Forward flight | 16.67 → 16.76 | 60.00 → 59.67 | 10.52 → 10.38 | 11.04 → 13.18 | 16.8 → 16.8 |
| Hover by the upper gallery | 17.34 → 17.43 | 57.68 → 57.36 | 11.02 → 10.70 | 11.76 → 13.11 | 16.8 → 16.8 |

### What changed

- The first linear film draw queues the opening mesh programs together when the browser supports parallel shader compilation. It uses the actual camera, film target and lights. The compiler's extra shadow draw is suppressed only during its setup call. The real frame still updates the shadows. Sampled time in Three's shader first-use routine dropped from about 29.0 to 8.4 seconds.
- The street reflection search locates the participating wall once, then shades it outside the search loop. Single-level light, depth, shadow and reflection lookups use explicit level zero. Crossing sign shading now initializes its result explicitly. Ray counts, lighting and film parameters are unchanged.
- Each large Harbour batch records conservative bounds for contiguous strips of 256 quads. Camera and light separately skip invisible ends of the selected index range. No changes to vertex order, draw order, LOD thresholds, shadow reach or the indices that destruction and repair address. The camera's range is restored after each shadow pass.
- Each pedestrian's cloned skinned parts reuse a bone palette only when all bone references and inverse bind matrices match inside that actor. This saved 117 live Three texture objects in the street and hover samples. Each actor keeps its own skeleton pose, timing, animation and simulation.
- Only rendering-related source files changed. The character, maps, texture files, animation clips, camera behavior, simulation, powers, input, missions, settings, user saves and release packages were left alone. No build or release promotion ran.

## Functional and visual checks

- The public 5220 entry loaded into Free roam. Ground movement, flight toggle, ascent, forward motion and hovering advanced normally. The default view turned 24.53° in response to a right drag and switched from third to first person and back. Cape telemetry retained four chains and 16 links. The green cape is visible in both paired views.
- 92 pedestrians and 35 vehicles were simulated, with both groups moving and responding to street pressure. On the matched route armor went from 100 through 89 to 78 in both runs. The book, pause menu, resume and T reset worked. The reset restored armor to 100, the three drones to 100 each, all cast counts and reserve to zero, and the player to the grounded spawn.
- All 11 slots recorded casts over the input checks. A short hold at spawn produced the expected empty-reserve feedback for slot 4. The first incoming attack was aimed at a street actor. In a separate focused Free roam session with the normal game entry, the camera followed a drone through its next aimed shot. Slot 4 intercepted it, gained 22 energy, fired, consumed the reserve and registered a hit. That drone went from 100 HP to 27. Slot 9 then supplied 31.5 energy in a fresh encounter and slot 4 returned it for a hit that left 22 HP. Command converted a drone to an ally and Banish removed its targeted drone from the active list. [Targeted inputs and results](targeted/checks.json) · [Absorbed](targeted/caught.jpg) · [Returned](targeted/returned.jpg)
- After the powers sequence, the destruction counter reached 102 and returned to zero after reset. The post-impact window averaged 55 FPS over 77 intervals. There was no baseline combat timing window, so this is a functional result. [Damage](after/power-11.jpg) · [After reset](after/restored.jpg)
- Web Audio counters showed active soundscape voices, enemy cues and destruction activity. At the aftermath snapshot the game counted 839 destruction sound events and 268 dropped events. Output was muted at the browser for this automated check. No listening or mix assessment was performed.
- TypeScript and 72 camera and shadow range checks passed. The range check used a 5,309-quad fixture with five detail levels, opposite views and a damage/restore cycle. The measured game runs logged zero page, console or request errors and no film fallback. A deprecated initialization warning and a Direct3D X3595 derivative warning remain.
- Paired screenshots were reviewed at [spawn before](baseline/spawn.jpg), [spawn after](after/spawn.jpg), [hover before](baseline/hover.jpg) and [hover after](after/hover.jpg). The scene, cape, HUD and lighting appeared consistent there. At spawn, 97.45% of JPEG pixels agreed within 16 levels in every channel. At the comparable reset view it was 98.75%. Moving traffic, effects and a 14 cm difference in camera height during flight prevent a pixel-exact match. [All frame comparisons](appearance.json)

## Limits and evidence

The route crosses one busy block and rises to a gallery. Other districts, long sessions, other devices, Low and High, nighttime, resource-limited casting, campaign progression and save migration were outside this pass. No general guarantee of 60 FPS follows from this short run. A roughly 133 ms stall persisted in hover in both runs, with a long renderer call in the preceding sample. The second crossing had fewer extreme delays but more 33 ms intervals. No gameplay or rendering quality was cut to smooth those numbers.

Each run used an isolated profile and the same headless viewport. The profiler inserted timestamps in the local browser response only. It captured the actual animation-frame intervals, excluding the first boundary interval of each segment. Movement inputs were held for the same number of fixed simulation steps, with ordinary frame-boundary variation. The simulator and camera remained in charge. Screenshots, diagnostic snapshots, adapter queries and steady-state CPU sampling were kept outside the matched intervals. CPU callback time includes driver waits. GPU timing used asynchronous WebGL2 timer queries on every included frame. The clocks can overlap, so adding CPU and GPU milliseconds would overstate frame time.

Startup included the CPU sampler and local development server. The menu measurement waited for a first tick and an enabled Free roam control. Vite and OS caches can differ between runs. The isolated post-tick time and shader profile support a real reduction, but the full startup difference cannot be attributed to a single change. Memory values are samples, with no forced garbage collection. JS heap excludes some native buffers. Adapter usage includes other applications. Three's four cumulative render counters are corrected for the three two-triangle full-screen draws by the summary script.

[Measured comparison](comparison.json) · [Baseline log](baseline/run.json) · [After log](after/run.json) · [Range checks](ranges.txt) · [Type check](types.txt)

The reusable scripts live under [scripts/harbour](../../../scripts/harbour/). For a future comparison, use a fresh evidence folder with `profile-harbour.mjs <folder> baseline` on the original source and `profile-harbour.mjs <folder> after` on the changed source, each with the local Harbour development server already on 5220. Then use `summarize-profile.mjs <folder>` and `compare-profile-shots.mjs <folder>`. The separate `profile-targets.mjs` uses real keyboard and pointer inputs for the four target-dependent checks. These scripts never need the packaged release.

