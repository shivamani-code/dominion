# Harbour 1080p stress pass · 30 December 2026

Stable 60 FPS was not reached. One isolated Edge run per version using the RTX 3050 Laptop GPU at 1920 × 1080, Medium Harbour Cinema, day, original camera settings. The real display reports 60 Hz. [Development entry](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance).

## Before → after

| Segment | FPS | 1% low FPS | Worst ms | Strict misses | Missed refresh | Spikes | CPU ms | GPU ms | Million triangles |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| street | 39.2 → 30.17 | 13.33 → 15.02 | 83.4 → 66.6 | 89/115 → 87/88 | 51/115 → 78/88 | 3 → 1 | 24.85 → 32.19 | 17.52 → 18.89 | 7.38 → 6.84 |
| flight | 41.91 → 41.59 | 16.27 → 14.93 | 67.5 → 100.1 | 162/227 → 172/226 | 89/227 → 87/226 | 4 → 5 | 21.64 → 21.72 | 13.81 → 13.91 | 5.2 → 4.44 |
| combat | 22.75 → 25.53 | 1.64 → 5.45 | 1133.3 → 283.4 | 157/157 → 153/154 | 155/157 → 149/154 | 10 → 16 | 42.77 → 37.56 | 25.08 → 20.92 | 7.11 → 6.59 |
| breakage | 16.59 → 22.44 | 2.61 → 6.67 | 433.4 → 166.7 | 114/115 → 138/138 | 114/115 → 135/138 | 45 → 29 | 60.73 → 43.17 | 21.79 → 20.66 | 7.21 → 6.69 |
| debris | 15.45 → 20 | 9.98 → 11.98 | 100.2 → 83.5 | 52/52 → 65/65 | 52/52 → 65/65 | 39 → 27 | 63.34 → 47.79 | 26.33 → 24.23 | 7.33 → 6.68 |
| all | 26.07 → 28.21 | 2.66 → 6.88 | 1133.3 → 283.4 | 574/666 → 615/671 | 461/666 → 514/671 | 101 → 78 | 37.18 → 33.66 | 19.46 → 18.56 | 6.54 → 5.93 |

Largest sampled JS heap was 711 → 761 MiB. Whole-adapter usage reached 2218 → 2213 MiB. Startup to the enabled Free roam menu was 22.44 → 39.08 s.


Each segment used the same sequence of inputs against fixed simulation steps. The route includes a 108 m flight, combat, active breakage and settling debris. The 1% low uses the reciprocal mean interval of the slowest 1%, rounded up to whole samples. Strict misses count animation-frame intervals over 16.67 ms. Timestamp rounding to 16.7 can include an on-time refresh. The missed refresh column counts intervals over 25 ms. Spikes count intervals above 50.01 ms. CPU callback and GPU timer work overlap. The all row pools samples and weights faster segments more heavily. Neither run is a long-term estimate.

## Findings

- The first newly detached Harbour panel used a cold material. A program log wait took about 969 ms in baseline combat. Opening compilation now includes that exact material. The worst combat frame improved, although startup was slower and combat still hitched.
- Instancing now compacts eligible traffic parts and static instance groups using camera and shadow bounds. Existing full geometry and detail bands are preserved. Flight triangles dropped from 5.20 to 4.44 million. There is no new lower-resolution HLOD mesh. An intact-wall occlusion test checked live index ranges, but sampled frames registered zero occlusion rejections. Its benefit is unproven.
- Pedestrian visibility reuses rankings and sets. Destruction indexes the permanent authored roadway sources and groups by actor before exact triangle tests. The worker prepares 90 existing sound variants ahead of impact. Existing power, shard and dust pools remain in place. Particle uploads now cover the active prefix and share capacity tables. These changes target allocation pressure and stalls without changing physics steps or timing.
- The physics and rendering costs are still significant. Street FPS, strict budget misses, startup and sampled JS memory regressed. The second debris sample had 109 released pieces versus 145 before. Initial breakage had 91 versus 90. These are similar inputs with a variable workload, and the gains cannot be assigned to individual changes. Further profiling of the main draw, contact solver and frame pacing is warranted. No render resolution, sample count, AI cadence, particle count or gameplay quality was reduced.
- TypeScript and 72 draw range checks passed. Both runs finished with zero reported errors and two warnings. A controlled visual equivalence test, other time/quality presets and long-session memory remain unverified.

[Baseline](baseline/run.json) · [After](after/run.json) · [Metrics](comparison.json) · [Prior source](../../../archive/iron-harbour-profile-20261230T1002/src) · [New source](../../../archive/iron-harbour-stress-20261230T1019/src)

Run the existing profile-harbour.mjs with a fresh folder, version and --stress, then summarize-stress.mjs with the same folder. No package build is needed.

