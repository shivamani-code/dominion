# Iron Harbour | Playable districts

This checkpoint extends the working city in the existing DOMINION project. The selected Iron Covenant package, launcher, original assets, campaign and player controls are unchanged. The working version uses the separate development server. Refresh an existing tab after source edits.

- [Morning on the avenue](http://127.0.0.1:5220/?patrol=1&harbour=1&time=morning)
- [Night on the avenue](http://127.0.0.1:5220/?patrol=1&harbour=1&time=night)

## Places to explore

| Place | Approximate X, Z | Design |
| --- | --- | --- |
| Exchange stairs | −41, −25 | Three flights from the street to the first gallery. A separate flight starts near −36, −28 and reaches the second. |
| Toki and Niva | −8, −30 and −42, −30 | Recessed two-bay shops with separate displays, entrances, equipment and lamps. |
| Hikari | −6, 6 | The celestial clock hangs over the entrance. The rings break in sections and their central openings stay clear. |
| Eastern avenue | 65, −6 | Two pedestrian indicators and four landing strips read each half of the crossing independently. The displays observe traffic. They do not change the AI or add a button control. |
| Harbour Central | −10, 104 | A double steel canopy, suspended departure panels, seating, illuminated platform edges and underpass lighting. |
| Museum of Light | 110, −4 | Two sculpted roof ridges with a central glazed strip above the original hall, plus a projecting entrance canopy. |
| Koyo gardens | −84, 13 to 73 | Land at the hotel setback or the bath roof. Their entrances join a raised garden walk with maples, lanterns, rails and arched shelters at about 16.6 m. |
| Northern towers | −86 to 50, −130 | Sculpted vertical shafts, projecting observation rooms and illuminated roof details. The observation rooms are facade elements. |
| Tidal crossing | 102, −139 | Two offset arches above the original connection and the adjoining towers. |
| Offshore | Beyond the quay | Three commuter aircraft follow two routes outside the playable boundary. These are scenery. |

## Implementation

The additions use native Three.js geometry and the existing Harbour ownership model. Swept roofs use the same corner stations for their support geometry and surface. Fine trim, product displays and foliage are grouped with the nearest breakable section. Attached lamps and light strips switch off as their sections detach. The original gameplay systems still own damage, movement and navigation.

- `shell.ts`, `terminal.ts`, `meridian.ts`, `garden-walk.ts`, `north.ts` and `solarium.ts` contain the structural additions.
- `retail.ts`, `crossing.ts`, `signals.ts`, `after-dark.ts` and `airline.ts` handle the shops, responsive displays, lighting and distant transport.
- `light-grid.ts` accumulates local light and cover in height slices. `canyon.ts` approximates reflected silhouettes using floor footprints and elevations. `paving.ts` shades existing asphalt and sidewalks without replacing road geometry. `finish.ts` and `optics.ts` apply these effects. The low quality setting skips the additional window reflection search.

## Final offline checks

TypeScript passed with no output files. In-memory assembly against the retained V6 source reported 15,287 Harbour sections and 192,756 Harbour collision triangles. The geometry check found no unmatched anchors, unsupported elevated sections, circular Harbour bearings or nonfinite mesh attributes. The local light and footprint textures restored byte for byte after a sample of owners was disconnected and restored. A street display that had no matched anchor now bears on four garage corner brackets.

These checks do not measure GPU performance, shader compilation in the game, collision feel or visual quality. No playtest, screenshot pass, packaging or release switch was performed. The remaining review is a single in-game session for the stairs and thresholds, flight clearances, damage and repair under load, day and night exposure and frame time.

The pre-change source snapshot is in `archive/iron-harbour-exchange-20261227T1750`. An intermediate snapshot is in `archive/iron-harbour-landmarks-20261227T1810`. The completed source snapshot is in `archive/iron-harbour-districts-20261227T1821`.

