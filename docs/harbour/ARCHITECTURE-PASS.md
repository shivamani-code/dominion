# Iron Harbour | Architectural finish and rendering budget

This development pass continues the [avenue loop](AVENUE-LOOP.md). The original video’s opening, 50–51 seconds and 71–83 seconds and the approved spawn concept guided the proportions, contrast and layering. The existing Harbour streets, named landmarks, campaign, character, combat, interiors and movement routes remain in place.

## Development views

- [Morning at the Exchange](http://127.0.0.1:5220/?patrol=1&harbour=1&time=morning)
- [Daylight](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day)
- [Night](http://127.0.0.1:5220/?patrol=1&harbour=1&time=night)
- [Medium with the full effect and distance settings](http://127.0.0.1:5220/?patrol=1&harbour=1&time=morning&quality=medium&harbourDetail=full)

Reload an open development tab to pick up the saved source. The selected Iron Covenant package on 5210 and the launchers were left alone. There was no package build, save migration or release switch.

## What changed

- **Exchange and the old city** gained corner returns on the original retained towers and more coherent metal joins between façade panels. The nearby light fixtures now follow the curved guideway in both directions.
- **Palace Road** gained flashings over the setback rear windows, exposed end walls and vertical returns between adjacent roof levels. The end wall pieces stop at the new tower plinths.
- **West gardens, east galleries, northern skyline and station district** use a shared system of angled window surrounds, portal cheeks, hardware, underlit lintels, curved floor edges and capped parapets. Hotel terraces have an open upper guard above a solid base. Crown fins have deeper slats, tapering vanes and a stainless cap. The existing openings and landing surfaces have been retained.
- **High line, upper crossings and Harbour Central** gained expansion plates, recessed lights, service channels, truss joints, route lettering, pier cladding and platform soffits. The five upper walkways have signs aligned to the slope of the actual deck.
- **Retail and service sides** gained eight individual blade-sign emblems, framed sign mounts, 22 rear intake housings and 164 shared fan inserts on housings and roof equipment. A fan plate remains visible when the insert is distant. The insert follows the owned unit on detachment.
- **Daylight** uses a more neutral morning sun, cooler indirect shade and retained contact shadows. The existing night presets, shop emission, surrounding light field and time switching remain available.

## Rendering choices

The normal medium setting keeps the HDR scene, contact shading, edge resolve, tone mapping, district lights, glass response and wet material highlights. It skips the extra screen-space reflection, light-shaft, second glow and local mist pass. The reduced analysis pass uses eight contact taps instead of twelve. Window reflection lookups have a shorter reach, and sunlit scenes omit the faint extra shop point light. High quality retains the full optical treatment. The optional `harbourDetail=full` query also restores full-distance detail, even on medium. The existing `film=0` override remains available.

Street details are grouped by 60 m blocks, with a 108 m grid for crowns at or above 55 m. Fittings fall away in four distance bands with a margin between entering and leaving each band. The original vertex ranges stay available for damage and repair. Offscreen blocks may still cast into the street. Positions and UVs retain their precision while normals and vertex colours use normalized 16-bit values. Visible service fans share a single instanced batch.

## Offline comparison

Eight fixed cameras used the same vertical field of view of 62 degrees, 16:9 aspect ratio, near plane of 0.07 m and far plane of 1,360 m. Counts below cover the Harbour group from in-memory assembly against the same V6 data. They estimate main-view geometry after frustum and distance selection. They exclude the base renderer, dynamic gameplay, separate shadow passes, browser-only effects and HUD. No frame was rendered.

| View | Previous triangles | Current triangles | Reduction | Estimated draws |
| --- | ---: | ---: | ---: | ---: |
| Exchange at spawn | 1,151,668 | 1,052,374 | 8.6% | 45 → 50 |
| Hikari | 1,130,456 | 885,976 | 21.6% | 45 → 44 |
| Palace Road | 1,237,624 | 955,924 | 22.8% | 52 → 52 |
| Harbour Central | 505,070 | 324,698 | 35.7% | 24 → 21 |
| North towers | 1,063,300 | 693,946 | 34.7% | 44 → 43 |
| East galleries | 736,348 | 486,694 | 33.9% | 31 → 30 |
| West gardens | 705,696 | 477,732 | 32.3% | 32 → 30 |
| Flight over the station | 1,579,422 | 1,245,044 | 21.2% | 76 → 81 |
| **Mean** | **1,013,698** | **765,299** | **24.5%** | **43.6 → 43.9** |

The earlier 48 m grouping reduced triangles further but averaged 54.9 submissions per view. The 60 m grouping holds the average closer to the preceding version. The spawn and aerial views still have five more submissions each.

- Unique Harbour geometry and instance buffers in the offline scene fell from 158.2 to 131.8 MiB. This does not measure overall VRAM or JavaScript heap usage.
- Full authored Harbour mesh triangles rose from 1,669,208 to 1,840,896. The reduced visible workload comes from culling and distance selection. Collision triangles rose from 217,972 to 219,184 with the 101 new attached sections.
- TypeScript passed with no emitted files. All 17,255 existing sections had matching IDs, bounds, orientation, material class, fixture flags and Harbour bearing lists. The new total is 17,356. No unmatched anchors, unsupported elevated sections, cyclic bearings, empty section ranges or nonfinite mesh attributes were found.
- A sample of 1,929 section ranges hid and restored without changing adjacent indices. Shadow range switching restored the selected main range in each inspected batch.

These results do not establish FPS, physical traversal, damage behaviour in combat, GPU shader compilation or visual parity with the reference. The deferred in-game review should include the paired shelters at spawn, entry clearances, sloping crossings, the station, rooftop steps and combat repairs. Compare morning and night plus frame times, shadow edges and distant detail transitions during flight.

### Camera positions for a repeat comparison

World coordinates are in metres. The same cameras ran in table order with the medium distance setting.

| Camera | Eye (x, y, z) | Look at (x, y, z) |
| --- | --- | --- |
| Exchange | 2.5, 2.3, -8.5 | 4, 6.7, -24.5 |
| Hikari | -23.4, 2.17, -14.01 | -4.2, 7.2, 7.44 |
| Palace | -43, 2.41, 47.2 | -1, 8, 52.4 |
| Station | 1.58, 2.41, 93.77 | -22, 10.7, 133 |
| North | -53, 2.2, -104 | 40, 13, -122 |
| East | 102, 2.6, -6 | 124, 7.5, 38 |
| West | -77, 2.5, 2.19 | -99, 7.9, 54 |
| Flight | 26, 80, 128 | -3, 14, -71 |

## Source history

- Before this pass, `archive/iron-harbour-pre-detail-20261228T0644`
- After this pass, `archive/iron-harbour-detail-20261228T0706`

The checkpoints contain the source, Harbour scripts, project configuration and Harbour notes. Both refer to the existing project assets.

