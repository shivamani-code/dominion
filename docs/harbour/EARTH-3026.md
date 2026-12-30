# Iron Harbour • Earth 3026

This visual revision belongs to the editable Iron Harbour source. Iron Covenant on port 5210 remains the selected packaged release. The city is original, with layered daylight streets, transit and mixed planting inspired by the supplied reference clip. The clip is not embedded in the game.

## Separate development views

- [Morning harbour](http://127.0.0.1:5220/?patrol=1&harbour=1&time=morning)
- [Bright daylight](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day)
- [Night streets](http://127.0.0.1:5220/?patrol=1&harbour=1&time=night)

These links use the separate Vite server on port 5220. The time parameter chooses the initial lighting for that visit. There is no save migration between ports. The original power keys and time controls are unchanged.

## Art and rendering

- Curved tower pairs, garden terraces, offshore transit and high aircraft belong to the distant harbour. They are visual scenery outside the playable district. The existing island layout, combat routes and structural graph are retained.
- Close window reveals, shop soffits, planted sills and metal profiles live in the same render sections as the existing walls and canopies. Their attachment follows the section during breakage and repair.
- The atlas produces albedo, emission, tangent normals and packed occlusion, roughness and metalness. The scene uses a shared field for stains, stone chips and dampness. The offline generator is in `scripts/harbour/surface-field.mjs` and the generated texture is in `src/harbour/surface-field.bin`.
- Upper windows use view-dependent internal shading. The existing transparent storefronts and playable rooms stay in place. Nearby practical lights follow working emitters. They have no additional shadow maps.
- The WebGL film path uses the existing linear HDR city render. Depth contact, bright-pixel diffusion, wet street reflections, light scatter and edge treatment feed one final tone mapping pass. Screen reflections fade where the visible image ends. Low quality keeps the direct renderer. Adding `&film=0` selects direct rendering independently.

## Status

The source snapshot is in `archive/iron-harbour-earth-3026-20261227T1702`. It contains the editable code and derived maps. The earlier source snapshot and historical release files are unchanged. The new graphics have not been launched, compiled, benchmarked or visually assessed in this pass. Previous playthroughs refer to earlier versions.
