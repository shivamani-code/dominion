# Harbour architectural pass, 28 December 2026

This is a source change record for the Harbour development map on 5220. It records design coverage only. No preview, build, playthrough, benchmark, automated check or visual comparison was run for this pass. The static Iron Covenant selection, previous packages and release launcher are unchanged.

The starting source and notes are in `archive/iron-harbour-pre-parcels-20261228T1359`. The post-edit source snapshot is `archive/iron-harbour-parcels-20261228T1421`. This snapshot includes the contemporaneous work on envelope planting, the north skyline, arcology frames, the Oriel crossing, vegetation and sculpture, the circuit and the high line. Preserve those contributions when building on the current tree.

## Parcel register

The 34 lots below use the existing plan, storeys, setbacks and entrance locations. The elevations module assigns a different combination of street, flank, rear and end bay treatments, a portal, materials and a roof treatment to each parcel. The new ridgelines use the existing parapets. A doorway, terrace opening, absent parapet or bridge landing can intentionally interrupt the pattern. Elevation fittings are drawn with the existing supporting member. The roof edge pieces have their own shaped sections.

| District | Lot IDs and buildings | Work beyond the individual elevation and roof schedules |
| --- | --- | --- |
| Centre | 201 Hikari Exchange, 202 Quay market | Bridge arrival, skybridge undersides, shopping galleries and upper-floor sight lines |
| West | 210 West archive, 211 Koyo garden tower, 212 Koyo annex, 213 Orchid baths | Service sides and garden fittings, west end of the high line |
| West waterfront | 214 Pier supply, 215 West substation, 216 Breakwater House, 217 Marine chapel | Utility details and taller silhouettes at the water, including a split chapel crest |
| North-west | 220 Seawall logistics, 221 Flux Foundry, 222 Arcade North, 223 Hana bank | Flux's rounded outlook, Hana's bronze screens, working roofs, retained asymmetric lift arrangement |
| North | 224 Cobalt, 225 Meridian, 226 Rail headquarters | Retained square and curved spines, distinct Bay Line observation room with deeper sunbreak and cut corners |
| North-east | 227 Tidal west, 228 Tidal east, 229 Botanical institute | Rib seats and seams on the Tidal arch, stone foundation and brass pavement around the separate sculpture court |
| East civic | 230 Gallery north wing, 231 Gallery south wing | The intervening Museum of Light has aligned roof bays, a shaded portico and a new window rhythm on the waterfront |
| East water | 232 Sea research lab, 233 Canal dining, 234 East instrument works | Shop, service and garden detailing along the east promenade |
| Station | 240 Arcade cinema, 241 East station market, 242 Station hotel | South gallery returns, boarding platforms, train, stanchions and station roof lights |
| Harbour works | 243 Customs depot, 244 Brickworks, 245 Telecom, 246 Freight market, 247 Central freight hub, 248 Terminal 06 | Crane equipment, freight loads, market counters, container ends and rooftop hardware |

## Retained structures

The following 33 original actor IDs are not a second set of new lots. They are the existing structures integrated with the development city.

| Actors | Treatment |
| --- | --- |
| 44, 43, 65 | Atrium, Aeris and Sora have different lower wall frames and headhouses. Fixed the missing local Y coordinate on the shared louvre face that could draw an oversized dark panel in the air. |
| 25, 53 | Vale and Mira have hotel and observatory details on their renewed returns. Existing ground entrances and upper shafts remain in place. |
| 56 | Exchange and archive complex. Shadowed shop surrounds, slab edge, inlaid walking surface, parapet and sign backs. The Oriel landing keeps the existing centre approach. |
| 33, 34, 35 | Garage floors, roof edge and spiral ramp. Louvres, drains, roof markings and enamel joints follow existing surfaces. No new gate across a ramp. |
| 107, 6, 117, 108, 7, 118 | Palace Road, first six properties from the west |
| 119, 111, 8, 120, 116, 9 | Palace Road, second six |
| 2, 112, 10, 3, 115, 11 | Palace Road, third six |
| 4, 114, 15, 5, 113, 14 | Palace Road, final six |

On Palace Road, each property has a handed module count and projection depth. Eight tenant patterns distribute fluted frames, curved visors, oblique fins, shadow boxes, projecting vitrines, sun blinds, service spines and timber lattices. Court windows and roof panels follow the same house boundaries. The party wall returns remain attached to the original houses. The schedule keeps the current tenants and clear ground-floor approach.

## Other connected work

- The eight tower additions above the central and southern buildings retain their locations. Their outside frames, bent units and terrace edges use different shading systems. The five links have threshold joints and bearings. Roofed spans have additional end fittings. Hikari's skew walkway meets the curved Oriel edge with splayed plates.
- The high line has fork collars, inspection panels and saddles, attached to the corresponding arm or girder. The Bay Line has new boarding edges, coach roof hardware, revised outer glazing and skylight connections.
- The north ferry roof uses adjoining sloped sections on the original support lines. The upper and lower surfaces and hull use the same corner positions. Breakwater Walk has wind-shaped pines and slatted benches. The waterfront vegetation retains its source instance transforms.
- The Museum of Light's west-facing roof members now run six metres along the bay and 9.5 metres between ribs. The change also aligns their physical bounds. The masonry under the three original public sculptures, map table and two spots is foundation geometry. No new buildings or navigation routes were laid out.
- Street work includes payment pads, kiosk rear panels, night-market fascia backs and brackets, counter details, tactile paving, and patched asphalt. Brass inlays around the sculpture group use the sidewalk material. Day and morning haze are reduced slightly. Evening and night fog settings are unchanged.

## Rendering and limits

Most additional fittings use the existing atlas, geometry batches and distance bands. The beam writer reuses temporary vectors and corner coordinates. The shadow pass skips one more tier of small fittings beyond a scaled distance of 53 and restores it below 46. The existing full-detail path is available. These are implementation choices with no measured speedup.

The pass keeps the original campaign, powers, navigation, character, mission targets, saves, controller and packaged release. It does not replace the underlying destruction simulation or add deep interiors. The work concerns the playable city and its waterfront. Distant scenery beyond the flight boundary remains background.

Pending visual review includes the seven supplied camera examples, especially the view beneath Atrium, Oriel's landing at an angle, the waterfront grass and the sculpture bases. The revised gallery roof, ferry chords, observation room corners, near-camera shadow transitions, door clearance and fracture behaviour also remain unverified. No frame rate or visual parity claim is made.

