# DOMINION · The Iron Covenant

Private Windows play candidate from 27 December 2026. Use **[Play on this computer](http://127.0.0.1:5210/?patrol=1)** or double-click `Play-Iron-Covenant.cmd` in the project root. Node.js is required. The release folder contains a built site and a local-only server. Keep its console open during play. If the server is already running on the same port, the launcher checks the release identity before opening a tab.

**Start Battle** defends four districts in order. **Free Roam** opens the city. Complete a district to save. Use the same browser profile and address to resume. Saves on other ports stay with those addresses. Browser tests used a separate profile.

Move with WASD, right-drag to aim, press F to fly and use Space or C for height. Select 1, then tap or hold the left mouse button for the precision bolt or sustained channel. Hold G to guard. Hold and release Q over a siege position to strike it. Tab opens the power selector, M toggles audio and Esc pauses. Watch the warning before the volley, then strike exposed cores. A defeated hero can recover armor with Y. Damage to the city and armor recoveries affect the debrief.

## What changed

- The battle now progresses from Museum through East Avenue and West Boulevard to the Waterfront. Eight mixed groups escalate from Easy to Extreme. Seven enemy classes include the Basilisk tank and Regent command aircraft. The final encounter changes attack patterns twice.
- Civilians flee and seek shelter, cars brake or evade, and damaged vehicles stay on the street. Street audio responds to combat. The volume setting, mute and pause affect the live mix. Sounds are procedural. The recordings below are silent.
- Scoring uses actual released sections, failed supports and damaged road surfaces. The campaign awards a rank and supports returning to the city.
- Movement, flight braking, landing and cast feedback were tuned without replacing the supplied character or map. The camera clears obstructing foreground foliage in the line from the hero to the aiming point. Walls and damage queries keep their original geometry.
- The renderer reuses repeated architecture, culls by camera and shadow visibility and skips invisible pedestrian skeletons. Non-shadow car parts use a compact view list. Paint, windows and wheels follow the original vehicle index even when a draw slot changes. Lights, off-camera shadow casters, vehicle navigation and debris interactions remain live. Source compound colliders update on body synchronization and membership changes.

## Evidence and limits

### One full campaign before the rendering fixes

The full route used the packaged `caba7b79b491` client, native Edge with Direct3D 11 on the RTX 3050, 1920 × 1080 Medium. The driver used ordinary keyboard and mouse events in a headless window. Read-only game snapshots supplied the measurements. It completed all four districts, defeated 84 distinct hostiles and returned to free roam. **37 of 40 checks passed**. The three failures were frame timing. No page errors were observed.

The ending reported 36,897 points, 15 collateral incidents and 10 armor recoveries. District results accounted for 150 fortification sections, 58 support losses and road fractures between 1.21 and 1.24 m. The final district contributed road damage and no fortification sections. Peak observed counts included 24 pedestrians reacting in panic, 13 cars braking and 12 disabled vehicles. The session exposed eleven controls and sampled five power selections during combat. A Bind attempt against a drone did not establish a lock. Individual power physics still need separate verification.

| Full campaign measurement | Average FPS | p95 frame in ms |
| --- | ---: | ---: |
| First six contacts | 39.13 | 33.5 |
| West, eight contacts with prior battle damage | 22.36 | 58.4 |
| Post-victory hover over the damaged city | 35.29 | 33.4 |

[Full route data](../iron-final-caba7b79b491/report.json) · [59-second highlights](../iron-final-caba7b79b491/DOMINION-Preview.mp4) · [68-second uninterrupted opening](../iron-final-caba7b79b491/DOMINION-Street-Assault.mp4) · [Victory](../iron-final-caba7b79b491/99-campaign-victory.jpg)

The highlights are edited from the actual first battle, tank and Regent captures followed by the victory screen. Neither video shows the later visibility fixes. No supplied film or reference gameplay is in the game or captures.

### Corrections and focused measurements

These checks resumed the saved district-two checkpoint. They did not replay the full campaign or reconstruct its late-game debris. Timing used 180 uncaptured browser animation intervals per condition. The targets were 60 FPS at rest and 35 FPS in battle, with p95 at most 33.4 ms. Differences in positions, hostile actions, damage, timing and thermal state matter.

- The first diagnosis measured 32.09 FPS and 41.7 ms p95 in West. A link to the [previous obstruction](../iron-focus-frame-investigation/east-view.jpg) shows the foreground tree.
- The camera and draw-list correction in `48d09ce16486` restored the hero silhouette [at East Avenue](../iron-focus-render-corrected/east-view.jpg). The eight-enemy guard sample reached 36.00 FPS with a raw p95 of 33.40000000000873 ms. The strict comparison reported a failure. Channeling averaged 39.13 FPS at 41.6 ms p95, including an armor defeat. The supposed idle sample at the museum took hostile fire and was invalid. The [raw report](../iron-focus-render-corrected/report.json) retains all results.
- The separate traffic experiment passed all 29 focused checks using the two real Town10 car meshes. Tests compared 41 instanced batches across 16 camera angles with intact cars and 16 with damage. They counted 16,464,587 avoided non-shadow triangles in those 32 views, about 515,000 per view. Those savings in geometry did not translate into smooth gameplay.

### Which build to play

The first traffic experiment had a [failed landing and timing sample](../iron-focus-traffic-timing/report.json). The hero hovered at 2.9 m near the trees. Guarding averaged 16.08 FPS and channeling 19.25 FPS. Both clients then ran the same affected measurements on a clear street. The hero stood on the ground and took no fire during the rest samples. Eight West contacts were active when the guard samples started. The samples used ordinary inputs with no screen capture, separate profiles and the same district save.

| Build and test | Grounded FPS / p95 ms | Guard FPS / p95 ms | Channel FPS / p95 ms |
| --- | ---: | ---: | ---: |
| [Camera build](../iron-focus-lane-check-control/report.json) · 5210 | 73.47 / 16.8 | 34.67 / 41.6 | 43.64 / 33.3 |
| [Traffic build](../iron-focus-lane-check/report.json) · 5211 | 40.83 / 33.2 | 16.11 / 83.2 | 21.09 / 59.0 |

**Use 5210.** The live browser check passed 7 of 8 assertions. The guard sample failed its performance target. The channel registered 10 cumulative actor hits by the end of the encounter sample and the mech was retired. The browser reported no shader or page errors. The monitoring interval recorded at least 3,795 MiB of host RAM and 984 MiB of video memory free. The client still needs performance work during sustained guard, particularly with earlier destruction carried forward. The next technical check should separate time spent submitting shadows and geometry from time spent stepping the simulation during a defended volley. There is no fresh full-campaign measurement after these fixes.

The trial on 5211 was slower in two tests. GPU clocks also differed at the boundaries of these samples, so the cause of the slowdown is unresolved. Its six changed files were kept under `archive/iron-native-20261227T0429/traffic-5211`, and its separate package remains in `artifacts/Patrol-20261227T045102596Z-16d3dafe75a2`. The five active files affected by that experiment were restored and verified against the snapshot from before the trial. Only the selected preview server was left running. The preview runs in a managed local Node process. The release launcher is available if the session ends.

### Focused code checks

- The first CPU run passed 118 of 119 checks. A tank exceeded its geometry budget. Its corrected model uses 9,568 triangles. All 13 checks in the affected rerun passed. Another 33 campaign and character checks passed, with overlapping test coverage.
- The render and simulation run passed 38 of 39 checks initially. The remaining assertion expected a signed layer bit where Three.js stores an unsigned mask. Correcting the assertion gave four passes in the affected render suite, including preservation of hidden, restored and detached meshes and off-camera shadows.
- TypeScript and packaging completed for both rendering corrections. Vite still warns about large chunks. Native Edge recorded an initialization deprecation warning. All browser captures and measurements were headless. Sound settings and the audio graph were checked, but the mix has not been judged by ear on the laptop.

CPU evidence lives under `archive/continuous-5208-20261226165412` and `archive/iron-native-20261227T0429`. The latter includes the 29-check real traffic fixture, both render logs, a source snapshot and the pre-traffic correction backup. The HUD, movement, collision and camera work used the Three.js gameplay, visual, profiling and release QA workflows, with the saved-game and browser playtest checks for campaign continuity.

### Distribution

The project still uses the supplied character model and Town10 data. The browser game, its credits and the local captures are for private review. Any public release needs a rights review covering the character and third-party assets, and a distribution review covering dependencies, startup payload and performance. No public deployment was made.


### Integrity record

- Selected directory `artifacts/Patrol-20261227T043858673Z-48d09ce16486`. Its manifest records 551 files and 338,952,925 bytes. The server returned HTTP 200 with this release identity.
- The HTML, JavaScript and model hashes checked against the manifest. Client SHA-256 is `9892811f9e0ef114ef6892331f38f6ff9b18e4ab9ae5f035ef5d730e6e4bb573`.
- The original character GLB and both Town10 source files matched the packaged copies. The two production V6 files and two archived 5208 files in the integrity list still match. The older 5208 client also matches its own manifest. No new site was written into `dist`.
- The player controller changed during the previous movement pass. Its SHA-256 `F0953F3F47962963641DCC82A5C9CBC10A2BBBD86421C43AB4680B9BEDBA3F5A` matches the start of the rendering pass. The character model's SHA-256 is `D6AEA7D81C447148DAF8937B88A4A40A9F939AECEB369EDFB1B0F2D092BDB89E`.

[Current browser measurements](report.json) · [Selected package manifest](../../../artifacts/Patrol-20261227T043858673Z-48d09ce16486/release.json) · [Traffic experiment checks](../../../archive/iron-native-20261227T0429/traffic-visibility.json)
