# Sovereign Quay: level production and limitations

## Delivered

Private fictional urban district with a roughly 132 by 132 metre street grid (148 m hero ground, 380 m background skirt), 46 placed survey-building instances, six custom storefront arcades, twin boulevards, a broad central pedestrian fight plaza, stone planters, benches, crosswalks, shelters, transit posts and wayfinding. The inner lanes and central courtyard are flat. Reserve: the 16 x 12 m rectangle around (0, 0, -18) contains no environment static collider or above-ground structure. Spawn: (0, 0, 8). The separately developed destructible target, hero, opponent, lighting and effects are not part of the PLATEAU data.

This is not a faithfully geolocated copy of Tokyo, a whole city download, the Fab creator's enhanced buildings, or a fully destructible city. Tokyo's source geometry and textures were reused in a new arrangement. Streets, furniture, shop facades and wayfinding are custom. No account, checkout, license purchase or payment was required. Blender is not claimed for this already-triangulated geographic format: source Draco/glTF data was extracted and re-exported directly to GLB.

## Source selection

- Used [MLIT Tokyo Takeshiba FY2023 source package](https://www.geospatial.jp/ckan/dataset/plateau-tokyo-takeshiba-2023): public authoritative 3D Tiles archive, from the building LOD3.2 layer.
- [Fab/Tokyo Takeshiba](https://www.fab.com/listings/a0430014-6808-4291-9199-0e4f49051e9c) is an enhanced studio-authored derivative. Not used; our files do not include its collision or authored materials.
- [NVIDIA ORCA/Lumberyard Bistro](https://developer.nvidia.com/orca/amazon-lumberyard-bistro): detailed exterior benchmark, not selected due to larger triangle budget and FBX/material conversion.
- [NVIDIA Omniverse sample content](https://docs.omniverse.nvidia.com/usd/latest/usd_content_samples/downloadable_packs.html): reviewed as USD city alternative; not downloaded or included.
- [Poly Haven](https://polyhaven.com): used actual scanned ground materials, not as a ready-made urban game map.

Building attribution and changes: public/assets/environment/CREDITS.txt. Public governing sources: [MLIT FAQ](https://www.mlit.go.jp/plateau/faq/), [site policy](https://www.mlit.go.jp/plateau/site-policy/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Machine-readable catalog metadata](https://www.geospatial.jp/ckan/api/3/action/package_show?id=plateau-tokyo-takeshiba-2023). [Poly Haven license](https://polyhaven.com/license) is CC0. Asphalt_04, pavement_04 and concrete_floor_02 albedo and OpenGL normals were recompressed.

## Source-to-runtime audit

The public ZIP is 1,743,280,196 bytes. Public byte-range reads fetched its central directory (8,117,455 bytes plus a small end record window) and the 54,242,717-byte contiguous LOD3.2 building group rather than transferring the whole ZIP. Selected 24 source tiles, decoded Draco primitives, split GIS feature IDs, converted geocentric coordinates into a local Y-up metric frame, aligned footprints, cropped original texture atlas UVs, recompressed color as embedded JPEGs, and wrote independent GLB 2.0 buildings. Compared 21 candidates at identical lighting/camera and kept 14, with exact feature IDs, dimensions, triangle counts, SHA-256 and byte sizes in public/assets/environment/manifest.json.

The 14 GLBs occupy 11,712,940 bytes. Combined with all six ground textures, manifest and required notice, runtime environment assets are about 13.2 MB. Source extraction intermediates are not served in production. Selected files include balcony, banded-glass and office blocks, a high-detail tower and lower-detail distant city volumes. Visible pixelation on some surveyed textures, simplified collision boxes and repeated buildings are limitations. Six shop entry facades are dressed with custom glass/mullions/signage. No interiors, terrain streaming or realistic street destruction beyond the separately authored target.

Rebuild from project root (requires Python with NumPy/Pillow and npm dependencies): py scripts/environment/select_tiles.py; node scripts/environment/decode.cjs; py scripts/environment/build_kit.py; py scripts/environment/curate.py; py scripts/environment/build_floor.py. Building extraction downloads a range from the archived URL recorded in scripts/environment/catalogue.json when no source cache is present. Surface rebuild expects the inventoried Poly Haven 1k JPEGs in scripts/environment/cache.

## Inspection

Run the app on port 5197, then node scripts/environment/verify.mjs and node scripts/environment/shot.mjs. Static GLBs contain embedded textures, positions, normals and UVs; no remote runtime asset requests. Captures under scripts/environment/cache are genuine browser renders: game-test.png (integrated scene), district-overview.jpg (scenery isolation with its own diagnostic light), gallery.jpg (source asset selection). Environment-test.json records draw calls, triangles, source count and spawn/target clearance. These are diagnostics, not measured RTX frame timings. Keep the creator notice and manifest with any redistributed copy.
