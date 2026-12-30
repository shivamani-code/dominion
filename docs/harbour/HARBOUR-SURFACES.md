# Harbour materials • 30 December 2026

The [Harbour development scene](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance) uses the new surfaces at the normal Medium setting. All runtime inputs are local. These notes describe source and shader work. The game was not started during this pass.

## Checkpoints and comparison

- [Before materials](../../archive/iron-harbour-before-surfaces-20261230T0531/) contains the 264-file development source after the cape, camera and Power 4 repairs.
- [After materials](../../archive/iron-harbour-surfaces-20261230T0604/) contains the updated source, the local runtime pack, packing script and Harbour notes. Both snapshots rely on existing game assets.
- The [earlier close-detail switch](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance&harbourClose=0) also disables earlier close-up work. Use the before checkpoint for an exact source comparison. No changes to the packaged play selection or save format were made.

## Photographic inputs

Poly Haven describes its [photo-based capture methods](https://docs.polyhaven.com/en/technical-standards/textures) and [CC0 asset license](https://polyhaven.com/license). Their library uses photogrammetry and photometric stereo. The exact capture method for each individual set was not identified. All five came from the original provider.

| Array layer | Asset | Credit | Repeat | Main uses |
| --- | --- | --- | --- | --- |
| 0 | [Asphalt 02](https://polyhaven.com/a/asphalt_02) | Rob Tuytel | 3.00 m | Continuous carriageways and intersections, excluding painted and hardware masks |
| 1 | [Brushed Concrete](https://polyhaven.com/a/brushed_concrete) | Dimitrios Savva and Dario Barresi | 2.50 m | Precast surfaces, roof slabs, floors, walls, curbs and gutters |
| 2 | [Granite Tile](https://polyhaven.com/a/granite_tile) | Charlotte Baglioni | 2.30 m | Stone plinths, masonry trim, paving stone and public fountain |
| 3 | [Precast Stone Paving](https://polyhaven.com/a/precast_stone_paving) | Dimitrios Savva | 2.24 m | Walkways, station approaches, terraces and paving |
| 4 | [Bark Brown 01](https://polyhaven.com/a/bark_brown_01) | Rob Tuytel | 1.00 m | Selected Town10 trunks, avenue maples, palms and planted branches |

[Source manifest](../../src/harbour/substrates.json) records each creator, size, URL, input length and SHA-256 digest. [Local source cache](../../archive/harbour-cc0-source-20261230T0537/) holds the 20 original files and provider metadata. The [offline packer](../../scripts/harbour/pack-substrates.py) uses the cached files. It writes only the derived pack and source manifest.

The 1K inputs are downsampled to 512 pixels per layer. The single ten-layer RGBA8 array costs 10 MiB at the base level and about 13.33 MiB including mip levels. That estimate covers this array alone. The first five layers contain OpenGL tangent normal XY, roughness and occlusion. The upper five contain linear RGB variations relative to each source average to preserve Harbour's palette. The unused alpha channels receive locally drawn stencil coverage at load. There is one texture binding for the array. The existing 1.28 m microtexture remains the fine-scale layer. An interrupted download falls back to the existing local materials.

Pack digest `fd4c8c0866719228f876e2670ea9554b7a038ff2ae70ebee6d3d6bdf2cbcc454`.

## Coverage

1. **Stone and road surfaces.** The shared atlas covers the central blocks, both avenues, southern and northern towers, transit, roof equipment, piers and outer districts. Additional matches cover retained town materials. The wear survey still locates drains, tire wear and markings. Deep grout from scanned paving is attenuated to avoid duplicating the existing joint pattern. No grid or bolt pattern was added to roads.
2. **Fine relief.** Texture gradients, surface orientation and distance control the normal strength. Static pieces and moving replicas share original assembly coordinates for the fine material layer. Instanced equipment and traffic use object coordinates.
3. **Roughness.** Polished steel, powder coat, lacquer, rubber, tinted glass, wet aggregate, woven cloth and armor have separate responses. Five parked vehicle body slots previously sampled asphalt. Their Harbour shaders now use paint and preserve the source geometry. Moving vehicles retain the existing cabin and damage effects.
4. **Occlusion.** The local atlas bake measures immediate recesses and two wider horizons in the tile height field. It writes occlusion into the existing packed channel. The shader uses the stronger of the tile and scan occlusion on indirect light. No cast shadow from a neighboring breakable object was baked into the surface. The supplied character retains its authored occlusion maps.
5. **Glazing.** Opaque bays have interior objects at multiple depths, view-dependent partitions, shelves and blinds. Retail plates sit behind foreground display features. The actual transparent store entrances retain their real interiors, with edge seals and a light etched band. Glass and moving vehicle paint reuse the current local reflection data.
6. **Character.** The supplied GLB uses negative repeating V coordinates and mirrored UV shells. Detecting occupied sides of each UV edge recovers 239 hood and 467 cape boundary segments in the source data. Grain scale follows the estimated UV density of each part. The hood lining, raised seams, crease response and directional armor highlights are cosmetic. The skinned geometry, source maps, cloak springs and animation remain unchanged.
7. **Weathering and decals.** Service markings use 20 procedural label masks shared by equipment, vents, survey plates and loading surfaces. Position, orientation, panel extent and seeded selection limit placement. Salt deposits, garden-edge discoloration, transit wear and runoff follow the original panel. They use the same draw and visibility as their owner.
8. **Vegetation and distance.** Trunks have a separate region from milled cedar. Folded leaves are separated from stone and hedge clusters. Existing foliage cutouts keep their original wind and foreground visibility logic. Backlighting follows the directional light. The estuary uses broad rock, vegetation and tidal variation on its existing distant mesh.

The source inventory matched **134 material slots** in the V6 town file, including previously supported ones. Some assets are removed or hidden when Harbour is assembled. The count is independent of the shared Harbour atlas and does not represent 134 newly authored surfaces, a count of visible buildings or an inspection of each district.

The scan-derived textures are confined to the five materials listed above. Brushing, fabric grain, stitching, markings, leaf variation, glass depth and the distant geology are shader or procedural work combined with existing assets. Virtual rooms have no geometry or gameplay behavior. No additional reflection camera, lighting pass or physics object was added.

## Verification boundary

- TypeScript passed with `tsc -p tsconfig.json --noEmit`.
- The isolated Three.js shader sources passed 50 ANGLE link checks including comparison configurations, the instanced atlas, the estuary and repeated controls. These are representative configurations, not 50 distinct materials. The highest active sampler count observed was 14.
- The 20 archived inputs matched the manifest. The packed array is 10,485,760 bytes. The protected combat, movement, drape, cloak, sky, cinematic optics and removed-overlay sources matched the before checkpoint.
- No gameplay, rebuild, preview, screenshots, live GPU memory measurement or performance benchmark was run. Real driver behavior, visible texture scale, seam placement, motion and destruction in play remain unverified.
