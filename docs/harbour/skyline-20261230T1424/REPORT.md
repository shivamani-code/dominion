# Harbour skyline and camera · 30 December 2026

[Current development game](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance) · [Opening](after/title.jpg) · [Street](after/spawn.jpg) · [Flight](after/flight.jpg) · [Breakage](after/breakage.jpg)

The opening moves the character's render hierarchy into a live hover at 154 m over the southern approach. The idle and hover actions share the existing rig and four cloak chains. Motion settings scale the orbit. Free roam and battle restore the original pose and location, with a one-shot fade to the prepared street frame. The menu does not advance the simulation. Free roam and reset were exercised. Battle entry, reduced motion, alternate times of day, alternate quality settings and a complete campaign were not exercised.

## Matched performance

The previous [1080p post-pass data](../steady-20261230T1010/after/run.json) supplied the baseline. The [new run](after/run.json) used the same Edge 159.0.4402.78, RTX 3050 Laptop GPU, Medium, day, full motion, pixel ratio 1, 1920 × 1080 main buffer and 960 × 540 optical buffers. The URL's motion=performance resolves to full in a clean profile. All three cinema passes were active. Both runs used CPU sampling and GPU timer queries. Timing is pooled over frames, excluding each segment's first interval. The last two camera adjustments were checked separately.

| Segment | FPS | 1% low FPS | Worst ms | Frames over 16.67 ms | Spikes above 50.01 ms |
|---|---:|---:|---:|---:|---:|
| Street | 30.17 → 44.57 | 15.02 → 15.00 | 66.6 → 74.9 | 87/88 → 84/130 | 1 → 5 |
| Flight | 41.59 → 49.37 | 14.93 → 17.84 | 100.1 → 75.3 | 172/226 → 164/267 | 5 → 2 |
| Combat | 25.53 → 27.34 | 5.45 → 11.43 | 283.4 → 91.6 | 153/154 → 159/159 | 16 → 9 |
| Breakage | 22.44 → 23.28 | 6.67 → 6.01 | 166.7 → 199.4 | 138/138 → 143/143 | 29 → 21 |
| Settling debris | 20.00 → 20.92 | 11.98 → 13.30 | 83.5 → 75.2 | 65/65 → 68/68 | 27 → 19 |
| Pooled | 28.21 → 32.59 | 6.88 → 8.73 | 283.4 → 199.4 | 615/671 → 618/767 | 78 → 56 |

Stable 60 FPS remains unmet. The 1% low is 1000 divided by the mean of the slowest 1% of intervals, rounded up to whole frames. Strict misses include some rounded 16.7 ms refreshes. Intervals over 25 ms fell from 514/671 to 462/767. The average interval fell from 35.44 to 30.68 ms. CPU callback time fell from 33.66 to 29.70 ms while GPU time rose from 18.56 to 20.81 ms. They overlap. The menu became usable in 28.55 s versus 39.08 s. Peak sampled JS heap was 769 versus 761 MiB. Adapter-wide memory peaked at 3063 versus 2213 MiB, starting at 967 versus 2 MiB. Other processes and cache warmth can affect these readings.

These short traces repeat inputs, not deterministic destruction outcomes. The final debris sample showed 129 destroyed pieces versus 109. Powers 2, 3, 6 and 4 were cast in combat and 1, 5, 8 and 11 during breakage. No incoming energy was redirected in this free-roam trace. Power 4 interception and damage, remaining powers and audio quality were not verified. No page or HTTP errors were logged. The physics initialization deprecation and a shader derivative warning remained.

## Detail and loading

- Permanent waterfront buildings use their existing textured planes as directional cards, preserving parallax, curved corners and depth. The opening submitted 3,580 of 14,498 quads across 175 groups. This is a restricted form of directional impostors and hierarchical detail. No flat replacement of destructible buildings, baked sprite skyline or new simplified district meshes.
- The street snapshot rejected six occluded bounds and classified 82 as shadow-only. The flight sample trimmed 566 additional triangles. Visibility uses intact face indices and per-view bounds. Shadow callbacks restore the selected color range. The draw-range suite passed 72 checks including damage and restoration.
- Surface reads overlap city startup. Shared atlas uploads are staged and use the selected anisotropy before the first draw. The actual street frame and dormant impact programs are warmed before the reveal. The game still loads the core city before play. No continuous district eviction or streaming of simulation geometry.
- [Material bindings](after/materials.json) show 410 compiled materials, a 1024 × 512 environment, four 2816² atlas maps, 1024² relief and road survey textures, and ten 512² scan-library layers. Armor, green fabric, glazing, road wear and local reflection lookups had GPU bindings. Two retained vehicle paint slots intentionally bypass their incorrect road textures. No zero-sized images were found. This does not establish visual correctness of every surface.
- Camera changes include critical damping, one cast zoom, smooth optical recovery, bounded roll, immediate pointer direction, physical clearance and fractional clock carry. The script checks spring recovery at 30, 60, 120 and 144 Hz. [Camera measurements](camera.json) use displacement of the rendered eye relative to the feet between successive drawn frames.

## Camera follow-up

A roughly 108 m boosted flight and a walking, running, diagonal movement, takeoff and landing sequence exposed hard retractions. The first attempt to route the camera around edges made the worst case larger. The final approach predicts transverse travel using the actual boom, raw climb motion, nearby source triangles, canopy, shafts, moving actors and physical collision. It prepares a shorter arm before the crossing and releases the limit gradually. The live collision test still has final authority.

| Largest movement relative to player per rendered frame | First measurement | First revision | Final revision |
|---|---:|---:|---:|
| Flight | 2.27 m | 3.98 m | 0.57 m |
| Mixed movement | 2.46 m | 3.35 m | 0.36 m |

The final traces had zero shifts over 1 m. Aim dot product stayed at 1.0000 to four decimals and endpoint eye offset from the gameplay camera was zero. Different render rates affect per-frame distances. Dividing each displacement by its number of simulated steps, with a minimum divisor of one, also lowered peaks from 1.133 to 0.350 m and 2.456 to 0.357 m. These are frame averages, not individual physics-step captures.

The [final short run](approach/after/run.json) reached the menu in 24.47 s and recorded 88.72 FPS in flight and 70.13 FPS in mixed movement in an isolated headless browser without CPU sampling. The prior [short run](corridors/after/run.json) used that same shortened procedure. Neither short run included combat or destruction. Those rates cannot be substituted for the matched full session, and they do not demonstrate sustained 60 FPS on the physical screen. Manual mouse feel and every possible wall, canopy and debris collision remain unverified. The final type check and deterministic camera checks passed.

## Preservation and reproduction

The source snapshots are in `archive/iron-harbour-before-skyline-20261230T1424` and `archive/iron-harbour-skyline-20261230T1449`. These preserve source, project configuration, Harbour scripts and notes. The packaged releases, historical builds, source models, map data, controls, simulation and user save files were left in place. Tests used fresh browser contexts.

Run `node scripts/harbour/check-skyline.mjs` and `node scripts/harbour/check-draw-ranges.mjs` for the offline checks. With 5220 running, use `node scripts/harbour/profile-harbour.mjs <fresh-existing-directory> after --stress --tracking` for the full sequence. Appending `--corridors` selects the two short traces. The scripts only write into a new results subdirectory.

