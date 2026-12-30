# Harbour structural forms, 28 December 2026

Each row describes a Blender model. Smaller buildings retain the occupied original core. The wings are additional solid floor volumes, not extra enterable rooms. The eight full lofts control the actual floor outlines of their towers. The register is a modeling record. Visual, structural and performance results remain untested.

| Actor | Design | Wings or loft | Sections |
|---|---|---|---|
| 201 | Hikari / twin offset exchange blades | 2 | 25 |
| 202 | Quay / double market hoods | 2 | 4 |
| 210 | West archive / cantilevered reading hall and stack | 2 | 15 |
| 211 | Koyo / descending garden loggias | 1 | 9 |
| 212 | Annex / high corner box and low return | 2 | 7 |
| 213 | Orchid / flared thermal lanterns | 3 | 9 |
| 214 | Pier supply / two-storey suspended loading dock | 1 | 2 |
| 215 | Substation / raked transformer housings | 3 | 13 |
| 216 | Breakwater / windward wedge and lee bridge | 2 | 11 |
| 217 | Chapel / bifurcated nave | 2 | 4 |
| 220 | Seawall / lateral transfer gantry | 1 | 11 |
| 221 | Flux / two diagonal furnace shafts | 2 | 32 |
| 222 | Arcade North / three offset tenancies | 3 | 23 |
| 223 | Hana / vault spine and projecting boardroom | 1 | 14 |
| 224 | Cobalt / split chisel | 2 | 51 |
| 225 | Meridian / Great Hall suspended lens | 1 | 23 |
| 226 | Rail HQ / staggered signal cantilevers | 3 | 12 |
| 227 | Tidal west / weather prow | 1 | 22 |
| 228 | Tidal east / tiered leeward galleries | 2 | 29 |
| 229 | Botanical / three cascading conservatories | 3 | 11 |
| 230 | North gallery / prism fan | 3 | 9 |
| 231 | South gallery / long enclosed sculpture ramp | 1 | 3 |
| 232 | Marine lab / outrigger tanks | 2 | 10 |
| 233 | Canal dining / widening lantern | 1 | 3 |
| 234 | Precision works / fluted clean rooms | 4 | 28 |
| 240 | Kino / sloping projection theatre | 1 | 4 |
| 241 | Station traders / opposing bays | 2 | 6 |
| 242 | Sleeper hotel / hanging corner rooms | 2 | 6 |
| 243 | Customs / inverted weighing shed | 1 | 3 |
| 244 | Brickworks / climbing kilns | 4 | 16 |
| 245 | Telecom / stacked relay housings | 2 | 15 |
| 246 | Freight market / split loading horns | 2 | 8 |
| 247 | Central freight / transverse sorter | 1 | 3 |
| 248 | Terminal 06 / swept control room | 1 | 6 |
| 44 | Atrium / western portal gallery | 1 | 8 |
| 43 | Aeris base / rising counterweight | 1 | 8 |
| 65 | Sora base / cascading sun rooms | 1 | 8 |
| 25 | Vale arcade / wedding salon | 1 | 5 |
| 53 | Mira podium / splayed observatory legs | 2 | 10 |
| 56 | Archive / offset reading rooms | 1 | 2 |
| 33 | Parkade / external exhaust bank | 1 | 6 |
| 34 | Garage roof / cantilevered transfer booth | 1 | 2 |
| 35 | Helix / outboard lift | 1 | 7 |
| 235 | Museum / central oriel above the dais | 1 | 3 |
| 250 | Bay Line / suspended dispatch box | 1 | 2 |
| 283 | North Pier / flying breakwater brow | 1 | 2 |
| 107 | Palace / Screen rake | 1 | 2 |
| 6 | Palace / Lantern | 1 | 3 |
| 117 | Palace / Transom box | 1 | 1 |
| 108 | Palace / V cut | 1 | 2 |
| 7 | Palace / Climber | 1 | 3 |
| 118 | Palace / Stack | 1 | 3 |
| 119 | Palace / Telescope | 1 | 4 |
| 111 | Palace / Tea bow | 1 | 2 |
| 8 | Palace / Crank | 1 | 2 |
| 120 | Palace / Print room | 1 | 3 |
| 116 | Palace / Cantilever | 1 | 3 |
| 9 | Palace / Garden notch | 1 | 2 |
| 2 | Palace / Hourglass | 1 | 3 |
| 112 | Palace / Watch loft | 1 | 2 |
| 10 | Palace / Studio | 1 | 1 |
| 3 | Palace / Studio step | 1 | 2 |
| 115 | Palace / Broadcast bay | 1 | 3 |
| 11 | Palace / Test cell | 1 | 2 |
| 4 | Palace / High press | 1 | 1 |
| 114 | Palace / Instrument bay | 1 | 3 |
| 15 | Palace / Tea stair | 1 | 3 |
| 5 | Palace / Shade room | 1 | 2 |
| 113 | Palace / Dispensary | 1 | 3 |
| 14 | Palace / Marquee end | 1 | 2 |
| 302 | Aeris / faceted glacial wedge | full loft | 18 storeys |
| 303 | Sora / pinched oval with broad flight deck | full loft | 11 storeys |
| 304 | Vale / receding hotel terraces | full loft | 9 storeys |
| 305 | Mira / reverse cantilever and narrow cap | full loft | 16 storeys |
| 316 | Kino / folded theatre stack | full loft | 9 storeys |
| 317 | Iris / elliptical needle | full loft | 17 storeys |
| 318 | Rin / elevated lantern on short neck | full loft | 7 storeys |
| 319 | Tide / stepped lean-to the docks | full loft | 13 storeys |

## In-game integration

The editable model is `art/harbour/forms-01/Harbour-structural-lofts.blend`. Blender 5.3.1 created the meshes from `scripts/harbour/harbour_forms.py`. The file contains the new structural volumes and floor control loops. The existing city, materials, shop interiors and gameplay stay in the Three.js project.

- The 34 development parcels, 24 Palace Road properties, nine other retained actors and three public structures have modeled extensions. A garage or podium may consist of multiple original actor IDs. These counts describe how the game connects pieces to a structure.
- The three public structures are the Museum of Light, the Bay Line station and North Pier. Their additions are a projecting gallery, an enclosed dispatch box and a flared entrance brow.
- Blender writes the vertex data to `src/harbour/lofts.generated.ts`. The game draws these solids through `structural-forms.ts` in the normal city batches. Glass bays, folded frames, service shafts, terracotta galleries, public halls and conservatories have separate wall assemblies. The physical hull and exterior panels use the same eight corners per section.
- The eight full-height tower lofts control both the envelope and individual storeys in `arcology.ts`. The south towers sit at the height of the game's actual supporting transfer floors. The Blender file uses nominal heights there.
- Oriel is a separate Three.js change in `exchange.ts`. The four showrooms have a recessed second level, a projecting third level and different corner cuts. The top plate retains the bridge landing.
- Ground entrances, campaign walls and existing rooms were deliberately retained. Most shorter buildings have new projecting upper volumes around the occupied core. Their original rectangular interiors and primary door openings have not been recut. Peripheral scenery beyond the flight boundary is unchanged.

## Limits of this pass

The source and authored model are saved. No game test, build, launch, visual review or benchmark was performed. Corner intersections, sight lines at shop signs, bridge clearance, retained wall anchors, damage behaviour, collision and frame rate remain unverified. Distinctiveness at gameplay distance and correspondence to the daylight reference still need visual review.

The working source before this pass is in `archive/iron-harbour-before-massing-20261228T1433`. The packaged release was left alone.
