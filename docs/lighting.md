# Lighting asset
- Qwantani Sunset (Pure Sky) by Greg Zaal / Jarod Guest — https://polyhaven.com/a/qwantani_sunset_puresky
- CC0; official API file: https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/qwantani_sunset_puresky_2k.hdr
- 4,171,959 bytes; MD5 b918af5fefb341535961ffdad5fab7bc. Used as real equirectangular sky and environment lighting; separate directional shadows.

## Town10 daylight and quality pass
- Kloofendal 48d Partly Cloudy (Pure Sky), Greg Zaal (original), Jarod Guest (sky edits), Poly Haven CC0, https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky
- Official file API: https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/kloofendal_48d_partly_cloudy_puresky_2k.hdr ; 5,451,493 bytes, MD5 2eba3a4d7eeb23cbfbeca364c97e7980, SHA256 5244534e9cf5b606f2ff513aa00ddb161b0a4826ffd88a0d3bd03ac29247d198.
- Original 2K HDRI visible sky. Measured source sun azimuth 0.597 radians, altitude 47.9 degrees; rotated sky and matching directional light together for street-aligned daylight. Separate 1K indirect sky with its concentrated solar disk bounded (avoids duplicating direct irradiance). Real mesh shadow casting + shadow depth/normal biases; local foot indirect occlusion only on actual navigation-confirmed support.
- Stable directional orthographic shadow footprint follows the player, light-space texel snapped; altitude expands footprint. Low updates every second render frame to constrain cost; medium/high update every frame. Camera far clip increases only in Town10.
- Trilinear mipmapped source maps receive bounded 4x/8x/12x anisotropy. Low/medium/high shadow maps 1024/2048/3072, pixel caps 1.26/2.08/2.92 megapixels. High is opt-in, not guaranteed 60 FPS at 4 GB VRAM. `?map=town10&lighting=legacy` allows a same-asset original-lighting comparison; `?map=bistro` or no map retains old scene/lighting.
- No new map models, bloom, or cinematic overlays; preserves source PBR maps and scene layout. No ray tracing / GTAO / whole-map shadows implied.

### Intermediate proof (V5 source, real RTX 3050, 1280 x 720)
- Archived original baseline: `docs/qa-town10-quality/baseline-low/01-spawn.jpg`, `03-flight.jpg`, `report.json`: spawn 48.51 FPS, flight 54.56 FPS, 25.1 ms p95. Original scene has grey sky, opaque-looking facade haze, almost black cloak and weaker contact.
- New daylight on preserved V5 source, actual WebGPU renderer / Rapier CPU physics, `docs/qa-town10-quality/daylight-v5-low/01-spawn.jpg` and `03-flight.jpg`: actual authored cloud sky and lighter/readable cloak texture, more distinct sky reflection on buildings and cast shadows on road, less atmospheric wash. First run had other GPU allocation (preflight 2668 MiB used); spawn 26.39 FPS/p95 50.4 ms, flight 55.56 FPS/p95 25.1 ms. All nine basic game checks passed.
- Repeated `docs/qa-town10-quality/daylight-v5-repeat-low/report.json`: spawn **52.17 FPS / p95 25.0 ms**; flight **60.0 FPS / p95 25.0 ms** (150 samples each, preflight GPU 2272 MiB, no render exception). This is a different background-load state from the archived baseline, not a guaranteed uplift. Full interaction suite was running against in-progress physics and returned 25/28 checks; loose-body motion/structure targeting are being verified by the physics agent, not lighting-pass claims.
- Remaining visual limits: baked/approximated authoring materials, low-res foliage cards, broad shadow footprint can end on distant road, no global-illumination bounce or ray tracing. V6 materials and final runtime low/medium/high performance must be verified separately by integrated QA.
