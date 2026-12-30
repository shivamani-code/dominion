# DOMINION rebuilding against the Cinderglass A–Z benchmark

## Design lock (2026-12-26)
Use the existing Town10HD V6 city, supplied Doom scene/GLB, existing eleven movie-inspired powers, hero-centered world and original story. Free roam is the default; optional emergency narrative. Do not copy the competitor's assets, exact plot, code, audio, UI or branding. Evidence comes from actual playable browser runs and actual asset/physics tests, not AI concept images.

Reference: https://chatgpt.com/space/page_43c5395e3dfc8191b099cebd4c06a208 (87 genuine screenshots, complete S-rank reference playthrough).

## Protected starting point
Source checkpoint: archive/rebuild-baseline-20261226-1958. Production dist/index.html SHA256 362987A2D7DF8CEDD67595BB464DCE60A0F46F2FC7728E8077C12761C77A069F; dist/assets/index-VlZIqIi4.js SHA256 10FB0FBB191196E743EF62B2D4ADDB79282A88EA00B2DD2C37CEF68AA2F1017F. doom.glb original derivative D6AEA7D81C447148DAF8937B88A4A40A9F939AECEB369EDFB1B0F2D092BDB89E. No production build overwrite.

## First integrated gate
6 specialists on GPT-6.2 Astra Ultra. Native route `tests/qa-rebuild-journey.mjs`, screenshots and JSON under `docs/qa-town10-world/rebuild-baseline-20261226-1958` and `rebuild-candidate-20261226-2005`.

At 1280×720 medium, pressure intentionally off, actual RTX 3050 laptop, pass 1: 11/11 checks passed, including ordinary controls, walk, rise, travel, cast/release, pause (P), actual ground deformation and matching collision, reset, and optional story selection. Real ground shot showed red branches then charcoal scars, 1.09m depth/1424 altered vertices. Actual incident exposure responded to a beam (max EV 0.506), then target reset to 0. Original assets unchanged. Candidate sampled 70.59 idle/88.88 flight-hover/81.35 cast FPS, with different trajectory than baseline; not a controlled performance proof or 1080p/+pressure guarantee. Baseline 66.05/55.38/74.61. No audio listening in muted browser; test audio separately.

## Open quality gates
- Natural flight pose, grounded gait/landing and character silhouette, no camera lateral discontinuity; use same route and visible pixels.
- Real road fracture readability and collision plus connected facade losses, physically consistent pieces, no unsupported claim of map-wide terrain deformation. Test distant intact control and reset.
- Living city genuinely visible, pedestrians/traffic react to obstruction, help and danger; pressure=1 native behavior, not just counters. No invented collisions.
- Cinematic sky, depth, contrast, material and street practicals for evening/night; no uncontrolled bloom. Actual 1080p route at Medium; 60fps idle and >=35fps intense target, no normalized claim beyond measured run.
- Original contact-sourced audio and screen effects; keep motion and mute settings. Verify real event-driven audio graph; user listening remains separately necessary.
- Story solely optional: actual credited intervention, actor follow-through, conclusion and return to free roam. No claims beyond actual completed route.
- No public release or copied reference assets. Preserve prior build and human playtest before claiming full cinematic benchmark met.

## Verified second and final camera/audio passes
- `rebuild-pass2-1080p-20261226` then `rebuild-final-camera-audio-1080p-20261226`: 12/12 each. Actual final near-canopy rise shows foreground foliage no longer hides Doom, 5.09m boom, optical clutter estimate 0, unchanged world geometry. Actual final 1080p Medium no hostile pressure: 62.61 FPS ground (p95 24.9ms), 75.79 hover (16.8ms), 70.93 casting (16.9ms), zero page errors; route is not full-city worst-case. Original 33 actors + 26 vehicles. Fresh asphalt 16 collidable plates; ~1.26m measured depth on this route, 1,948 changed vertices, then scar cools and global repair restores it. Confirmed live ground-fracture foley activated exactly once (browser output muted intentionally), real recoil measured max ~2.83° FOV and .927° roll. Native evening/night/morning/day transitions verified. Source original visible CARLA assets and Doom unchanged.
- `rebuild-story-full-20261226-2016`: 13/13 real 720p hostile-pressure ON browser checks. Optional The Last Crossing from actual free-roam entry; visit museum, genuine hostile downing walker:0:0 to 0 HP, user aid restores same actor to 100 HP, actor walks 2.64m within range, conclusion chapter 4, free roam and local checkpoint. Zero page errors. No mutation through diagnostics.
- `rebuild-production-smoke-20261226`: 5/5 native compiled build checks, HTTP served 5200, original assets present, 33/26, default open world, actual walk, no page errors.
- Staged production artifact `artifacts/rebuild-city-watch-20261226`, compiled `index-Dc5YIwEd.js`. Production existing dist and Doom GLB SHA256 rechecked unchanged. Local preview http://127.0.0.1:5200/?patrol=1 . Dev at 5197. 
- Actual screenshots are in the above evidence folders (not AI). Audio event playback verified internal graph/offline web audio, not speaker listening. Current terrain fracture bounded to validated 12×9m patch, contact banks bounded to eight tested default White-family districts; whole-city fracture remains open. Reference-level completeness and AAA visual fidelity are NOT yet achieved. Further priorities: source-local city-wide destruction, more authored activities/longer story with not just a short dispatch, dense and varied people/vehicle rigs, richer environment and deformation limits, sustained high-pressure 1080p performance/real audio listening. 
