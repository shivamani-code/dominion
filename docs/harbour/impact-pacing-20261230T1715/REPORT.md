# Harbour impact frame pacing · 30 December 2026

The 5220 development game keeps its current rendering, resolution, camera, cast logic, hit confirmation and sound mix. There is no fixed frame cap in this change. This pass addresses first-use stalls in confirmed hits. Concurrent shadow and actor work is separate.

## What changed

The saved CPU trace in [sun](../frame-delivery-20261230T1643/sun/breakage-profile.json) showed vehicle and enemy sample synthesis under the input handler for cast release. The existing Harbour worker now also creates the six vehicle damage sounds, 156 enemy cues and three airborne loops. Each uses the original deterministic generator and transfers its buffer to the main thread once. Playback still uses the original panning, distance attenuation, voice limits and event triggers. The prepared copy is removed after creation of its Web Audio buffer. A cold or unavailable worker uses the original synchronous generator.

## Isolated check

The [local headless browser check](verify-cues.mjs) compared the source checkpoint against the transformed modules on 5220. All 165 new variants were bit-identical. All 90 previously warmed destruction clips remained available. The additional PCM data takes at most 11.37 MiB before first use. Producing all samples in the shared worker took 1.15 seconds in this run, overlapping startup. No waiting for the worker was added to the game.

A fresh set of playback buffers was used for every trial. Dispatching a disabled vehicle, a hit and an enemy defeat took a median 20.4 ms with live synthesis and 0.5 ms with prepared samples over seven alternating pairs. This measures the isolated cue path only. [Timing data](verified.json) and [19 existing tests](checks.txt) cover sample identity, fallback and the existing audio rules. TypeScript passed with no emit.

## Live game check

[Run](matched/run.json) on the 5220 Harbour development route in headless Edge with RTX 3050 Laptop GPU, 1280 × 720, day, Medium, 640 × 360 optical buffers, original graphics, no CPU sampling. A clean profile used Free Roam. The first diagnostic attempt had an invalid instrumentation expression. It was stopped and corrected in the isolated harness. The completed trace logged zero page or request errors. The existing initialization deprecation and shader derivative warnings remained.

| Sequence | Frames | Mean FPS | 95th percentile ms | 1% low FPS | Longest interval ms | Over 50.01 ms |
|---|---:|---:|---:|---:|---:|---:|
| Combat | 468 | 79.32 | 16.8 | 28.52 | 50.1 | 1 |
| Breakage | 444 | 74.10 | 16.8 | 21.41 | 66.7 | 1 |
| Debris | 228 | 68.74 | 16.8 | 27.73 | 41.7 | 0 |

All ten distinct first-use requests reached a [prepared sample](matched/debris-cues.json). The stress sequence cast slots 2, 3, 6 and 4 followed by 1, 5, 8 and 11. The final sample recorded 93 broken pieces and reset returned the count to zero. Time to menu was 22.46 seconds. The 1% lows use the reciprocal mean time of the slowest 1% rounded up, excluding the first interval of each phase.

The largest breakage callback still spent about 39 ms in the section including cast dispatch, followed by about 10 ms in destruction. The earlier CPU traces suggest checking initial landmark contact setup next. Physics and rendering still consume time as debris accumulates. The game is not stutter-free. These short observations include other concurrent changes to the development tree. They cannot establish sustained frame rates on the display or be directly compared with prior 1080p profiled runs. No concurrent renderer changes were made by this pass. No perceptual listening test was performed.

Source checkpoints are in `archive/iron-harbour-before-impact-20261230T1715` and `archive/iron-harbour-after-impact-20261230T1715`. This pass affects only the sound modules, worker and the new sample module. The test scripts remain with this report. To exercise the same isolated cue test, run `node docs/harbour/impact-pacing-20261230T1715/verify-cues.mjs` while 5220 is running.

